// 0.6.0: i gruppi Telegram dal giro vero, con un Telegram finto. Accesso, scelta, lettura, avvisi, errori, uscita.
// NON PROVATO SUL VERO: il client vero (teleproto) non ha mai parlato con Telegram; qui si prova tutto quello che c'è intorno.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Hono } from 'hono';
import { mondo, spec, type Mondo } from '../aiuti.ts';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { ErroreTelegramGruppi } from '../../src/server/fonti/telegram-client.ts';
import { creaApp } from '../../src/server/http/app.ts';
import { marketplace } from '../../src/server/http/dati.ts';
import { accedi, cercaInTutte, chiediCodice, elencoChat, leggiGruppi, numeroTelefono, password, scegliChat, scollega, statoGruppi } from '../../src/server/motore/gruppi.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { URGENZA_DI_SERIE } from '../../src/condiviso/spec.ts';
import type { Utente } from '../../src/server/http/accesso.ts';

const BASE = 'http://localhost:3999';

describe('Gruppi Telegram', () => {
  let m: Mondo;
  let u: string;
  const conta = async (sql: string, p: unknown[] = []): Promise<number> => (await m.db.uno<{ n: number }>(`select count(*)::int as n from (${sql}) x`, p))!.n;
  const utente = async (): Promise<Utente> => (await m.db.uno<Utente>('select * from utenti where id = $1', [u]))!;
  const riga = async () => (await marketplace(m.ctx, await utente())).find((x) => x.id === 'telegram')!;
  /** Entra con il codice, sceglie i primi due gruppi: si parte dai messaggi che arrivano dopo. */
  const collega = async (): Promise<void> => {
    await chiediCodice(m.ctx, u, '+39 333 1234567');
    await accedi(m.ctx, u, '12345');
    await scegliChat(m.ctx, u, ['1001', '1002']);
  };

  before(async () => { m = await mondo(); });
  after(async () => { await m.chiudi(); });
  beforeEach(async () => {
    await m.db.q('truncate utenti, piani, letture, annunci, avvisi, errori restart identity cascade');
    await m.db.q(`update fonti set ultima_lettura = null, ultimo_successo = null where id = 'telegram'`);
    m.orologio.vai('2026-12-19T09:30:00Z');
    Object.assign(m.gruppi, { chiamate: [], passwordConto: null, chiuse: new Set(), prossimoErrore: new Map(), erroriChat: new Map(), messaggi: new Map() });
    m.telegram.chiamate = [];
    u = await m.utente('Andrea', { silenzio_da: 23, silenzio_a: 8 });
    await m.canale(u, 'telegram', '555');
  });

  it('accesso con codice e password: la sessione resta cifrata, il numero no', async () => {
    assert.equal(numeroTelefono('333 123 4567'), '+393331234567', 'un cellulare italiano senza prefisso diventa +39');
    assert.equal(numeroTelefono('0044 7700 900123'), '+447700900123');
    assert.throws(() => numeroTelefono('12'), /prefisso/);
    m.gruppi.passwordConto = 'segreta';
    await chiediCodice(m.ctx, u, '333 1234567');
    assert.deepEqual(m.gruppi.di('chiediCodice'), ['+393331234567']);
    assert.deepEqual((await statoGruppi(m.ctx, u)).attesa, { fase: 'codice', telefono: '+39 ••• 567', suggerimento: null });
    await assert.rejects(accedi(m.ctx, u, '11111'), /Il codice non è giusto/);
    assert.deepEqual(await accedi(m.ctx, u, '1 2 3 4 5'), { serve: 'password', suggerimento: 'il solito' });
    await assert.rejects(password(m.ctx, u, 'sbagliata'), /password .* non è giusta/);
    assert.deepEqual(await password(m.ctx, u, 'segreta'), { nome: 'Andrea M.' });
    const a = (await m.db.uno<{ sessione: string; nome: string }>('select sessione, nome from telegram_account where utente_id = $1', [u]))!;
    assert.equal(a.nome, 'Andrea M.');
    assert.doesNotMatch(a.sessione, /sessione-finta/, 'cifrata');
    assert.match(m.ctx.cassaforte.apri(a.sessione), /^sessione-finta-\d+:dentro$/);
    const s = await statoGruppi(m.ctx, u);
    assert.deepEqual([s.app, s.account?.stato, s.attesa, s.chat.length], [true, 'attivo', null, 0]);
    assert.equal(JSON.stringify(await m.db.q('select * from telegram_account')).includes('333'), false, 'il numero non si salva');
    assert.deepEqual((await riga()).statoMercato, 'non_configurato', 'senza gruppi scelti');
  });

  it('i limiti dell\'accesso: troppi codici, accesso scaduto, troppi tentativi', async () => {
    for (let i = 0; i < 5; i++) await chiediCodice(m.ctx, u, '+393331234567');
    await assert.rejects(chiediCodice(m.ctx, u, '+393331234567'), (e: { stato: number }) => e.stato === 429);
    m.orologio.avanti(61);
    await chiediCodice(m.ctx, u, '+393331234567');
    m.orologio.avanti(11);
    await assert.rejects(accedi(m.ctx, u, '12345'), /scaduto/);
    m.orologio.avanti(61);
    await chiediCodice(m.ctx, u, '+393331234567');
    for (let i = 0; i < 5; i++) await assert.rejects(accedi(m.ctx, u, '99999'), /non è giusto/);
    await assert.rejects(accedi(m.ctx, u, '12345'), /Troppi tentativi/);
  });

  it('legge solo i messaggi nuovi dei gruppi scelti, salva solo quello che serve e avvisa con il link al messaggio', async () => {
    m.gruppi.scrivi('1001', 'Vendo Root 30€, vecchio messaggio');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root', fonti: ['vinted', 'telegram'] }) });
    await collega();
    assert.deepEqual(await m.db.q('select chat_id, tipo, ultimo::int as ultimo from telegram_chat order by chat_id'), [{ chat_id: '1001', tipo: 'supergruppo', ultimo: 501 }, { chat_id: '1002', tipo: 'canale', ultimo: 0 }]);
    assert.deepEqual((await elencoChat(m.ctx, u)).map((c) => [c.titolo, c.scelta]), [['Mercatino giochi da tavolo', true], ['Offerte giochi usati', true], ['Amici del giovedì', false]]);
    assert.equal((await riga()).statoMercato, 'attivo');

    const root = m.gruppi.scrivi('1001', 'Vendo:\nRoot 40€\nWingspan 30€\nSpedizione 7€');
    m.gruppi.scrivi('1001', 'Cerco Root, pago bene');
    m.gruppi.scrivi('1001', 'Ieri ho giocato a Root, bellissimo');
    m.gruppi.scrivi('1002', 'Nuovo arrivo: Root edizione deluxe');
    m.gruppi.scrivi('1003', 'Vendo Root 20€ (gruppo non scelto)');
    assert.equal(await leggiGruppi(m.ctx), 1);
    const trovati = await m.db.q<{ titolo: string; prezzo: number | null; url: string; descrizione: string; esito: string }>(`select a.titolo, a.prezzo, a.url, a.descrizione, r.esito from riscontri r join annunci a on a.id = r.annuncio_id order by a.titolo`);
    assert.deepEqual(trovati.map((t) => [t.titolo, t.prezzo, t.url]), [['Nuovo arrivo: Root edizione deluxe', null, 'https://t.me/offertegiochi/505'], ['Root', 4000, `https://t.me/c/1001/${root}`]]);
    assert.doesNotMatch(trovati[1]!.descrizione, /Wingspan/, 'la descrizione di Root non contiene gli altri giochi');
    assert.equal(await conta(`select 1 from annunci where fonte = 'telegram'`), 2, 'Wingspan e le chiacchiere non si salvano');
    assert.deepEqual(m.gruppi.di('leggi').at(-1), [{ id: '1001', dopo: 501, hash: '9001', tipo: 'supergruppo' }, { id: '1002', dopo: 0, hash: '9002', tipo: 'canale' }]);
    assert.deepEqual(await m.db.q('select chat_id, ultimo::int as ultimo from telegram_chat order by chat_id'), [{ chat_id: '1001', ultimo: 504 }, { chat_id: '1002', ultimo: 505 }]);

    await consegna(m.ctx);
    const mandati = m.telegram.chiamate.filter((c) => c.metodo.startsWith('send'));
    assert.equal(mandati.length, 2);
    assert.ok(mandati.every((c) => m.telegram.pulsanti(c.corpo)[0]!.text === 'Apri su Telegram'));
    assert.deepEqual(mandati.map((c) => m.telegram.pulsanti(c.corpo)[0]!.url).sort(), [`https://t.me/c/1001/${root}`, 'https://t.me/offertegiochi/505']);

    // Il giro dopo, prima del suo turno, non legge; dopo due minuti sì, ma non c'è niente di nuovo.
    assert.equal(await leggiGruppi(m.ctx), 0);
    m.orologio.avanti(2);
    assert.equal(await leggiGruppi(m.ctx), 1);
    assert.equal(await conta('select 1 from riscontri'), 2);
    assert.ok((await statoGruppi(m.ctx, u)).account!.lettoIl);
  });

  it('senza ricerche su Telegram tiene solo il segno; spento da te non legge; «tutte le ricerche» aggiunge Telegram con la storia', async () => {
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root' }) });
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Cascadia' }), stato: 'pausa' });
    await collega();
    m.gruppi.scrivi('1001', 'Vendo Root 40€');
    await leggiGruppi(m.ctx);
    assert.deepEqual(m.gruppi.di('leggi').at(-1), [{ id: '1001', dopo: null, hash: '9001', tipo: 'supergruppo' }, { id: '1002', dopo: null, hash: '9002', tipo: 'canale' }]);
    assert.equal(await conta('select 1 from riscontri'), 0);
    assert.deepEqual((await statoGruppi(m.ctx, u)).ricerche, { con: 0, senza: 1 });

    assert.equal(await cercaInTutte(m.ctx, u), 1, 'solo le attive');
    assert.equal(await cercaInTutte(m.ctx, u), 0);
    assert.deepEqual((await m.db.q<{ cosa: string[] }>(`select cosa from ricerche_modifiche m join ricerche r on r.id = m.ricerca_id where r.titolo = 'Root' order by m.id desc limit 1`))[0]!.cosa, ['Telegram: aggiunto']);
    m.gruppi.scrivi('1001', 'Vendo Root deluxe 60€');
    m.orologio.avanti(2);
    await leggiGruppi(m.ctx);
    assert.deepEqual((await m.db.q<{ titolo: string }>('select a.titolo from riscontri r join annunci a on a.id = r.annuncio_id')).map((x) => x.titolo), ['Root deluxe'], 'il primo messaggio era prima della ricerca');

    await m.db.q(`update utenti set fonti_spente = array['telegram'] where id = $1`, [u]);
    const prima = m.gruppi.di('leggi').length;
    m.orologio.avanti(2);
    await leggiGruppi(m.ctx);
    assert.equal(m.gruppi.di('leggi').length, prima, 'spento: nessuna lettura');
    assert.equal((await riga()).statoMercato, 'in_pausa');
  });

  it('gli avvisi urgenti valgono anche per Telegram', async () => {
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root', fonti: ['telegram'], urgenza: { ...URGENZA_DI_SERIE, attiva: true, volte: 2, ogniMin: 5 } }) });
    await collega();
    m.gruppi.scrivi('1001', 'Vendo Root 40€');
    await leggiGruppi(m.ctx);
    assert.deepEqual(await m.db.q('select urgente, volte from avvisi'), [{ urgente: true, volte: 2 }]);
    await consegna(m.ctx);
    assert.match(String(m.telegram.chiamate.find((c) => c.metodo.startsWith('send'))!.corpo.text), /^<b>🚨 URGENTE \(1 di 2\)<\/b>/);
  });

  it('accesso chiuso da Telegram: da rifare, i gruppi restano e si riparte da dove ci si era fermati', async () => {
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root', fonti: ['telegram'] }) });
    await collega();
    const sessione = m.ctx.cassaforte.apri((await m.db.uno<{ sessione: string }>('select sessione from telegram_account'))!.sessione);
    m.gruppi.chiuse.add(sessione);
    m.gruppi.scrivi('1001', 'Vendo Root 40€');
    await leggiGruppi(m.ctx);
    const r = await riga();
    assert.deepEqual([r.statoMercato, r.motivo], ['autenticazione', 'Telegram ha chiuso l\'accesso di Scoutly: collegalo di nuovo.']);
    assert.equal(await leggiGruppi(m.ctx), 0, 'non riprova da solo');
    await assert.rejects(elencoChat(m.ctx, u), /collegalo di nuovo/);
    await chiediCodice(m.ctx, u, '+393331234567');
    await accedi(m.ctx, u, '12345');
    assert.equal(await conta('select 1 from telegram_chat'), 2);
    await leggiGruppi(m.ctx);
    assert.deepEqual((await m.db.q<{ titolo: string }>('select a.titolo from riscontri r join annunci a on a.id = r.annuncio_id')).map((x) => x.titolo), ['Root'], 'il messaggio arrivato nel frattempo si legge');
  });

  it('Telegram chiede di aspettare, un gruppo non si legge più, la rete non risponde: ognuno al suo posto', async () => {
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root', fonti: ['telegram'] }) });
    await collega();
    m.gruppi.prossimoErrore.set('leggi', new ErroreTelegramGruppi('attesa', 'Telegram chiede di aspettare 300 secondi.', 300));
    await leggiGruppi(m.ctx);
    let a = (await m.db.uno<{ motivo: string | null; prossimo_il: Date }>('select motivo, prossimo_il from telegram_account'))!;
    assert.equal(a.motivo, 'Telegram chiede di aspettare 300 secondi.');
    assert.equal(a.prossimo_il.getTime() - m.orologio.ora().getTime(), 300_000);
    assert.deepEqual([(await riga()).statoMercato, (await riga()).motivo], ['errore', 'Telegram chiede di aspettare 300 secondi.']);
    m.orologio.avanti(4);
    assert.equal(await leggiGruppi(m.ctx), 0, 'prima dei cinque minuti no');
    m.orologio.avanti(2);
    m.gruppi.erroriChat.set('1002', new ErroreTelegramGruppi('chat', 'Questo gruppo non si può più leggere: forse ne sei uscito.'));
    m.gruppi.scrivi('1001', 'Vendo Root 40€');
    await leggiGruppi(m.ctx);
    assert.equal(await conta('select 1 from riscontri'), 1, 'l\'altro gruppo si legge lo stesso');
    assert.deepEqual(await m.db.q('select chat_id, errore from telegram_chat where errore is not null'), [{ chat_id: '1002', errore: 'Questo gruppo non si può più leggere: forse ne sei uscito.' }]);
    a = (await m.db.uno<{ motivo: string | null; prossimo_il: Date }>('select motivo, prossimo_il from telegram_account'))!;
    assert.equal(a.motivo, null);
    assert.deepEqual((await riga()).gruppi, { scelti: 2, guasti: 1 });
    m.gruppi.prossimoErrore.set('leggi', new ErroreTelegramGruppi('rete', 'Telegram non risponde: riprovo tra poco.'));
    m.orologio.avanti(2);
    await leggiGruppi(m.ctx);
    a = (await m.db.uno<{ motivo: string | null; prossimo_il: Date }>('select motivo, prossimo_il from telegram_account'))!;
    assert.equal(a.prossimo_il.getTime() - m.orologio.ora().getTime(), 240_000, 'dopo un guasto aspetta il doppio');
    assert.equal(await conta(`select 1 from errori where dove = 'gruppi-telegram'`), 0, 'attese e rete non riempiono il registro');
  });

  it('scollegare chiude l\'accesso anche su Telegram; anche cancellando l\'account', async () => {
    await collega();
    const sessione = m.ctx.cassaforte.apri((await m.db.uno<{ sessione: string }>('select sessione from telegram_account'))!.sessione);
    await scollega(m.ctx, u);
    assert.deepEqual(m.gruppi.di('esci'), [sessione]);
    assert.equal(await conta('select 1 from telegram_account') + await conta('select 1 from telegram_chat'), 0);
    assert.equal((await riga()).statoMercato, 'non_configurato');

    // Dall'interfaccia, in casa: «Cancella il mio account» passa da Telegram prima di cancellare.
    const casa = await mondo({ modo: 'casa' });
    try {
      const app = creaApp(casa.ctx) as unknown as Hono;
      const chiama = async (metodo: string, percorso: string, corpo?: unknown) => {
        const r = await app.request(`${BASE}${percorso}`, { method: metodo, headers: { host: 'localhost:3999', ...(metodo === 'GET' ? {} : { origin: BASE, 'content-type': 'application/json' }) }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
        return { stato: r.status, j: (await r.json().catch(() => ({}))) as Record<string, unknown> };
      };
      assert.equal((await chiama('POST', '/api/telegram-gruppi/codice', { telefono: '3331234567' })).stato, 200);
      assert.deepEqual((await chiama('POST', '/api/telegram-gruppi/accedi', { codice: '12345' })).j, { nome: 'Andrea M.' });
      assert.deepEqual((await chiama('PUT', '/api/telegram-gruppi/chat', { ids: ['1003', 'x; drop table'] })).j, { scelte: 1 });
      assert.deepEqual(((await chiama('GET', '/api/telegram-gruppi')).j.chat as { titolo: string }[]).map((c) => c.titolo), ['Amici del giovedì']);
      const report = JSON.stringify((await chiama('GET', '/api/diagnostica')).j);
      assert.match(report, /"telegram":\{"stato":"attiva".*"account":\{"stato":"attivo".*"gruppi":1/);
      assert.doesNotMatch(report, /Amici|sessione-finta|333|Andrea M/, 'niente nomi, sessioni o numeri nel report');
      assert.equal((await chiama('DELETE', '/api/io', { conferma: 'cancella' })).stato, 200);
      assert.equal(casa.gruppi.di('esci').length, 1);
      assert.equal(await casa.db.uno('select 1 from telegram_account'), null);
    } finally { await casa.chiudi(); }
  });

  it('senza l\'app Telegram: il marketplace lo dice, l\'accesso non parte; Gestione la salva cifrata', async () => {
    const senza = await mondo({ modo: 'casa', env: { TELEGRAM_APP_ID: '', TELEGRAM_APP_HASH: '' } });
    try {
      const io = await senza.utente('Andrea', { ruolo: 'gestore' });
      const r = (await marketplace(senza.ctx, (await senza.db.uno<Utente>('select * from utenti where id = $1', [io]))!)).find((x) => x.id === 'telegram')!;
      assert.deepEqual([r.statoMercato, r.motivo], ['non_configurato', 'Chi gestisce Scoutly deve prima registrare l\'app Telegram.']);
      await assert.rejects(chiediCodice(senza.ctx, io, '+393331234567'), (e: { stato: number; message: string }) => e.stato === 409 && /Gestione/.test(e.message));
      assert.equal(await leggiGruppi(senza.ctx), 0);
      const app = creaApp(senza.ctx) as unknown as Hono;
      const metti = async (corpo: unknown) => (await app.request(`${BASE}/api/gestione/telegram-app`, { method: 'PUT', headers: { host: 'localhost:3999', origin: BASE, 'content-type': 'application/json' }, body: JSON.stringify(corpo) })).status;
      assert.equal(await metti({ id: 'abc', hash: '0123456789abcdef0123456789abcdef' }), 400);
      assert.equal(await metti({ id: '123456', hash: 'corto' }), 400);
      assert.equal(await metti({ id: '123456', hash: '0123456789ABCDEF0123456789ABCDEF' }), 200);
      const salvato = await senza.db.uno<{ valore: string; cifrato: boolean }>(`select valore, cifrato from impostazioni where chiave = 'telegram_app_hash'`);
      assert.equal(salvato!.cifrato, true);
      assert.doesNotMatch(salvato!.valore, /0123456789abcdef/);
      assert.deepEqual((await senza.ctx.servizi()).telegramApp, { id: 123456, hash: '0123456789abcdef0123456789abcdef' });
      assert.equal((await app.request(`${BASE}/api/gestione/telegram-app`, { method: 'DELETE', headers: { host: 'localhost:3999', origin: BASE } })).status, 200);
      assert.equal((await senza.ctx.servizi()).telegramApp, null);
    } finally { await senza.chiudi(); }
  });
});
