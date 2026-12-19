// I gruppi Telegram letti con l'account di chi usa Scoutly (0.6.0). Qui c'è solo il collegamento con Telegram
// (MTProto, con la libreria teleproto, il seguito mantenuto di GramJS): il resto di Scoutly parla con l'interfaccia
// `ClientTelegram`, che nelle prove è finta.
// NON PROVATO SUL VERO: questo file non ha mai parlato con Telegram. Ogni chiamata apre la connessione con la sessione
// salvata e la chiude alla fine: niente resta collegato tra un giro e l'altro.

import { Api, TelegramClient } from 'teleproto';
import { FloodWaitError, RPCError } from 'teleproto/errors';
import { Logger, LogLevel } from 'teleproto/extensions/Logger.js';
import { returnBigInt } from 'teleproto/Helpers.js';
import { computeCheck } from 'teleproto/Password.js';
import { StringSession } from 'teleproto/sessions';
import { ErroreTelegramGruppi, type ChatTelegram, type ClientTelegram, type RisultatoChat, type TipoErrore } from './telegram-client.ts';

export type { ChatTelegram, ClientTelegram } from './telegram-client.ts';

const SESSIONE = ['AUTH_KEY_UNREGISTERED', 'SESSION_REVOKED', 'SESSION_EXPIRED', 'USER_DEACTIVATED', 'USER_DEACTIVATED_BAN', 'AUTH_KEY_DUPLICATED', 'AUTH_KEY_INVALID'];

/** Gli errori di Telegram, in parole e per tipo: chi chiama decide se riprovare, aspettare o chiedere un nuovo accesso. */
export function traduci(e: unknown): ErroreTelegramGruppi {
  if (e instanceof ErroreTelegramGruppi) return e;
  if (e instanceof FloodWaitError) return new ErroreTelegramGruppi('attesa', `Telegram chiede di aspettare ${e.seconds} secondi.`, e.seconds);
  const m = e instanceof RPCError ? e.errorMessage : String((e as Error)?.message ?? e);
  if (/^API_ID_(INVALID|PUBLISHED_FLOOD)/.test(m)) return new ErroreTelegramGruppi('app', 'Telegram non accetta l\'app di Scoutly: chi gestisce Scoutly controlli id e hash in Gestione.');
  if (/^PHONE_NUMBER_(INVALID|BANNED|FLOOD|UNOCCUPIED)/.test(m)) return new ErroreTelegramGruppi('telefono', m === 'PHONE_NUMBER_BANNED' ? 'Telegram non accetta questo numero.' : 'Il numero non va: scrivilo con il prefisso, per esempio +39 333 1234567.');
  if (/^PHONE_CODE_(INVALID|EMPTY)/.test(m)) return new ErroreTelegramGruppi('codice', 'Il codice non è giusto: controllalo nell\'app Telegram.');
  if (m === 'PHONE_CODE_EXPIRED') return new ErroreTelegramGruppi('codice', 'Il codice è scaduto: chiedine uno nuovo.');
  if (m === 'PASSWORD_HASH_INVALID') return new ErroreTelegramGruppi('password', 'La password della verifica in due passaggi non è giusta.');
  if (SESSIONE.includes(m)) return new ErroreTelegramGruppi('sessione', 'Telegram ha chiuso l\'accesso di Scoutly: collegalo di nuovo.');
  if (/^(CHANNEL_PRIVATE|CHAT_FORBIDDEN|CHANNEL_INVALID|CHAT_ID_INVALID|PEER_ID_INVALID)/.test(m)) return new ErroreTelegramGruppi('chat', 'Questo gruppo non si può più leggere: forse ne sei uscito.');
  if (/ECONN|ETIMEDOUT|ENOTFOUND|timeout|TIMEOUT|disconnect/i.test(m)) return new ErroreTelegramGruppi('rete', 'Telegram non risponde: riprovo tra poco.');
  return new ErroreTelegramGruppi('altro', `Telegram: ${m.slice(0, 120)}`);
}

const nomeDi = (u: Api.TypeUser | undefined): string => (u instanceof Api.User ? [u.firstName, u.lastName].filter(Boolean).join(' ') || 'il tuo account' : 'il tuo account');

function peer(c: ChatTelegram): Api.TypeInputPeer {
  if (c.tipo === 'gruppo') return new Api.InputPeerChat({ chatId: returnBigInt(c.id) });
  return new Api.InputPeerChannel({ channelId: returnBigInt(c.id), accessHash: returnBigInt(c.hash ?? '0') });
}

const FERMA_TUTTO: TipoErrore[] = ['sessione', 'attesa', 'rete'];

/** Il client vero: l'app registrata su my.telegram.org (id e hash) da chi gestisce Scoutly. */
export function clientVero(app: { id: number; hash: string }): ClientTelegram {
  const credenziali = { apiId: app.id, apiHash: app.hash };
  // Ogni chiamata ha un limite di tempo: allo scadere la connessione si chiude e il giro dopo riprova.
  const con = async <T>(sessione: string, lavoro: (c: TelegramClient) => Promise<T>, limiteMs = 60_000): Promise<T> => {
    const c = new TelegramClient(new StringSession(sessione), app.id, app.hash, { connectionRetries: 2, requestRetries: 2, baseLogger: new Logger(LogLevel.NONE), timeout: 20 });
    let timer: NodeJS.Timeout | undefined;
    const scaduto = new Promise<never>((_, no) => { timer = setTimeout(() => no(new ErroreTelegramGruppi('rete', 'Telegram non ha risposto in tempo: riprovo tra poco.')), limiteMs); });
    try {
      return await Promise.race([(async () => { await c.connect(); return lavoro(c); })(), scaduto]);
    } catch (e) { throw traduci(e); } finally {
      clearTimeout(timer);
      await c.destroy().catch(() => {});
    }
  };
  const salva = (c: TelegramClient): string => (c.session as StringSession).save();
  return {
    chiediCodice: (telefono) => con('', async (c) => {
      const r = await c.sendCode(credenziali, telefono);
      return { sessione: salva(c), hash: r.phoneCodeHash };
    }),
    accedi: (sessione, telefono, hash, codice) => con(sessione, async (c) => {
      try {
        const r = await c.invoke(new Api.auth.SignIn({ phoneNumber: telefono, phoneCodeHash: hash, phoneCode: codice }));
        if (r instanceof Api.auth.AuthorizationSignUpRequired) throw new ErroreTelegramGruppi('telefono', 'Questo numero non ha un account Telegram.');
        return { sessione: salva(c), nome: nomeDi(r.user) };
      } catch (e) {
        if (!(e instanceof RPCError) || e.errorMessage !== 'SESSION_PASSWORD_NEEDED') throw e;
        const conti = await c.invoke(new Api.account.GetPassword()).catch(() => null);
        return { serve: 'password' as const, sessione: salva(c), suggerimento: conti?.hint ?? null };
      }
    }),
    password: (sessione, password) => con(sessione, async (c) => {
      const conti = await c.invoke(new Api.account.GetPassword());
      const r = await c.invoke(new Api.auth.CheckPassword({ password: await computeCheck(conti, password) }));
      return { sessione: salva(c), nome: nomeDi((r as Api.auth.Authorization).user) };
    }),
    chat: (sessione) => con(sessione, async (c) => {
      const fuori: ChatTelegram[] = [];
      for (const d of await c.getDialogs({ limit: 500 })) {
        const e = d.entity;
        if (e instanceof Api.Channel && !e.left) fuori.push({ id: e.id.toString(), tipo: e.megagroup ? 'supergruppo' : 'canale', hash: e.accessHash?.toString() ?? null, titolo: e.title, username: e.username ?? null });
        else if (e instanceof Api.Chat && !e.left && !e.deactivated) fuori.push({ id: e.id.toString(), tipo: 'gruppo', hash: null, titolo: e.title, username: null });
      }
      return fuori;
    }),
    leggi: (sessione, letture, quanti) => con(sessione, async (c) => {
      const fuori: RisultatoChat[] = [];
      for (const { chat, dopo } of letture) {
        try {
          if (dopo === null) {
            fuori.push({ id: chat.id, ultimo: (await c.getMessages(peer(chat), { limit: 1 }))[0]?.id ?? 0, messaggi: [] });
            continue;
          }
          const r = await c.getMessages(peer(chat), { minId: dopo, limit: quanti, reverse: true });
          const ultimo = Math.max(dopo, ...r.map((m) => m.id));
          const messaggi = r.filter((m) => m instanceof Api.Message && m.id > dopo && typeof m.message === 'string' && m.message.trim())
            .map((m) => ({ id: m.id, testo: (m as Api.Message).message, data: new Date((m as Api.Message).date * 1000) }))
            .sort((a, b) => a.id - b.id);
          fuori.push({ id: chat.id, ultimo, messaggi });
        } catch (e) {
          const t = traduci(e);
          if (FERMA_TUTTO.includes(t.tipo)) throw t;
          fuori.push({ id: chat.id, errore: t });
        }
      }
      return fuori;
    }),
    esci: (sessione) => con(sessione, async (c) => { await c.invoke(new Api.auth.LogOut()); }, 15_000),
  };
}
