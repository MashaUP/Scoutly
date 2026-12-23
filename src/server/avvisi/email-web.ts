// Email via HTTPS, dove l'SMTP è chiuso (Railway sotto il piano Pro). Tre strade, tutte con le interfacce ufficiali:
// Gmail API con il consenso di chi gestisce (stesso Gmail di Scoutly, 500 al giorno, niente dominio), Resend e Brevo con la loro chiave.
// Provate con servizi finti che rispondono come dicono le documentazioni; con quelli veri si provano dal pannello.

import MailComposer from 'nodemailer/lib/mail-composer';
import { scriviImpostazione, type Contesto, type Servizi } from '../contesto.ts';
import type { Messaggio } from './email.ts';

export type EmailWeb = NonNullable<Servizi['emailWeb']>;

/** Un rifiuto che riprovando non passa (`definitivo`), oppure un guasto del servizio. */
export class ErroreEmailWeb extends Error {
  readonly stato: number;
  readonly definitivo: boolean;
  readonly chiaveNo: boolean;
  constructor(messaggio: string, stato: number, definitivo = false, chiaveNo = false) { super(messaggio); this.name = 'ErroreEmailWeb'; this.stato = stato; this.definitivo = definitivo; this.chiaveNo = chiaveNo; }
}

async function chiedi(url: string, intestazioni: Record<string, string>, corpo: string, tipo = 'application/json'): Promise<{ stato: number; j: Record<string, unknown> }> {
  let r: Response;
  try { r = await fetch(url, { method: 'POST', headers: { 'content-type': tipo, accept: 'application/json', ...intestazioni }, body: corpo, signal: AbortSignal.timeout(20_000), redirect: 'error' }); }
  // L'errore originale può contenere l'indirizzo con la chiave: nei registri va solo questo.
  catch { throw new ErroreEmailWeb('Il servizio email non risponde.', 0); }
  return { stato: r.status, j: ((await r.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
}
const dettaglio = (j: Record<string, unknown>): string => { const e = j.error as { message?: unknown } | string | undefined; const m = j.message ?? (typeof e === 'object' ? e?.message : j.error_description ?? e); return typeof m === 'string' ? m.slice(0, 200) : ''; };

let gettone: { chiave: string; valore: string; fine: number } | null = null;
export const scordaGettone = (): void => { gettone = null; };

/** Dal permesso salvato a un accesso di un'ora. Se Google l'ha tolto, si dice e si smette: riprovare non serve. */
async function accessoGmail(ctx: Contesto, rinnovo: string): Promise<string> {
  const chiave = rinnovo.slice(-24);
  if (gettone?.chiave === chiave && gettone.fine > Date.now() + 60_000) return gettone.valore;
  const g = ctx.cfg.google!;
  const { stato, j } = await chiedi(`${ctx.cfg.emailWeb.basi.google}/token`, {}, new URLSearchParams({ client_id: g.id, client_secret: g.segreto, refresh_token: rinnovo, grant_type: 'refresh_token' }).toString(), 'application/x-www-form-urlencoded');
  if (stato === 400 || stato === 401) {
    await scriviImpostazione(ctx, 'gmail_api_errore', ctx.ora().toISOString());
    throw new ErroreEmailWeb('Google ha tolto il permesso di spedire: collegalo di nuovo dal pannello.', stato, false, true);
  }
  if (stato !== 200 || typeof j.access_token !== 'string') throw new ErroreEmailWeb(`Google non ha rinnovato l'accesso (${stato}).`, stato);
  gettone = { chiave, valore: j.access_token, fine: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return gettone.valore;
}

export async function spedisciWeb(ctx: Contesto, s: EmailWeb, m: Messaggio): Promise<string> {
  const sicuro = m.disiscrivi?.startsWith('https://') ? m.disiscrivi : null;
  const intestazioni: Record<string, string> = sicuro ? { 'List-Unsubscribe': `<${sicuro}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {};
  const { basi } = ctx.cfg.emailWeb;
  if (s.fornitore === 'gmail') {
    const crudo = await new MailComposer({ from: { name: 'Scoutly', address: s.mittente }, to: m.a, subject: m.oggetto, text: m.testo, html: m.html, headers: { 'Auto-Submitted': 'auto-generated', ...intestazioni } }).compile().build();
    const { stato, j } = await chiedi(`${basi.gmail}/gmail/v1/users/me/messages/send`, { authorization: `Bearer ${await accessoGmail(ctx, s.chiave)}` }, JSON.stringify({ raw: crudo.toString('base64url') }));
    if (stato === 401) { scordaGettone(); throw new ErroreEmailWeb('Gmail non riconosce l\'accesso.', stato); }
    if (stato !== 200) throw new ErroreEmailWeb(`Gmail ha rifiutato il messaggio (${stato}). ${dettaglio(j)}`.trim(), stato, stato === 400, stato === 403);
    return String(j.id ?? '');
  }
  if (s.fornitore === 'resend') {
    const { stato, j } = await chiedi(`${basi.resend}/emails`, { authorization: `Bearer ${s.chiave}` }, JSON.stringify({ from: `Scoutly <${s.mittente}>`, to: [m.a], subject: m.oggetto, html: m.html, text: m.testo, headers: intestazioni }));
    if (stato < 200 || stato > 299) throw new ErroreEmailWeb(`Resend ha rifiutato il messaggio (${stato}). ${dettaglio(j)}`.trim(), stato, stato === 422, stato === 401 || stato === 403);
    return String(j.id ?? '');
  }
  const { stato, j } = await chiedi(`${basi.brevo}/v3/smtp/email`, { 'api-key': s.chiave }, JSON.stringify({ sender: { name: 'Scoutly', email: s.mittente }, to: [{ email: m.a }], subject: m.oggetto, htmlContent: m.html, textContent: m.testo, ...(sicuro ? { headers: intestazioni } : {}) }));
  if (stato < 200 || stato > 299) throw new ErroreEmailWeb(`Brevo ha rifiutato il messaggio (${stato}). ${dettaglio(j)}`.trim(), stato, stato === 400, stato === 401 || stato === 403);
  return String(j.messageId ?? '');
}
