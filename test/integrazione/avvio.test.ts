// Le partenze: due processi insieme su un database vuoto, la cartella di casa già occupata.

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { GiaAcceso, occupaDati } from '../../src/server/avvio.ts';
import { leggiConfig } from '../../src/server/config.ts';
import { apriInterno, apriPostgres, migra } from '../../src/server/db.ts';

const MIGRAZIONI = join(import.meta.dirname, '../../migrazioni');
const TUTTE = readdirSync(MIGRAZIONI).sort();

describe('Avvio', () => {
  it('pagina e lavoro che partono insieme preparano il database una volta sola', async () => {
    const url = process.env.TEST_DATABASE_URL;
    if (!url) {
      const db = await apriInterno();
      assert.deepEqual([await migra(db), await migra(db)], [TUTTE, []]);
      await db.chiudi();
      return;
    }
    const base = await apriPostgres(url);
    for (let giro = 0; giro < 5; giro++) {
      const schema = `avvio_${randomBytes(6).toString('hex')}`;
      await base.q(`create schema ${schema}`);
      const apri = (): ReturnType<typeof apriPostgres> => apriPostgres(`${url}${url.includes('?') ? '&' : '?'}options=-csearch_path%3D${schema}`);
      const [a, b] = await Promise.all([apri(), apri()]);
      const fatte = await Promise.all([migra(a), migra(b)]);
      assert.deepEqual(fatte.flat().sort(), TUTTE);
      await Promise.all([a.chiudi(), b.chiudi()]);
      await base.q(`drop schema ${schema} cascade`);
    }
    await base.chiudi();
  });

  it('chi aggiorna dalla 0.1 tiene ricerche e orari, e continua a guardare a ogni ora', async () => {
    const d = mkdtempSync(join(tmpdir(), 'scoutly-'));
    const db = await apriInterno();
    try {
      copyFileSync(join(MIGRAZIONI, '001_base.sql'), join(d, '001_base.sql'));
      await migra(db, d);
      const u = (await db.uno<{ id: string }>(`insert into utenti (email, orari) values ('io@prova.it', '{7,8,23}') returning id`))!.id;
      await db.q(`insert into ricerche (utente_id, titolo, spec, orari) values ($1, 'Terrorscape', '{}', null), ($1, 'HeroQuest', '{}', '{9}')`, [u]);
      assert.deepEqual(await migra(db), TUTTE.slice(1));
      assert.deepEqual(await db.uno('select orari, intervallo from utenti'), { orari: [7, 8, 23], intervallo: 60 });
      assert.deepEqual(await db.q('select titolo, orari, intervallo from ricerche order by titolo'), [{ titolo: 'HeroQuest', orari: [9], intervallo: null }, { titolo: 'Terrorscape', orari: null, intervallo: null }]);
      await assert.rejects(db.q('update utenti set intervallo = 1'));
    } finally { await db.chiudi(); rmSync(d, { recursive: true, force: true }); }
  });

  it('a casa due Scoutly non aprono gli stessi dati', () => {
    const d = mkdtempSync(join(tmpdir(), 'scoutly-'));
    const file = join(d, 'in-uso.json');
    try {
      const libera = occupaDati(d, 3100);
      assert.equal((JSON.parse(readFileSync(file, 'utf8')) as { pid: number }).pid, process.pid);
      libera();
      assert.equal(existsSync(file), false);
      writeFileSync(file, JSON.stringify({ pid: process.ppid, porta: 3100 }));
      assert.throws(() => occupaDati(d, 3200), (e) => e instanceof GiaAcceso && /localhost:3100/.test(e.message));
      // Un processo che non c'è più (blackout, finestra chiusa di colpo) e un file rovinato non bloccano niente.
      for (const t of [JSON.stringify({ pid: 2 ** 22 + 12345, porta: 3100 }), '{"pid":']) { writeFileSync(file, t); occupaDati(d, 3100)(); }
    } finally { rmSync(d, { recursive: true, force: true }); }
  });

  it('la configurazione sbagliata si ferma subito, con una frase che dice cosa manca', async () => {
    const server = { SCOUTLY_MODO: 'server', SCOUTLY_URL: 'https://x.it', DATABASE_URL: 'postgres://x', SCOUTLY_CHIAVE: 'k', GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' };
    await leggiConfig(server);
    const casi: [Record<string, string | undefined>, RegExp][] = [
      [{ ...server, SCOUTLY_URL: 'http://x.it' }, /https/], [{ ...server, GOOGLE_CLIENT_ID: '' }, /GOOGLE_CLIENT_ID/], [{ ...server, SCOUTLY_CHIAVE: '' }, /SCOUTLY_CHIAVE/], [{ ...server, DATABASE_URL: '' }, /DATABASE_URL/],
      [{ SCOUTLY_MODO: 'casa', SCOUTLY_URL: 'https://x.it' }, /solo localhost/], [{ ...server, VINTED_INTERVALLO_SEC: '5' }, /20/], [{ ...server, VINTED_PAGINE_GIORNO: '5000' }, /1000/], [{ ...server, SCOUTLY_RUOLO: 'boh' }, /SCOUTLY_RUOLO/],
    ];
    for (const [env, re] of casi) await assert.rejects(leggiConfig(env), re);
    // I servizi finti valgono solo nelle prove: in produzione nessuna variabile può dirottare messaggi o letture.
    const vera = await leggiConfig({ ...server, TELEGRAM_API: 'http://cattivo', VINTED_FINTO: 'http://cattivo', SMTP_FINTO: 'cattivo:25', IMAP_FINTO: 'cattivo:143', GOOGLE_EMITTENTE: 'http://cattivo' });
    assert.doesNotMatch(JSON.stringify(vera), /cattivo/);
  });
});
