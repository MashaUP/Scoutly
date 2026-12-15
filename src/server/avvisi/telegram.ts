// Le poche chiamate a Telegram che servono, senza librerie.

import type { Contesto } from '../contesto.ts';

export class ErroreTelegram extends Error {
  readonly codice: number;
  readonly attesaSec: number | null;
  readonly nuovaChat: string | null;
  constructor(codice: number, descrizione: string, attesaSec: number | null = null, nuovaChat: string | null = null) {
    super(descrizione);
    this.name = 'ErroreTelegram';
    this.codice = codice;
    this.attesaSec = attesaSec;
    this.nuovaChat = nuovaChat;
  }
  /** La persona ha bloccato il bot, o il gruppo non c'è più: riprovare non serve. */
  get definitivo(): boolean {
    return this.codice === 403 || /chat not found|user is deactivated|bot was kicked|group chat was deleted|not enough rights/i.test(this.message);
  }
}

export async function telegram<T>(ctx: Contesto, metodo: string, corpo: Record<string, unknown> = {}, opzioni: { token?: string; attesaMs?: number; segnale?: AbortSignal } = {}): Promise<T> {
  const token = opzioni.token ?? (await ctx.servizi()).telegram;
  if (!token) throw new ErroreTelegram(0, 'Telegram non è configurato');
  const tempo = AbortSignal.timeout(opzioni.attesaMs ?? 15_000);
  let r: Response;
  try {
    r = await fetch(`${ctx.cfg.telegram.api}/bot${token}/${metodo}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo),
      signal: opzioni.segnale ? AbortSignal.any([tempo, opzioni.segnale]) : tempo,
    });
  } catch {
    // L'indirizzo contiene il token: l'errore originale non deve finire nei registri.
    throw new ErroreTelegram(0, tempo.aborted ? 'Telegram non ha risposto in tempo' : 'Telegram non è raggiungibile');
  }
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string; parameters?: { retry_after?: number; migrate_to_chat_id?: number } };
  if (!j.ok) throw new ErroreTelegram(r.status, j.description ?? `Errore ${r.status}`, j.parameters?.retry_after ?? null, j.parameters?.migrate_to_chat_id ? String(j.parameters.migrate_to_chat_id) : null);
  return j.result as T;
}

export type Pulsante = { text: string; url?: string; callback_data?: string };

export const manda = (ctx: Contesto, chat: string, html: string, pulsanti: Pulsante[][] = [], altro: Record<string, unknown> = {}): Promise<{ message_id: number }> =>
  telegram(ctx, 'sendMessage', { chat_id: chat, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...(pulsanti.length ? { reply_markup: { inline_keyboard: pulsanti } } : {}), ...altro });

export async function modifica(ctx: Contesto, chat: string, messaggio: string | number, html: string, pulsanti: Pulsante[][] = [], conFoto = false): Promise<void> {
  const corpo = { chat_id: chat, message_id: Number(messaggio), parse_mode: 'HTML', reply_markup: { inline_keyboard: pulsanti } };
  try {
    if (conFoto) await telegram(ctx, 'editMessageCaption', { ...corpo, caption: html });
    else await telegram(ctx, 'editMessageText', { ...corpo, text: html, link_preview_options: { is_disabled: true } });
  } catch (e) {
    // «message is not modified»: qualcuno ha toccato due volte lo stesso pulsante.
    if (!(e instanceof ErroreTelegram && /not modified/i.test(e.message))) throw e;
  }
}

let nomeBot: { token: string; nome: string } | null = null;
export async function nomeDelBot(ctx: Contesto): Promise<string | null> {
  const { telegram: token } = await ctx.servizi();
  if (!token) return null;
  if (nomeBot?.token === token) return nomeBot.nome;
  const io = await telegram<{ username: string }>(ctx, 'getMe', {}, { token });
  nomeBot = { token, nome: io.username };
  return io.username;
}
