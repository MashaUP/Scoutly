// Telegram finto: le chiamate che usa Scoutly, con le risposte della Bot API.

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Chiamata = { metodo: string; corpo: Record<string, unknown>; quando: number };
export const TOKEN_FINTO = '123456789:AAFintoFintoFintoFintoFintoFintoFin';

export class TelegramFinto {
  chiamate: Chiamata[] = [];
  coda: object[] = [];
  /** Metodo → errore da dare (una volta per voce). */
  errori: { metodo: string; codice: number; descrizione: string; parametri?: object }[] = [];
  base = '';
  #n = 1000;
  #u = 1;
  readonly #server = createServer((q, s) => {
    let t = '';
    q.on('data', (p) => { t += p; });
    q.on('end', () => {
      const m = q.url!.match(/^\/bot([^/]+)\/(\w+)/);
      const manda = (stato: number, j: object): void => void s.writeHead(stato, { 'content-type': 'application/json' }).end(JSON.stringify(j));
      if (!m || m[1] !== TOKEN_FINTO) return manda(401, { ok: false, error_code: 401, description: 'Unauthorized' });
      const metodo = m[2]!;
      const corpo = t ? (JSON.parse(t) as Record<string, unknown>) : {};
      if (metodo === 'getUpdates') {
        const da = Number(corpo.offset ?? 0);
        const pronti = this.coda.filter((x) => (x as { update_id: number }).update_id >= da);
        if (pronti.length) return manda(200, { ok: true, result: pronti });
        // Anche il vero Telegram tiene aperta la richiesta: qui poco, per non rallentare le prove.
        setTimeout(() => manda(200, { ok: true, result: this.coda.filter((x) => (x as { update_id: number }).update_id >= da) }), 150);
        return undefined;
      }
      this.chiamate.push({ metodo, corpo, quando: performance.now() });
      const e = this.errori.findIndex((x) => x.metodo === metodo);
      if (e >= 0) { const [x] = this.errori.splice(e, 1); return manda(x!.codice, { ok: false, error_code: x!.codice, description: x!.descrizione, ...(x!.parametri ? { parameters: x!.parametri } : {}) }); }
      if (metodo === 'getMe') return manda(200, { ok: true, result: { id: 1, is_bot: true, username: 'ScoutlyProvaBot', first_name: 'Scoutly' } });
      if (metodo.startsWith('send')) return manda(200, { ok: true, result: { message_id: ++this.#n, chat: { id: corpo.chat_id } } });
      return manda(200, { ok: true, result: true });
    });
  });

  async apri(): Promise<this> {
    await new Promise<void>((r) => this.#server.listen(0, '127.0.0.1', r));
    this.base = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return this;
  }
  chiudi(): Promise<void> { this.#server.closeAllConnections(); return new Promise((r) => void this.#server.close(() => r())); }

  scrive(testo: string, chat: object = { id: 555, type: 'private', first_name: 'Andrea' }, da: object = { id: 555, first_name: 'Andrea' }): void {
    this.coda.push({ update_id: this.#u++, message: { message_id: ++this.#n, chat, from: da, text: testo } });
  }
  preme(dati: string, messaggio = 1, chat: object = { id: 555, type: 'private' }, da: object = { id: 555, first_name: 'Andrea' }): void {
    this.coda.push({ update_id: this.#u++, callback_query: { id: `q${this.#u}`, from: da, data: dati, message: { message_id: messaggio, chat } } });
  }
  esce(chat: object): void { this.coda.push({ update_id: this.#u++, my_chat_member: { chat, new_chat_member: { status: 'kicked' } } }); }
  di(metodo: string): Chiamata[] { return this.chiamate.filter((c) => c.metodo === metodo); }
  /** I messaggi arrivati in una chat, in ordine. */
  in(chat: string): Chiamata[] { return this.chiamate.filter((c) => c.metodo.startsWith('send') && String(c.corpo.chat_id) === chat); }
  ultimo(metodo: string): Record<string, unknown> { return this.di(metodo).at(-1)?.corpo ?? {}; }
  pulsanti(c: Record<string, unknown>): { text: string; url?: string; callback_data?: string }[] { return ((c.reply_markup as { inline_keyboard?: object[][] } | undefined)?.inline_keyboard ?? []).flat() as { text: string }[]; }
}
