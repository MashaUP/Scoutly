// Il centro notifiche dentro Scoutly. Una riga per fatto: la chiave è unica per persona, quindi un riavvio o un nuovo tentativo non la ripete.
// Il testo si salva in italiano con i segnaposto e si traduce quando si mostra: cambiando lingua cambiano anche quelle vecchie.

import type { Fonte } from '../../condiviso/tipi.ts';
import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';

export type TipoNotifica = 'annunci' | 'ribasso' | 'non_disponibile' | 'modifica' | 'errore' | 'collegamento' | 'aggiornamento' | 'comunicazione' | 'manutenzione' | 'supporto' | 'condivisione';
export const TIPI_NOTIFICA: readonly TipoNotifica[] = ['annunci', 'ribasso', 'non_disponibile', 'modifica', 'errore', 'collegamento', 'aggiornamento', 'comunicazione', 'manutenzione', 'supporto', 'condivisione'];
export type Nuova = { tipo: TipoNotifica; chiave: string; testo: string; valori?: (string | number)[]; url?: string | null };

/** Scrive la notifica. Con `rinnova`, una riga con la stessa chiave si aggiorna e torna da leggere (per i conteggi del giorno). */
export async function notificaPersona(ctx: Contesto, t: Db, utenteId: string, n: Nuova, rinnova = false): Promise<boolean> {
  const r = await t.uno(`insert into notifiche (utente_id, tipo, chiave, testo, valori, url, creata_il) values ($1, $2, $3, $4, $5, $6, $7)
    on conflict (utente_id, chiave) do ${rinnova ? 'update set testo = excluded.testo, valori = excluded.valori, url = excluded.url, creata_il = excluded.creata_il, letta_il = null, archiviata_il = null' : 'nothing'} returning id`,
  [utenteId, n.tipo, n.chiave, n.testo, JSON.stringify(n.valori ?? []), n.url ?? null, ctx.ora()]);
  return r !== null;
}

/** «N annunci nuovi oggi per …»: una riga al giorno per ricerca, che cresce. */
export async function contaNuovi(ctx: Contesto, t: Db, utenteId: string, ricerca: { id: string; titolo: string }, quanti: number): Promise<void> {
  if (quanti <= 0) return;
  await t.q(`insert into notifiche (utente_id, tipo, chiave, testo, valori, url, creata_il) values ($1, 'annunci', $2, 'Annunci nuovi per «{0}»: {1}', jsonb_build_array($3::text, $4::int), $5, $6)
    on conflict (utente_id, chiave) do update set valori = jsonb_build_array($3::text, case when notifiche.letta_il is null then coalesce((notifiche.valori->>1)::int, 0) else 0 end + $4::int), creata_il = excluded.creata_il, letta_il = null, archiviata_il = null`,
  [utenteId, `annunci:${ricerca.id}:${ctx.ora().toISOString().slice(0, 10)}`, ricerca.titolo, quanti, `/ricerche/${ricerca.id}`, ctx.ora()]);
}

/** A chi ha ricerche attive su un marketplace e non l'ha spento. */
export async function avvisaIscritti(ctx: Contesto, fonte: Fonte, n: Nuova): Promise<number> {
  const r = await ctx.db.q(`insert into notifiche (utente_id, tipo, chiave, testo, valori, url, creata_il)
    select distinct u.id, $2, $3, $4, $5::jsonb, $6, $7::timestamptz from utenti u join ricerche_vive r on r.utente_id = u.id
    where u.attivo and r.stato = 'attiva' and r.spec->'fonti' ? $1 and not ($1 = any(u.fonti_spente)) on conflict (utente_id, chiave) do nothing returning id`,
  [fonte, n.tipo, n.chiave, n.testo, JSON.stringify(n.valori ?? []), n.url ?? null, ctx.ora()]);
  return r.length;
}

/** Il segno di dove si era arrivati nell'elenco. */
export async function elencoNotifiche(ctx: Contesto, utenteId: string, f: { tipo: TipoNotifica | null; archiviate: boolean; nonLette: boolean; prima: Date | null; n: number }): Promise<{ voci: object[]; altri: string | null; daLeggere: number }> {
  const n = Math.min(100, Math.max(1, f.n));
  const voci = await ctx.db.q<{ creataIl: Date }>(`select id, tipo, testo, valori, url, creata_il as "creataIl", letta_il is not null as letta, archiviata_il is not null as archiviata from notifiche
    where utente_id = $1 and (archiviata_il is not null) = $2 and ($3::text is null or tipo = $3) and (not $4 or letta_il is null) and ($5::timestamptz is null or creata_il < $5) order by creata_il desc, id limit $6`,
  [utenteId, f.archiviate, f.tipo, f.nonLette, f.prima, n + 1]);
  const altri = voci.length > n;
  return { voci: voci.slice(0, n), altri: altri ? voci[n - 1]!.creataIl.toISOString() : null, daLeggere: await daLeggere(ctx, utenteId) };
}
export const daLeggere = async (ctx: Contesto, utenteId: string): Promise<number> => (await ctx.db.uno<{ n: number }>('select count(*)::int as n from notifiche where utente_id = $1 and letta_il is null and archiviata_il is null', [utenteId]))!.n;

export type AzioneNotifiche = 'lette' | 'da_leggere' | 'archivia' | 'riprendi' | 'elimina';
export const eAzioneNotifiche = (v: unknown): v is AzioneNotifiche => typeof v === 'string' && ['lette', 'da_leggere', 'archivia', 'riprendi', 'elimina'].includes(v);
/** `ids` vuoto: tutte (solo per «lette» e «archivia»). */
export async function agisciNotifiche(ctx: Contesto, utenteId: string, azione: AzioneNotifiche, ids: string[] | null): Promise<number> {
  const dove = 'utente_id = $1 and ($2::uuid[] is null or id = any($2::uuid[]))';
  const v = [utenteId, ids];
  const sql = {
    lette: `update notifiche set letta_il = coalesce(letta_il, $3) where ${dove} and letta_il is null returning id`,
    da_leggere: `update notifiche set letta_il = null where ${dove} and $2 is not null and $3::timestamptz is not null returning id`,
    archivia: `update notifiche set archiviata_il = $3, letta_il = coalesce(letta_il, $3) where ${dove} and archiviata_il is null returning id`,
    riprendi: `update notifiche set archiviata_il = null where ${dove} and $2 is not null and $3::timestamptz is not null returning id`,
    elimina: `delete from notifiche where ${dove} and $2 is not null and $3::timestamptz is not null returning id`,
  }[azione];
  return (await ctx.db.q(sql, [...v, ctx.ora()])).length;
}

/** Quello che la persona ha chiuso con la X resta chiuso: si ricorda quando, e un avviso torna solo per fatti successivi. */
export async function chiudi(ctx: Contesto, utenteId: string, cosa: string): Promise<void> {
  await ctx.db.q('insert into chiusure (utente_id, cosa, quando) values ($1, $2, $3) on conflict (utente_id, cosa) do update set quando = excluded.quando', [utenteId, cosa, ctx.ora()]);
}
export const chiusaIl = async (t: Db, utenteId: string, cosa: string): Promise<Date | null> => (await t.uno<{ quando: Date }>('select quando from chiusure where utente_id = $1 and cosa = $2', [utenteId, cosa]))?.quando ?? null;
