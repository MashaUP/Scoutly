// Configurazione: solo variabili d'ambiente, lette una volta e controllate all'avvio.

import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';

export type Config = {
  /** casa: un solo utente, solo da questo computer, senza accesso. server: online, si entra con Google. */
  modo: 'casa' | 'server';
  ruolo: 'tutto' | 'web' | 'lavoro';
  porta: number;
  ascolta: string;
  /** Indirizzo pubblico, senza barra finale. */
  url: string;
  database: string | null;
  dati: string;
  chiave: string;
  gestori: string[];
  contatto: string | null;
  google: { id: string; segreto: string; emittente: string } | null;
  telegram: { token: string | null; api: string; spazioMs: { chat: number; gruppo: number } };
  gmail: { indirizzo: string | null; password: string | null; smtp: { host: string; porta: number; tls: boolean }; imap: { host: string; porta: number; tls: boolean } };
  vinted: { intervalloSec: number; pagineGiorno: number; attesaMs: number; base: string | null };
};

type Ambiente = Record<string, string | undefined>;

const numero = (v: string | undefined, serie: number, minimo: number, massimo: number): number => {
  if (v === undefined || v.trim() === '') return serie;
  const n = Number(v);
  if (!Number.isFinite(n) || n < minimo || n > massimo) throw new Error(`Valore non valido: ${v} (tra ${minimo} e ${massimo})`);
  return n;
};

const locale = (url: URL): boolean => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

export async function leggiConfig(env: Ambiente = process.env): Promise<Config> {
  const pulito = (k: string): string | null => env[k]?.trim() || null;
  const modo = pulito('SCOUTLY_MODO') ?? (pulito('DATABASE_URL') ? 'server' : 'casa');
  if (modo !== 'casa' && modo !== 'server') throw new Error('SCOUTLY_MODO può essere «casa» o «server».');
  const ruolo = pulito('SCOUTLY_RUOLO') ?? 'tutto';
  if (ruolo !== 'tutto' && ruolo !== 'web' && ruolo !== 'lavoro') throw new Error('SCOUTLY_RUOLO può essere «tutto», «web» o «lavoro».');
  const porta = numero(env.PORTA ?? env.PORT, 3100, 1, 65535);
  const indirizzo = new URL(pulito('SCOUTLY_URL') ?? `http://localhost:${porta}`);
  const prova = env.NODE_ENV === 'test';

  if (modo === 'casa' && !locale(indirizzo)) throw new Error('In modalità casa Scoutly non chiede l\'accesso: SCOUTLY_URL può essere solo localhost. Per metterlo online usa SCOUTLY_MODO=server.');
  if (modo === 'server' && indirizzo.protocol !== 'https:' && !(prova && locale(indirizzo))) throw new Error('SCOUTLY_URL deve iniziare con https://.');
  if (modo === 'server' && !pulito('DATABASE_URL')) throw new Error('Sul server serve DATABASE_URL.');

  const dati = resolve(pulito('SCOUTLY_DATI') ?? 'dati');
  const id = pulito('GOOGLE_CLIENT_ID');
  const segreto = pulito('GOOGLE_CLIENT_SECRET');
  if (modo === 'server' && (!id || !segreto)) throw new Error('Servono GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET: senza, nessuno può entrare.');
  const google = id && segreto ? { id, segreto, emittente: (prova && pulito('GOOGLE_EMITTENTE')) || 'https://accounts.google.com' } : null;

  // Gli indirizzi finti dei servizi valgono solo nei test: in produzione una variabile sbagliata non può dirottare i messaggi.
  const finto = (k: string): string | null => (prova ? pulito(k) : null);
  const posta = (host: string | null, portaVera: number, hostVero: string): { host: string; porta: number; tls: boolean } => {
    if (!host) return { host: hostVero, porta: portaVera, tls: true };
    const [h, p] = host.split(':');
    return { host: h!, porta: Number(p), tls: false };
  };

  return {
    modo, ruolo, porta, dati, google,
    ascolta: pulito('ASCOLTA') ?? (modo === 'casa' ? '127.0.0.1' : '0.0.0.0'),
    url: indirizzo.origin,
    database: pulito('DATABASE_URL'),
    chiave: pulito('SCOUTLY_CHIAVE') ?? (modo === 'casa' ? await chiaveDiCasa(dati) : manca('SCOUTLY_CHIAVE')),
    gestori: (pulito('SCOUTLY_GESTORI') ?? '').toLowerCase().split(/[,;\s]+/).filter(Boolean),
    contatto: pulito('SCOUTLY_CONTATTO'),
    telegram: { token: pulito('TELEGRAM_TOKEN'), api: finto('TELEGRAM_API') ?? 'https://api.telegram.org',
      // Telegram: un messaggio al secondo per chat, venti al minuto per gruppo. Nei test niente attese, salvo dove si provano.
      spazioMs: prova ? { chat: 0, gruppo: 0 } : { chat: 1100, gruppo: 3100 } },
    gmail: {
      indirizzo: pulito('GMAIL_INDIRIZZO'), password: pulito('GMAIL_PASSWORD')?.replace(/\s+/g, '') ?? null,
      smtp: posta(finto('SMTP_FINTO'), 465, 'smtp.gmail.com'), imap: posta(finto('IMAP_FINTO'), 993, 'imap.gmail.com'),
    },
    vinted: {
      // Meno di 20 secondi tra una pagina e l'altra non è un ritmo prudente: il minimo si abbassa solo nei test.
      intervalloSec: numero(env.VINTED_INTERVALLO_SEC, 30, prova ? 0 : 20, 3600),
      pagineGiorno: numero(env.VINTED_PAGINE_GIORNO, 1000, 1, 1000),
      attesaMs: prova ? numero(env.VINTED_ATTESA_MS, 25_000, 10, 60_000) : 25_000,
      base: finto('VINTED_FINTO'),
    },
  };
}

const manca = (nome: string): never => { throw new Error(`Manca ${nome}.`); };

/** In casa la chiave nasce da sola e resta in un file leggibile solo da chi usa il computer. */
async function chiaveDiCasa(dati: string): Promise<string> {
  const file = join(dati, 'chiave');
  if (existsSync(file)) return (await readFile(file, 'utf8')).trim();
  await mkdir(dati, { recursive: true });
  const nuova = randomBytes(32).toString('base64');
  await writeFile(file, `${nuova}\n`, { mode: 0o600, flag: 'wx' });
  await chmod(file, 0o600).catch(() => {});
  return nuova;
}
