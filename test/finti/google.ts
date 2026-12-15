// Accesso con Google finto: la stessa strada a tre passi (pagina, codice, token), con gli stessi controlli dalla parte di Google.

import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Persona = { sub: string; email: string; nome: string; verificata?: boolean };

export class GoogleFinto {
  persona: Persona = { sub: '1001', email: 'andrea@prova.it', nome: 'Andrea' };
  /** Cambia i dati del token prima di consegnarlo: per provare identità sbagliate. */
  trucca: (token: Record<string, unknown>) => Record<string, unknown> = (t) => t;
  rifiuta = false;
  base = '';
  readonly #codici = new Map<string, { sfida: string; nonce: string; cliente: string; ritorno: string; persona: Persona }>();
  readonly #server = createServer((q, s) => {
    const u = new URL(q.url!, this.base);
    if (u.pathname === '/o/oauth2/v2/auth') {
      const p = u.searchParams;
      const ritorno = new URL(p.get('redirect_uri')!);
      ritorno.searchParams.set('state', p.get('state')!);
      if (this.rifiuta) ritorno.searchParams.set('error', 'access_denied');
      else {
        const codice = randomBytes(12).toString('hex');
        this.#codici.set(codice, { sfida: p.get('code_challenge')!, nonce: p.get('nonce')!, cliente: p.get('client_id')!, ritorno: p.get('redirect_uri')!, persona: this.persona });
        ritorno.searchParams.set('code', codice);
      }
      return void s.writeHead(302, { location: ritorno.href }).end();
    }
    if (u.pathname !== '/token') return void s.writeHead(404).end();
    let t = '';
    q.on('data', (x) => { t += x; });
    q.on('end', () => {
      const b = new URLSearchParams(t);
      const c = this.#codici.get(b.get('code') ?? '');
      this.#codici.delete(b.get('code') ?? '');
      const giusto = c && b.get('client_secret') === 'segreto-finto' && b.get('redirect_uri') === c.ritorno && createHash('sha256').update(b.get('code_verifier') ?? '').digest('base64url') === c.sfida;
      if (!giusto) return void s.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"invalid_grant"}');
      const io = this.trucca({ iss: this.base, aud: c.cliente, exp: Math.floor(Date.now() / 1000) + 3600, nonce: c.nonce, sub: c.persona.sub, email: c.persona.email, email_verified: c.persona.verificata ?? true, given_name: c.persona.nome });
      const pezzo = (x: object): string => Buffer.from(JSON.stringify(x)).toString('base64url');
      return void s.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id_token: `${pezzo({ alg: 'none' })}.${pezzo(io)}.firma` }));
    });
    return undefined;
  });
  async apri(): Promise<this> {
    await new Promise<void>((r) => this.#server.listen(0, '127.0.0.1', r));
    this.base = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return this;
  }
  chiudi(): Promise<void> { this.#server.closeAllConnections(); return new Promise((r) => void this.#server.close(() => r())); }
}
