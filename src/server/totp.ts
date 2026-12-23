// Codici a sei cifre che cambiano ogni 30 secondi (RFC 6238), come li mostrano Google Authenticator e le altre app.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const PASSO_SEC = 30;

export function base32(b: Uint8Array): string {
  let bit = ''; for (const x of b) bit += x.toString(2).padStart(8, '0');
  return (bit.match(/.{1,5}/g) ?? []).map((g) => ALFABETO[parseInt(g.padEnd(5, '0'), 2)]).join('');
}
export function daBase32(s: string): Buffer {
  const bit = [...s.toUpperCase().replace(/[^A-Z2-7]/g, '')].map((c) => ALFABETO.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bit.match(/.{8}/g) ?? []).map((g) => parseInt(g, 2)));
}
export const nuovoSegreto = (): string => base32(randomBytes(20));

export function codice(segreto: string, passo: number): string {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(passo));
  const h = createHmac('sha1', daBase32(segreto)).update(b).digest();
  const o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export const passoDi = (ora: Date): number => Math.floor(ora.getTime() / 1000 / PASSO_SEC);

/** Il passo del codice, se è giusto: si accetta quello di adesso, il precedente e il successivo, mai uno già usato. */
export function verifica(segreto: string, scritto: string, ora: Date, ultimo: number | null): number | null {
  const s = scritto.replace(/\s/g, '');
  if (!/^\d{6}$/.test(s)) return null;
  for (const d of [0, -1, 1]) {
    const p = passoDi(ora) + d;
    if (ultimo !== null && p <= ultimo) continue;
    if (timingSafeEqual(Buffer.from(codice(segreto, p)), Buffer.from(s))) return p;
  }
  return null;
}

export const indirizzoApp = (segreto: string, email: string): string => `otpauth://totp/Scoutly:${encodeURIComponent(email)}?secret=${segreto}&issuer=Scoutly&algorithm=SHA1&digits=6&period=${PASSO_SEC}`;
