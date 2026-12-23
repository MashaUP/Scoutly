// Quello che chi gestisce dice a chi usa Scoutly: comunicazioni (banner e centro notifiche) e manutenzioni programmate.
// Un banner chiuso con la X resta chiuso per quella persona, su ogni dispositivo e dopo gli aggiornamenti.

import { FONTI, type Fonte, type TipoCanale } from '../../condiviso/tipi.ts';
import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import { ErroreRichiesta } from '../motore/errori.ts';
import { scordaBandiere } from './bandiere.ts';
import { annotaGestione, type Autore } from './registro-azioni.ts';

export type Destinatari = { tipo: 'tutti' } | { tipo: 'ruolo'; ruolo: string } | { tipo: 'fonte'; fonte: Fonte } | { tipo: 'canale'; canale: TipoCanale } | { tipo: 'persone'; persone: string[] };
const CANALI: readonly TipoCanale[] = ['email', 'telegram', 'gruppo', 'browser', 'whatsapp'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function destinatari(v: unknown): Destinatari {
  const x = (v && typeof v === 'object' ? v : { tipo: 'tutti' }) as Record<string, unknown>;
  if (x.tipo === 'tutti') return { tipo: 'tutti' };
  if (x.tipo === 'ruolo' && (x.ruolo === 'utente' || x.ruolo === 'moderatore' || x.ruolo === 'gestore')) return { tipo: 'ruolo', ruolo: x.ruolo };
  if (x.tipo === 'fonte' && FONTI.includes(x.fonte as Fonte)) return { tipo: 'fonte', fonte: x.fonte as Fonte };
  if (x.tipo === 'canale' && CANALI.includes(x.canale as TipoCanale)) return { tipo: 'canale', canale: x.canale as TipoCanale };
  if (x.tipo === 'persone' && Array.isArray(x.persone) && x.persone.length && x.persone.length <= 200 && x.persone.every((p) => typeof p === 'string' && UUID.test(p))) return { tipo: 'persone', persone: x.persone as string[] };
  throw new ErroreRichiesta('Scegli a chi mandare la comunicazione.');
}

/** La persona `u` è tra i destinatari di `c`? Stessa regola per il banner e per la notifica. */
const TOCCA = `(c.destinatari->>'tipo' = 'tutti'
  or (c.destinatari->>'tipo' = 'ruolo' and u.ruolo = c.destinatari->>'ruolo')
  or (c.destinatari->>'tipo' = 'fonte' and exists (select 1 from ricerche_vive r where r.utente_id = u.id and r.stato = 'attiva' and r.spec->'fonti' ? (c.destinatari->>'fonte')))
  or (c.destinatari->>'tipo' = 'canale' and exists (select 1 from canali k where k.utente_id = u.id and k.tipo = c.destinatari->>'canale'))
  or (c.destinatari->>'tipo' = 'persone' and c.destinatari->'persone' ? u.id::text))`;

const testo = (v: unknown, massimo: number, cosa: string, serve = true): string => {
  const t = typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, massimo) : '';
  if (serve && !t) throw new ErroreRichiesta(`Scrivi ${cosa}.`);
  return t;
};
const data = (v: unknown, cosa: string): Date => {
  const d = typeof v === 'string' ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) throw new ErroreRichiesta(`${cosa} non è una data valida.`);
  return d;
};
/** Un link verso una pagina di Scoutly, o verso un sito sicuro. */
function linkSicuro(v: unknown): string | null {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t) return null;
  if (/^\/(?![/\\])[\w\-./?=&%#]*$/.test(t)) return t;
  try { const u = new URL(t); if (u.protocol === 'https:' && t.length <= 500) return u.href; } catch { /* sotto */ }
  throw new ErroreRichiesta('Il link deve iniziare con https:// oppure essere una pagina di Scoutly, per esempio /guide.');
}

// ── Comunicazioni ────────────────────────────────────────────────────────────────────────────────────────────

export type NuovaComunicazione = { tono?: unknown; titolo?: unknown; testo?: unknown; url?: unknown; destinatari?: unknown; banner?: unknown; notifica?: unknown; dal?: unknown; al?: unknown };

export async function creaComunicazione(ctx: Contesto, chi: Autore, d: NuovaComunicazione): Promise<string> {
  const tono = d.tono === 'attenzione' || d.tono === 'problema' ? d.tono : 'info';
  const titolo = testo(d.titolo, 120, 'un titolo');
  const a = destinatari(d.destinatari);
  const dal = d.dal ? data(d.dal, 'L\'inizio') : ctx.ora();
  const al = d.al ? data(d.al, 'La fine') : null;
  if (al && al <= dal) throw new ErroreRichiesta('La fine deve venire dopo l\'inizio.');
  const banner = d.banner !== false;
  const notifica = d.notifica === true;
  if (!banner && !notifica) throw new ErroreRichiesta('Scegli almeno un modo per mostrarla: banner o centro notifiche.');
  return ctx.db.tx(async (t) => {
    const r = await t.uno<{ id: string }>('insert into comunicazioni (tono, titolo, testo, url, destinatari, banner, notifica, dal, al, creata_il, creata_da) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id',
      [tono, titolo, testo(d.testo, 1000, 'il testo', false), linkSicuro(d.url), JSON.stringify(a), banner, notifica, dal, al, ctx.ora(), chi.id]);
    await annotaGestione(ctx, t, chi, 'comunicazione: pubblicata', titolo, { a: a.tipo, banner, notifica });
    return r!.id;
  });
}

export async function ritiraComunicazione(ctx: Contesto, chi: Autore, id: string): Promise<void> {
  await ctx.db.tx(async (t) => {
    const r = await t.uno<{ titolo: string }>('update comunicazioni set ritirata_il = $2 where id = $1 and ritirata_il is null returning titolo', [id, ctx.ora()]);
    if (!r) throw new ErroreRichiesta('Questa comunicazione non c\'è più.', 404);
    await annotaGestione(ctx, t, chi, 'comunicazione: ritirata', r.titolo);
  });
}

export const elencoComunicazioni = (ctx: Contesto): Promise<object[]> => ctx.db.q(`select c.id, c.tono, c.titolo, c.testo, c.url, c.destinatari, c.banner, c.notifica, c.dal, c.al, c.creata_il as "creataIl", c.ritirata_il as "ritirataIl",
  (select count(*)::int from utenti u where u.attivo and ${TOCCA}) as persone, (select count(*)::int from chiusure x where x.cosa = 'comunicazione:' || c.id) as chiusa from comunicazioni c order by c.creata_il desc limit 50`);

/** Manda nel centro notifiche quelle che lo chiedono, quando arriva la loro ora. Una volta sola. */
export async function notificaComunicazioni(ctx: Contesto): Promise<number> {
  const ora = ctx.ora();
  let n = 0;
  for (const c of await ctx.db.q<{ id: string; titolo: string }>('select id, titolo from comunicazioni where notifica and notificata_il is null and ritirata_il is null and dal <= $1', [ora])) {
    n += await ctx.db.tx(async (t) => {
      if (!(await t.uno('update comunicazioni set notificata_il = $2 where id = $1 and notificata_il is null returning id', [c.id, ora]))) return 0;
      return (await t.q(`insert into notifiche (utente_id, tipo, chiave, testo, valori, url, creata_il) select u.id, 'comunicazione', 'comunicazione:' || c.id, case when c.testo = '' then '{0}' else '{0}: {1}' end, jsonb_build_array(c.titolo, c.testo), c.url, $2::timestamptz
        from utenti u, comunicazioni c where c.id = $1 and u.attivo and ${TOCCA} on conflict (utente_id, chiave) do nothing returning id`, [c.id, ora])).length;
    });
  }
  return n;
}

export type Banner = { cosa: string; tono: 'info' | 'attenzione' | 'problema'; titolo: string; testo: string; url: string | null; inizio?: string; fine?: string; modo?: string };
/** I banner da mostrare a questa persona adesso: comunicazioni attive e manutenzioni in arrivo, tolti quelli che ha chiuso. */
export async function bannerDi(ctx: Contesto, utenteId: string): Promise<Banner[]> {
  const ora = ctx.ora();
  const com = await ctx.db.q<Banner>(`select 'comunicazione:' || c.id as cosa, c.tono, c.titolo, c.testo, c.url from comunicazioni c join utenti u on u.id = $1
    where c.banner and c.ritirata_il is null and c.dal <= $2 and (c.al is null or c.al > $2) and ${TOCCA} and not exists (select 1 from chiusure x where x.utente_id = $1 and x.cosa = 'comunicazione:' || c.id) order by (c.tono = 'problema') desc, c.dal desc limit 3`, [utenteId, ora]);
  // Una manutenzione spostata torna visibile anche a chi aveva chiuso l'avviso di prima: la chiave contiene l'inizio.
  const man = await ctx.db.q<{ id: string; titolo: string; testo: string; inizio: Date; fine: Date; modo: string }>(`select m.id, m.titolo, m.testo, m.inizio, m.inizio + make_interval(mins => m.durata_min) as fine, m.modo from manutenzioni m
    where m.stato = 'pubblicata' and m.conclusa_il is null and m.inizio - make_interval(hours => m.preavviso_ore) <= $2 and m.inizio + make_interval(mins => m.durata_min) > $2
      and not exists (select 1 from chiusure x where x.utente_id = $1 and x.cosa = 'manutenzione:' || m.id || ':' || extract(epoch from m.inizio)::bigint) order by m.inizio limit 2`, [utenteId, ora]);
  return [...man.map((m): Banner => ({ cosa: `manutenzione:${m.id}:${Math.floor(m.inizio.getTime() / 1000)}`, tono: 'attenzione', titolo: m.titolo, testo: m.testo, url: null, inizio: m.inizio.toISOString(), fine: m.fine.toISOString(), modo: m.modo })), ...com];
}

// ── Manutenzioni ─────────────────────────────────────────────────────────────────────────────────────────────

export type DatiManutenzione = { titolo?: unknown; testo?: unknown; inizio?: unknown; durataMin?: unknown; modo?: unknown; preavvisoOre?: unknown; pubblica?: unknown };
const MODI = ['avviso', 'sola_lettura', 'chiuso'] as const;

function controllaManutenzione(ctx: Contesto, d: DatiManutenzione): { titolo: string; testo: string; inizio: Date; durata: number; modo: string; preavviso: number } {
  const inizio = data(d.inizio, 'L\'inizio');
  const durata = Number(d.durataMin);
  const preavviso = d.preavvisoOre === undefined ? 24 : Number(d.preavvisoOre);
  if (!Number.isInteger(durata) || durata < 5 || durata > 2880) throw new ErroreRichiesta('La durata va da 5 minuti a 48 ore.');
  if (!Number.isInteger(preavviso) || preavviso < 0 || preavviso > 336) throw new ErroreRichiesta('Il preavviso va da 0 ore a 14 giorni.');
  if (inizio.getTime() + durata * 60_000 <= ctx.ora().getTime()) throw new ErroreRichiesta('Questa manutenzione sarebbe già finita: controlla la data.');
  return { titolo: testo(d.titolo, 120, 'un titolo'), testo: testo(d.testo, 1000, 'il testo', false), inizio, durata, modo: MODI.find((m) => m === d.modo) ?? 'chiuso', preavviso };
}

export async function salvaManutenzione(ctx: Contesto, chi: Autore, id: string | null, d: DatiManutenzione): Promise<string> {
  const m = controllaManutenzione(ctx, d);
  const stato = d.pubblica === true ? 'pubblicata' : 'bozza';
  const esito = await ctx.db.tx(async (t) => {
    if (!id) {
      const r = await t.uno<{ id: string }>('insert into manutenzioni (titolo, testo, inizio, durata_min, modo, preavviso_ore, stato, creata_il, modificata_il, creata_da) values ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9) returning id', [m.titolo, m.testo, m.inizio, m.durata, m.modo, m.preavviso, stato, ctx.ora(), chi.id]);
      await annotaGestione(ctx, t, chi, `manutenzione: ${stato === 'pubblicata' ? 'pubblicata' : 'preparata'}`, m.titolo, { inizio: m.inizio, durata: m.durata, modo: m.modo });
      return r!.id;
    }
    const prima = await t.uno<{ inizio: Date; stato: string; conclusa_il: Date | null }>('select inizio, stato, conclusa_il from manutenzioni where id = $1 for update', [id]);
    if (!prima || prima.stato === 'annullata' || prima.conclusa_il) throw new ErroreRichiesta('Questa manutenzione è chiusa: creane una nuova.', 409);
    // Già pubblicata resta pubblicata; se cambia l'ora, chi era stato avvisato va avvisato di nuovo.
    await t.q(`update manutenzioni set titolo = $2, testo = $3, inizio = $4, durata_min = $5, modo = $6, preavviso_ore = $7, stato = case when stato = 'pubblicata' then stato else $8 end, modificata_il = $9, avvisata_il = case when inizio = $4 then avvisata_il end where id = $1`,
      [id, m.titolo, m.testo, m.inizio, m.durata, m.modo, m.preavviso, stato, ctx.ora()]);
    await annotaGestione(ctx, t, chi, 'manutenzione: modificata', m.titolo, { inizio: m.inizio, durata: m.durata, modo: m.modo, stato });
    return id;
  });
  scordaBandiere(ctx);
  return esito;
}

/** Annulla prima dell'inizio, o chiude in anticipo una manutenzione in corso: Scoutly riapre subito. */
export async function chiudiManutenzione(ctx: Contesto, chi: Autore, id: string): Promise<void> {
  const ora = ctx.ora();
  await ctx.db.tx(async (t) => {
    const m = await t.uno<{ titolo: string; inizio: Date; stato: string; avvisata_il: Date | null }>(`select titolo, inizio, stato, avvisata_il from manutenzioni where id = $1 and conclusa_il is null and stato <> 'annullata' for update`, [id]);
    if (!m) throw new ErroreRichiesta('Questa manutenzione è già chiusa.', 409);
    const iniziata = m.stato === 'pubblicata' && m.inizio <= ora;
    await t.q(`update manutenzioni set stato = case when $2 then stato else 'annullata' end, conclusa_il = $3 where id = $1`, [id, iniziata, ora]);
    if (!iniziata && m.avvisata_il) await atutti(ctx, t, `manutenzione-annullata:${id}`, 'La manutenzione «{0}» è stata annullata.', [m.titolo]);
    await annotaGestione(ctx, t, chi, iniziata ? 'manutenzione: conclusa' : 'manutenzione: annullata', m.titolo);
  });
  scordaBandiere(ctx);
}

const atutti = (ctx: Contesto, t: Db, chiave: string, frase: string, valori: string[]): Promise<unknown> => t.q(`insert into notifiche (utente_id, tipo, chiave, testo, valori, creata_il) select id, 'manutenzione', $1, $2, $3::jsonb, $4::timestamptz from utenti where attivo on conflict (utente_id, chiave) do nothing`, [chiave, frase, JSON.stringify(valori), ctx.ora()]);

/** Il preavviso nel centro notifiche, quando arriva il momento, e la chiusura di quelle finite. */
export async function notificaManutenzioni(ctx: Contesto): Promise<number> {
  const ora = ctx.ora();
  const righe = await ctx.db.q<{ id: string; titolo: string; inizio: Date; durata_min: number }>(`select id, titolo, inizio, durata_min from manutenzioni where stato = 'pubblicata' and conclusa_il is null and avvisata_il is null
    and inizio - make_interval(hours => preavviso_ore) <= $1 and inizio + make_interval(mins => durata_min) > $1`, [ora]);
  for (const m of righe) await ctx.db.tx(async (t) => {
    if (!(await t.uno('update manutenzioni set avvisata_il = $2 where id = $1 and avvisata_il is null returning id', [m.id, ora]))) return;
    // La data si scrive nel fuso di chi legge: qui va l'istante, la pagina lo formatta.
    await atutti(ctx, t, `manutenzione:${m.id}:${Math.floor(m.inizio.getTime() / 1000)}`, 'Manutenzione in programma: «{0}», dal {1}, circa {2} minuti.', [m.titolo, m.inizio.toISOString(), String(m.durata_min)]);
  });
  const finite = await ctx.db.q(`update manutenzioni set conclusa_il = $1 where stato = 'pubblicata' and conclusa_il is null and inizio + make_interval(mins => durata_min) <= $1 returning id`, [ora]);
  if (finite.length) scordaBandiere(ctx);
  return righe.length;
}

export const elencoManutenzioni = (ctx: Contesto): Promise<object[]> => ctx.db.q(`select id, titolo, testo, inizio, durata_min as "durataMin", inizio + make_interval(mins => durata_min) as fine, modo, preavviso_ore as "preavvisoOre", stato, avvisata_il as "avvisataIl", conclusa_il as "conclusaIl", creata_il as "creataIl"
  from manutenzioni order by (stato = 'pubblicata' and conclusa_il is null) desc, inizio desc limit 50`);
/** Quelle che chiunque può vedere: in arrivo e in corso. */
export const manutenzioniPubbliche = (ctx: Contesto): Promise<object[]> => ctx.db.q(`select titolo, testo, inizio, inizio + make_interval(mins => durata_min) as fine, modo from manutenzioni where stato = 'pubblicata' and conclusa_il is null and inizio + make_interval(mins => durata_min) > $1 order by inizio limit 5`, [ctx.ora()]);
