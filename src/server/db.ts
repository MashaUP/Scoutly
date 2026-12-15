// Accesso ai dati: PostgreSQL sul server, lo stesso PostgreSQL dentro Node (PGlite) in casa e nei test.

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Riga = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Qualsiasi = any;

export interface Db {
  q<T extends object = Riga>(sql: string, valori?: unknown[]): Promise<T[]>;
  uno<T extends object = Riga>(sql: string, valori?: unknown[]): Promise<T | null>;
  /** Tutto o niente. Dentro si usa solo il Db ricevuto. */
  tx<T>(lavoro: (t: Db) => Promise<T>): Promise<T>;
  chiudi(): Promise<void>;
}

const CARTELLA = fileURLToPath(new URL('../../migrazioni/', import.meta.url));

export async function apriPostgres(indirizzo: string): Promise<Db> {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(20, Number);
  const pool = new pg.Pool({ connectionString: indirizzo, max: 8, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
  // Senza questo ascoltatore una connessione caduta mentre è ferma chiuderebbe il processo.
  pool.on('error', () => {});
  const su = (c: { query: (s: string, v?: unknown[]) => Promise<{ rows: Qualsiasi[] }> }, dentro: boolean): Db => ({
    q: async (sql, valori = []) => (await c.query(sql, valori)).rows,
    uno: async (sql, valori = []) => (await c.query(sql, valori)).rows[0] ?? null,
    tx: async (lavoro) => {
      if (dentro) return lavoro(su(c, true));
      const cliente = await pool.connect();
      try {
        await cliente.query('begin');
        const esito = await lavoro(su(cliente, true));
        await cliente.query('commit');
        return esito;
      } catch (e) {
        await cliente.query('rollback').catch(() => {});
        throw e;
      } finally {
        cliente.release();
      }
    },
    chiudi: () => pool.end(),
  });
  return su(pool, false);
}

/** `cartella` assente = in memoria (test). */
export async function apriInterno(cartella?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = new PGlite(cartella);
  await lite.waitReady;
  const su = (c: { query: (s: string, v?: Qualsiasi[]) => Promise<{ rows: Qualsiasi[] }> }, dentro: boolean): Db => ({
    q: async (sql, valori = []) => (await c.query(sql, valori as Qualsiasi[])).rows,
    uno: async (sql, valori = []) => (await c.query(sql, valori as Qualsiasi[])).rows[0] ?? null,
    tx: (lavoro) => (dentro ? lavoro(su(c, true)) : (lite.transaction((t) => lavoro(su(t, true))) as Promise<Qualsiasi>)),
    chiudi: () => lite.close(),
  });
  return su(lite, false);
}

/** Divide un file SQL in istruzioni: PGlite e pg ne accettano una per volta quando ci sono parametri. */
export function istruzioni(sql: string): string[] {
  return sql.replace(/^\s*--.*$/gm, '').split(/;\s*$/m).map((s) => s.trim()).filter(Boolean);
}

const LUCCHETTO = 726172;

/** Applica le migrazioni mancanti, una transazione per file. Restituisce i nomi di quelle applicate. */
export async function migra(db: Db, cartella = CARTELLA): Promise<string[]> {
  // Pagina e lavoro partono insieme: anche «create if not exists» può scontrarsi con sé stesso, quindi uno per volta.
  await db.tx(async (t) => {
    await t.q(`select pg_advisory_xact_lock(${LUCCHETTO})`);
    await t.q('create table if not exists migrazioni (nome text primary key, quando timestamptz not null default now())');
  });
  const fatte = new Set((await db.q<{ nome: string }>('select nome from migrazioni')).map((r) => r.nome));
  const file = (await readdir(cartella)).filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f)).sort();
  const nuove: string[] = [];
  for (const nome of file) {
    if (fatte.has(nome)) continue;
    const testo = await readFile(join(cartella, nome), 'utf8');
    const applicata = await db.tx(async (t) => {
      // Due processi che partono insieme: il secondo aspetta e poi trova il lavoro già fatto.
      await t.q(`select pg_advisory_xact_lock(${LUCCHETTO})`);
      if (await t.uno('select 1 as c from migrazioni where nome = $1', [nome])) return false;
      for (const i of istruzioni(testo)) await t.q(i);
      await t.q('insert into migrazioni (nome) values ($1)', [nome]);
      return true;
    });
    if (applicata) nuove.push(nome);
  }
  return nuove;
}
