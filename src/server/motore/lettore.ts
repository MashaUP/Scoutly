// Il giro: una richiesta alla volta per ogni marketplace letto, con calma. Prima le anteprime di chi sta aspettando, poi le ricerche
// in orario, poi, se avanza tempo e tetto, le pagine dei singoli annunci: descrizioni da leggere, avvisi in ritardo da verificare, preferiti da ricontrollare.
// Ogni marketplace ha il suo ciclo e il suo stato: un errore su eBay non tocca Vinted, e viceversa.

import { NOME_FONTE } from '../../condiviso/tipi.ts';
import { annota, type Contesto } from '../contesto.ts';
import { AGENTE, VINTED, type Connettore, type Dettaglio, type PaginaLetta } from '../fonti/connettori.ts';
import { ErroreFonte } from '../fonti/errori.ts';
import type { Categoria } from '../fonti/vinted.ts';
import { scrivi } from '../registro.ts';
import { avvisaGestori } from '../avvisi/gestori.ts';
import { ATTESA_VERIFICA_MS, CONTROLLATO, RITARDO_MS } from './ritardi.ts';
import { attesaChiesta, minutiTentativo, TENTATIVI_LETTURA } from './circuito.ts';
import { apriCircuito, chiudiCircuito, contaPagina, domattina, FUSO_SERVER, statoFonte, usoOggi, type Apertura } from './fonti.ts';
import { avvisaIscritti } from './notifiche.ts';
import { aggiornaProssimo, riserva, ritmo } from './ricerche.ts';
import { registraDettaglio, registraPagina, type PaginaSalvata } from './valuta.ts';

export { AGENTE };
const ERRORI_PRIMA_DELLA_PAUSA = 5;
const INTERROTTA_DOPO_MS = 5 * 60_000;
/** Pagine di annunci illeggibili di fila prima di smettere di leggerle fino al giorno dopo. */
const DETTAGLI_ROTTI = 5;

type Lavoro =
  | { tipo: 'richiesta'; letturaId: string; pianoId: string | null; indirizzo: string }
  | { tipo: 'giro'; letturaId: string; pianoId: string; indirizzo: string }
  | { tipo: 'dettaglio'; letturaId: string; annuncioId: string; idEsterno: string; indirizzo: string; preferito: boolean };

/** Chi si è fermato a metà (un riavvio, un blackout) torna in coda. Le letture salvano tutto insieme, quindi non restano doppioni. */
export async function recuperaInterrotte(ctx: Contesto, tutte = false): Promise<void> {
  const limite = tutte ? ctx.ora() : new Date(ctx.ora().getTime() - INTERROTTA_DOPO_MS);
  await ctx.db.q('update piani set in_corso_da = null where in_corso_da <= $1', [limite]);
  await ctx.db.q(`update letture set stato = case when motivo in ('giro', 'dettaglio') then 'annullata' else 'in_coda' end, iniziata_il = null where stato = 'in_corso' and iniziata_il <= $1`, [limite]);
}

const concessi = new WeakMap<Contesto, Map<string, { quando: number; n: number }>>();

/**
 * Pagine di singoli annunci concesse oggi: solo quelle che avanzano dopo le ricerche di tutti e la riserva per le anteprime,
 * fino al tetto del marketplace. Così leggere descrizioni non toglie mai un giro a una ricerca. Si ricalcola ogni cinque minuti.
 */
async function dettagliConcessi(ctx: Contesto, c: Connettore): Promise<number> {
  const mie = concessi.get(ctx) ?? new Map<string, { quando: number; n: number }>();
  concessi.set(ctx, mie);
  const noto = mie.get(c.fonte);
  if (noto && Date.now() - noto.quando < 300_000) return noto.n;
  const pagine = c.pagineGiorno(ctx);
  const { previste } = await ritmo(ctx.db, c.fonte, pagine);
  const n = Math.max(0, Math.min(c.dettagliGiorno(ctx), Math.floor(pagine - previste - riserva(pagine))));
  mie.set(c.fonte, { quando: Date.now(), n });
  return n;
}

/** Secondi da aspettare prima della prossima richiesta a questo marketplace. */
export async function attesa(ctx: Contesto, c: Connettore = VINTED): Promise<number> {
  const f = await statoFonte(ctx, c.fonte);
  if (!f.ultima_lettura) return 0;
  return Math.max(0, Math.ceil(c.intervalloSec(ctx) - (ctx.ora().getTime() - f.ultima_lettura.getTime()) / 1000));
}

async function prendiLavoro(ctx: Contesto, c: Connettore, conDettagli: boolean): Promise<Lavoro | null> {
  const ora = ctx.ora();
  return ctx.db.tx(async (t) => {
    const l = await t.uno<{ id: string; piano_id: string | null; indirizzo: string }>(`update letture set stato = 'in_corso', iniziata_il = $1 where id = (
      select id from letture where stato = 'in_coda' and fonte = $2 and motivo <> 'dettaglio' order by creata_il limit 1 for update skip locked) returning id, piano_id, indirizzo`, [ora, c.fonte]);
    if (l) return { tipo: 'richiesta', letturaId: l.id, pianoId: l.piano_id, indirizzo: l.indirizzo };
    const p = await t.uno<{ id: string; indirizzo: string; chiave: string }>(`update piani set in_corso_da = $1 where id = (
      select p.id from piani p where p.fonte = $2 and p.prossimo_il <= $1 and p.in_corso_da is null
      order by (select count(*) from ricerche_piani rp where rp.piano_id = p.id) desc, p.ultimo_il nulls first, p.prossimo_il limit 1 for update skip locked) returning id, indirizzo, chiave`, [ora, c.fonte]);
    if (p) {
      const nuova = await t.uno<{ id: string }>(`insert into letture (fonte, piano_id, motivo, indirizzo, chiave, stato, creata_il, iniziata_il) values ($1, $2, 'giro', $3, $4, 'in_corso', $5, $5) returning id`, [c.fonte, p.id, p.indirizzo, p.chiave, ora]);
      return { tipo: 'giro', letturaId: nuova!.id, pianoId: p.id, indirizzo: p.indirizzo };
    }
    if (!conDettagli) return null;
    // Dopo ogni giro al massimo qualche pagina di annunci: le ricerche restano la prima cosa. Senza giri (chi ha solo la watchlist) si riparte ogni mezz'ora.
    const dopoGiro = await t.uno<{ n: number }>(`select count(*)::int as n from letture where fonte = $1 and motivo = 'dettaglio'
      and creata_il > greatest(coalesce((select max(creata_il) from letture where fonte = $1 and motivo = 'giro'), 'epoch'), $2::timestamptz)`, [c.fonte, new Date(ora.getTime() - 30 * 60_000)]);
    if (dopoGiro!.n >= c.dettagliGiro(ctx)) return null;
    const ricontrollo = new Date(ora.getTime() - c.ricontrolloMs);
    // Prima le descrizioni che una ricerca aspetta (dalla più vecchia), poi gli annunci di un avviso in ritardo, poi i preferiti da ricontrollare.
    const a = await t.uno<{ id: string; id_esterno: string; url: string; preferito: boolean }>(`select a.id, a.id_esterno, a.url, false as preferito from attese_descrizione d join annunci a on a.id = d.annuncio_id
        where a.fonte = $1 and a.descrizione_letta_il is null and not a.svuotato and (d.tentata_il is null or d.tentata_il < $2) order by d.chiesta_il limit 1`, [c.fonte, new Date(ora.getTime() - 3600_000)])
      ?? await t.uno<{ id: string; id_esterno: string; url: string; preferito: boolean }>(`select a.id, a.id_esterno, a.url, true as preferito from annunci a
        where a.fonte = $1 and not a.svuotato and coalesce(a.disponibilita, '') not in ('chiuso', 'rimosso') and ${CONTROLLATO('a')} < $2
        and exists (select 1 from avvisi v where v.annuncio_id = a.id and v.stato = 'in_attesa' and not v.urgente and v.creato_il < $2 and v.prossimo_il between $3 and $4)
        order by (select min(v.prossimo_il) from avvisi v where v.annuncio_id = a.id and v.stato = 'in_attesa') limit 1`, [c.fonte, new Date(ora.getTime() - RITARDO_MS), new Date(ora.getTime() - ATTESA_VERIFICA_MS), new Date(ora.getTime() + 5 * 60_000)])
      ?? await t.uno<{ id: string; id_esterno: string; url: string; preferito: boolean }>(`select a.id, a.id_esterno, a.url, true as preferito from annunci a
        where a.fonte = $1 and not a.svuotato and coalesce(a.disponibilita, '') not in ('chiuso', 'rimosso') and coalesce(a.disponibilita_il, a.ricontrollato_il) < $2
        and exists (select 1 from riscontri r where r.annuncio_id = a.id and r.salvato_il is not null and r.acquistato_il is null) order by coalesce(a.disponibilita_il, a.ricontrollato_il) limit 1`, [c.fonte, ricontrollo]);
    if (!a) return null;
    await t.q('update attese_descrizione set tentata_il = $2 where annuncio_id = $1', [a.id, ora]);
    const nuova = await t.uno<{ id: string }>(`insert into letture (fonte, motivo, annuncio_id, indirizzo, chiave, stato, creata_il, iniziata_il) values ($1, 'dettaglio', $2, $3, $4, 'in_corso', $5, $5) returning id`,
      [c.fonte, a.id, a.url, `dettaglio|${c.fonte}|${a.id_esterno}`, ora]);
    return { tipo: 'dettaglio', letturaId: nuova!.id, annuncioId: a.id, idEsterno: a.id_esterno, indirizzo: a.url, preferito: a.preferito };
  });
}

/** Fa al massimo una richiesta. `true` se ha fatto qualcosa. */
export async function passo(ctx: Contesto, c: Connettore = VINTED): Promise<boolean> {
  const ora = ctx.ora();
  const fonte = await statoFonte(ctx, c.fonte);
  const manca = fonte.stato === 'attiva' ? await c.nonPronto(ctx) : null;
  if (fonte.stato !== 'attiva' || manca) {
    // Chi aspetta un'anteprima lo deve sapere subito.
    const ferme = await ctx.db.q(`update letture set stato = 'fallita', finita_il = $1, classe = 'ferma', errore = $2 where stato = 'in_coda' and fonte = $3 returning id`,
      [ora, manca ?? (fonte.stato === 'pausa' ? `${c.nome} è in pausa: ${fonte.motivo ?? 'qualche errore di rete'}.` : `La lettura di ${c.nome} è ferma in questo momento.`), c.fonte]);
    return ferme.length > 0;
  }
  if ((await attesa(ctx, c)) > 0) return false;
  const uso = await usoOggi(ctx, c.fonte);
  if (uso.pagine >= c.pagineGiorno(ctx)) {
    await ctx.db.q(`update fonti set stato = 'pausa', motivo = 'Raggiunto il numero di letture di oggi', fino_a = $1 where id = $2`, [domattina(ora, 0), c.fonte]);
    return false;
  }
  const dettagliFermi = typeof fonte.dati.dettagli_fermi_fino === 'string' && Date.parse(fonte.dati.dettagli_fermi_fino) > ora.getTime();
  const lavoro = await prendiLavoro(ctx, c, !dettagliFermi && c.dettagliGiorno(ctx) > uso.dettagli && (await dettagliConcessi(ctx, c)) > uso.dettagli);
  if (!lavoro) return false;

  const inizio = Date.now();
  try {
    await contaPagina(ctx, c.fonte, lavoro.tipo === 'dettaglio');
    if (lavoro.tipo === 'dettaglio') {
      const d = await c.dettaglio(ctx, { id_esterno: lavoro.idEsterno, url: lavoro.indirizzo, preferito: lavoro.preferito }, fonte.dati);
      await dettaglioLetto(ctx, c, lavoro, d, Date.now() - inizio);
    } else {
      const pagina = await c.cerca(ctx, lavoro.indirizzo, fonte.dati);
      await riuscita(ctx, c, lavoro, pagina, Date.now() - inizio);
      if (pagina.categorie) await salvaCategorie(ctx, pagina.categorie);
    }
    // La prova è riuscita: il circuito si richiude, e chi aveva saputo dello stop sa anche che è passato.
    if (fonte.circuito !== 'chiuso' && await chiudiCircuito(ctx, c.fonte)) await ripartita(ctx, c);
  } catch (e) {
    const errore = e instanceof ErroreFonte ? e : new ErroreFonte('temporaneo', 'Errore interno durante la lettura.');
    if (!(e instanceof ErroreFonte)) await annota(ctx, `lettore/${c.fonte}`, e);
    await fallita(ctx, c, lavoro, errore, Date.now() - inizio, fonte.circuito === 'semiaperto');
  }
  return true;
}

async function ripartita(ctx: Contesto, c: Connettore): Promise<void> {
  await avvisaGestori(ctx, `${c.nome} ha ripreso a leggere.`);
  await avvisaIscritti(ctx, c.fonte, { tipo: 'collegamento', chiave: `ripartito:${c.fonte}:${ctx.ora().toISOString().slice(0, 13)}`, testo: '{0} ha ripreso: le tue ricerche si leggono di nuovo.', valori: [c.nome], url: '/impostazioni#marketplace' });
}

/** Il circuito si è aperto: lo sanno chi gestisce (la prima volta, poi ogni tre) e, una volta per stop, chi ha ricerche lì. */
async function fermata(ctx: Contesto, c: Connettore, motivo: string, a: Apertura): Promise<void> {
  if (a.aperture === 1 || a.aperture % 3 === 0) await avvisaGestori(ctx, `${c.nome} è fermo. ${motivo} Riprovo con una lettura sola ${quandoDetto(a.finoA)}.${a.aperture > 1 ? ` È lo stop numero ${a.aperture} di fila.` : ''}`);
  if (a.aperture === 1) await avvisaIscritti(ctx, c.fonte, { tipo: 'collegamento', chiave: `fermo:${c.fonte}:${a.finoA.toISOString()}`, testo: '{0} è fermo: {1} Le ricerche sugli altri marketplace continuano.', valori: [c.nome, motivo], url: '/impostazioni#marketplace' });
}
const quandoDetto = (d: Date): string => new Intl.DateTimeFormat('it-IT', { timeZone: FUSO_SERVER, weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(d).replace(' alle ore ', ' alle ').replace(/,? (\d)/, ' alle $1');

async function riuscita(ctx: Contesto, c: Connettore, l: Exclude<Lavoro, { tipo: 'dettaglio' }>, p: PaginaLetta, durata: number): Promise<void> {
  const ora = ctx.ora();
  const salvata: PaginaSalvata = { annunci: p.annunci, totale: p.totale, filtri: p.filtri, note: p.note };
  await ctx.db.tx(async (t) => {
    let esito = { nuovi: 0, avvisi: 0 };
    if (l.pianoId) {
      const prima = await t.uno<{ visti: string[] }>('select visti from piani where id = $1 for update', [l.pianoId]);
      if (prima) {
        esito = await registraPagina(ctx, t, l.pianoId, salvata);
        const ids = p.annunci.filter((a) => !a.promosso).map((a) => a.id);
        // Pagina piena e nessun annuncio già visto: in mezzo può essercene stato qualcuno che non si è fatto in tempo a leggere.
        const piena = c.fonte === 'vinted' ? 90 : 95;
        const persi = prima.visti.length > 0 && ids.length >= piena && !ids.some((x) => prima.visti.includes(x));
        await t.q('update piani set ultimo_il = $2, in_corso_da = null, tentativi = 0, totale = $3, visti = $4, forse_persi = $5, filtri = $6 where id = $1', [l.pianoId, ora, p.totale, ids, persi, JSON.stringify(p.filtri)]);
        await aggiornaProssimo(ctx, t, l.pianoId);
      }
    }
    await t.q(`update letture set stato = 'riuscita', finita_il = $2, durata_ms = $3, quanti = $4, totale = $5, nuovi = $6, avvisi = $7, filtri = $8, note = $9, risultati = $10 where id = $1`,
      [l.letturaId, ora, durata, p.annunci.length, p.totale, esito.nuovi, esito.avvisi, JSON.stringify(p.filtri), p.note, l.tipo === 'richiesta' ? JSON.stringify(salvata) : null]);
    await t.q(`update fonti set ultima_lettura = $1, ultimo_successo = $1, errori_di_fila = 0, dati = dati - 'autenticazione' where id = $2`, [ora, c.fonte]);
  });
  scrivi('info', 'lettore', 'Pagina letta', { fonte: c.fonte, motivo: l.tipo, annunci: p.annunci.length, modo: p.modo ?? null, ms: durata });
}

async function dettaglioLetto(ctx: Contesto, c: Connettore, l: Extract<Lavoro, { tipo: 'dettaglio' }>, d: Dettaglio, durata: number): Promise<void> {
  const ora = ctx.ora();
  await ctx.db.tx(async (t) => {
    const esito = await registraDettaglio(ctx, t, l.annuncioId, d);
    await t.q(`update letture set stato = 'riuscita', finita_il = $2, durata_ms = $3, quanti = 1, nuovi = $4, avvisi = $5 where id = $1`, [l.letturaId, ora, durata, esito.nuovi, esito.avvisi]);
    await t.q(`update fonti set ultima_lettura = $1, ultimo_successo = $1, errori_di_fila = 0, dati = dati - 'dettagli_rotti' where id = $2`, [ora, c.fonte]);
  });
  scrivi('info', 'lettore', 'Annuncio letto', { fonte: c.fonte, disponibilita: d.disponibilita, descrizione: d.descrizione !== null, ms: durata });
}

async function fallita(ctx: Contesto, c: Connettore, l: Lavoro, e: ErroreFonte, durata: number, inProva = false): Promise<void> {
  const ora = ctx.ora();
  await ctx.db.q(`update letture set stato = 'fallita', finita_il = $2, durata_ms = $3, classe = $4, errore = $5 where id = $1`, [l.letturaId, ora, durata, e.classe, e.message]);
  if (l.tipo !== 'dettaglio' && l.pianoId) await ctx.db.q('update piani set in_corso_da = null where id = $1', [l.pianoId]);
  await ctx.db.q('update fonti set ultimo_errore = $2, ultimo_errore_il = $3 where id = $1', [c.fonte, e.message, ora]);
  // «Non ha risposto» non vuol dire venduto: si segna quando è successo, la disponibilità resta quella di prima.
  if (l.tipo === 'dettaglio' && e.classe === 'temporaneo') await ctx.db.q('update annunci set irraggiungibile_il = $2 where id = $1', [l.annuncioId, ora]);
  scrivi('avviso', 'lettore', e.message, { fonte: c.fonte, classe: e.classe, ...e.diagnosi });

  if (e.classe === 'autenticazione') {
    // Le chiavi non valgono: si aspetta che il gestore le cambi. Non è un blocco del sito e non conta tra gli stop.
    const gia = (await ctx.db.uno<{ dati: Record<string, unknown> }>('select dati from fonti where id = $1', [c.fonte]))?.dati.autenticazione;
    await ctx.db.q(`update fonti set stato = 'manuale', motivo = $2, fino_a = null, ultima_lettura = $3, dati = dati || jsonb_build_object('autenticazione', $2::text) where id = $1`, [c.fonte, e.message, ora]);
    await ctx.db.q(`update letture set stato = 'fallita', finita_il = $2, classe = 'ferma', errore = $3 where fonte = $1 and stato = 'in_coda'`, [c.fonte, ora, e.message]);
    if (!gia) await avvisaGestori(ctx, `${c.nome} è fermo. ${e.message} Dopo averle cambiate in Impostazioni › Marketplace riparte da solo.`);
    return;
  }
  if (e.classe === 'limite') {
    await ctx.db.q(`update fonti set stato = 'pausa', motivo = $2, fino_a = $3, ultima_lettura = $4 where id = $1`, [c.fonte, e.message, domattina(ora, 0), ora]);
    if (l.tipo === 'dettaglio') await ctx.db.q('update attese_descrizione set tentata_il = null where annuncio_id = $1', [l.annuncioId]);
    return;
  }
  if (e.classe === 'blocco' || (e.classe === 'contratto' && l.tipo !== 'dettaglio') || (inProva && e.classe !== 'richiesta')) {
    // In prova anche un errore di rete riapre: una lettura sola, poi di nuovo ad aspettare.
    const r = await apriCircuito(ctx, c.fonte, e.message, e.classe === 'temporaneo' ? 'errori' : 'rifiuto', attesaChiesta(e.diagnosi.attesa, ora));
    await annota(ctx, c.fonte, `${e.message} ${JSON.stringify(e.diagnosi)}`);
    await fermata(ctx, c, e.message, r);
    return;
  }
  await ctx.db.q('update fonti set ultima_lettura = $1 where id = $2', [ora, c.fonte]);
  if (l.tipo === 'dettaglio') {
    // Una pagina di annuncio illeggibile non ferma le ricerche: dopo alcune di fila si smette fino a domani e lo si dice al gestore.
    if (e.classe === 'contratto' || e.classe === 'richiesta') {
      const f = await ctx.db.uno<{ n: number }>(`update fonti set dati = jsonb_set(dati, '{dettagli_rotti}', to_jsonb(coalesce((dati->>'dettagli_rotti')::int, 0) + 1)) where id = $1 returning (dati->>'dettagli_rotti')::int as n`, [c.fonte]);
      if (f!.n >= DETTAGLI_ROTTI || e.classe === 'richiesta') {
        await ctx.db.q(`update fonti set dati = (dati - 'dettagli_rotti') || jsonb_build_object('dettagli_fermi_fino', $2::text, 'dettagli_motivo', $3::text) where id = $1`, [c.fonte, domattina(ora).toISOString(), e.message]);
        await annota(ctx, `${c.fonte}/dettagli`, `${e.message} ${JSON.stringify(e.diagnosi)}`);
        await avvisaGestori(ctx, `${NOME_FONTE[c.fonte]}: smetto di leggere le pagine dei singoli annunci fino a domani. ${e.message} Le ricerche continuano.`);
      }
    }
    return;
  }
  if (e.classe === 'richiesta') {
    if (l.pianoId) {
      await ctx.db.q('update ricerche set problema = $2 where id in (select ricerca_id from ricerche_piani where piano_id = $1)', [l.pianoId, e.message]);
      await ctx.db.q('update piani set prossimo_il = null where id = $1', [l.pianoId]);
    }
    return;
  }
  // Temporaneo: si riprova dopo 1, 5 e 25 minuti, poi alla fascia successiva. Troppi di fila, su qualsiasi ricerca, aprono il circuito.
  const f = await ctx.db.uno<{ errori_di_fila: number }>('update fonti set errori_di_fila = errori_di_fila + 1 where id = $1 returning errori_di_fila', [c.fonte]);
  if (f!.errori_di_fila >= ERRORI_PRIMA_DELLA_PAUSA) await fermata(ctx, c, e.message, await apriCircuito(ctx, c.fonte, e.message, 'errori', attesaChiesta(e.diagnosi.attesa, ora)));
  if (l.tipo === 'giro') {
    const p = await ctx.db.uno<{ tentativi: number }>('update piani set tentativi = tentativi + 1 where id = $1 returning tentativi', [l.pianoId]);
    if (p && p.tentativi <= TENTATIVI_LETTURA) await ctx.db.q('update piani set prossimo_il = $2 where id = $1', [l.pianoId, new Date(ora.getTime() + minutiTentativo(p.tentativi) * 60_000)]);
    else if (p) await ctx.db.tx((t) => aggiornaProssimoSaltando(ctx, t, l.pianoId));
  }
}

/** Dopo tre tentativi si aspetta la prossima fascia, anche per le ricerche appena create. */
async function aggiornaProssimoSaltando(ctx: Contesto, t: Parameters<typeof aggiornaProssimo>[1], pianoId: string): Promise<void> {
  const quando = await aggiornaProssimo(ctx, t, pianoId);
  if (quando && quando <= ctx.ora()) await t.q('update piani set prossimo_il = $2 where id = $1', [pianoId, new Date(ctx.ora().getTime() + 60 * 60_000)]);
}

async function salvaCategorie(ctx: Contesto, c: Categoria[]): Promise<void> {
  await ctx.db.tx(async (t) => {
    await t.q(`insert into categorie (fonte, id, titolo, percorso, livello, ordine) select 'vinted', x.id, x.titolo, x.percorso, x.livello, x.ordine
      from jsonb_to_recordset($1::jsonb) as x(id int, titolo text, percorso text, livello int, ordine int)
      on conflict (fonte, id) do update set titolo = excluded.titolo, percorso = excluded.percorso, livello = excluded.livello, ordine = excluded.ordine`, [JSON.stringify(c)]);
    await t.q(`update fonti set dati = dati || jsonb_build_object('categorie_il', $1::text) where id = 'vinted'`, [ctx.ora().toISOString()]);
  });
}
