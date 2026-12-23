// Notifiche del browser. Le chiavi nascono al primo uso e restano nel database.

import * as webpush from 'web-push';
import { leggiImpostazione, type Contesto } from '../contesto.ts';

export type Iscrizione = { endpoint: string; keys: { p256dh: string; auth: string } };
export type Notifica = { titolo: string; testo: string; immagine?: string | null; url: string; etichetta: string; riscontro?: string; urgente?: boolean; pulsanti?: { apri: string; no: string } };

/** I servizi di notifica dei browser: un indirizzo diverso non si accetta, o Scoutly scriverebbe dove vuole chi si iscrive. */
const SERVIZI = [/(?:^|\.)googleapis\.com$/, /(?:^|\.)push\.services\.mozilla\.com$/, /(?:^|\.)push\.apple\.com$/, /(?:^|\.)notify\.windows\.com$/];

export function iscrizioneValida(v: unknown, prova = false): Iscrizione | null {
  const i = v as Partial<Iscrizione> | null;
  if (typeof i?.endpoint !== 'string' || i.endpoint.length > 1000 || typeof i.keys?.p256dh !== 'string' || typeof i.keys.auth !== 'string') return null;
  if (!/^[\w-]{80,100}={0,2}$/.test(i.keys.p256dh) || !/^[\w-]{20,30}={0,2}$/.test(i.keys.auth)) return null;
  try {
    const u = new URL(i.endpoint);
    if (prova && u.hostname === '127.0.0.1') return { endpoint: i.endpoint, keys: { p256dh: i.keys.p256dh, auth: i.keys.auth } };
    if (u.protocol !== 'https:' || !SERVIZI.some((s) => s.test(u.hostname))) return null;
  } catch { return null; }
  return { endpoint: i.endpoint, keys: { p256dh: i.keys.p256dh, auth: i.keys.auth } };
}

export async function chiaviPush(ctx: Contesto): Promise<{ pubblica: string; privata: string }> {
  const gia = await leggiImpostazione(ctx, 'push_chiavi');
  if (gia) return JSON.parse(gia) as { pubblica: string; privata: string };
  const n = webpush.generateVAPIDKeys();
  // Due processi alla prima partenza: vince chi scrive per primo, l'altro rilegge.
  await ctx.db.q('insert into impostazioni (chiave, valore, cifrato) values (\'push_chiavi\', $1, true) on conflict do nothing', [ctx.cassaforte.chiudi(JSON.stringify({ pubblica: n.publicKey, privata: n.privateKey }))]);
  return JSON.parse((await leggiImpostazione(ctx, 'push_chiavi'))!) as { pubblica: string; privata: string };
}

export async function notifica(ctx: Contesto, i: Iscrizione, n: Notifica): Promise<void> {
  const { pubblica, privata } = await chiaviPush(ctx);
  const contatto = ctx.cfg.contatto ?? (await ctx.servizi()).gmail?.indirizzo;
  await webpush.sendNotification(i, JSON.stringify(n), {
    vapidDetails: { subject: ctx.cfg.url.startsWith('https://') ? ctx.cfg.url : `mailto:${contatto ?? 'scoutly@localhost.it'}`, publicKey: pubblica, privateKey: privata },
    // Gli urgenti chiedono al servizio del browser di consegnare subito, anche a telefono a riposo.
    TTL: 6 * 3600, urgency: n.urgente ? 'high' : 'normal', timeout: 15_000,
  });
}

/** 404 e 410: il browser ha tolto l'iscrizione. */
export const iscrizioneFinita = (e: unknown): boolean => [404, 410].includes((e as { statusCode?: number }).statusCode ?? 0);
