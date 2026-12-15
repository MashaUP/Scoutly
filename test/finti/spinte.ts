// Servizio di notifiche finto: riceve quello che Scoutly manderebbe a Google, Mozilla, Apple o Microsoft e lo decifra come un browser.

import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import https from 'node:https';
import { connect, type AddressInfo } from 'node:net';

type Crea = typeof https.globalAgent.createConnection;

export class SpinteFinte {
  ricevute: { intestazioni: Record<string, unknown>; testo: Record<string, unknown> }[] = [];
  /** Codice da rispondere: 410 vuol dire «questo browser si è disiscritto». */
  stato = 201;
  indirizzo = '';
  readonly #chiavi = createECDH('prime256v1');
  readonly #segreto = randomBytes(16);
  readonly #vera: Crea = https.globalAgent.createConnection;
  readonly #server = createServer((q, s) => {
    const c: Buffer[] = [];
    q.on('data', (x: Buffer) => c.push(x));
    q.on('end', () => { this.ricevute.push({ intestazioni: q.headers, testo: JSON.parse(this.#decifra(Buffer.concat(c))) as Record<string, unknown> }); s.writeHead(this.stato).end(); });
  });

  async apri(): Promise<this> {
    this.#chiavi.generateKeys();
    await new Promise<void>((r) => this.#server.listen(0, '127.0.0.1', r));
    this.indirizzo = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}/spinta/1`;
    // La libreria parla solo HTTPS: verso questo computer, e solo nelle prove, la connessione resta in chiaro.
    https.globalAgent.createConnection = ((o: { host?: string; port?: number }, fatto?: never) => (o.host === '127.0.0.1' ? connect(Number(o.port), '127.0.0.1') : this.#vera.call(https.globalAgent, o as never, fatto as never))) as unknown as Crea;
    return this;
  }
  async chiudi(): Promise<void> {
    https.globalAgent.createConnection = this.#vera;
    this.#server.closeAllConnections();
    await new Promise<void>((r) => this.#server.close(() => r()));
  }
  get iscrizione(): { endpoint: string; keys: { p256dh: string; auth: string } } {
    return { endpoint: this.indirizzo, keys: { p256dh: this.#chiavi.getPublicKey('base64url'), auth: this.#segreto.toString('base64url') } };
  }

  /** RFC 8291: quello che fa il browser prima di svegliare il service worker. */
  #decifra(corpo: Buffer): string {
    const sale = corpo.subarray(0, 16);
    const n = corpo[20]!;
    const mittente = corpo.subarray(21, 21 + n);
    const hkdf = (chiave: Buffer, s: Buffer, info: Buffer, quanti: number): Buffer => Buffer.from(hkdfSync('sha256', chiave, s, info, quanti));
    const base = hkdf(this.#chiavi.computeSecret(mittente), this.#segreto, Buffer.concat([Buffer.from('WebPush: info\0'), this.#chiavi.getPublicKey(), mittente]), 32);
    const cifrato = corpo.subarray(21 + n);
    const d = createDecipheriv('aes-128-gcm', hkdf(base, sale, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hkdf(base, sale, Buffer.from('Content-Encoding: nonce\0'), 12));
    d.setAuthTag(cifrato.subarray(-16));
    const chiaro = Buffer.concat([d.update(cifrato.subarray(0, -16)), d.final()]);
    return chiaro.subarray(0, chiaro.lastIndexOf(2)).toString('utf8');
  }
}
