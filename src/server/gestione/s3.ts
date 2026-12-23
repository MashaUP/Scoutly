// Il minimo per un magazzino compatibile con S3 (Railway Buckets, Cloudflare R2, Backblaze B2, AWS): scrivi, leggi, elimina, con la firma di AWS versione 4.
// Niente librerie: tre chiamate non valgono una dipendenza da decine di megabyte.

import { createHash, createHmac } from 'node:crypto';
import type { Config } from '../config.ts';

type S3 = NonNullable<Config['copie']['s3']>;
const sha = (d: Buffer | string): string => createHash('sha256').update(d).digest('hex');
const mac = (k: Buffer | string, d: string): Buffer => createHmac('sha256', k).update(d).digest();
const codifica = (p: string): string => p.split('/').map((x) => encodeURIComponent(x).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');

/** Il nome del secchio sta davanti all'indirizzo, come vogliono Railway e AWS; «percorso» lo mette dopo, per i server che ospiti da te (MinIO). */
export function indirizzoS3(s: Pick<S3, 'indirizzo' | 'secchio' | 'stile'>, nome: string): URL {
  const url = new URL(s.indirizzo);
  const inizio = url.pathname.replace(/\/$/, '');
  if (s.stile === 'dominio') url.hostname = `${s.secchio}.${url.hostname}`;
  url.pathname = `${inizio}${s.stile === 'percorso' ? `/${codifica(s.secchio)}` : ''}/${codifica(nome)}`;
  return url;
}

/** Le intestazioni firmate di una richiesta. Separata perché i test la controllano con l'esempio della documentazione di AWS. */
export function firmaS3(s: Pick<S3, 'regione' | 'chiave' | 'segreto'>, metodo: string, url: URL, corpo: Buffer, ora: Date, altre: Record<string, string> = {}): Record<string, string> {
  const istante = ora.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const giorno = istante.slice(0, 8);
  const intestazioni: Record<string, string> = { host: url.host, 'x-amz-content-sha256': sha(corpo), 'x-amz-date': istante, ...altre };
  const nomi = Object.keys(intestazioni).map((n) => n.toLowerCase()).sort();
  const minuscole = Object.fromEntries(Object.entries(intestazioni).map(([k, v]) => [k.toLowerCase(), v.trim()]));
  const canonica = [metodo, url.pathname, [...url.searchParams].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).sort().join('&'), ...nomi.map((n) => `${n}:${minuscole[n]}`), '', nomi.join(';'), sha(corpo)].join('\n');
  const ambito = `${giorno}/${s.regione}/s3/aws4_request`;
  const daFirmare = ['AWS4-HMAC-SHA256', istante, ambito, sha(canonica)].join('\n');
  const k = mac(mac(mac(mac(`AWS4${s.segreto}`, giorno), s.regione), 's3'), 'aws4_request');
  const { host: _, ...senzaHost } = intestazioni;
  return { ...senzaHost, authorization: `AWS4-HMAC-SHA256 Credential=${s.chiave}/${ambito},SignedHeaders=${nomi.join(';')},Signature=${mac(k, daFirmare).toString('hex')}` };
}

async function chiama(s: S3, metodo: 'PUT' | 'GET' | 'DELETE', nome: string, corpo: Buffer = Buffer.alloc(0)): Promise<Response> {
  const url = indirizzoS3(s, nome);
  let r: Response;
  try { r = await fetch(url, { method: metodo, headers: firmaS3(s, metodo, url, corpo, new Date()), ...(metodo === 'PUT' ? { body: new Uint8Array(corpo) } : {}), signal: AbortSignal.timeout(120_000), redirect: 'error' }); }
  catch { throw new Error('Il magazzino delle copie non risponde.'); }
  if (!r.ok && !(metodo === 'DELETE' && r.status === 404)) throw new Error(`Il magazzino delle copie ha risposto ${r.status}: controlla chiavi, nome del secchio e permessi.`);
  return r;
}
export const scriviS3 = async (s: S3, nome: string, dati: Buffer): Promise<void> => { await chiama(s, 'PUT', nome, dati); };
export const leggiS3 = async (s: S3, nome: string): Promise<Buffer> => Buffer.from(await (await chiama(s, 'GET', nome)).arrayBuffer());
export const eliminaS3 = async (s: S3, nome: string): Promise<void> => { await chiama(s, 'DELETE', nome); };
