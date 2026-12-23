// Copie di sicurezza: si fanno, si cifrano, si rileggono, si ripristinano altrove con gli stessi dati. E chi lavora è uno solo.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { apriInterno } from '../../src/server/db.ts';
import { apriCopia, copieAutomatiche, depositoDi, faiCopia, migrazioneDi, provaRipristino, ripristina, verificaCopia } from '../../src/server/gestione/copie.ts';
import { leggiConfig } from '../../src/server/config.ts';
import { firmaS3, indirizzoS3 } from '../../src/server/gestione/s3.ts';
import { creaApp } from '../../src/server/http/app.ts';
import { lasciaTurno, prendiTurno, turnoAttuale } from '../../src/server/gestione/turni.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { salva } from '../../src/server/motore/azioni.ts';
import { mondo, spec, type Mondo } from '../aiuti.ts';

/** Il minimo di S3: tiene i file in memoria e controlla che la firma ci sia. */
class S3Finto {
  file = new Map<string, Buffer>();
  richieste: { metodo: string; percorso: string; firma: string }[] = [];
  #s: Server = createServer((q, r) => {
    const pezzi: Buffer[] = [];
    q.on('data', (d: Buffer) => pezzi.push(d)).on('end', () => {
      const corpo = Buffer.concat(pezzi);
      const firma = String(q.headers.authorization ?? '');
      this.richieste.push({ metodo: q.method!, percorso: q.url!, firma });
      const url = new URL(`http://${q.headers.host}${q.url}`);
      const data = String(q.headers['x-amz-date']);
      const ora = new Date(`${data.slice(0, 4)}-${data.slice(4, 6)}-${data.slice(6, 8)}T${data.slice(9, 11)}:${data.slice(11, 13)}:${data.slice(13, 15)}Z`);
      // Si rifà la firma con le stesse chiavi: se la richiesta è stata cambiata per strada non torna.
      if (firmaS3({ regione: 'auto', chiave: 'CHIAVE', segreto: 'SEGRETO' }, q.method!, url, corpo, ora).authorization !== firma) { r.writeHead(403).end('SignatureDoesNotMatch'); return; }
      if (q.method === 'PUT') { this.file.set(url.pathname, corpo); r.writeHead(200).end(); return; }
      const f = this.file.get(url.pathname);
      if (q.method === 'DELETE') { this.file.delete(url.pathname); r.writeHead(204).end(); return; }
      if (!f) { r.writeHead(404).end(); return; }
      r.writeHead(200).end(f);
    });
  });
  async apri(): Promise<string> { await new Promise<void>((r) => this.#s.listen(0, '127.0.0.1', r)); return `http://127.0.0.1:${(this.#s.address() as AddressInfo).port}`; }
  chiudi(): Promise<void> { return new Promise((r) => void this.#s.close(() => r())); }
}

describe('Copie di sicurezza', () => {
  let m: Mondo;
  let cartella: string;
  before(async () => {
    cartella = await mkdtemp(join(tmpdir(), 'scoutly-copie-'));
    m = await mondo({ env: { COPIE_CARTELLA: cartella, COPIE_OGNI_ORE: '24', COPIE_TIENI: '2' } });
    const u = await m.utente('Andrea', { lingua: 'it' });
    await m.canale(u, 'telegram', '555');
    m.vinted.annunci = [{ id: 1, titolo: 'Wingspan «Europa» d\'Italia; \\ "x"\nriga', prezzo: 20 }, { id: 2, titolo: 'Wingspan 日本 🎲', prezzo: 30 }];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Wingspan', escluse: ['rotto'] }) });
    await m.leggi();
    await salva(m.ctx, u, (await m.db.uno<{ id: string }>('select id from riscontri limit 1'))!.id, true);
    await m.db.q(`insert into segnalazioni (codice, utente_id, categoria, titolo, testo, versione, immagine, immagine_tipo) values ('SC-AAAAAA', $1, 'altro', 't', 'x', '0', $2, 'image/png')`, [u, Buffer.from([0, 1, 2, 255, 254])]);
  });
  after(() => m.chiudi());

  it('la copia è cifrata, si riapre solo con la chiave giusta e rimette tutto com\'era in un database vuoto', async () => {
    const f = await faiCopia(m.ctx, 'a_mano');
    const file = await readFile(join(cartella, f.nome));
    assert.equal(createHash('sha256').update(file).digest('hex'), f.impronta);
    assert.doesNotMatch(file.toString('latin1'), /Wingspan|persona1@prova/);
    assert.throws(() => apriCopia(Buffer.alloc(32, 7).toString('base64'), file), /SCOUTLY_CHIAVE/);
    const rovinato = Buffer.from(file); rovinato[60]! ^= 1;
    assert.throws(() => apriCopia(m.ctx.cfg.chiave, rovinato), /rovinato/);

    const altro = await apriInterno();
    try {
      const r = await ripristina(altro, apriCopia(m.ctx.cfg.chiave, file), migrazioneDi);
      assert.deepEqual(r.tabelle, r.testata.tabelle);
      for (const q of ['select email, nome, lingua, attivo, orari from utenti', 'select titolo, spec, stato from ricerche', 'select titolo, prezzo, foto from annunci order by id_esterno', 'select esito, motivi, salvato_il, tag from riscontri order by id', 'select tipo, indirizzo, segreti from canali', 'select codice, encode(immagine, \'hex\') as i from segnalazioni']) {
        assert.deepEqual(await altro.q(q), await m.db.q(q), q);
      }
      // Le sessioni non viaggiano: chi trova la copia non entra al posto di nessuno.
      assert.equal(r.testata.tabelle.sessioni, undefined);
      // I numeri progressivi ripartono dopo l'ultimo: si può continuare a usarlo.
      await altro.q(`insert into errori (dove, messaggio) values ('prova', 'x')`);
      await assert.rejects(ripristina(altro, apriCopia(m.ctx.cfg.chiave, file), migrazioneDi), /non è vuoto/);
    } finally { await altro.chiudi(); }
  });

  it('«npm run ripristina»: da solo prova e non scrive; con --scrivi solo in un posto vuoto, mai sul database in uso', async () => {
    const f = await faiCopia(m.ctx, 'a_mano');
    const lancia = (altro: string[], env: Record<string, string> = {}): Promise<{ codice: number; testo: string }> => new Promise((r) => {
      execFile(process.execPath, [fileURLToPath(new URL('../../scripts/ripristina.ts', import.meta.url)), ...altro], { env: { PATH: process.env.PATH, SCOUTLY_CHIAVE: m.ctx.cfg.chiave, ...env }, cwd: cartella }, (e, fuori, male) => r({ codice: e ? Number(e.code) : 0, testo: fuori + male }));
    });
    const prova = await lancia([f.nome]);
    assert.equal(prova.codice, 0, prova.testo);
    assert.match(prova.testo, /La copia è buona.*\d+ righe[\s\S]*Non ho scritto niente/);
    assert.match((await lancia([f.nome], { SCOUTLY_CHIAVE: Buffer.alloc(32, 9).toString('base64') })).testo, /SCOUTLY_CHIAVE non è quella/);
    assert.match((await lancia(['manca.copia'])).testo, /Non trovo/);
    assert.match((await lancia([f.nome, '--scrivi'])).testo, /RIPRISTINA_IN/);
    assert.match((await lancia([f.nome, '--scrivi'], { RIPRISTINA_IN: 'postgres://x/y', DATABASE_URL: 'postgres://x/y' })).testo, /sta usando/);
    const nuova = join(cartella, 'dati-nuovi');
    const fatta = await lancia([f.nome, '--scrivi'], { RIPRISTINA_IN: nuova });
    assert.equal(fatta.codice, 0, fatta.testo);
    const db = await apriInterno(join(nuova, 'db'));
    try { assert.equal((await db.uno<{ n: number }>('select count(*)::int as n from ricerche'))!.n, (await m.db.uno<{ n: number }>('select count(*)::int as n from ricerche'))!.n); } finally { await db.chiudi(); }
    assert.equal(await readFile(join(nuova, 'chiave'), 'utf8'), m.ctx.cfg.chiave);
    assert.match((await lancia([f.nome, '--scrivi'], { RIPRISTINA_IN: nuova })).testo, /non è vuota/);
    await m.db.q('delete from copie');
  });

  it('automatiche: una al giorno, le ultime due tenute, ogni settimana una prova di ripristino; se non riesce resta scritto', async () => {
    await m.db.q('delete from copie');
    for (let g = 0; g < 4; g++) { assert.ok(await copieAutomatiche(m.ctx)); assert.equal(await copieAutomatiche(m.ctx), null, 'una sola al giorno'); m.orologio.avanti(24 * 60 + 1); }
    const r = await m.db.q<{ nome: string; eliminata_il: Date | null; verificata_il: Date | null; errore: string | null }>('select nome, eliminata_il, verificata_il, errore from copie order by creata_il');
    assert.deepEqual(r.map((x) => x.eliminata_il !== null), [true, true, false, false]);
    assert.equal(r.filter((x) => x.verificata_il).length, 1, 'una prova basta per la settimana');
    const vive = r.filter((x) => !x.eliminata_il).map((x) => x.nome);
    assert.ok(vive.every((n) => n.endsWith('.copia')));
    for (const n of vive) assert.ok((await readdir(cartella)).includes(n));
    // Un file toccato dopo si riconosce.
    const ultima = (await m.db.uno<{ id: string; nome: string }>('select id, nome from copie where eliminata_il is null order by creata_il desc limit 1'))!;
    assert.ok((await verificaCopia(m.ctx, ultima.id)).righe > 5);
    await writeFile(join(cartella, ultima.nome), 'robaccia');
    await assert.rejects(verificaCopia(m.ctx, ultima.id), /cambiato/);
    assert.match((await m.db.uno<{ e: string }>('select verifica_errore as e from copie where id = $1', [ultima.id]))!.e, /cambiato/);
  });

  it('su un magazzino S3: scrive, rilegge, elimina, con la firma di AWS', async () => {
    const s3 = new S3Finto();
    const base = await s3.apri();
    try {
      const cfg = { ...m.ctx.cfg, copie: { ...m.ctx.cfg.copie, s3: { indirizzo: base, secchio: 'scoutly-copie', regione: 'auto', chiave: 'CHIAVE', segreto: 'SEGRETO', stile: 'percorso' as const } } };
      const ctx = { ...m.ctx, cfg };
      const f = await faiCopia(ctx, 'a_mano');
      assert.deepEqual([...s3.file.keys()], [`/scoutly-copie/${f.nome}`]);
      assert.ok((await provaRipristino(cfg.chiave, await depositoDi(cfg)!.leggi(f.nome))).righe > 5);
      // La pagina Privacy nomina solo i servizi usati davvero.
      const dichiarate = async (c: Mondo['ctx']): Promise<unknown> => ((await (await creaApp(c).request('/api/pubblico/info')).json()) as { esterni: { copie: string | null } }).esterni.copie;
      assert.deepEqual([await dichiarate(m.ctx), await dichiarate(ctx)], [null, '127.0.0.1']);
      await depositoDi(cfg)!.elimina(f.nome);
      assert.equal(s3.file.size, 0);
      assert.ok(s3.richieste.every((r) => r.firma.startsWith('AWS4-HMAC-SHA256 Credential=CHIAVE/')));
      const sbagliate = { ...cfg, copie: { ...cfg.copie, s3: { ...cfg.copie.s3, segreto: 'ALTRO' } } };
      await assert.rejects(faiCopia({ ...ctx, cfg: sbagliate }, 'a_mano'), /ha risposto 403/);
      assert.ok((await m.db.uno('select 1 as c from copie where errore like $1', ['%403%'])), 'l\'errore resta scritto');
    } finally { await s3.chiudi(); }
  });

  it('il nome del secchio va davanti all\'indirizzo, o dopo se lo si chiede; sul server senza un posto le copie sono spente', async () => {
    // Railway Buckets (docs.railway.com/storage-buckets, 22/12/2026): solo il nome davanti all'indirizzo. Il server finto qui sopra usa l'altro modo.
    const s = { indirizzo: 'https://t3.storageapi.dev', secchio: 'copie-jdhhd8oe18xi' };
    assert.equal(indirizzoS3({ ...s, stile: 'dominio' }, 'scoutly-1 (a).copia').href, 'https://copie-jdhhd8oe18xi.t3.storageapi.dev/scoutly-1%20%28a%29.copia');
    assert.equal(indirizzoS3({ ...s, stile: 'percorso' }, 'x.copia').href, 'https://t3.storageapi.dev/copie-jdhhd8oe18xi/x.copia');
    const base = { NODE_ENV: 'test', SCOUTLY_CHIAVE: m.ctx.cfg.chiave };
    const server = { ...base, SCOUTLY_MODO: 'server', SCOUTLY_URL: 'https://scoutly.example', DATABASE_URL: 'postgres://x/y', GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' };
    assert.equal(depositoDi(await leggiConfig(server)), null, 'la cartella del contenitore sparirebbe');
    assert.equal(depositoDi(await leggiConfig({ ...server, COPIE_CARTELLA: '/copie' }))!.dove, 'cartella');
    const s3 = await leggiConfig({ ...server, COPIE_S3_INDIRIZZO: 'https://t3.storageapi.dev', COPIE_S3_SECCHIO: 'copie-1', COPIE_S3_CHIAVE: 'k', COPIE_S3_SEGRETO: 's' });
    assert.deepEqual([depositoDi(s3)!.dove, s3.copie.s3!.stile, s3.copie.s3!.regione], ['s3', 'dominio', 'auto']);
    assert.equal(depositoDi(await leggiConfig({ ...base, SCOUTLY_MODO: 'casa' }))!.dove, 'cartella');
    await assert.rejects(leggiConfig({ ...server, COPIE_S3_INDIRIZZO: 'https://t3.storageapi.dev' }), /COPIE_S3_SECCHIO/);
  });

  it('la firma è quella dell\'esempio nella documentazione di AWS', () => {
    // docs.aws.amazon.com › Signature Version 4 › «GET Object»: chiavi ed esito pubblicati da AWS.
    const h = firmaS3({ regione: 'us-east-1', chiave: 'AKIAIOSFODNN7EXAMPLE', segreto: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' }, 'GET', new URL('https://examplebucket.s3.amazonaws.com/test.txt'), Buffer.alloc(0), new Date('2013-05-24T00:00:00Z'), { range: 'bytes=0-9' });
    assert.match(h.authorization!, /SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
  });
});

describe('Un solo lavoratore', () => {
  it('il turno è di uno; chi lo tiene lo rinnova; lasciato o scaduto, passa a un altro', async () => {
    const m = await mondo();
    try {
      assert.equal(await prendiTurno(m.ctx, 'lavoro', 'uno'), true);
      assert.equal(await prendiTurno(m.ctx, 'lavoro', 'due'), false);
      assert.equal(await prendiTurno(m.ctx, 'lavoro', 'uno'), true, 'rinnova');
      assert.equal((await turnoAttuale(m.ctx, 'lavoro'))!.vivo, true);
      await lasciaTurno(m.ctx, 'lavoro', 'due');
      assert.equal(await prendiTurno(m.ctx, 'lavoro', 'due'), false, 'non si lascia il turno di un altro');
      await lasciaTurno(m.ctx, 'lavoro', 'uno');
      assert.equal(await prendiTurno(m.ctx, 'lavoro', 'due'), true);
      await m.db.q(`update turni set fino_a = now() - interval '1 second'`);
      assert.equal(await prendiTurno(m.ctx, 'lavoro', 'tre'), true, 'un processo morto non blocca nessuno');
    } finally { await m.chiudi(); }
  });

  it('dieci processi insieme: lo prende uno solo', async () => {
    const m = await mondo();
    try {
      const esiti = await Promise.all(Array.from({ length: 10 }, (_, i) => prendiTurno(m.ctx, 'lavoro', `p${i}`)));
      assert.equal(esiti.filter(Boolean).length, 1);
    } finally { await m.chiudi(); }
  });
});
