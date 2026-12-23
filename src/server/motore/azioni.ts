// Quello che una persona può fare con un annuncio trovato: salvarlo, annotarlo, dirgli a che punto è, archiviarlo, toglierlo, o dire «non c'entra» e insegnare una parola.
// Salvataggi, note e stati valgono per l'annuncio, in tutte le ricerche della persona in cui compare; «non c'entra» vale per una ricerca sola.

import { parolePerEscludere } from '../../condiviso/confronto.ts';
import { aggiornaSpec } from '../../condiviso/spec.ts';
import { famiglia } from '../../condiviso/lessico.ts';
import { contieneEspressione, elenco, parole } from '../../condiviso/testo.ts';
import type { Spec } from '../../condiviso/tipi.ts';
import type { Contesto } from '../contesto.ts';
import { annotaModifica, ErroreRichiesta } from './ricerche.ts';
import { rigiudica } from './valuta.ts';

type Trovato = { id: string; ricerca_id: string; annuncio_id: string; titolo: string; ricerca: string; spec: Spec; non_centra_il: Date | null; salvato_il: Date | null };

export async function trovato(ctx: Contesto, utenteId: string | null, id: string): Promise<Trovato> {
  const r = /^[0-9a-f-]{36}$/i.test(id) ? await ctx.db.uno<Trovato>(`select r.id, r.ricerca_id, r.annuncio_id, r.non_centra_il, r.salvato_il, a.titolo, s.titolo as ricerca, s.spec from riscontri_vivi r join annunci a on a.id = r.annuncio_id join ricerche s on s.id = r.ricerca_id
    where r.id = $1 and ($2::uuid is null or r.utente_id = $2)`, [id, utenteId]) : null;
  if (!r) throw new ErroreRichiesta('Questo annuncio non è più nell\'elenco.', 404);
  return r;
}

export async function salva(ctx: Contesto, utenteId: string, id: string, si: boolean): Promise<void> {
  const r = await trovato(ctx, utenteId, id);
  // Il prezzo di quel momento resta scritto: la watchlist dice quanto è sceso da allora.
  await ctx.db.q(`update riscontri r set salvato_il = case when $3::timestamptz is null then null else coalesce(r.salvato_il, $3) end, prezzo_salvato = case when $3::timestamptz is null then null else coalesce(r.prezzo_salvato, a.prezzo) end,
      non_centra_il = case when $3::timestamptz is null or r.id <> $4 then r.non_centra_il end, ignorato_il = case when $3::timestamptz is null then r.ignorato_il end
    from annunci a where a.id = r.annuncio_id and r.annuncio_id = $1 and r.utente_id = $2 and r.nascosto_il is null`, [r.annuncio_id, utenteId, si ? ctx.ora() : null, r.id]);
}

export type Proposta = { parola: string; evita: number; anche: string[] };

/** Segna «non c'entra» e propone le parole che avrebbero evitato questo avviso. */
export async function nonCentra(ctx: Contesto, utenteId: string | null, id: string): Promise<{ titolo: string; ricerca: string; proposte: Proposta[] }> {
  const r = await trovato(ctx, utenteId, id);
  await ctx.db.q('update riscontri set non_centra_il = coalesce(non_centra_il, $2), salvato_il = null, visto_il = coalesce(visto_il, $2) where id = $1', [r.id, ctx.ora()]);
  const altri = await ctx.db.q<{ titolo: string; no: boolean; si: boolean }>(`select a.titolo, r.non_centra_il is not null as no, (r.salvato_il is not null or (r.esito = 'avviso' and r.non_centra_il is null)) as si
    from riscontri r join annunci a on a.id = r.annuncio_id where r.ricerca_id = $1 and not a.svuotato order by r.trovato_il desc limit 300`, [r.ricerca_id]);
  const proposte = parolePerEscludere(aggiornaSpec(r.spec), r.titolo, altri.filter((x) => x.si).map((x) => x.titolo), altri.filter((x) => x.no).map((x) => x.titolo));
  return { titolo: r.titolo, ricerca: r.ricerca, proposte: proposte.map((p) => ({ ...p, anche: famiglia(p.parola) })) };
}

export async function annullaNonCentra(ctx: Contesto, utenteId: string | null, id: string): Promise<void> {
  const r = await trovato(ctx, utenteId, id);
  await ctx.db.q('update riscontri set non_centra_il = null where id = $1', [r.id]);
}

/** Aggiunge una parola esclusa alla ricerca e giudica da capo quello che c'è già. Dice quanti annunci ha tolto. */
export async function escludiParola(ctx: Contesto, utenteId: string | null, id: string, parola: string): Promise<{ tolti: number; parola: string }> {
  const r = await trovato(ctx, utenteId, id);
  const [pulita] = elenco(parola.slice(0, 60));
  if (!pulita) throw new ErroreRichiesta('Scegli una parola.');
  if (!contieneEspressione(parole(r.titolo), pulita)) throw new ErroreRichiesta(`«${pulita}» non è nel titolo di questo annuncio.`);
  return ctx.db.tx(async (t) => {
    const s = aggiornaSpec((await t.uno<{ spec: unknown }>('select spec from ricerche where id = $1 for update', [r.ricerca_id]))!.spec);
    const escluse = elenco([...s.escluse, pulita]);
    const nuova: Spec = { ...s, escluse };
    await t.q('update ricerche set spec = $2, modificata_il = $3 where id = $1', [r.ricerca_id, JSON.stringify(nuova), ctx.ora()]);
    await annotaModifica(t, r.ricerca_id, [`Parole escluse: aggiunte «${pulita}» (da «Non c'entra»)`], ctx.ora());
    await t.q('update riscontri set parola_esclusa = $2 where id = $1', [r.id, pulita]);
    const prima = (await t.uno<{ n: number }>(`select count(*)::int as n from riscontri where ricerca_id = $1 and esito <> 'scartato'`, [r.ricerca_id]))!.n;
    await rigiudica(t, r.ricerca_id, nuova);
    const dopo = (await t.uno<{ n: number }>(`select count(*)::int as n from riscontri where ricerca_id = $1 and esito <> 'scartato'`, [r.ricerca_id]))!.n;
    // Gli avvisi non ancora partiti per annunci ora esclusi non partono più.
    await t.q(`update avvisi v set stato = 'annullato' where v.stato = 'in_attesa' and v.ricerche = array[$1]::uuid[] and exists (select 1 from riscontri x where x.ricerca_id = $1 and x.annuncio_id = v.annuncio_id and x.esito = 'scartato')`, [r.ricerca_id]);
    return { tolti: prima - dopo, parola: pulita };
  });
}

/**
 * Ignora un annuncio: va bene per la ricerca ma non interessa. Sparisce dagli elenchi e non manda altri avvisi (nemmeno i ribassi);
 * a differenza di «Non c'entra» non insegna niente alla ricerca. Vale per tutte le ricerche della persona in cui compare.
 */
export async function ignora(ctx: Contesto, utenteId: string, id: string, si: boolean): Promise<void> {
  const r = await trovato(ctx, utenteId, id);
  await ctx.db.tx(async (t) => {
    await t.q('update riscontri set ignorato_il = $3, visto_il = coalesce(visto_il, $4) where annuncio_id = $1 and utente_id = $2', [r.annuncio_id, utenteId, si ? ctx.ora() : null, ctx.ora()]);
    if (si) await t.q(`update avvisi set stato = 'annullato' where annuncio_id = $1 and utente_id = $2 and stato = 'in_attesa'`, [r.annuncio_id, utenteId]);
  });
}

/** Segna «acquistato»: resta tra i preferiti come ricordo, senza altri avvisi né ricontrolli. */
export async function acquistato(ctx: Contesto, utenteId: string, id: string, si: boolean): Promise<void> {
  const r = await trovato(ctx, utenteId, id);
  await ctx.db.q('update riscontri set acquistato_il = $3, passo = case when $3::timestamptz is null then passo end, visto_il = coalesce(visto_il, $4) where annuncio_id = $1 and utente_id = $2', [r.annuncio_id, utenteId, si ? ctx.ora() : null, ctx.ora()]);
}

/** Le etichette di un annuncio, scritte dalla persona. Al massimo 8, di 30 caratteri. */
export async function etichetta(ctx: Contesto, utenteId: string, id: string, tag: unknown): Promise<string[]> {
  const r = await trovato(ctx, utenteId, id);
  const pulite = [...new Set((Array.isArray(tag) ? tag : []).filter((x): x is string => typeof x === 'string').map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 30)).filter(Boolean))].slice(0, 8);
  await ctx.db.q('update riscontri set tag = $3 where annuncio_id = $1 and utente_id = $2', [r.annuncio_id, utenteId, pulite]);
  return pulite;
}

/** Un appunto personale. Vuoto: si toglie. Lo legge solo chi l'ha scritto. */
export async function annotaAnnuncio(ctx: Contesto, utenteId: string, id: string, testo: unknown): Promise<string | null> {
  const r = await trovato(ctx, utenteId, id);
  const nota = typeof testo === 'string' ? testo.replace(/\r/g, '').trim().slice(0, 2000) || null : null;
  await ctx.db.q('update riscontri set nota = $3 where annuncio_id = $1 and utente_id = $2', [r.annuncio_id, utenteId, nota]);
  return nota;
}

/** A che punto si è con un annuncio. Gli stati si escludono a vicenda. */
export type Passo = 'nessuno' | 'da_valutare' | 'contattato' | 'acquistato' | 'scartato';
export const ePasso = (v: unknown): v is Passo => typeof v === 'string' && ['nessuno', 'da_valutare', 'contattato', 'acquistato', 'scartato'].includes(v);
export async function cambiaPasso(ctx: Contesto, utenteId: string, ids: string[], passo: Passo): Promise<number> {
  const ora = ctx.ora();
  return ctx.db.tx(async (t) => {
    const r = await t.q<{ annuncio_id: string }>(`update riscontri set passo = case when $3 in ('da_valutare', 'contattato') then $3 end, acquistato_il = case when $3 = 'acquistato' then coalesce(acquistato_il, $4) end,
        ignorato_il = case when $3 = 'scartato' then coalesce(ignorato_il, $4) end, visto_il = coalesce(visto_il, $4)
      where utente_id = $1 and annuncio_id in (select annuncio_id from riscontri_vivi where utente_id = $1 and id = any($2::uuid[])) returning annuncio_id`, [utenteId, ids, passo, ora]);
    const annunci = [...new Set(r.map((x) => x.annuncio_id))];
    if (passo === 'scartato' || passo === 'acquistato') await t.q(`update avvisi set stato = 'annullato' where utente_id = $1 and annuncio_id = any($2::uuid[]) and stato = 'in_attesa'`, [utenteId, annunci]);
    return annunci.length;
  });
}

const AZIONI = ['archivia', 'disarchivia', 'scarta', 'recupera', 'salva', 'non_salvare', 'visti', 'togli', 'rimetti'] as const;
export type AzioneAnnunci = (typeof AZIONI)[number];
export const eAzioneAnnunci = (v: unknown): v is AzioneAnnunci => typeof v === 'string' && (AZIONI as readonly string[]).includes(v);

/**
 * La stessa azione su più annunci scelti nell'elenco. `togli` li fa sparire da ogni elenco (il numero resta, così non tornano come nuovi);
 * `rimetti` è l'«Annulla» di quel gesto. Restituisce quanti annunci ha toccato.
 */
export async function azioneAnnunci(ctx: Contesto, utenteId: string, ids: string[], azione: AzioneAnnunci): Promise<number> {
  const ora = ctx.ora();
  const campi: Record<AzioneAnnunci, string> = {
    archivia: 'archiviato_il = coalesce(r.archiviato_il, $3), visto_il = coalesce(r.visto_il, $3)',
    disarchivia: 'archiviato_il = null, visto_il = coalesce(r.visto_il, $3)',
    scarta: 'ignorato_il = coalesce(r.ignorato_il, $3), visto_il = coalesce(r.visto_il, $3)',
    recupera: 'ignorato_il = null, non_centra_il = null, visto_il = coalesce(r.visto_il, $3)',
    salva: 'salvato_il = coalesce(r.salvato_il, $3), prezzo_salvato = coalesce(r.prezzo_salvato, (select a.prezzo from annunci a where a.id = r.annuncio_id)), ignorato_il = null, visto_il = coalesce(r.visto_il, $3)',
    non_salvare: 'salvato_il = null, prezzo_salvato = null, visto_il = coalesce(r.visto_il, $3)',
    visti: 'visto_il = coalesce(r.visto_il, $3)',
    togli: 'nascosto_il = $3, visto_il = coalesce(r.visto_il, $3)',
    rimetti: 'nascosto_il = null, visto_il = coalesce(r.visto_il, $3)',
  };
  return ctx.db.tx(async (t) => {
    // «Rimetti» parte da righe già nascoste (non quelle di una ricerca nel cestino); le altre azioni solo da quello che si vede.
    const scelti = azione === 'rimetti'
      ? 'select r2.annuncio_id from riscontri r2 join ricerche s on s.id = r2.ricerca_id where r2.utente_id = $1 and r2.id = any($2::uuid[]) and s.cestinata_il is null'
      : 'select annuncio_id from riscontri_vivi where utente_id = $1 and id = any($2::uuid[])';
    const r = await t.q<{ annuncio_id: string }>(`update riscontri r set ${campi[azione]} where r.utente_id = $1 and r.annuncio_id in (${scelti}) and ${azione === 'rimetti' ? 'r.ricerca_id in (select id from ricerche where cestinata_il is null)' : 'r.nascosto_il is null'} returning r.annuncio_id`, [utenteId, ids, ora]);
    const annunci = [...new Set(r.map((x) => x.annuncio_id))];
    if (azione === 'archivia' || azione === 'scarta' || azione === 'togli') await t.q(`update avvisi set stato = 'annullato' where utente_id = $1 and annuncio_id = any($2::uuid[]) and stato = 'in_attesa'`, [utenteId, annunci]);
    return annunci.length;
  });
}

/** Le etichette già usate dalla persona, per proporle. */
export async function etichetteUsate(ctx: Contesto, utenteId: string): Promise<string[]> {
  return (await ctx.db.q<{ t: string }>('select distinct unnest(tag) as t from riscontri where utente_id = $1 order by 1 limit 100', [utenteId])).map((x) => x.t);
}
