import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { fasceDelGiorno, giornoLocale, inSilenzio, istante, prossimaFascia } from '../../src/condiviso/orari.ts';
import { Cassaforte } from '../../src/server/cifra.ts';
import { leggiConfig } from '../../src/server/config.ts';
import { versoSicuro } from '../../src/server/http/accesso.ts';
import { iscrizioneValida } from '../../src/server/avvisi/push.ts';
import { oscura } from '../../src/server/registro.ts';

const R = 'Europe/Rome';

describe('fasce orarie', () => {
  it('trova la prossima, anche il giorno dopo', () => {
    assert.equal(prossimaFascia([8, 13, 18, 22], R, new Date('2026-12-15T06:59:00Z'))!.toISOString(), '2026-12-15T07:00:00.000Z');
    assert.equal(prossimaFascia([8, 13, 18, 22], R, new Date('2026-12-15T07:00:00Z'))!.toISOString(), '2026-12-15T12:00:00.000Z', 'quella appena scattata non si ripete');
    assert.equal(prossimaFascia([8], R, new Date('2026-12-31T21:30:00Z'))!.toISOString(), '2027-01-01T07:00:00.000Z');
    assert.equal(prossimaFascia([], R, new Date()), null);
  });
  it('resta all\'ora giusta quando cambia l\'ora', () => {
    assert.equal(prossimaFascia([8], R, new Date('2027-03-27T12:00:00Z'))!.toISOString(), '2027-03-28T06:00:00.000Z', 'ora legale');
    assert.equal(prossimaFascia([8], R, new Date('2026-10-24T12:00:00Z'))!.toISOString(), '2026-10-25T07:00:00.000Z', 'ora solare');
    assert.equal(istante(2027, 3, 28, 2, R).toISOString(), '2027-03-28T01:00:00.000Z', 'le 2 non esistono: vale la prima ora dopo');
    assert.equal(fasceDelGiorno([0, 23], R, new Date('2026-12-15T22:59:00Z')).map((d) => d.toISOString()).join(), '2026-12-14T23:00:00.000Z,2026-12-15T22:00:00.000Z');
  });
  it('silenzio a cavallo della mezzanotte', () => {
    const alle = (h: number): boolean => inSilenzio(22, 8, R, istante(2026, 12, 15, h, R));
    assert.deepEqual([21, 22, 3, 7, 8].map(alle), [false, true, true, true, false]);
    assert.equal(inSilenzio(null, 8, R, new Date()), false);
    assert.equal(giornoLocale(new Date('2026-12-15T23:30:00Z'), R), '2026-12-16');
  });
});

describe('segreti', () => {
  const c = new Cassaforte(randomBytes(32).toString('base64'));
  it('si aprono solo con la chiave giusta e intatti', () => {
    const s = c.chiudi('password è');
    assert.equal(c.apri(s), 'password è');
    assert.ok(!s.includes('password'));
    assert.notEqual(s, c.chiudi('password è'));
    assert.throws(() => new Cassaforte(randomBytes(32).toString('base64')).apri(s));
    assert.throws(() => c.apri(`${s.slice(0, -3)}abc`));
    assert.throws(() => new Cassaforte('corta'), /32 byte/);
  });
  it('i biglietti nei link scadono e non si falsificano', () => {
    const b = c.firma({ t: 'r', r: 'x' }, 1);
    assert.deepEqual(c.verifica(b), { t: 'r', r: 'x' });
    const [corpo, segno] = b.split('.');
    const altro = Buffer.from(JSON.stringify({ t: 'r', r: 'y', s: 9e9 })).toString('base64url');
    for (const falso of [`${altro}.${segno}`, `${corpo}.${'a'.repeat(32)}`, corpo!, '', 'a.b.c']) assert.equal(c.verifica(falso), null);
    assert.equal(c.verifica(c.firma({ t: 'r' }, -1)), null);
  });
  it('il registro nasconde chiavi, email, id e iscrizioni', () => {
    const t = oscura('bot 123456789:AAabcFintoghijklmnopqrstuvwxyz0123456789 per mario.rossi+x@gmail.com Bearer abc.def ?code=4/0Axyz&x=1 https://fcm.googleapis.com/fcm/send/abc:def 0f8fad5b-d9cb-469f-a165-70867728950e');
    for (const x of ['AAabc', 'mario', 'abc.def', '4/0Axyz', 'abc:def', '0f8fad5b']) assert.ok(!t.includes(x), `${x} in: ${t}`);
  });
});

describe('configurazione', () => {
  it('in casa nasce da sola: chiave su file, solo localhost', async () => {
    const dati = await mkdtemp(join(tmpdir(), 'scoutly-'));
    const c = await leggiConfig({ SCOUTLY_DATI: dati });
    assert.deepEqual([c.modo, c.ascolta, c.url, c.database, c.vinted.intervalloSec], ['casa', '127.0.0.1', 'http://localhost:3100', null, 30]);
    assert.equal((await readFile(join(dati, 'chiave'), 'utf8')).trim(), c.chiave);
    assert.equal((await leggiConfig({ SCOUTLY_DATI: dati })).chiave, c.chiave, 'la seconda volta usa la stessa');
    await assert.rejects(leggiConfig({ SCOUTLY_DATI: dati, SCOUTLY_URL: 'https://scoutly.it' }), /solo localhost/);
  });
  it('sul server pretende HTTPS, Google, chiave e un ritmo prudente', async () => {
    const base = { DATABASE_URL: 'postgres://x', SCOUTLY_URL: 'https://s.it/', SCOUTLY_CHIAVE: 'k', GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' };
    assert.equal((await leggiConfig(base)).url, 'https://s.it');
    await assert.rejects(leggiConfig({ ...base, SCOUTLY_URL: 'http://s.it' }), /https/);
    await assert.rejects(leggiConfig({ ...base, GOOGLE_CLIENT_ID: '' }), /GOOGLE/);
    await assert.rejects(leggiConfig({ ...base, SCOUTLY_CHIAVE: '' }), /SCOUTLY_CHIAVE/);
    await assert.rejects(leggiConfig({ ...base, VINTED_INTERVALLO_SEC: '5' }), /Valore non valido/);
    await assert.rejects(leggiConfig({ ...base, VINTED_PAGINE_GIORNO: '5000' }), /Valore non valido/);
    const c = await leggiConfig({ ...base, TELEGRAM_API: 'http://truffa', VINTED_FINTO: 'http://truffa', SMTP_FINTO: 'truffa:25' });
    assert.deepEqual([c.telegram.api, c.vinted.base, c.gmail.smtp.host], ['https://api.telegram.org', null, 'smtp.gmail.com'], 'fuori dai test i servizi finti non valgono');
    // I limiti di Telegram: un messaggio al secondo per chat, venti al minuto per gruppo.
    assert.ok(c.telegram.spazioMs.chat >= 1000 && c.telegram.spazioMs.gruppo >= 3000);
  });
});

describe('ingressi', () => {
  it('dopo l\'accesso si resta su Scoutly', () => {
    for (const [v, atteso] of [['/ricerche?x=1', '/ricerche?x=1'], ['//truffa.com', '/'], ['/\\truffa.com', '/'], ['https://truffa.com', '/'], ['/a\nb', '/'], [undefined, '/']] as const) assert.equal(versoSicuro(v), atteso);
  });
  it('le iscrizioni del browser vanno solo ai servizi di notifica veri', () => {
    const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
    assert.ok(iscrizioneValida({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys }));
    assert.ok(iscrizioneValida({ endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/x', keys }));
    for (const endpoint of ['https://truffa.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.truffa.com/x', 'https://169.254.169.254/x', 'x']) assert.equal(iscrizioneValida({ endpoint, keys }), null, endpoint);
    assert.equal(iscrizioneValida({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'x', auth: 'y' } }), null);
  });
});
