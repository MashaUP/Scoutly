// Server di posta finto: tiene i messaggi invece di consegnarli.

import { simpleParser, type ParsedMail } from 'mailparser';
import { SMTPServer } from 'smtp-server';
import type { AddressInfo } from 'node:net';

export class PostaFinta {
  messaggi: { a: string[]; m: ParsedMail }[] = [];
  /** Codice SMTP con cui rifiutare i prossimi invii. */
  rifiuta: number | null = null;
  indirizzo = '';
  readonly #s = new SMTPServer({
    authOptional: true, disabledCommands: ['STARTTLS'], logger: false,
    onRcptTo: (_a, _s, fatto) => { if (this.rifiuta) fatto(Object.assign(new Error('no'), { responseCode: this.rifiuta })); else fatto(); },
    onData: (flusso, sessione, fatto) => {
      simpleParser(flusso).then((m) => { this.messaggi.push({ a: sessione.envelope.rcptTo.map((r) => r.address), m }); fatto(); }, fatto);
    },
  });
  async apri(): Promise<this> {
    await new Promise<void>((r) => this.#s.listen(0, '127.0.0.1', () => r()));
    this.indirizzo = `127.0.0.1:${(this.#s.server.address() as AddressInfo).port}`;
    return this;
  }
  chiudi(): Promise<void> { return new Promise((r) => this.#s.close(() => r())); }
  per(a: string): ParsedMail[] { return this.messaggi.filter((x) => x.a.includes(a)).map((x) => x.m); }
}
