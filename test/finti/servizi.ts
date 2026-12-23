// I servizi di posta via HTTPS e WhatsApp, finti: rispondono come dicono le documentazioni ufficiali (lette il 23/12/2026).
// DEDOTTO, non visto sul vero: il testo degli errori. Le forme delle richieste e delle risposte riuscite vengono dalle guide.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type RichiestaFinta = { metodo: string; percorso: string; intestazioni: IncomingMessage['headers']; corpo: string; j: Record<string, unknown> };
export class ServiziFinti {
  richieste: RichiestaFinta[] = [];
  /** Lo stato con cui rispondere alle prossime richieste, invece di accettarle. */
  rifiuta: { stato: number; corpo: unknown } | null = null;
  /** Il permesso di Gmail non vale più. */
  permessoTolto = false;
  base = '';
  readonly #s = createServer((q, r) => {
    const pezzi: Buffer[] = [];
    q.on('data', (d: Buffer) => pezzi.push(d)).on('end', () => this.#rispondi(q, r, Buffer.concat(pezzi).toString('utf8')));
  });
  async apri(): Promise<this> {
    await new Promise<void>((r) => this.#s.listen(0, '127.0.0.1', r));
    this.base = `http://127.0.0.1:${(this.#s.address() as AddressInfo).port}`;
    return this;
  }
  chiudi(): Promise<void> { this.#s.closeAllConnections(); return new Promise((r) => void this.#s.close(() => r())); }
  di(percorso: string): RichiestaFinta[] { return this.richieste.filter((x) => x.percorso.startsWith(percorso)); }

  #rispondi(q: IncomingMessage, r: ServerResponse, corpo: string): void {
    const percorso = q.url!;
    let j: Record<string, unknown> = {};
    try { j = JSON.parse(corpo) as Record<string, unknown>; } catch { /* un modulo, o niente */ }
    this.richieste.push({ metodo: q.method!, percorso, intestazioni: q.headers, corpo, j });
    const manda = (stato: number, x: unknown): void => void r.writeHead(stato, { 'content-type': 'application/json' }).end(JSON.stringify(x));
    if (percorso === '/token') return this.permessoTolto ? manda(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }) : manda(200, { access_token: 'accesso-finto', expires_in: 3599, scope: 'https://www.googleapis.com/auth/gmail.send', token_type: 'Bearer' });
    if (this.rifiuta) return manda(this.rifiuta.stato, this.rifiuta.corpo);
    if (percorso === '/emails') return manda(200, { id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
    if (percorso === '/v3/smtp/email') return manda(201, { messageId: '<202612.1@smtp-relay.finto>' });
    if (percorso === '/gmail/v1/users/me/messages/send') return q.headers.authorization === 'Bearer accesso-finto' ? manda(200, { id: '18f', threadId: '18f', labelIds: ['SENT'] }) : manda(401, { error: { code: 401, message: 'Invalid Credentials' } });
    // Un modello «Authentication» senza il codice anche nel pulsante viene rifiutato (guida «Copy code authentication templates», giugno 2026).
    const t = j.template as { name?: string; components?: { type: string; sub_type?: string; index?: string; parameters: { text: string }[] }[] } | undefined;
    if (t?.name === 'scoutly_conferma') {
      const [testo, pulsante] = [t.components?.find((c) => c.type === 'body'), t.components?.find((c) => c.type === 'button' && c.sub_type === 'url' && c.index === '0')];
      if (!pulsante || pulsante.parameters[0]?.text !== testo?.parameters[0]?.text) return manda(400, { error: { message: '(#131008) Required parameter is missing', code: 131008 } });
    }
    if (/^\/v\d+\.\d\/\d+\/messages$/.test(percorso)) return manda(200, { messaging_product: 'whatsapp', contacts: [{ input: j.to, wa_id: j.to }], messages: [{ id: `wamid.${this.richieste.length}` }] });
    if (/^\/v\d+\.\d\/\d+\?fields=/.test(percorso)) return manda(200, { display_phone_number: '+39 06 1234567', verified_name: 'Scoutly', id: '1' });
    return manda(404, { error: 'non trovato' });
  }
}
