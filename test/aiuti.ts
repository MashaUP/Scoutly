// Un mondo finto completo: database vero, orologio comandato, Vinted, Telegram e posta finti.

process.env.NODE_ENV = 'test';

import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SPEC_VUOTA, type Spec } from '../src/condiviso/tipi.ts';
import { leggiConfig } from '../src/server/config.ts';
import { casuale, impronta } from '../src/server/cifra.ts';
import { creaContesto, type Contesto } from '../src/server/contesto.ts';
import { scordaBandiere } from '../src/server/gestione/bandiere.ts';
import { creaApp } from '../src/server/http/app.ts';
import { apriInterno, apriPostgres, type Db } from '../src/server/db.ts';
import { EBAY, SUBITO, VINTED } from '../src/server/fonti/connettori.ts';
import { scordaToken } from '../src/server/fonti/ebay.ts';
import { passo } from '../src/server/motore/lettore.ts';
import { zittisci } from '../src/server/registro.ts';
import { ImapFinto } from './finti/imap.ts';
import { PostaFinta } from './finti/posta.ts';
import { TelegramFinto, TOKEN_FINTO } from './finti/telegram.ts';
import { GruppiFinti } from './finti/gruppi.ts';
import { CHIAVI_FINTE, EbayFinto } from './finti/ebay.ts';
import { VintedFinto } from './finti/vinted.ts';
import { SubitoFinto } from './finti/subito.ts';

zittisci(true);

export const VERSIONE = (JSON.parse(readFileSync(new URL('../version.json', import.meta.url), 'utf8')) as { version: string }).version;

export class Orologio {
  t: number;
  constructor(iso: string) { this.t = Date.parse(iso); }
  ora = (): Date => new Date(this.t);
  avanti(minuti: number): void { this.t += minuti * 60_000; }
  vai(iso: string): void { this.t = Date.parse(iso); }
}

/** Con TEST_DATABASE_URL le stesse prove girano su un PostgreSQL vero, in uno schema usa e getta. */
async function database(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return apriInterno();
  const schema = `prova_${randomBytes(6).toString('hex')}`;
  const base = await apriPostgres(url);
  await base.q(`create schema ${schema}`);
  const db = await apriPostgres(`${url}${url.includes('?') ? '&' : '?'}options=-csearch_path%3D${schema}`);
  return { ...db, chiudi: async () => { await db.chiudi(); await base.q(`drop schema ${schema} cascade`); await base.chiudi(); } };
}

export type Mondo = {
  ctx: Contesto; db: Db; orologio: Orologio; vinted: VintedFinto; ebay: EbayFinto; subito: SubitoFinto; telegram: TelegramFinto; posta: PostaFinta; imap: ImapFinto;
  /** Il Telegram finto dei gruppi (0.6.0): l'account della persona, i suoi gruppi, i messaggi. */
  gruppi: GruppiFinti;
  utente: (nome?: string, campi?: Record<string, unknown>) => Promise<string>;
  canale: (utente: string, tipo: string, indirizzo: string, campi?: Record<string, unknown>) => Promise<string>;
  /** Fa girare il lettore finché c'è lavoro, facendo passare il tempo tra una pagina e l'altra. */
  leggi: (massimo?: number) => Promise<number>;
  /** Lo stesso per eBay. */
  leggiEbay: (massimo?: number) => Promise<number>;
  /** Lo stesso per Subito. */
  leggiSubito: (massimo?: number) => Promise<number>;
  chiudi: () => Promise<void>;
};

/** `prepara` riceve il database vuoto prima delle migrazioni: serve a farlo com'era in una versione di prima. */
export async function mondo(opzioni: { quando?: string; env?: Record<string, string>; modo?: 'casa' | 'server'; orologio?: Orologio; prepara?: (db: Db) => Promise<void> } = {}): Promise<Mondo> {
  const orologio = opzioni.orologio ?? new Orologio(opzioni.quando ?? '2026-12-15T06:30:00Z');
  const [vinted, telegram, posta, imap, ebay, subito] = await Promise.all([new VintedFinto().apri(), new TelegramFinto().apri(), new PostaFinta().apri(), new ImapFinto().apri(), new EbayFinto().apri(), new SubitoFinto().apri()]);
  scordaToken();
  const cfg = await leggiConfig({
    NODE_ENV: 'test', SCOUTLY_MODO: opzioni.modo ?? 'server', SCOUTLY_URL: opzioni.modo === 'casa' ? 'http://localhost:3999' : 'https://scoutly.prova', DATABASE_URL: opzioni.modo === 'casa' ? '' : 'postgres://finto', SCOUTLY_CHIAVE: randomBytes(32).toString('base64'),
    GOOGLE_CLIENT_ID: 'id-finto', GOOGLE_CLIENT_SECRET: 'segreto-finto', TELEGRAM_TOKEN: TOKEN_FINTO, TELEGRAM_API: telegram.base, GMAIL_INDIRIZZO: 'scoutly.prova@gmail.com', GMAIL_PASSWORD: 'abcdabcdabcdabcd',
    SMTP_FINTO: posta.indirizzo, IMAP_FINTO: imap.indirizzo, VINTED_FINTO: vinted.base, VINTED_INTERVALLO_SEC: '30', VINTED_ATTESA_MS: '800',
    EBAY_FINTO: ebay.base, EBAY_CLIENT_ID: CHIAVI_FINTE.id, EBAY_CLIENT_SECRET: CHIAVI_FINTE.segreto, EBAY_TOKEN_VERIFICA: 'verifica_finta_scoutly_0123456789_abcdefghij', EBAY_ATTESA_MS: '800',
    // Ritmo e tetti dell'interfaccia ufficiale, come nelle prove della 0.3.0; le prove delle pagine del sito li cambiano da sé.
    EBAY_INTERVALLO_SEC: '2', EBAY_CHIAMATE_GIORNO: '4500', EBAY_DETTAGLI_GIORNO: '500', EBAY_DETTAGLI_GIRO: '10',
    SUBITO_FINTO: subito.base, SUBITO_INTERVALLO_SEC: '30', SUBITO_ATTESA_MS: '800',
    // L'app Telegram per i gruppi: valori di prova, il client è finto.
    TELEGRAM_APP_ID: '123456', TELEGRAM_APP_HASH: '0123456789abcdef0123456789abcdef',
    // La verifica in due passaggi ha le sue prove: nelle altre il pannello si apre senza.
    SCOUTLY_2FA_GESTORI: 'consigliata', ...opzioni.env,
  });
  const db = await database();
  await opzioni.prepara?.(db);
  const gruppi = new GruppiFinti();
  const ctx = await creaContesto(cfg, VERSIONE, { db, ora: orologio.ora, gruppiTelegram: gruppi });
  let n = 0;
  const gira = async (c: typeof VINTED, massimo: number, passoMs: number): Promise<number> => {
    let fatte = 0;
    for (let giri = 0; giri < massimo; giri++) {
      if (await passo(ctx, c)) { fatte++; orologio.t += passoMs; continue; }
      orologio.t += passoMs;
      if (!(await passo(ctx, c))) break;
      fatte++;
      orologio.t += passoMs;
    }
    return fatte;
  };
  return {
    ctx, db, orologio, vinted, ebay, subito, telegram, posta, imap, gruppi,
    utente: async (nome = 'Andrea', campi = {}) => {
      const k = Object.keys(campi);
      return (await db.uno<{ id: string }>(`insert into utenti (google_sub, email, nome${k.map((x) => `, ${x}`).join('')}) values ($1, $2, $3${k.map((_, i) => `, $${i + 4}`).join('')}) returning id`, [`g${++n}`, `persona${n}@prova.it`, nome, ...Object.values(campi)]))!.id;
    },
    canale: async (utente, tipo, indirizzo, campi = {}) => {
      const segreti = tipo === 'telegram' || tipo === 'gruppo' ? ctx.cassaforte.chiudi('555') : null;
      const c = { stato: 'attivo', di_serie: true, segreti, ...campi };
      return (await db.uno<{ id: string }>('insert into canali (utente_id, tipo, indirizzo, etichetta, stato, di_serie, segreti, creato_il) values ($1, $2, $3, $3, $4, $5, $6, $7) returning id', [utente, tipo, indirizzo, c.stato, c.di_serie, c.segreti, orologio.ora()]))!.id;
    },
    leggi: (massimo = 200) => gira(VINTED, massimo, 31_000),
    leggiEbay: (massimo = 200) => gira(EBAY, massimo, 3_000),
    leggiSubito: (massimo = 200) => gira(SUBITO, massimo, 31_000),
    chiudi: async () => { await Promise.all([vinted.chiudi(), telegram.chiudi(), posta.chiudi(), imap.chiudi(), ebay.chiudi(), subito.chiudi()]); await db.chiudi(); },
  };
}

export const spec = (campi: Partial<Spec> = {}): Spec => ({ ...SPEC_VUOTA, altriNomi: [], obbligatorie: [], escluse: [], condizioni: [], fonti: ['vinted'], ...campi });

/** Tra una prova e l'altra: via persone, annunci e letture, i marketplace come nuovi, l'orologio dove serve. */
export async function daCapo(m: Mondo, quando = '2026-12-15T06:30:00Z'): Promise<void> {
  await m.db.q('truncate utenti, piani, letture, annunci, invii, notifiche, errori, uso_fonti, stop_fonti, bandierine, registro_gestione, comunicazioni, manutenzioni, segnalazioni restart identity cascade');
  await m.db.q(`update fonti set stato = 'attiva', circuito = 'chiuso', aperture = 0, aperto_il = null, sospesa_il = null, sospesa_motivo = null, motivo = null, fino_a = null, errori_di_fila = 0, ultima_lettura = null, ultimo_successo = null, ultimo_errore = null, ultimo_errore_il = null, dati = '{}'`);
  await m.db.q(`delete from impostazioni where chiave in ('manutenzione', 'conservazione', 'consumi', 'battito', 'compiti')`);
  scordaBandiere(m.ctx);
  m.telegram.chiamate = [];
  m.orologio.vai(quando);
}

export type Risposta = { stato: number; j: Record<string, unknown>; r: Response; testo: string };
export type Chiama = (metodo: string, percorso: string, corpo?: unknown, altre?: Record<string, string>) => Promise<Risposta>;
/** Una persona davanti al browser: una sessione vera, le richieste passano da tutta l'app (origine, limiti, ruoli). Senza utente: nessun accesso. */
export async function naviga(m: Mondo, utente: string | null, opzioni: { verificata?: boolean; dispositivo?: string } = {}): Promise<Chiama> {
  const gettone = casuale(32);
  if (utente && m.ctx.cfg.modo === 'server') await m.db.q('insert into sessioni (impronta, utente_id, creata_il, usata_il, scade_il, dispositivo, verificata_il) values ($1, $2, $3, $3, $4, $5, $6)',
    [impronta(gettone), utente, m.orologio.ora(), new Date(m.orologio.t + 60 * 86_400_000), opzioni.dispositivo ?? 'Chrome su Windows', opzioni.verificata ? m.orologio.ora() : null]);
  const app = creaApp(m.ctx);
  return async (metodo, percorso, corpo, altre = {}) => {
    const r = await app.request(percorso, { method: metodo, headers: { ...(utente ? { cookie: `__Host-scoutly=${gettone}` } : {}), origin: m.ctx.cfg.url, host: new URL(m.ctx.cfg.url).host, ...(corpo === undefined ? {} : { 'content-type': 'application/json' }), ...altre }, ...(corpo === undefined ? {} : { body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }) });
    const testo = await r.clone().text();
    let j: Record<string, unknown> = {};
    try { j = JSON.parse(testo) as Record<string, unknown>; } catch { /* non è JSON */ }
    return { stato: r.status, j, r, testo };
  };
}
