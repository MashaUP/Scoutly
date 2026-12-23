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
  gmail: { indirizzo: string | null; password: string | null; soloLettura: boolean; smtp: { host: string; porta: number; tls: boolean }; imap: { host: string; porta: number; tls: boolean } };
  vinted: { intervalloSec: number; pagineGiorno: number; dettagliGiorno: number; dettagliGiro: number; attesaMs: number; base: string | null };
  /** Chiavi dall'ambiente; se mancano, quelle scritte dal gestore in Impostazioni. */
  ebay: { id: string | null; segreto: string | null; tokenVerifica: string | null; base: string; sito: string | null; intervalloSec: number; chiamateGiorno: number; dettagliGiorno: number; dettagliGiro: number; attesaMs: number };
  subito: { intervalloSec: number; pagineGiorno: number; dettagliGiorno: number; dettagliGiro: number; attesaMs: number; base: string | null };
  /** I gruppi Telegram (0.6.0): l'app registrata su my.telegram.org da chi gestisce Scoutly, oppure quella scritta in Gestione. */
  gruppiTelegram: { id: number | null; hash: string | null; ogniSec: number };
  /** Verifica in due passaggi per chi gestisce: obbligatoria per modificare qualcosa dal pannello, oppure solo consigliata. */
  dueFattori: 'obbligatoria' | 'consigliata';
  /** Circuito di un marketplace che rifiuta la lettura: quanto dura la prima sospensione (poi raddoppia) e la più lunga. */
  circuito: { oreBase: number; oreMassime: number; minutiErrori: number };
  /** Email via HTTPS, dove l'SMTP è chiuso (Railway sotto il piano Pro). `gmail` usa il consenso dato dal pannello. */
  emailWeb: { fornitore: 'resend' | 'brevo' | null; chiave: string | null; mittente: string | null; basi: { resend: string; brevo: string; gmail: string; google: string } };
  whatsapp: { token: string | null; numeroId: string | null; segretoApp: string | null; verifica: string | null; base: string; versione: string };
  copie: { ogniOre: number; tieni: number; cartella: string | null; s3: { indirizzo: string; secchio: string; regione: string; chiave: string; segreto: string; stile: 'dominio' | 'percorso' } | null };
  /** Assistente facoltativo: un servizio compatibile con le API di OpenAI, scelto e pagato da chi gestisce. Senza, la frase si legge con le regole. */
  assistente: { indirizzo: string; chiave: string | null; modello: string } | null;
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
    // INITIAL_ADMIN_EMAIL è il nome del primo amministratore; SCOUTLY_GESTORI resta per averne più d'uno. Valgono insieme.
    gestori: [...new Set(`${pulito('SCOUTLY_GESTORI') ?? ''} ${pulito('INITIAL_ADMIN_EMAIL') ?? ''}`.toLowerCase().split(/[,;\s]+/).filter(Boolean))],
    contatto: pulito('SCOUTLY_CONTATTO'),
    telegram: { token: pulito('TELEGRAM_TOKEN'), api: finto('TELEGRAM_API') ?? 'https://api.telegram.org',
      // Telegram: un messaggio al secondo per chat, venti al minuto per gruppo. Nei test niente attese, salvo dove si provano.
      spazioMs: prova ? { chat: 0, gruppo: 0 } : { chat: 1100, gruppo: 3100 } },
    gmail: {
      indirizzo: pulito('GMAIL_INDIRIZZO'), password: pulito('GMAIL_PASSWORD')?.replace(/\s+/g, '') ?? null,
      // Dove il server non può spedire (Railway gratuito blocca SMTP): la casella serve solo per leggere gli avvisi di Subito.
      soloLettura: /^(?:si|sì|1|true)$/i.test(pulito('GMAIL_SOLO_LETTURA') ?? ''),
      smtp: posta(finto('SMTP_FINTO'), 465, 'smtp.gmail.com'), imap: posta(finto('IMAP_FINTO'), 993, 'imap.gmail.com'),
    },
    vinted: {
      // Meno di 20 secondi tra una pagina e l'altra non è un ritmo prudente: il minimo si abbassa solo nei test.
      intervalloSec: numero(env.VINTED_INTERVALLO_SEC, 30, prova ? 0 : 20, 3600),
      pagineGiorno: numero(env.VINTED_PAGINE_GIORNO, 1000, 1, 1000),
      // Pagine dei singoli annunci (descrizioni, disponibilità dei preferiti): fanno parte delle pagine del giorno, con un tetto loro.
      dettagliGiorno: numero(env.VINTED_DETTAGLI_GIORNO, 150, 0, 300),
      dettagliGiro: numero(env.VINTED_DETTAGLI_GIRO, 4, 0, 10),
      attesaMs: prova ? numero(env.VINTED_ATTESA_MS, 25_000, 10, 60_000) : 25_000,
      base: finto('VINTED_FINTO'),
    },
    ebay: {
      id: pulito('EBAY_CLIENT_ID'), segreto: pulito('EBAY_CLIENT_SECRET'), tokenVerifica: pulito('EBAY_TOKEN_VERIFICA'),
      base: finto('EBAY_FINTO') ?? 'https://api.ebay.com',
      // Senza chiavi si leggono le pagine del sito (nei test, il server finto).
      sito: finto('EBAY_FINTO'),
      // Le pagine del sito si leggono con il ritmo prudente di Vinted: almeno 20 secondi, il minimo si abbassa solo nei test.
      intervalloSec: numero(env.EBAY_INTERVALLO_SEC, 30, prova ? 0 : 20, 3600),
      // Al massimo 1.000 al giorno come Vinted; con le chiavi eBay ne concede 5.000.
      chiamateGiorno: numero(env.EBAY_CHIAMATE_GIORNO, 1000, 1, 5000),
      dettagliGiorno: numero(env.EBAY_DETTAGLI_GIORNO, 150, 0, 1000),
      dettagliGiro: numero(env.EBAY_DETTAGLI_GIRO, 4, 0, 10),
      attesaMs: prova ? numero(env.EBAY_ATTESA_MS, 20_000, 10, 60_000) : 20_000,
    },
    subito: {
      // Come Vinted: almeno 20 secondi tra una pagina e l'altra, al massimo 1.000 al giorno; il minimo si abbassa solo nei test.
      intervalloSec: numero(env.SUBITO_INTERVALLO_SEC, 30, prova ? 0 : 20, 3600),
      pagineGiorno: numero(env.SUBITO_PAGINE_GIORNO, 1000, 1, 1000),
      // Pagine dei singoli annunci, solo per ricontrollare i preferiti: la descrizione arriva già con i risultati.
      dettagliGiorno: numero(env.SUBITO_DETTAGLI_GIORNO, 150, 0, 300),
      dettagliGiro: numero(env.SUBITO_DETTAGLI_GIRO, 4, 0, 10),
      attesaMs: prova ? numero(env.SUBITO_ATTESA_MS, 25_000, 10, 60_000) : 25_000,
      base: finto('SUBITO_FINTO'),
    },
    gruppiTelegram: {
      id: appTelegram(pulito('TELEGRAM_APP_ID'), pulito('TELEGRAM_APP_HASH')).id,
      hash: appTelegram(pulito('TELEGRAM_APP_ID'), pulito('TELEGRAM_APP_HASH')).hash,
      // Ogni quanto si leggono i gruppi di ogni persona: almeno un minuto, per non pesare su Telegram.
      ogniSec: numero(env.TELEGRAM_GRUPPI_OGNI_SEC, 120, prova ? 1 : 60, 3600),
    },
    dueFattori: scelta('SCOUTLY_2FA_GESTORI', pulito('SCOUTLY_2FA_GESTORI'), ['obbligatoria', 'consigliata'], 'obbligatoria'),
    circuito: {
      oreBase: numero(env.SCOUTLY_SOSPENSIONE_ORE, 12, 1, 72),
      oreMassime: numero(env.SCOUTLY_SOSPENSIONE_MASSIMA_ORE, 168, 1, 720),
      minutiErrori: numero(env.SCOUTLY_SOSPENSIONE_ERRORI_MIN, 30, 5, 720),
    },
    emailWeb: {
      ...emailWeb(pulito('EMAIL_FORNITORE'), pulito('EMAIL_CHIAVE'), pulito('EMAIL_MITTENTE')),
      basi: { resend: finto('RESEND_FINTO') ?? 'https://api.resend.com', brevo: finto('BREVO_FINTO') ?? 'https://api.brevo.com', gmail: finto('GMAIL_API_FINTA') ?? 'https://gmail.googleapis.com', google: finto('GOOGLE_TOKEN_FINTO') ?? 'https://oauth2.googleapis.com' },
    },
    whatsapp: { ...whatsapp(pulito('WHATSAPP_TOKEN'), pulito('WHATSAPP_NUMERO_ID')), segretoApp: pulito('WHATSAPP_APP_SEGRETO'), verifica: pulito('WHATSAPP_VERIFICA'), base: finto('WHATSAPP_FINTO') ?? 'https://graph.facebook.com', versione: /^v\d{1,3}\.\d$/.test(pulito('WHATSAPP_VERSIONE') ?? '') ? pulito('WHATSAPP_VERSIONE')! : 'v26.0' },
    copie: {
      // Sul server una copia al giorno; in casa il database è un file sul proprio computer: si accende volendo.
      ogniOre: numero(env.COPIE_OGNI_ORE, modo === 'server' ? 24 : 0, 0, 168),
      tieni: numero(env.COPIE_TIENI, 14, 1, 365),
      // Sul server una cartella vale solo se l'ha indicata chi gestisce: quella del contenitore sparisce a ogni aggiornamento, e una copia lì darebbe solo l'illusione di averla.
      cartella: pulito('COPIE_CARTELLA') ? resolve(pulito('COPIE_CARTELLA')!) : modo === 'casa' ? join(dati, 'copie') : null,
      s3: secchio(pulito('COPIE_S3_INDIRIZZO'), pulito('COPIE_S3_SECCHIO'), pulito('COPIE_S3_REGIONE'), pulito('COPIE_S3_CHIAVE'), pulito('COPIE_S3_SEGRETO'), pulito('COPIE_S3_STILE'), prova),
    },
    assistente: pulito('AI_INDIRIZZO') && pulito('AI_MODELLO') ? { indirizzo: indirizzoHttps('AI_INDIRIZZO', pulito('AI_INDIRIZZO')!, prova || modo === 'casa'), chiave: pulito('AI_CHIAVE'), modello: pulito('AI_MODELLO')! } : null,
  };
}

function scelta<T extends string>(nome: string, v: string | null, tra: readonly T[], serie: T): T {
  if (!v) return serie;
  const t = v.toLowerCase() as T;
  if (!tra.includes(t)) throw new Error(`${nome} può essere ${tra.map((x) => `«${x}»`).join(' o ')}.`);
  return t;
}

/** Un servizio esterno si raggiunge solo su https; http vale solo per un programma sullo stesso computer (in casa e nei test). */
function indirizzoHttps(nome: string, v: string, ancheLocale: boolean): string {
  let u: URL;
  try { u = new URL(v); } catch { throw new Error(`${nome} non è un indirizzo valido.`); }
  if (u.protocol !== 'https:' && !(ancheLocale && locale(u))) throw new Error(`${nome} deve iniziare con https://.`);
  return u.href.replace(/\/+$/, '');
}

function emailWeb(fornitore: string | null, chiave: string | null, mittente: string | null): { fornitore: 'resend' | 'brevo' | null; chiave: string | null; mittente: string | null } {
  if (!fornitore) return { fornitore: null, chiave: null, mittente: null };
  const f = scelta('EMAIL_FORNITORE', fornitore, ['resend', 'brevo'] as const, 'resend');
  if (!chiave || !mittente) throw new Error('Con EMAIL_FORNITORE servono anche EMAIL_CHIAVE e EMAIL_MITTENTE.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mittente)) throw new Error('EMAIL_MITTENTE deve essere un indirizzo email verificato dal fornitore.');
  return { fornitore: f, chiave, mittente };
}

function whatsapp(token: string | null, numeroId: string | null): { token: string | null; numeroId: string | null } {
  if (!token && !numeroId) return { token: null, numeroId: null };
  if (!token || !numeroId) throw new Error('Per WhatsApp servono sia WHATSAPP_TOKEN sia WHATSAPP_NUMERO_ID (dalla WhatsApp Cloud API di Meta).');
  if (!/^\d{6,20}$/.test(numeroId)) throw new Error('WHATSAPP_NUMERO_ID è il «Phone number ID» della Cloud API: solo cifre.');
  return { token, numeroId };
}

function secchio(indirizzo: string | null, nome: string | null, regione: string | null, chiave: string | null, segreto: string | null, stile: string | null, prova: boolean): Config['copie']['s3'] {
  if (!indirizzo && !nome && !chiave && !segreto) return null;
  if (!indirizzo || !nome || !chiave || !segreto) throw new Error('Per le copie su S3 servono COPIE_S3_INDIRIZZO, COPIE_S3_SECCHIO, COPIE_S3_CHIAVE e COPIE_S3_SEGRETO.');
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(nome)) throw new Error('COPIE_S3_SECCHIO non è il nome di un secchio valido.');
  return { indirizzo: indirizzoHttps('COPIE_S3_INDIRIZZO', indirizzo, prova), secchio: nome, regione: regione ?? 'auto', chiave, segreto, stile: scelta('COPIE_S3_STILE', stile, ['dominio', 'percorso'], 'dominio') };
}

/** Le due metà dell'app Telegram vanno insieme: una sola è un errore di configurazione, detto all'avvio. */
function appTelegram(id: string | null, hash: string | null): { id: number | null; hash: string | null } {
  if (!id && !hash) return { id: null, hash: null };
  if (!id || !hash) throw new Error('Per i gruppi Telegram servono sia TELEGRAM_APP_ID sia TELEGRAM_APP_HASH (da my.telegram.org).');
  if (!/^\d{3,12}$/.test(id)) throw new Error('TELEGRAM_APP_ID è un numero: copialo da my.telegram.org › API development tools.');
  if (!/^[0-9a-f]{32}$/i.test(hash)) throw new Error('TELEGRAM_APP_HASH sono 32 caratteri tra cifre e lettere a-f: copialo da my.telegram.org.');
  return { id: Number(id), hash: hash.toLowerCase() };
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
