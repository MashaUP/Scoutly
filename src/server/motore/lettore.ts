// Il giro: una pagina di Vinted alla volta, con calma. Prima le anteprime di chi sta aspettando, poi le ricerche in orario.

import { annota, type Contesto } from '../contesto.ts';
import { ErroreFonte } from '../fonti/errori.ts';
import { robotsPermette } from '../fonti/robots.ts';
import { controllaBlocco, leggiRicerca, scarica, type Categoria, type Lettore, type PaginaVinted } from '../fonti/vinted.ts';
import { scrivi } from '../registro.ts';
import { avvisaGestori } from '../avvisi/gestori.ts';
import { contaPagina, domattina, fermaFonte, pagineOggi, statoFonte } from './fonti.ts';
import { aggiornaProssimo } from './ricerche.ts';
import { registraPagina, type PaginaSalvata } from './valuta.ts';

export const AGENTE = 'Scoutly';
const TENTATIVI_MIN = [1, 5, 30];
const ERRORI_PRIMA_DELLA_PAUSA = 5;
const INTERROTTA_DOPO_MS = 5 * 60_000;

export const lettoreDi = (ctx: Contesto): Lettore => ({
  // Si presenta per quello che è: nessun nome di browser.
  agente: `${AGENTE}/${ctx.versione} (${ctx.cfg.modo === 'server' ? `+${ctx.cfg.url}` : 'uso personale'})`,
  attesaMs: ctx.cfg.vinted.attesaMs, base: ctx.cfg.vinted.base,
});

type Lavoro = { tipo: 'richiesta'; letturaId: string; pianoId: string | null; indirizzo: string } | { tipo: 'giro'; letturaId: string; pianoId: string; indirizzo: string };

/** Chi si è fermato a metà (un riavvio, un blackout) torna in coda. Le letture salvano tutto insieme, quindi non restano doppioni. */
export async function recuperaInterrotte(ctx: Contesto, tutte = false): Promise<void> {
  const limite = tutte ? ctx.ora() : new Date(ctx.ora().getTime() - INTERROTTA_DOPO_MS);
  await ctx.db.q('update piani set in_corso_da = null where in_corso_da <= $1', [limite]);
  await ctx.db.q(`update letture set stato = case when motivo = 'giro' then 'annullata' else 'in_coda' end, iniziata_il = null where stato = 'in_corso' and iniziata_il <= $1`, [limite]);
}

/** Secondi da aspettare prima della prossima pagina. */
export async function attesa(ctx: Contesto): Promise<number> {
  const f = await statoFonte(ctx, 'vinted');
  if (!f.ultima_lettura) return 0;
  return Math.max(0, Math.ceil(ctx.cfg.vinted.intervalloSec - (ctx.ora().getTime() - f.ultima_lettura.getTime()) / 1000));
}

async function prendiLavoro(ctx: Contesto): Promise<Lavoro | null> {
  const ora = ctx.ora();
  return ctx.db.tx(async (t) => {
    const l = await t.uno<{ id: string; piano_id: string | null; indirizzo: string }>(`update letture set stato = 'in_corso', iniziata_il = $1 where id = (
      select id from letture where stato = 'in_coda' and fonte = 'vinted' order by creata_il limit 1 for update skip locked) returning id, piano_id, indirizzo`, [ora]);
    if (l) return { tipo: 'richiesta', letturaId: l.id, pianoId: l.piano_id, indirizzo: l.indirizzo };
    const p = await t.uno<{ id: string; indirizzo: string; chiave: string }>(`update piani set in_corso_da = $1 where id = (
      select p.id from piani p where p.fonte = 'vinted' and p.prossimo_il <= $1 and p.in_corso_da is null
      order by (select count(*) from ricerche_piani rp where rp.piano_id = p.id) desc, p.ultimo_il nulls first, p.prossimo_il limit 1 for update skip locked) returning id, indirizzo, chiave`, [ora]);
    if (!p) return null;
    const nuova = await t.uno<{ id: string }>(`insert into letture (fonte, piano_id, motivo, indirizzo, chiave, stato, creata_il, iniziata_il) values ('vinted', $1, 'giro', $2, $3, 'in_corso', $4, $4) returning id`, [p.id, p.indirizzo, p.chiave, ora]);
    return { tipo: 'giro', letturaId: nuova!.id, pianoId: p.id, indirizzo: p.indirizzo };
  });
}

/** robots.txt si rilegge una volta al giorno. Se un giorno dicesse di no, Scoutly si ferma. */
async function controllaRobots(ctx: Contesto, indirizzo: string, dati: Record<string, unknown>): Promise<void> {
  const u = new URL(indirizzo);
  const noti = (dati.robots ?? {}) as Record<string, { testo: string; quando: string }>;
  let mio = noti[u.host];
  if (!mio || ctx.ora().getTime() - Date.parse(mio.quando) > 86_400_000) {
    const r = await scarica(`https://${u.host}/robots.txt`, lettoreDi(ctx));
    if (r.stato === 403 || r.stato === 429 || r.stato >= 500) controllaBlocco(r.stato, r.intestazioni, r.testo);
    mio = { testo: r.stato === 200 ? r.testo.slice(0, 100_000) : '', quando: ctx.ora().toISOString() };
    await ctx.db.q(`update fonti set dati = jsonb_set(dati, '{robots}', coalesce(dati->'robots', '{}'::jsonb) || $1::jsonb) where id = 'vinted'`, [JSON.stringify({ [u.host]: mio })]);
  }
  if (!robotsPermette(mio.testo, AGENTE, u.pathname + u.search)) throw new ErroreFonte('blocco', 'Il file robots.txt di Vinted non permette più di leggere i risultati.');
}

/** Legge al massimo una pagina. `true` se ha fatto qualcosa. */
export async function passo(ctx: Contesto): Promise<boolean> {
  const ora = ctx.ora();
  const fonte = await statoFonte(ctx, 'vinted');
  if (fonte.stato !== 'attiva') {
    // Chi aspetta un'anteprima lo deve sapere subito.
    const ferme = await ctx.db.q(`update letture set stato = 'fallita', finita_il = $1, classe = 'ferma', errore = $2 where stato = 'in_coda' and fonte = 'vinted' returning id`,
      [ora, fonte.stato === 'pausa' ? 'Vinted è in pausa per qualche minuto dopo alcuni errori di rete.' : 'La lettura di Vinted è ferma in questo momento.']);
    return ferme.length > 0;
  }
  if ((await attesa(ctx)) > 0) return false;
  if ((await pagineOggi(ctx, 'vinted')) >= ctx.cfg.vinted.pagineGiorno) {
    await ctx.db.q(`update fonti set stato = 'pausa', motivo = 'Raggiunto il numero di pagine di oggi', fino_a = $1 where id = 'vinted'`, [domattina(ora, 0)]);
    return false;
  }
  const lavoro = await prendiLavoro(ctx);
  if (!lavoro) return false;

  const inizio = Date.now();
  try {
    await controllaRobots(ctx, lavoro.indirizzo, fonte.dati);
    await contaPagina(ctx, 'vinted');
    const conCategorie = !fonte.dati.categorie_il || ora.getTime() - Date.parse(String(fonte.dati.categorie_il)) > 7 * 86_400_000;
    const pagina = await leggiRicerca(lavoro.indirizzo, lettoreDi(ctx), conCategorie);
    await riuscita(ctx, lavoro, pagina, Date.now() - inizio);
    if (pagina.categorie) await salvaCategorie(ctx, pagina.categorie);
  } catch (e) {
    const errore = e instanceof ErroreFonte ? e : new ErroreFonte('temporaneo', 'Errore interno durante la lettura.');
    if (!(e instanceof ErroreFonte)) await annota(ctx, 'lettore', e);
    await fallita(ctx, lavoro, errore, Date.now() - inizio);
  }
  return true;
}

async function riuscita(ctx: Contesto, l: Lavoro, p: PaginaVinted, durata: number): Promise<void> {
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
        const persi = prima.visti.length > 0 && ids.length >= 90 && !ids.some((x) => prima.visti.includes(x));
        await t.q('update piani set ultimo_il = $2, in_corso_da = null, tentativi = 0, totale = $3, visti = $4, forse_persi = $5, filtri = $6 where id = $1', [l.pianoId, ora, p.totale, ids, persi, JSON.stringify(p.filtri)]);
        await aggiornaProssimo(ctx, t, l.pianoId);
      }
    }
    await t.q(`update letture set stato = 'riuscita', finita_il = $2, durata_ms = $3, quanti = $4, totale = $5, nuovi = $6, avvisi = $7, filtri = $8, note = $9, risultati = $10 where id = $1`,
      [l.letturaId, ora, durata, p.annunci.length, p.totale, esito.nuovi, esito.avvisi, JSON.stringify(p.filtri), p.note, l.tipo === 'richiesta' ? JSON.stringify(salvata) : null]);
    await t.q(`update fonti set ultima_lettura = $1, ultimo_successo = $1, errori_di_fila = 0 where id = 'vinted'`, [ora]);
  });
  scrivi('info', 'lettore', 'Pagina letta', { motivo: l.tipo, annunci: p.annunci.length, modo: p.modo, ms: durata });
}

async function fallita(ctx: Contesto, l: Lavoro, e: ErroreFonte, durata: number): Promise<void> {
  const ora = ctx.ora();
  await ctx.db.q(`update letture set stato = 'fallita', finita_il = $2, durata_ms = $3, classe = $4, errore = $5 where id = $1`, [l.letturaId, ora, durata, e.classe, e.message]);
  if (l.pianoId) await ctx.db.q('update piani set in_corso_da = null where id = $1', [l.pianoId]);
  scrivi('avviso', 'lettore', e.message, { classe: e.classe, ...e.diagnosi });

  if (e.classe === 'blocco' || e.classe === 'contratto') {
    const r = await fermaFonte(ctx, 'vinted', e.message);
    await annota(ctx, 'vinted', `${e.message} ${JSON.stringify(e.diagnosi)}`);
    await avvisaGestori(ctx, `Vinted è fermo. ${e.message} ${r.stato === 'manuale' ? 'È il terzo stop in sette giorni: riparte solo da Impostazioni › Marketplace.' : 'Riprovo domani mattina.'}`);
    return;
  }
  await ctx.db.q(`update fonti set ultima_lettura = $1 where id = 'vinted'`, [ora]);
  if (e.classe === 'richiesta') {
    if (l.pianoId) {
      await ctx.db.q('update ricerche set problema = $2 where id in (select ricerca_id from ricerche_piani where piano_id = $1)', [l.pianoId, e.message]);
      await ctx.db.q('update piani set prossimo_il = null where id = $1', [l.pianoId]);
    }
    return;
  }
  // Temporaneo: si riprova dopo 1, 5 e 30 minuti, poi alla fascia successiva.
  const f = await ctx.db.uno<{ errori_di_fila: number }>(`update fonti set errori_di_fila = errori_di_fila + 1 where id = 'vinted' returning errori_di_fila`);
  if (f!.errori_di_fila >= ERRORI_PRIMA_DELLA_PAUSA) {
    await ctx.db.q(`update fonti set stato = 'pausa', motivo = $1, fino_a = $2, errori_di_fila = 0 where id = 'vinted'`, [e.message, new Date(ora.getTime() + 30 * 60_000)]);
  }
  if (l.tipo === 'giro') {
    const p = await ctx.db.uno<{ tentativi: number }>('update piani set tentativi = tentativi + 1 where id = $1 returning tentativi', [l.pianoId]);
    if (p && p.tentativi <= TENTATIVI_MIN.length) {
      const minuti = TENTATIVI_MIN[p.tentativi - 1]! * (1 + Math.random() * 0.2);
      await ctx.db.q('update piani set prossimo_il = $2 where id = $1', [l.pianoId, new Date(ora.getTime() + minuti * 60_000)]);
    } else if (p) await ctx.db.tx((t) => aggiornaProssimoSaltando(ctx, t, l.pianoId));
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
