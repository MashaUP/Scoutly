// «Segnala un problema»: la persona scrive, vede prima cosa allega, riceve un codice e segue la risposta. Chi gestisce risponde dal pannello.

import { randomInt } from 'node:crypto';
import { CATEGORIE_SEGNALAZIONE, NOME_STATO_SEGNALAZIONE, STATI_SEGNALAZIONE, type CategoriaSegnalazione, type StatoSegnalazione } from '../../condiviso/segnalazioni.ts';
import type { Contesto } from '../contesto.ts';
import { avvisaGestori } from '../avvisi/gestori.ts';
import { ErroreRichiesta } from '../motore/errori.ts';
import { notificaPersona } from '../motore/notifiche.ts';
import { oscura } from '../registro.ts';
import { annotaGestione, type Autore } from './registro-azioni.ts';

const IMMAGINE_MAX = 2 * 1024 * 1024;
const APERTE_MAX = 20;
/** Lettere e cifre che non si confondono a voce. */
const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const codice = (): string => `SC-${Array.from({ length: 6 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('')}`;

const lungo = (v: unknown, massimo: number, cosa: string): string => {
  const t = typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, massimo) : '';
  if (!t) throw new ErroreRichiesta(`Scrivi ${cosa}.`);
  return t;
};

/** Un'immagine vera, riconosciuta dai primi byte e non dal nome. Al massimo 2 MB. */
export function leggiImmagine(v: unknown): { dati: Buffer; tipo: string } | null {
  if (v === null || v === undefined || v === '') return null;
  const m = typeof v === 'string' ? /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(v) : null;
  if (!m) throw new ErroreRichiesta('L\'immagine deve essere PNG, JPEG o WebP.');
  const dati = Buffer.from(m[1]!, 'base64');
  if (dati.length > IMMAGINE_MAX) throw new ErroreRichiesta('L\'immagine è troppo grande: al massimo 2 MB.');
  const tipo = dati.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png' : dati.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'image/jpeg'
    : dati.subarray(0, 4).toString('latin1') === 'RIFF' && dati.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null;
  if (!tipo) throw new ErroreRichiesta('L\'immagine deve essere PNG, JPEG o WebP.');
  return { dati, tipo };
}

export type NuovaSegnalazione = { categoria?: unknown; titolo?: unknown; testo?: unknown; diagnostica?: unknown; immagine?: unknown };
export async function apriSegnalazione(ctx: Contesto, utenteId: string, d: NuovaSegnalazione): Promise<{ id: string; codice: string }> {
  if (!(CATEGORIE_SEGNALAZIONE as readonly unknown[]).includes(d.categoria)) throw new ErroreRichiesta('Scegli di cosa si tratta.');
  const titolo = lungo(d.titolo, 140, 'un titolo');
  const testo = lungo(d.testo, 5000, 'cosa succede');
  const immagine = leggiImmagine(d.immagine);
  // Il report l'ha già visto la persona, ma qui si ripulisce di nuovo: niente chiavi, indirizzi o numeri di telefono.
  const report = d.diagnostica && typeof d.diagnostica === 'object' ? oscura(JSON.stringify(d.diagnostica)).slice(0, 60_000) : null;
  const aperte = (await ctx.db.uno<{ n: number }>(`select count(*)::int as n from segnalazioni where utente_id = $1 and stato not in ('risolta', 'chiusa')`, [utenteId]))!.n;
  if (aperte >= APERTE_MAX) throw new ErroreRichiesta(`Hai già ${APERTE_MAX} segnalazioni aperte: aggiungi un messaggio a una di quelle.`, 409);
  const ora = ctx.ora();
  let leggibile: unknown = null;
  try { leggibile = report ? JSON.parse(report) : null; } catch { leggibile = { report: report!.slice(0, 20_000) }; }
  const r = await ctx.db.tx(async (t) => {
    for (let giro = 0; giro < 5; giro++) {
      const s = await t.uno<{ id: string; codice: string }>(`insert into segnalazioni (codice, utente_id, categoria, titolo, testo, versione, diagnostica, immagine, immagine_tipo, creata_il, aggiornata_il)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) on conflict (codice) do nothing returning id, codice`,
      [codice(), utenteId, d.categoria, titolo, testo, ctx.versione, leggibile ? JSON.stringify(leggibile) : null, immagine?.dati ?? null, immagine?.tipo ?? null, ora]);
      if (!s) continue;
      await t.q(`insert into segnalazioni_messaggi (segnalazione_id, quando, da, stato) values ($1, $2, 'sistema', 'ricevuta')`, [s.id, ora]);
      return s;
    }
    throw new ErroreRichiesta('Riprova tra un momento.', 503);
  });
  await avvisaGestori(ctx, `Nuova segnalazione ${r.codice}: ${titolo}`);
  return r;
}

const RIGA = `s.id, s.codice, s.categoria, s.titolo, s.stato, s.priorita, s.versione, s.creata_il as "creataIl", s.aggiornata_il as "aggiornataIl"`;
export const mieSegnalazioni = (ctx: Contesto, utenteId: string): Promise<object[]> => ctx.db.q(`select ${RIGA}, (select count(*)::int from segnalazioni_messaggi m where m.segnalazione_id = s.id and m.da = 'gestione') as risposte from segnalazioni s where s.utente_id = $1 order by s.aggiornata_il desc limit 100`, [utenteId]);

export type FiltroSegnalazioni = { stato: string | null; categoria: string | null; priorita: string | null; testo: string | null; offset: number };
export async function tutteSegnalazioni(ctx: Contesto, f: FiltroSegnalazioni): Promise<{ voci: object[]; aperte: number }> {
  const v: unknown[] = [];
  const p = (x: unknown): string => { v.push(x); return `$${v.length}`; };
  const dove = ['true'];
  if (f.stato === 'aperte') dove.push(`s.stato not in ('risolta', 'chiusa')`); else if (f.stato) dove.push(`s.stato = ${p(f.stato)}`);
  if (f.categoria) dove.push(`s.categoria = ${p(f.categoria)}`);
  if (f.priorita) dove.push(`s.priorita = ${p(f.priorita)}`);
  if (f.testo) { const k = p(`%${f.testo.replace(/[%_\\]/g, (c) => `\\${c}`)}%`); dove.push(`(s.titolo ilike ${k} or s.codice ilike ${k} or s.testo ilike ${k} or u.email ilike ${k})`); }
  return {
    voci: await ctx.db.q(`select ${RIGA}, u.email, u.nome from segnalazioni s join utenti u on u.id = s.utente_id where ${dove.join(' and ')}
      order by (s.stato in ('risolta', 'chiusa')), array_position(array['urgente', 'alta', 'normale', 'bassa'], s.priorita), s.aggiornata_il desc limit 50 offset ${Math.max(0, f.offset)}`, v),
    aperte: (await ctx.db.uno<{ n: number }>(`select count(*)::int as n from segnalazioni where stato not in ('risolta', 'chiusa')`))!.n,
  };
}

/** `utenteId` nullo: la guarda chi gestisce. */
export async function unaSegnalazione(ctx: Contesto, utenteId: string | null, id: string): Promise<object> {
  const s = await ctx.db.uno(`select ${RIGA}, s.testo, s.diagnostica, s.immagine is not null as "conImmagine", s.chiusa_il as "chiusaIl"${utenteId ? '' : ', u.email, u.nome, u.id as utente'} from segnalazioni s join utenti u on u.id = s.utente_id where s.id = $1 and ($2::uuid is null or s.utente_id = $2)`, [id, utenteId]);
  if (!s) throw new ErroreRichiesta('Questa segnalazione non c\'è più.', 404);
  return { ...s, messaggi: await ctx.db.q('select id, quando, da, testo, stato from segnalazioni_messaggi where segnalazione_id = $1 order by quando, id', [id]) };
}
export const immagineDi = (ctx: Contesto, utenteId: string | null, id: string): Promise<{ immagine: Uint8Array; tipo: string } | null> => ctx.db.uno('select immagine, immagine_tipo as tipo from segnalazioni where id = $1 and ($2::uuid is null or utente_id = $2) and immagine is not null', [id, utenteId]);

/** La persona aggiunge qualcosa: se la segnalazione aspettava lei, torna in lavorazione; se era risolta, si riapre. */
export async function aggiungiMessaggio(ctx: Contesto, utenteId: string, id: string, grezzo: unknown): Promise<void> {
  const testo = lungo(grezzo, 5000, 'un messaggio');
  const ora = ctx.ora();
  const s = await ctx.db.tx(async (t) => {
    const x = await t.uno<{ codice: string; stato: StatoSegnalazione }>('select codice, stato from segnalazioni where id = $1 and utente_id = $2 for update', [id, utenteId]);
    if (!x) throw new ErroreRichiesta('Questa segnalazione non c\'è più.', 404);
    if (x.stato === 'chiusa') throw new ErroreRichiesta('Questa segnalazione è chiusa: aprine una nuova.', 409);
    const nuovo: StatoSegnalazione = x.stato === 'in_attesa' || x.stato === 'risolta' ? 'in_lavorazione' : x.stato;
    await t.q('insert into segnalazioni_messaggi (segnalazione_id, quando, da, autore, testo, stato) values ($1, $2, \'persona\', $3, $4, $5)', [id, ora, utenteId, testo, nuovo === x.stato ? null : nuovo]);
    await t.q('update segnalazioni set stato = $2, aggiornata_il = $3 where id = $1', [id, nuovo, ora]);
    return x;
  });
  await avvisaGestori(ctx, `Un nuovo messaggio nella segnalazione ${s.codice}.`, `segnalazione:${id}`);
}

export type Risposta = { testo?: unknown; stato?: unknown; priorita?: unknown };
export async function gestisciSegnalazione(ctx: Contesto, chi: Autore, id: string, d: Risposta): Promise<void> {
  const stato = d.stato === undefined || d.stato === null ? null : STATI_SEGNALAZIONE.find((x) => x === d.stato);
  if (stato === undefined) throw new ErroreRichiesta('Stato sconosciuto.');
  const priorita = d.priorita === undefined || d.priorita === null ? null : ['bassa', 'normale', 'alta', 'urgente'].find((x) => x === d.priorita);
  if (priorita === undefined) throw new ErroreRichiesta('Priorità sconosciuta.');
  const testo = typeof d.testo === 'string' && d.testo.trim() ? d.testo.replace(/\r/g, '').trim().slice(0, 5000) : null;
  if (!stato && !priorita && !testo) throw new ErroreRichiesta('Scrivi una risposta, o cambia stato o priorità.');
  const ora = ctx.ora();
  await ctx.db.tx(async (t) => {
    const s = await t.uno<{ codice: string; stato: string; priorita: string; utente_id: string; titolo: string }>('select codice, stato, priorita, utente_id, titolo from segnalazioni where id = $1 for update', [id]);
    if (!s) throw new ErroreRichiesta('Questa segnalazione non c\'è più.', 404);
    const cambia = stato !== null && stato !== s.stato;
    await t.q('update segnalazioni set stato = coalesce($2, stato), priorita = coalesce($3, priorita), aggiornata_il = $4, chiusa_il = case when $2 in (\'risolta\', \'chiusa\') then $4 when $2 is null then chiusa_il end where id = $1', [id, stato, priorita, ora]);
    if (testo || cambia) {
      await t.q('insert into segnalazioni_messaggi (segnalazione_id, quando, da, autore, testo, stato) values ($1, $2, \'gestione\', $3, $4, $5)', [id, ora, chi.id, testo ?? '', cambia ? stato : null]);
      await notificaPersona(ctx, t, s.utente_id, { tipo: 'supporto', chiave: `segnalazione:${id}:${ora.toISOString()}`, url: `/supporto/${id}`,
        ...(testo ? { testo: 'Risposta alla segnalazione {0}: «{1}»', valori: [s.codice, s.titolo] } : { testo: 'La segnalazione {0} adesso è: {1}', valori: [s.codice, NOME_STATO_SEGNALAZIONE[stato!]] }) });
    }
    await annotaGestione(ctx, t, chi, 'segnalazione: aggiornata', s.codice, { ...(cambia ? { stato } : {}), ...(priorita && priorita !== s.priorita ? { priorita } : {}), risposta: testo !== null });
  });
}
export type { CategoriaSegnalazione };
