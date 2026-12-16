// Le poche chiamate a Telegram che servono, senza librerie.

import { setTimeout as aspetta } from 'node:timers/promises';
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

// ── Ritmo ────────────────────────────────────────────────────────────────────────────────────────────────────
// Per ogni chat: da quando è libera e fino a quando Telegram ha chiesto di tacere. In memoria, perché solo un processo
// consegna; dopo un riavvio, al peggio, si prende un altro rifiuto.

type Ritmo = { libera: number; tace: number };
const RITMI = new WeakMap<Contesto, Map<string, Ritmo>>();
const TRA_CHAT_MS = 40; // in tutto Telegram accetta circa trenta messaggi al secondo

function ritmo(ctx: Contesto, chat: string): Ritmo {
  let chats = RITMI.get(ctx);
  if (!chats) RITMI.set(ctx, chats = new Map());
  let r = chats.get(chat);
  if (!r) {
    if (chats.size > 5000) for (const [k, v] of chats) if (v.libera < Date.now() && v.tace < ctx.ora().getTime()) chats.delete(k);
    chats.set(chat, r = { libera: 0, tace: 0 });
  }
  return r;
}

async function posto(r: Ritmo, spazio: number): Promise<void> {
  const adesso = Date.now();
  const mio = Math.max(adesso, r.libera);
  r.libera = mio + spazio;
  if (mio > adesso) await aspetta(mio - adesso);
}

/** Fino a quando questa chat deve tacere, se Telegram lo ha chiesto. */
export function taceFino(ctx: Contesto, chat: string): Date | null {
  const { tace } = ritmo(ctx, chat);
  return tace > ctx.ora().getTime() ? new Date(tace) : null;
}

/** Non chiama nemmeno: insistere durante l'attesa la allunga. */
function seTace(ctx: Contesto, chat: string): void {
  const fino = taceFino(ctx, chat);
  if (fino) throw new ErroreTelegram(429, 'Telegram ha chiesto di aspettare: riprovo tra poco', Math.ceil((fino.getTime() - ctx.ora().getTime()) / 1000));
}

export async function telegram<T>(ctx: Contesto, metodo: string, corpo: Record<string, unknown> = {}, opzioni: { token?: string; attesaMs?: number; segnale?: AbortSignal } = {}): Promise<T> {
  const token = opzioni.token ?? (await ctx.servizi()).telegram;
  if (!token) throw new ErroreTelegram(0, 'Telegram non è configurato');
  const chat = corpo.chat_id === undefined ? null : String(corpo.chat_id);
  if (chat) {
    seTace(ctx, chat);
    if (metodo.startsWith('send')) {
      const { spazioMs } = ctx.cfg.telegram;
      const r = ritmo(ctx, chat);
      const spazio = chat.startsWith('-') ? spazioMs.gruppo : spazioMs.chat; // gli id dei gruppi sono negativi
      await posto(r, spazio);
      if (spazioMs.chat) await posto(ritmo(ctx, '*'), TRA_CHAT_MS);
      // Se il turno di tutti ha fatto slittare questo messaggio, il prossimo si conta da adesso.
      r.libera = Math.max(r.libera, Date.now() + spazio);
      seTace(ctx, chat);
    }
  }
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
  if (chat && r.status === 429) ritmo(ctx, chat).tace = ctx.ora().getTime() + ((j.parameters?.retry_after ?? 30) + 1) * 1000;
  else if (chat) ritmo(ctx, chat).tace = 0;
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
