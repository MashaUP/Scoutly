// Da dove partono le email: un servizio via HTTPS se c'è (email-web.ts), altrimenti il Gmail di Scoutly con la password per le app (SMTP).

import nodemailer, { type Transporter } from 'nodemailer';
import type { Contesto } from '../contesto.ts';
import { ErroreEmailWeb, spedisciWeb } from './email-web.ts';

export type Messaggio = { a: string; oggetto: string; testo: string; html: string; disiscrivi?: string | null };

let posta: { chiave: string; t: Transporter } | null = null;

async function trasporto(ctx: Contesto, prova?: { indirizzo: string; password: string }): Promise<{ t: Transporter; da: string }> {
  const g = prova ?? (await ctx.servizi()).gmail;
  if (!g) throw new Error('La posta non è configurata');
  const { host, porta, tls } = ctx.cfg.gmail.smtp;
  const crea = (): Transporter => nodemailer.createTransport({
    host, port: porta, secure: tls, ignoreTLS: !tls, auth: tls ? { user: g.indirizzo, pass: g.password } : undefined,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000, disableFileAccess: true, disableUrlAccess: true,
  });
  if (prova) return { t: crea(), da: g.indirizzo };
  const chiave = `${host}:${porta}:${g.indirizzo}:${g.password}`;
  if (posta?.chiave !== chiave) { posta?.t.close(); posta = { chiave, t: crea() }; }
  return { t: posta.t, da: g.indirizzo };
}

/** Il server non può spedire posta (per esempio Railway gratuito): l'errore lo dice chiaro, senza tentativi alla cieca. */
export class InvioChiuso extends Error {
  constructor() { super('Su questo server l\'invio di email è chiuso: Scoutly legge la casella ma non può spedire.'); }
}

/** Le email possono partire davvero da qui? Se no non si mettono nemmeno in fila: un avviso che non può partire non è un avviso perso. */
export async function postaPronta(ctx: Contesto): Promise<boolean> {
  const s = await ctx.servizi();
  return s.emailWeb !== null || (s.gmail !== null && !s.gmailSoloLettura);
}

export async function spedisci(ctx: Contesto, m: Messaggio): Promise<string> {
  const s = await ctx.servizi();
  if (s.emailWeb) return spedisciWeb(ctx, s.emailWeb, m);
  if (s.gmailSoloLettura) throw new InvioChiuso();
  const { t, da } = await trasporto(ctx);
  const sicuro = m.disiscrivi?.startsWith('https://') ? m.disiscrivi : null;
  const r = await t.sendMail({
    from: { name: 'Scoutly', address: da }, to: m.a, subject: m.oggetto, text: m.testo, html: m.html,
    headers: { 'Auto-Submitted': 'auto-generated', ...(sicuro ? { 'List-Unsubscribe': `<${sicuro}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {}) },
  }) as { messageId: string };
  return r.messageId;
}

/** Controlla indirizzo e password prima di salvarli. */
export async function provaPosta(ctx: Contesto, indirizzo: string, password: string): Promise<void> {
  const { t } = await trasporto(ctx, { indirizzo, password });
  try { await t.verify(); } finally { t.close(); }
}

/** Errori che non passano riprovando: indirizzo inesistente, casella rifiutata. */
export const rifiutoDefinitivo = (e: unknown): boolean => {
  if (e instanceof ErroreEmailWeb) return e.definitivo;
  const c = (e as { responseCode?: number }).responseCode;
  return typeof c === 'number' && [510, 511, 512, 550, 551, 553].includes(c);
};
