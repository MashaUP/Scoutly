// Casella Gmail finta: il poco di IMAP che serve a leggere, segnare e cancellare le lettere.

import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

export type LetteraFinta = { uid: number; sorgente: string; letta: boolean; quando: Date };

export class ImapFinto {
  lettere: LetteraFinta[] = [];
  accessi: string[] = [];
  password = 'abcdabcdabcdabcd';
  indirizzo = '';
  #uid = 100;
  readonly #server: Server = createServer((s) => this.#parla(s));

  async apri(): Promise<this> {
    await new Promise<void>((r) => this.#server.listen(0, '127.0.0.1', r));
    this.indirizzo = `127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return this;
  }
  chiudi(): Promise<void> { return new Promise((r) => this.#server.close(() => r())); }

  arriva(sorgente: string, quando = new Date(), letta = false): number {
    this.lettere.push({ uid: ++this.#uid, sorgente: sorgente.replace(/\r?\n/g, '\r\n'), letta, quando });
    return this.#uid;
  }

  #parla(s: Socket): void {
    s.on('error', () => {});
    const di = (r: string): void => void s.write(`${r}\r\n`);
    di('* OK [CAPABILITY IMAP4rev1 AUTH=PLAIN SASL-IR UIDPLUS] Gimap pronto');
    let resto = '';
    let attesa: ((riga: string) => void) | null = null;
    const giorno = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const data = (t: string): number => giorno(new Date(`${t.replace(/"/g, '')} UTC`));
    const insieme = (t: string): LetteraFinta[] => this.lettere.filter((l) => t.split(',').some((p) => { const [a, b] = p.split(':'); return b === undefined ? l.uid === Number(a) : l.uid >= Number(a) && l.uid <= (b === '*' ? Infinity : Number(b)); }));
    const n = (l: LetteraFinta): number => this.lettere.indexOf(l) + 1;
    const entra = (tag: string, base64: string): void => {
      const [, utente, password] = Buffer.from(base64, 'base64').toString('utf8').split('\0');
      this.accessi.push(utente!);
      di(password === this.password ? `${tag} OK fatto` : `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)`);
    };
    const comando = (riga: string): void => {
      const [, tag = '', nome = '', arg = ''] = riga.match(/^(\S+) (UID \S+|\S+) ?(.*)$/i) ?? [];
      switch (nome.toUpperCase()) {
        case 'CAPABILITY': di('* CAPABILITY IMAP4rev1 AUTH=PLAIN SASL-IR UIDPLUS'); return di(`${tag} OK fatto`);
        case 'AUTHENTICATE': { const dato = arg.split(' ')[1]; if (dato) return entra(tag, dato); attesa = (b) => entra(tag, b); return di('+ '); }
        case 'LOGIN': { const [u, p] = [...arg.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!); return entra(tag, Buffer.from(`\0${u}\0${p}`).toString('base64')); }
        case 'LIST': case 'LSUB': di('* LIST (\\HasNoChildren) "/" "INBOX"'); return di(`${tag} OK fatto`);
        case 'NAMESPACE': di('* NAMESPACE (("" "/")) NIL NIL'); return di(`${tag} OK fatto`);
        case 'SELECT': case 'EXAMINE': for (const r of [`* ${this.lettere.length} EXISTS`, '* 0 RECENT', '* FLAGS (\\Seen \\Deleted)', '* OK [PERMANENTFLAGS (\\Seen \\Deleted)] ok', '* OK [UIDVALIDITY 1] ok', `* OK [UIDNEXT ${this.#uid + 1}] ok`]) di(r); return di(`${tag} OK [READ-WRITE] fatto`);
        case 'UID SEARCH': {
          const dopo = arg.match(/\bSINCE (\S+)/i);
          const prima = arg.match(/\bBEFORE (\S+)/i);
          const trovate = this.lettere.filter((l) => (!/UNSEEN/i.test(arg) || !l.letta) && (!/(?<!UN)SEEN/i.test(arg) || l.letta) && (!dopo || giorno(l.quando) >= data(dopo[1]!)) && (!prima || giorno(l.quando) < data(prima[1]!)));
          di(`* SEARCH${trovate.map((l) => ` ${l.uid}`).join('')}`);
          return di(`${tag} OK fatto`);
        }
        case 'UID FETCH': {
          for (const l of insieme(arg.split(' ')[0]!)) {
            const testa = l.sorgente.slice(0, l.sorgente.indexOf('\r\n\r\n') + 4);
            const [voce, corpo] = /HEADER\.FIELDS/i.test(arg) ? [arg.match(/BODY(?:\.PEEK)?(\[HEADER\.FIELDS[^\]]*\])/i)![1]!, testa] : [/<0/.test(arg) ? '[]<0>' : '[]', l.sorgente];
            s.write(`* ${n(l)} FETCH (UID ${l.uid} BODY${voce} {${Buffer.byteLength(corpo)}}\r\n${corpo})\r\n`);
          }
          return di(`${tag} OK fatto`);
        }
        case 'UID STORE': for (const l of insieme(arg.split(' ')[0]!)) { if (/\\Seen/i.test(arg)) l.letta = true; if (/\\Deleted/i.test(arg)) (l as LetteraFinta & { via?: boolean }).via = true; } return di(`${tag} OK fatto`);
        case 'EXPUNGE': case 'UID EXPUNGE': this.lettere = this.lettere.filter((l) => !(l as LetteraFinta & { via?: boolean }).via); return di(`${tag} OK fatto`);
        case 'LOGOUT': di('* BYE ciao'); di(`${tag} OK fatto`); return void s.end();
        default: return di(`${tag} OK fatto`);
      }
    };
    s.on('data', (p) => {
      resto += p.toString('latin1');
      for (let i = resto.indexOf('\r\n'); i >= 0; i = resto.indexOf('\r\n')) {
        const riga = resto.slice(0, i);
        resto = resto.slice(i + 2);
        if (attesa) { const f = attesa; attesa = null; f(riga); } else if (riga) comando(riga);
      }
    });
  }
}
