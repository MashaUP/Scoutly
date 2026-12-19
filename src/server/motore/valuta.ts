// Dalla pagina letta agli avvisi: salva gli annunci, li confronta con ogni ricerca iscritta, mette in coda chi avvisare.
// Tutto nella stessa transazione: un annuncio giusto ha sempre il suo avviso in coda, e se il processo si ferma a metà non resta niente.

import { giudicaPer } from '../../condiviso/confronto.ts';
import { fineSilenzio, inSilenzio } from '../../condiviso/orari.ts';
import { aggiornaSpec, notificaPer } from '../../condiviso/spec.ts';
import type { AnnuncioLetto, Fonte, Giudizio, Spec, TipoCanale, Urgenza } from '../../condiviso/tipi.ts';
import { eUrgente } from '../../condiviso/urgenza.ts';
import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import { connettore, type Dettaglio } from '../fonti/connettori.ts';
import type { FiltroLetto } from '../fonti/vinted.ts';

export type PaginaSalvata = { annunci: AnnuncioLetto[]; totale: number | null; filtri: FiltroLetto[]; note: string[] };
export type Riepilogo = { nuovi: number; avvisi: number };

/** Chi riceve: la ricerca, la persona e le sue regole sugli avvisi. */
export type Iscritta = {
  ricerca_id: string; utente_id: string; fuso: string; silenzio_da: number | null; silenzio_a: number | null;
  /** Avvisi accesi per questa ricerca e per questo marketplace. */
  avvisa: boolean;
  /** Pausa degli avvisi decisa dalla persona: fino a quando. */
  ferme_fino: Date | null;
  avvisa_ribassi: boolean;
  /** Il marketplace degli annunci e l'urgenza della ricerca (dalla 0.6.0). */
  fonte: Fonte;
  urgenza: Urgenza;
};
type RigaIscritta = Omit<Iscritta, 'avvisa' | 'fonte' | 'urgenza'> & { spec: unknown; avviata_il: Date | null; notifiche: boolean };
/** Titolo e descrizione per le parole urgenti; se mancano si leggono dagli annunci salvati. */
export type Testo = { titolo: string; descrizione?: string | null };
type DaAvvisare = { annuncio: string; tipo: 'nuovo' | 'ribasso'; urgente: boolean };
type RigaAnnuncio = { id: string; id_esterno: string; prezzo: number | null; nuovo: boolean; prima: number | null };

/** eBay non entra nello storico dei prezzi: la sua licenza vieta di ricavarne andamenti. */
const conStorico = (fonte: Fonte): boolean => fonte !== 'ebay';

/** Inserisce o aggiorna gli annunci e dice quali sono nuovi e quale prezzo avevano. */
export async function salvaAnnunci(t: Db, fonte: Fonte, annunci: AnnuncioLetto[], ora: Date): Promise<Map<string, RigaAnnuncio>> {
  if (!annunci.length) return new Map();
  const unici = [...new Map(annunci.map((a) => [a.id, a])).values()];
  const vecchi = new Map((await t.q<{ id_esterno: string; prezzo: number | null }>('select id_esterno, prezzo from annunci where fonte = $1 and id_esterno = any($2::text[])', [fonte, unici.map((a) => a.id)])).map((r) => [r.id_esterno, r.prezzo]));
  const righe = await t.q<{ id: string; id_esterno: string; prezzo: number | null }>(`insert into annunci (fonte, id_esterno, url, titolo, marca, taglia, condizione, prezzo, prezzo_totale, valuta, foto, visto_il, ricontrollato_il, pubblicato_il, luogo, vendita)
    select $1, x.id, x.url, x.titolo, x.marca, x.taglia, x.condizione, x.prezzo, x."prezzoTotale", x.valuta, x.foto, $3, $3, x."pubblicatoIl", x.luogo, x.vendita
    from jsonb_to_recordset($2::jsonb) as x(id text, url text, titolo text, marca text, taglia text, condizione text, prezzo int, "prezzoTotale" int, valuta text, foto text, "pubblicatoIl" timestamptz, luogo text, vendita text)
    on conflict (fonte, id_esterno) do update set url = excluded.url, titolo = excluded.titolo, marca = excluded.marca, taglia = excluded.taglia, condizione = excluded.condizione,
      prezzo_prima = case when annunci.prezzo is distinct from excluded.prezzo and annunci.prezzo is not null then annunci.prezzo else annunci.prezzo_prima end,
      prezzo = excluded.prezzo, prezzo_totale = excluded.prezzo_totale, foto = excluded.foto, ricontrollato_il = excluded.ricontrollato_il, svuotato = false,
      pubblicato_il = coalesce(excluded.pubblicato_il, annunci.pubblicato_il), luogo = coalesce(excluded.luogo, annunci.luogo), vendita = coalesce(excluded.vendita, annunci.vendita),
      -- Un annuncio che torna nei risultati è di nuovo disponibile, se la sua ultima verifica diceva il contrario.
      disponibilita = case when annunci.disponibilita in ('chiuso', 'rimosso') then null else annunci.disponibilita end
    returning id, id_esterno, prezzo`, [fonte, JSON.stringify(unici.map((a) => ({ ...a, pubblicatoIl: a.pubblicatoIl ?? null, luogo: a.luogo ?? null, vendita: a.vendita ?? null }))), ora]);
  const fuori = new Map(righe.map((r) => [r.id_esterno, { ...r, nuovo: !vecchi.has(r.id_esterno), prima: vecchi.get(r.id_esterno) ?? null }]));
  if (conStorico(fonte)) {
    const cambiati = [...fuori.values()].filter((r) => r.prezzo !== null && (r.nuovo || r.prima !== r.prezzo));
    if (cambiati.length) await t.q(`insert into prezzi_annunci (annuncio_id, quando, prezzo) select x.id, $2, x.prezzo from jsonb_to_recordset($1::jsonb) as x(id uuid, prezzo int) on conflict do nothing`, [JSON.stringify(cambiati.map((r) => ({ id: r.id, prezzo: r.prezzo }))), ora]);
  }
  return fuori;
}

const iscritta = (r: RigaIscritta, spec: Spec, fonte: Fonte): Iscritta => ({
  ricerca_id: r.ricerca_id, utente_id: r.utente_id, fuso: r.fuso, silenzio_da: r.silenzio_da, silenzio_a: r.silenzio_a,
  avvisa: r.notifiche && notificaPer(spec, fonte), ferme_fino: r.ferme_fino, avvisa_ribassi: r.avvisa_ribassi, fonte, urgenza: spec.urgenza,
});

const ISCRITTE = `select r.id as ricerca_id, r.utente_id, r.spec, r.notifiche, u.fuso, u.silenzio_da, u.silenzio_a, u.notifiche_ferme_fino as ferme_fino, u.avvisa_ribassi`;

/** Le descrizioni già lette degli annunci della pagina: chi le aspettava le ha, e non si rileggono. */
async function descrizioniNote(t: Db, fonte: Fonte, annunci: AnnuncioLetto[]): Promise<Map<string, string | null>> {
  if (!annunci.length) return new Map();
  const r = await t.q<{ id_esterno: string; descrizione: string | null }>('select id_esterno, descrizione from annunci where fonte = $1 and id_esterno = any($2::text[]) and descrizione_letta_il is not null', [fonte, annunci.map((a) => a.id)]);
  return new Map(r.map((x) => [x.id_esterno, x.descrizione ?? '']));
}

/**
 * Confronta una pagina con le ricerche iscritte al piano.
 * `soloRicerca` e `iniziale` servono quando si attiva una ricerca dall'anteprima: si registra tutto, non si avvisa nessuno.
 */
export async function registraPagina(ctx: Contesto, t: Db, pianoId: string, pagina: PaginaSalvata, opzioni: { soloRicerca?: string; iniziale?: boolean } = {}): Promise<Riepilogo> {
  const ora = ctx.ora();
  const piano = (await t.uno<{ fonte: Fonte }>('select fonte from piani where id = $1', [pianoId]))!;
  const righe = await t.q<RigaIscritta>(`${ISCRITTE}, rp.avviata_il
    from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id join utenti u on u.id = r.utente_id
    where rp.piano_id = $1 and ($2::uuid is null or r.id = $2) and (r.stato = 'attiva' or $2 is not null) and not ($3 = any(u.fonti_spente)) for update of rp`, [pianoId, opzioni.soloRicerca ?? null, piano.fonte]);
  const lette = await descrizioniNote(t, piano.fonte, pagina.annunci);
  const conDescrizione = (a: AnnuncioLetto): AnnuncioLetto => (lette.has(a.id) ? { ...a, descrizione: lette.get(a.id) } : a);
  const leggibile = connettore(piano.fonte) !== null;

  const giudizi = righe.map((r) => {
    const spec = aggiornaSpec(r.spec);
    const tutti = pagina.annunci.map((a) => ({ a, g: giudicaPer(spec, piano.fonte, conDescrizione(a)) }));
    return { r, i: iscritta(r, spec, piano.fonte), g: tutti.filter((x) => x.g.corrispondenza !== 'estranea'), attese: leggibile ? tutti.filter((x) => x.g.serveDescrizione).map((x) => x.a) : [] };
  });
  const utili = new Map(giudizi.flatMap(({ g, attese }) => [...g.map((x) => x.a), ...attese].map((a) => [a.id, a] as const)));
  const salvati = await salvaAnnunci(t, piano.fonte, [...utili.values()], ora);
  const somma: Riepilogo = { nuovi: 0, avvisi: 0 };
  for (const { r, i, g, attese } of giudizi) {
    const iniziale = opzioni.iniziale === true || !r.avviata_il;
    const e = await registraGiudizi(ctx, t, i, g.map((x) => ({ riga: salvati.get(x.a.id)!, g: x.g, testo: conDescrizione(x.a) })), iniziale);
    somma.nuovi += e.nuovi;
    somma.avvisi += e.avvisi;
    // Questi si decidono dopo aver letto la descrizione. Se la ricerca li conosce già, non servono.
    for (const a of attese) {
      await t.q(`insert into attese_descrizione (annuncio_id, ricerca_id, iniziale, chiesta_il) select $1, $2, $3, $4
        where not exists (select 1 from riscontri where ricerca_id = $2 and annuncio_id = $1) on conflict do nothing`, [salvati.get(a.id)!.id, i.ricerca_id, iniziale, ora]);
    }
    if (iniziale) await t.q('update ricerche_piani set avviata_il = $3 where ricerca_id = $1 and piano_id = $2', [i.ricerca_id, pianoId, ora]);
  }
  return somma;
}

/** Scrive gli esiti di una ricerca e mette in coda gli avvisi per quelli nuovi. */
export async function registraGiudizi(ctx: Contesto, t: Db, i: Iscritta, trovati: { riga: RigaAnnuncio; g: Giudizio; testo?: Testo }[], iniziale: boolean): Promise<Riepilogo> {
  const ora = ctx.ora();
  if (!trovati.length) return { nuovi: 0, avvisi: 0 };
  const urgente = await giudiceUrgenza(t, i, trovati, ora);
  type Prima = { annuncio_id: string; esito: string; non_centra_il: Date | null; salvato_il: Date | null; ignorato_il: Date | null; acquistato_il: Date | null };
  const gia = new Map((await t.q<Prima>('select annuncio_id, esito, non_centra_il, salvato_il, ignorato_il, acquistato_il from riscontri where ricerca_id = $1 and annuncio_id = any($2::uuid[])', [i.ricerca_id, trovati.map((x) => x.riga.id)])).map((r) => [r.annuncio_id, r]));
  let nuovi = 0;
  const avvisare: DaAvvisare[] = [];
  for (const { riga, g } of trovati) {
    const prima = gia.get(riga.id);
    const campi = [g.esito, g.corrispondenza, g.punti, JSON.stringify(g.motivi), g.etichette];
    // Urgente solo un annuncio che avvisa: uno scartato o da controllare non insiste.
    const urg = g.esito === 'avviso' && await urgente(riga);
    if (!prima) {
      await t.q(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, etichette, iniziale, trovato_il, visto_il, urgente)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) on conflict (ricerca_id, annuncio_id) do nothing`, [i.utente_id, i.ricerca_id, riga.id, ...campi, iniziale, ora, iniziale ? ora : null, urg && !iniziale]);
      if (!iniziale && g.esito !== 'scartato') nuovi++;
      if (!iniziale && g.esito === 'avviso') avvisare.push({ annuncio: riga.id, tipo: 'nuovo', urgente: urg });
    } else if (riga.prima !== null && riga.prezzo !== null && riga.prima !== riga.prezzo) {
      // Il prezzo è cambiato: un annuncio prima troppo caro può essere diventato giusto.
      const fermo = prima.non_centra_il !== null || prima.ignorato_il !== null || prima.acquistato_il !== null;
      const ribasso = riga.prezzo < riga.prima && g.esito === 'avviso' && prima.esito !== 'avviso' && !fermo && !iniziale;
      // Un preferito che scende di prezzo si segnala sempre, se la persona lo vuole.
      const preferito = !ribasso && riga.prezzo < riga.prima && prima.salvato_il !== null && !fermo && !iniziale && i.avvisa_ribassi;
      await t.q(`update riscontri set esito = $3, corrispondenza = $4, punti = $5, motivi = $6, etichette = $7,
        ribasso = case when $8 or $10 then true else ribasso end, trovato_il = case when $8 then $9 else trovato_il end, visto_il = case when $8 or $10 then null else visto_il end, iniziale = case when $8 then false else iniziale end,
        urgente = case when ($8 or $10) and $11 then true else urgente end
        where ricerca_id = $1 and annuncio_id = $2`, [i.ricerca_id, riga.id, ...campi, ribasso, ora, preferito, urg]);
      if (ribasso) { nuovi++; avvisare.push({ annuncio: riga.id, tipo: 'ribasso', urgente: urg }); }
      if (preferito) avvisare.push({ annuncio: riga.id, tipo: 'ribasso', urgente: urg });
    }
  }
  return { nuovi, avvisi: avvisare.length ? await accodaAvvisi(ctx, t, i, avvisare) : 0 };
}

/**
 * Un avviso per annuncio e canale. Se lo stesso annuncio va bene per due ricerche della stessa persona, l'avviso è uno e le elenca.
 * Con gli avvisi spenti (ricerca, marketplace) o in pausa, gli annunci restano in Scoutly ma non parte niente.
 */
async function accodaAvvisi(ctx: Contesto, t: Db, i: Iscritta, tutti: DaAvvisare[]): Promise<number> {
  const ora = ctx.ora();
  if (!i.avvisa) return 0;
  // La pausa la decide la persona; gli urgenti passano lo stesso, come le ore di silenzio.
  const annunci = i.ferme_fino && i.ferme_fino > ora ? tutti.filter((a) => a.urgente) : tutti;
  if (!annunci.length) return 0;
  const scelti = await t.q<{ id: string; tipo: TipoCanale }>(`select c.id, c.tipo from canali c where c.utente_id = $1 and c.stato = 'attivo'
    and (c.id in (select canale_id from ricerche_canali where ricerca_id = $2) or (c.di_serie and not exists (select 1 from ricerche_canali where ricerca_id = $2)))`, [i.utente_id, i.ricerca_id]);
  const zitti = inSilenzio(i.silenzio_da, i.silenzio_a, i.fuso, ora);
  for (const c of scelti) {
    // L'email non suona: le ore di silenzio valgono per telefono e browser. Gli urgenti suonano anche di notte.
    const dopoSilenzio = zitti && c.tipo !== 'email' ? fineSilenzio(i.silenzio_a!, i.fuso, ora) : ora;
    for (const a of annunci) {
      const quando = a.urgente ? ora : dopoSilenzio;
      // Si ripetono su Telegram e nel browser; l'email parte una volta sola, subito.
      const volte = a.urgente && c.tipo !== 'email' ? i.urgenza.volte : 1;
      // Un nuovo ribasso dello stesso annuncio rimette in fila l'avviso già partito; un annuncio nuovo, mai.
      // Se lo stesso annuncio aspetta già (per un'altra ricerca, o la fine del silenzio), un'urgenza lo anticipa e non si perde.
      await t.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo, prossimo_il, creato_il, urgente, volte, ogni_min) values ($1, $2, $3, array[$4]::uuid[], $5, $6, $7, $8, $9, $10)
        on conflict (canale_id, annuncio_id, tipo) do update set
          ricerche = case when avvisi.stato = 'in_attesa' then (select array_agg(distinct x) from unnest(avvisi.ricerche || excluded.ricerche) x) else excluded.ricerche end,
          prossimo_il = case when avvisi.stato <> 'in_attesa' then excluded.prossimo_il when excluded.urgente then least(avvisi.prossimo_il, excluded.prossimo_il) else avvisi.prossimo_il end,
          creato_il = case when avvisi.stato = 'in_attesa' then avvisi.creato_il else excluded.creato_il end,
          tentativi = case when avvisi.stato = 'in_attesa' then avvisi.tentativi else 0 end,
          errore = case when avvisi.stato = 'in_attesa' then avvisi.errore else null end,
          urgente = case when avvisi.stato = 'in_attesa' then avvisi.urgente or excluded.urgente else excluded.urgente end,
          volte = case when avvisi.stato = 'in_attesa' then greatest(avvisi.volte, excluded.volte) else excluded.volte end,
          ogni_min = case when excluded.urgente then excluded.ogni_min else avvisi.ogni_min end,
          volta = case when avvisi.stato = 'in_attesa' then avvisi.volta else 1 end,
          stato = 'in_attesa'
        where avvisi.stato = 'in_attesa' or (excluded.tipo = 'ribasso' and avvisi.stato in ('inviato', 'fallito', 'annullato'))`,
      [i.utente_id, c.id, a.annuncio, i.ricerca_id, a.tipo, quando, ora, a.urgente, volte, a.urgente ? i.urgenza.ogniMin : 0]);
    }
  }
  return annunci.length;
}

/**
 * Per una ricerca, la funzione che dice se un annuncio è urgente. Prepara una volta sola quello che serve:
 * il «prezzo basso» (come nella pagina degli annunci: almeno 8 annunci in 60 giorni, il 75% della mediana) e i testi.
 */
async function giudiceUrgenza(t: Db, i: Iscritta, trovati: { riga: RigaAnnuncio; testo?: Testo }[], ora: Date): Promise<(riga: RigaAnnuncio) => Promise<boolean>> {
  const u = i.urgenza;
  if (!u.attiva) return async () => false;
  if (u.sempre) return async () => true;
  let soglia: number | null = null;
  if (u.prezzoBasso && i.fonte !== 'ebay') {
    const m = await t.uno<{ mediana: number | null; n: number }>(`select percentile_cont(0.5) within group (order by a.prezzo) as mediana, count(*)::int as n from riscontri r join annunci a on a.id = r.annuncio_id
      where r.ricerca_id = $1 and a.fonte <> 'ebay' and r.esito in ('avviso', 'controllare') and r.non_centra_il is null and a.prezzo is not null and r.trovato_il > $2`, [i.ricerca_id, new Date(ora.getTime() - 60 * 86_400_000)]);
    soglia = m && m.n >= 8 && m.mediana !== null ? 0.75 * m.mediana : null;
  }
  const testi = new Map(trovati.filter((x) => x.testo).map((x) => [x.riga.id, x.testo!] as const));
  const mancano = trovati.filter((x) => !x.testo).map((x) => x.riga.id);
  if (u.parole.length && mancano.length) {
    for (const r of await t.q<{ id: string; titolo: string; descrizione: string | null }>('select id, titolo, descrizione from annunci where id = any($1::uuid[])', [mancano])) testi.set(r.id, r);
  }
  return async (riga) => {
    const testo = testi.get(riga.id);
    return eUrgente(u, { fonte: i.fonte, titolo: testo?.titolo ?? '', descrizione: testo?.descrizione ?? null, prezzo: riga.prezzo }, soglia !== null && riga.prezzo !== null && riga.prezzo <= soglia);
  };
}

/**
 * La pagina di un singolo annuncio è stata letta: si aggiornano disponibilità, descrizione e prezzo,
 * e le ricerche che aspettavano la descrizione decidono adesso.
 */
export async function registraDettaglio(ctx: Contesto, t: Db, annuncioId: string, d: Dettaglio): Promise<Riepilogo> {
  const ora = ctx.ora();
  const vecchio = await t.uno<{ fonte: Fonte; prezzo: number | null }>('select fonte, prezzo from annunci where id = $1 for update', [annuncioId]);
  if (!vecchio) return { nuovi: 0, avvisi: 0 };
  const vivo = d.disponibilita !== 'chiuso' && d.disponibilita !== 'rimosso';
  const prezzo = vivo && d.prezzo !== null ? d.prezzo : null;
  const a = (await t.uno<{ id: string; id_esterno: string; fonte: Fonte; titolo: string; prezzo: number | null; prezzo_totale: number | null; condizione: string | null; valuta: string; vendita: 'asta' | 'subito' | null; descrizione: string | null }>(`update annunci set
      descrizione = case when $2::text is not null then $2 else descrizione end, descrizione_letta_il = $3,
      disponibilita = coalesce($4, disponibilita), disponibilita_il = case when $4::text is null then disponibilita_il else $3 end,
      prezzo_prima = case when $5::int is not null and prezzo is distinct from $5 and prezzo is not null then prezzo else prezzo_prima end,
      prezzo = coalesce($5, prezzo), ricontrollato_il = case when $6 then $3 else ricontrollato_il end
    where id = $1 returning id, id_esterno, fonte, titolo, prezzo, prezzo_totale, condizione, valuta, vendita, descrizione`, [annuncioId, d.descrizione, ora, d.disponibilita, prezzo, vivo]))!;
  if (prezzo !== null && prezzo !== vecchio.prezzo && conStorico(a.fonte)) await t.q('insert into prezzi_annunci (annuncio_id, quando, prezzo) values ($1, $2, $3) on conflict do nothing', [annuncioId, ora, prezzo]);

  const attese = await t.q<{ ricerca_id: string; iniziale: boolean }>('delete from attese_descrizione where annuncio_id = $1 returning ricerca_id, iniziale', [annuncioId]);
  const somma: Riepilogo = { nuovi: 0, avvisi: 0 };
  if (!attese.length || !vivo) return somma;
  const righe = await t.q<RigaIscritta>(`${ISCRITTE}, null::timestamptz as avviata_il from ricerche r join utenti u on u.id = r.utente_id
    where r.id = any($1::uuid[]) and r.stato = 'attiva' and not ($2 = any(u.fonti_spente))`, [attese.map((x) => x.ricerca_id), a.fonte]);
  for (const r of righe) {
    const spec = aggiornaSpec(r.spec);
    // Una descrizione illeggibile vale come vuota: la ricerca decide con quello che ha.
    const g = giudicaPer(spec, a.fonte, { titolo: a.titolo, prezzo: a.prezzo, prezzoTotale: a.prezzo_totale, condizione: a.condizione, valuta: a.valuta, vendita: a.vendita, descrizione: a.descrizione ?? '' });
    if (g.corrispondenza === 'estranea') continue;
    const iniziale = attese.find((x) => x.ricerca_id === r.ricerca_id)!.iniziale;
    const e = await registraGiudizi(ctx, t, iscritta(r, spec, a.fonte), [{ riga: { id: a.id, id_esterno: a.id_esterno, prezzo: a.prezzo, nuovo: true, prima: null }, g, testo: { titolo: a.titolo, descrizione: a.descrizione } }], iniziale);
    somma.nuovi += e.nuovi;
    somma.avvisi += e.avvisi;
  }
  return somma;
}

/** Giudica da capo gli annunci già trovati, dopo un cambio di regole. Non avvisa mai. */
export async function rigiudica(t: Db, ricercaId: string, s: Spec): Promise<number> {
  const righe = await t.q<{ id: string; fonte: Fonte; titolo: string; prezzo: number | null; prezzo_totale: number | null; condizione: string | null; valuta: string; vendita: 'asta' | 'subito' | null; descrizione: string | null; letta: Date | null; salvato_il: Date | null; non_centra_il: Date | null; svuotato: boolean; esito: string }>(`select r.id, r.salvato_il, r.non_centra_il, r.esito, a.fonte, a.titolo, a.prezzo, a.prezzo_totale, a.condizione, a.valuta, a.vendita, a.descrizione, a.descrizione_letta_il as letta, a.svuotato
    from riscontri r join annunci a on a.id = r.annuncio_id where r.ricerca_id = $1`, [ricercaId]);
  let cambiati = 0;
  for (const r of righe) {
    if (r.svuotato) continue;
    const g = giudicaPer(s, r.fonte, { titolo: r.titolo, prezzo: r.prezzo, prezzoTotale: r.prezzo_totale, condizione: r.condizione, valuta: r.valuta, vendita: r.vendita, descrizione: r.letta ? r.descrizione ?? '' : null });
    if (g.esito !== r.esito) cambiati++;
    if (g.corrispondenza === 'estranea') {
      if (r.salvato_il) await t.q(`update riscontri set esito = 'scartato', corrispondenza = 'esclusa', punti = 0, motivi = $2, etichette = '{}' where id = $1`, [r.id, JSON.stringify(g.motivi)]);
      else await t.q('delete from riscontri where id = $1', [r.id]);
    } else await t.q('update riscontri set esito = $2, corrispondenza = $3, punti = $4, motivi = $5, etichette = $6 where id = $1', [r.id, g.esito, g.corrispondenza, g.punti, JSON.stringify(g.motivi), g.etichette]);
  }
  return cambiati;
}
