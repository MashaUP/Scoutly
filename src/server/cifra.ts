// Cifratura dei segreti nel database e impronte dei codici monouso.

import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

export const casuale = (byte = 32): string => randomBytes(byte).toString('base64url');
export const impronta = (testo: string): string => createHash('sha256').update(testo).digest('hex');

export class Cassaforte {
  readonly #chiave: Buffer;
  readonly #firma: Buffer;

  constructor(chiave: string) {
    const b = Buffer.from(chiave, 'base64');
    if (b.length < 32) throw new Error('SCOUTLY_CHIAVE deve contenere almeno 32 byte in base64. Creane una con: openssl rand -base64 32');
    this.#chiave = Buffer.from(hkdfSync('sha256', b, '', 'scoutly/cifra/1', 32));
    this.#firma = Buffer.from(hkdfSync('sha256', b, '', 'scoutly/firma/1', 32));
  }

  chiudi(testo: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.#chiave, iv);
    const corpo = Buffer.concat([c.update(testo, 'utf8'), c.final()]);
    return `1.${Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64url')}`;
  }

  apri(chiuso: string): string {
    const b = Buffer.from(chiuso.slice(2), 'base64url');
    if (!chiuso.startsWith('1.') || b.length < 28) throw new Error('Segreto illeggibile');
    const d = createDecipheriv('aes-256-gcm', this.#chiave, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  }

  /** Biglietto firmato con scadenza: serve per i link nelle email, che funzionano senza accesso. */
  firma(dati: Record<string, string>, giorni: number): string {
    const corpo = Buffer.from(JSON.stringify({ ...dati, s: Math.floor(Date.now() / 1000) + giorni * 86400 })).toString('base64url');
    return `${corpo}.${createHmac('sha256', this.#firma).update(corpo).digest('base64url').slice(0, 32)}`;
  }

  verifica(biglietto: string): Record<string, string> | null {
    const [corpo, segno] = biglietto.split('.');
    if (!corpo || !segno) return null;
    const atteso = createHmac('sha256', this.#firma).update(corpo).digest('base64url').slice(0, 32);
    if (segno.length !== atteso.length || !timingSafeEqual(Buffer.from(segno), Buffer.from(atteso))) return null;
    try {
      const { s, ...dati } = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8')) as Record<string, string> & { s: number };
      return Number(s) * 1000 > Date.now() ? (dati as Record<string, string>) : null;
    } catch {
      return null;
    }
  }
}
