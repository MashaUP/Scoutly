// Le copie di sicurezza: tutti i dati in un file solo, compresso e cifrato con una chiave ricavata da SCOUTLY_CHIAVE.
// Una copia vale solo dopo essere stata riaperta: la prova la ripristina in un database vuoto su disco, lontano da quello vero, e confronta i conteggi.
// Le righe passano a flusso, mai tutte insieme in memoria: con diecimila persone il testo pesa trecento megabyte, il file compresso trenta.
// Il ripristino sul database vero non parte mai da qui: si fa a mano, su un database vuoto, con `npm run ripristina` (docs/RELEASE.md).

import { execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGunzip, createGzip } from 'node:zlib';
import type { Config } from '../config.ts';
import type { Contesto } from '../contesto.ts';
import { apriInterno, istruzioni, type Db } from '../db.ts';
import { scrivi, testoErrore } from '../registro.ts';
import { eliminaS3, leggiS3, scriviS3 } from './s3.ts';

const TESTA = Buffer.from('SCOUTLY1');
/** Quello che si rifà da solo, o che non deve sopravvivere: accessi aperti, codici, turni, pagine lette per un'anteprima. */
const SENZA = new Set(['sessioni', 'codici', 'turni', 'letture', 'bozze', 'attese_descrizione', 'copie']);
const FETTA = 500;

export type Testata = { formato: 'scoutly-copia'; schema: 1; versione: string; creataIl: string; migrazioni: string[]; tabelle: Record<string, number> };
export type Motivo = 'automatica' | 'a_mano' | 'aggiornamento';

const chiaveCopie = (chiave: string): Buffer => Buffer.from(hkdfSync('sha256', Buffer.from(chiave, 'base64'), '', 'scoutly/copie/1', 32));

/** Comprime e cifra un testo che arriva a pezzi. In memoria resta solo il risultato, che è circa un decimo. */
async function cifraCopia(chiave: string, righe: AsyncIterable<string>): Promise<Buffer> {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chiaveCopie(chiave), iv);
  const corpo: Buffer[] = [];
  await pipeline(Readable.from(righe, { objectMode: false }), createGzip({ level: 6 }), async function* (compresso: AsyncIterable<Buffer>) { for await (const p of compresso) yield c.update(p); yield c.final(); }, async (cifrato: AsyncIterable<Buffer>) => { for await (const p of cifrato) corpo.push(p); });
  return Buffer.concat([TESTA, iv, c.getAuthTag(), ...corpo]);
}
/** Controlla la chiave e che il file sia intero, prima di usarne anche una sola riga. Quello che restituisce è ancora compresso. */
export function apriCopia(chiave: string, file: Buffer): Buffer {
  if (!file.subarray(0, 8).equals(TESTA)) throw new Error('Questo file non è una copia di Scoutly.');
  const d = createDecipheriv('aes-256-gcm', chiaveCopie(chiave), file.subarray(8, 20));
  d.setAuthTag(file.subarray(20, 36));
  try { return Buffer.concat([d.update(file.subarray(36)), d.final()]); }
  catch { throw new Error('La copia non si apre: SCOUTLY_CHIAVE non è quella con cui è stata fatta, oppure il file è rovinato.'); }
}
/** Una riga per volta. Si divide solo su «\n»: dentro il JSON gli a capo sono già scritti come \\n, gli altri separatori sono testo. */
async function* righeDi(compresso: Buffer): AsyncGenerator<string> {
  const testo = new TextDecoder('utf-8');
  let resto = '';
  for await (const p of Readable.from([compresso]).pipe(createGunzip()) as AsyncIterable<Buffer>) {
    const pezzi = (resto + testo.decode(p, { stream: true })).split('\n');
    resto = pezzi.pop()!;
    yield* pezzi;
  }
  if (resto) yield resto;
}

/** Le tabelle vere, prima quelle da cui dipendono le altre. */
async function tabelle(t: Db): Promise<string[]> {
  const nomi = (await t.q<{ n: string }>(`select c.relname as n from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = current_schema() and c.relkind = 'r' order by 1`)).map((r) => r.n);
  const legami = await t.q<{ figlia: string; madre: string }>(`select f.relname as figlia, m.relname as madre from pg_constraint k join pg_class f on f.oid = k.conrelid join pg_class m on m.oid = k.confrelid
    join pg_namespace s on s.oid = f.relnamespace where k.contype = 'f' and s.nspname = current_schema() and f.oid <> m.oid`);
  const fuori: string[] = [];
  const resta = new Set(nomi);
  while (resta.size) {
    const libere = [...resta].filter((n) => !legami.some((l) => l.figlia === n && resta.has(l.madre)));
    if (!libere.length) throw new Error('Le tabelle si richiamano in cerchio: la copia non sa da dove partire.');
    for (const n of libere) { fuori.push(n); resta.delete(n); }
  }
  return fuori;
}
const sicura = (n: string): string => { if (!/^[a-z_][a-z0-9_]*$/.test(n)) throw new Error(`Nome di tabella inatteso: ${n}`); return `"${n}"`; };

/** Una riga JSON per ogni riga di ogni tabella. Tutto nello stesso istante: una transazione che vede il database fermo. */
export async function esporta(db: Db, versione: string, ora: Date, chiave: string): Promise<{ file: Buffer; testata: Testata }> {
  return db.tx(async (t) => {
    await t.q('set transaction isolation level repeatable read, read only');
    const nomi = (await tabelle(t)).filter((x) => x !== 'migrazioni' && !SENZA.has(x));
    const conti: Record<string, number> = {};
    for (const n of nomi) conti[n] = (await t.uno<{ n: number }>(`select count(*)::int as n from ${sicura(n)}`))!.n;
    const testata: Testata = { formato: 'scoutly-copia', schema: 1, versione, creataIl: ora.toISOString(), migrazioni: (await t.q<{ nome: string }>('select nome from migrazioni order by nome')).map((r) => r.nome), tabelle: conti };
    const righe = async function* (): AsyncGenerator<string> {
      yield `${JSON.stringify(testata)}\n`;
      for (const n of nomi) {
        yield `${JSON.stringify({ tabella: n })}\n`;
        await t.q(`declare copia no scroll cursor for select to_jsonb(x)::text as r from ${sicura(n)} x`);
        for (;;) {
          const fetta = await t.q<{ r: string }>(`fetch ${FETTA} from copia`);
          if (!fetta.length) break;
          yield `${fetta.map((r) => r.r).join('\n')}\n`;
        }
        await t.q('close copia');
      }
    };
    return { file: await cifraCopia(chiave, righe()), testata };
  });
}

/** Rimette una copia in un database vuoto: prima le migrazioni di allora, poi le righe, poi le migrazioni venute dopo. */
export async function ripristina(db: Db, copia: Buffer, leggiMigrazione: (nome: string) => Promise<string>, opzioni: { poi?: () => Promise<unknown> } = {}): Promise<{ testata: Testata; tabelle: Record<string, number> }> {
  const righe = righeDi(copia);
  const prima = await righe.next();
  const testata = JSON.parse(prima.done ? 'null' : prima.value) as Testata;
  if (testata.formato !== 'scoutly-copia' || testata.schema !== 1) throw new Error('Questa copia è di un formato che non conosco.');
  if ((await db.q(`select 1 from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = current_schema() and c.relkind = 'r' and c.relname = 'utenti'`)).length) throw new Error('Il database di destinazione non è vuoto: una copia si ripristina solo in un database nuovo.');
  await db.tx(async (t) => {
    await t.q('create table if not exists migrazioni (nome text primary key, quando timestamptz not null default now())');
    for (const nome of testata.migrazioni) {
      for (const i of istruzioni(await leggiMigrazione(nome))) await t.q(i);
      await t.q('insert into migrazioni (nome) values ($1)', [nome]);
    }
    // Le righe che le migrazioni mettono da sole (le fonti, per esempio) lasciano il posto a quelle della copia.
    for (const n of (await tabelle(t)).reverse()) if (n !== 'migrazioni' && testata.tabelle[n] !== undefined) await t.q(`delete from ${sicura(n)}`);
    let tabella = '';
    let colonne = '';
    let fetta: string[] = [];
    const versa = async (): Promise<void> => {
      if (fetta.length) await t.q(`insert into ${sicura(tabella)} (${colonne}) overriding system value select ${colonne} from jsonb_populate_recordset(null::${sicura(tabella)}, $1::jsonb)`, [`[${fetta.join(',')}]`]);
      fetta = [];
    };
    for await (const riga of righe) {
      const nuova = /^\{"tabella":"([a-z0-9_]+)"\}$/.exec(riga);
      if (nuova) {
        await versa();
        tabella = nuova[1]!;
        colonne = (await t.q<{ c: string }>(`select column_name as c from information_schema.columns where table_schema = current_schema() and table_name = $1 and is_generated = 'NEVER' order by ordinal_position`, [tabella])).map((r) => sicura(r.c)).join(', ');
        if (!colonne) throw new Error(`Nella copia c'è una tabella che qui non esiste: ${tabella}`);
        continue;
      }
      fetta.push(riga);
      if (fetta.length >= FETTA) await versa();
    }
    await versa();
    // I numeri progressivi ripartono dopo l'ultimo usato.
    const contatori = await t.q<{ tab: string; col: string }>(`select table_name as tab, column_name as col from information_schema.columns where table_schema = current_schema() and is_identity = 'YES'`);
    for (const c of contatori) await t.q(`select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${sicura(c.col)}) from ${sicura(c.tab)}), 0) + 1, false)`, [c.tab, c.col]);
  });
  await opzioni.poi?.();
  const conti: Record<string, number> = {};
  for (const n of Object.keys(testata.tabelle)) conti[n] = (await db.uno<{ n: number }>(`select count(*)::int as n from ${sicura(n)}`))!.n;
  return { testata, tabelle: conti };
}

const MIGRAZIONI = new URL('../../../migrazioni/', import.meta.url);
export const migrazioneDi = (nome: string): Promise<string> => {
  if (!/^\d{3}_[\w-]+\.sql$/.test(nome)) throw new Error('Nome di migrazione inatteso.');
  return readFile(new URL(nome, MIGRAZIONI), 'utf8');
};

export type Prova = { testata: Testata; righe: number; /** La memoria usata dal processo che ha provato, in MB. */ memoria: number };
/** La prova vera: riapre il file, lo ripristina in una cartella provvisoria e confronta tabella per tabella i conteggi. */
export async function provaQui(chiave: string, file: Buffer): Promise<Prova> {
  const copia = apriCopia(chiave, file);
  const cartella = await mkdtemp(join(tmpdir(), 'scoutly-prova-'));
  const db = await apriInterno(join(cartella, 'db'));
  try {
    const r = await ripristina(db, copia, migrazioneDi);
    const diverse = Object.entries(r.testata.tabelle).filter(([n, quante]) => r.tabelle[n] !== quante);
    if (diverse.length) throw new Error(`Dopo il ripristino i conteggi non tornano: ${diverse.map(([n, q]) => `${n} ${r.tabelle[n]}/${q}`).join(', ')}`);
    return { testata: r.testata, righe: Object.values(r.tabelle).reduce((a, b) => a + b, 0), memoria: Math.round(process.resourceUsage().maxRSS / 1024) };
  } finally { await db.chiudi().catch(() => {}); await rm(cartella, { recursive: true, force: true }); }
}

const PROVA_MS = 10 * 60_000;
/**
 * La stessa prova in un processo a parte. Il database di prova chiede circa settecento megabyte e chi li usa non li restituisce:
 * nel processo di Scoutly resterebbero occupati (e, su un servizio a consumo, pagati) fino al riavvio. Così si liberano dopo pochi secondi.
 */
export async function provaRipristino(chiave: string, file: Buffer): Promise<Prova> {
  const cartella = await mkdtemp(join(tmpdir(), 'scoutly-copia-'));
  try {
    const nome = join(cartella, 'prova.copia');
    await writeFile(nome, file, { mode: 0o600 });
    return await new Promise<Prova>((bene, male) => {
      // Al figlio arriva solo quello che gli serve: niente indirizzo del database vero, niente altre chiavi.
      execFile(process.execPath, [fileURLToPath(new URL('./prova-copia.ts', import.meta.url)), nome], { env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, SystemRoot: process.env.SystemRoot, SCOUTLY_CHIAVE: chiave }, timeout: PROVA_MS, maxBuffer: 1024 * 1024 }, (e, fuori, errori) => {
        if (e) { male(new Error(errori.trim().split('\n').at(-1) || (e.killed ? 'La prova di ripristino non è finita in dieci minuti.' : 'La prova di ripristino si è interrotta: di solito manca memoria.'))); return; }
        try { bene(JSON.parse(fuori) as Prova); } catch { male(new Error('La prova di ripristino non ha dato un esito leggibile.')); }
      });
    });
  } finally { await rm(cartella, { recursive: true, force: true }); }
}

// ── Dove si mettono ──────────────────────────────────────────────────────────────────────────────────────────

export type Deposito = { dove: 'cartella' | 's3'; scrivi: (nome: string, dati: Buffer) => Promise<void>; leggi: (nome: string) => Promise<Buffer>; elimina: (nome: string) => Promise<void> };
export function depositoDi(cfg: Config): Deposito | null {
  const s3 = cfg.copie.s3;
  if (s3) return { dove: 's3', scrivi: (n, d) => scriviS3(s3, n, d), leggi: (n) => leggiS3(s3, n), elimina: (n) => eliminaS3(s3, n) };
  const cartella = cfg.copie.cartella ? resolve(cfg.copie.cartella) : null;
  if (!cartella) return null;
  return {
    dove: 'cartella',
    // Prima un nome provvisorio: un processo fermato a metà non lascia una copia che sembra buona.
    scrivi: async (n, d) => { await mkdir(cartella, { recursive: true }); await writeFile(join(cartella, `${n}.parziale`), d, { mode: 0o600 }); await rename(join(cartella, `${n}.parziale`), join(cartella, n)); },
    leggi: (n) => readFile(join(cartella, n)),
    elimina: (n) => rm(join(cartella, n), { force: true }),
  };
}

const nomeCopia = (ora: Date, versione: string): string => `scoutly-${ora.toISOString().slice(0, 19).replace(/[:T]/g, '-')}-v${versione}-${randomBytes(3).toString('hex')}.copia`;
const impronta = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

export type Fatta = { id: string; nome: string; byte: number; impronta: string };
/** Fa una copia, la mette al sicuro e la rilegge da dove l'ha messa. Senza un deposito la restituisce e basta (scarico dal pannello). */
export async function faiCopia(ctx: Contesto, motivo: Motivo, opzioni: { scarico?: boolean } = {}): Promise<Fatta & { file: Buffer }> {
  const deposito = opzioni.scarico ? null : depositoDi(ctx.cfg);
  if (!deposito && !opzioni.scarico) throw new Error('Non c\'è un posto dove mettere le copie: imposta COPIE_CARTELLA o COPIE_S3_…');
  const inizio = Date.now();
  const ora = ctx.ora();
  const nome = nomeCopia(ora, ctx.versione);
  const { id } = (await ctx.db.uno<{ id: string }>('insert into copie (creata_il, motivo, dove, nome) values ($1, $2, $3, $4) returning id', [ora, motivo, deposito?.dove ?? 'scarico', nome]))!;
  try {
    const { file, testata } = await esporta(ctx.db, ctx.versione, ora, ctx.cfg.chiave);
    const segno = impronta(file);
    if (deposito) {
      await deposito.scrivi(nome, file);
      if (impronta(await deposito.leggi(nome)) !== segno) throw new Error('La copia riletta è diversa da quella scritta.');
    }
    await ctx.db.q('update copie set byte = $2, impronta = $3, righe = $4, durata_ms = $5 where id = $1', [id, file.length, segno, JSON.stringify(testata.tabelle), Date.now() - inizio]);
    scrivi('info', 'copie', `Copia fatta: ${nome}`, { byte: file.length, dove: deposito?.dove ?? 'scarico' });
    return { id, nome, byte: file.length, impronta: segno, file };
  } catch (e) {
    await ctx.db.q('update copie set errore = $2, durata_ms = $3 where id = $1', [id, testoErrore(e), Date.now() - inizio]);
    throw e;
  }
}

/** Prova il ripristino di una copia già fatta, prendendola da dove sta. */
export async function verificaCopia(ctx: Contesto, id: string): Promise<{ righe: number }> {
  const c = await ctx.db.uno<{ nome: string; impronta: string | null }>('select nome, impronta from copie where id = $1 and eliminata_il is null and errore is null', [id]);
  const deposito = depositoDi(ctx.cfg);
  if (!c || !deposito) throw new Error('Questa copia non è più disponibile qui.');
  try {
    const file = await deposito.leggi(c.nome);
    if (impronta(file) !== c.impronta) throw new Error('Il file è cambiato da quando è stato scritto.');
    const r = await provaRipristino(ctx.cfg.chiave, file);
    await ctx.db.q('update copie set verificata_il = $2, verifica_errore = null where id = $1', [id, ctx.ora()]);
    return { righe: r.righe };
  } catch (e) {
    await ctx.db.q('update copie set verifica_errore = $2 where id = $1', [id, testoErrore(e)]);
    throw e;
  }
}

const GIORNI_PROVA = 7;
/** Una copia ogni COPIE_OGNI_ORE, le ultime COPIE_TIENI tenute, una prova di ripristino alla settimana. `null`: niente da fare. */
export async function copieAutomatiche(ctx: Contesto): Promise<Fatta | null> {
  const { ogniOre, tieni } = ctx.cfg.copie;
  const deposito = depositoDi(ctx.cfg);
  if (!deposito || !ogniOre) return null;
  const ora = ctx.ora();
  const ultima = await ctx.db.uno<{ creata_il: Date }>(`select creata_il from copie where motivo <> 'a_mano' and dove = $1 and creata_il > $2 order by creata_il desc limit 1`, [deposito.dove, new Date(ora.getTime() - ogniOre * 3600_000)]);
  if (ultima) return null;
  const f = await faiCopia(ctx, 'automatica');
  const vecchie = await ctx.db.q<{ id: string; nome: string }>('select id, nome from copie where dove = $1 and eliminata_il is null and errore is null order by creata_il desc offset $2', [deposito.dove, tieni]);
  for (const v of vecchie) { await deposito.elimina(v.nome); await ctx.db.q('update copie set eliminata_il = $2 where id = $1', [v.id, ora]); }
  const provata = await ctx.db.uno('select 1 as c from copie where verificata_il > $1 limit 1', [new Date(ora.getTime() - GIORNI_PROVA * 86_400_000)]);
  if (!provata) await verificaCopia(ctx, f.id);
  return f;
}

/** Prima di cambiare lo schema: una copia di com'era. Se non riesce si dice e si va avanti, perché le migrazioni aggiungono e basta. */
export async function copiaPrimaDiAggiornare(cfg: Config, db: Db, versione: string): Promise<{ nome: string; byte: number; impronta: string; righe: Record<string, number>; dove: 'cartella' | 's3' } | null> {
  const deposito = depositoDi(cfg);
  if (!deposito) return null;
  try {
    const ora = new Date();
    const { file, testata } = await esporta(db, versione, ora, cfg.chiave);
    const nome = nomeCopia(ora, `prima-di-${versione}`);
    await deposito.scrivi(nome, file);
    return { nome, byte: file.length, impronta: impronta(file), righe: testata.tabelle, dove: deposito.dove };
  } catch (e) { scrivi('avviso', 'copie', `La copia prima dell'aggiornamento non è riuscita: ${testoErrore(e)}`); return null; }
}
