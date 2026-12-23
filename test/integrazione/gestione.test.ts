// Il pannello: chi può cosa, cosa resta scritto, cosa succede a tutti quando si ferma qualcosa.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { setTimeout as aspetta } from 'node:timers/promises';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { scriviImpostazione } from '../../src/server/contesto.ts';
import { notificaComunicazioni, notificaManutenzioni } from '../../src/server/gestione/comunicazioni.ts';
import { avviaSentinella } from '../../src/server/gestione/sentinella.ts';
import { controlla, sorveglia } from '../../src/server/gestione/sorveglianza.ts';
import { segnaVersione } from '../../src/server/gestione/versioni.ts';
import { allineaRuoli } from '../../src/server/http/accesso.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { statoFonte } from '../../src/server/motore/fonti.ts';
import { codice, passoDi } from '../../src/server/totp.ts';
import { daCapo, mondo, naviga, spec, type Chiama, type Mondo } from '../aiuti.ts';

let m: Mondo;
let capoId: string; let utenteId: string; let modId: string;
let capo: Chiama; let utente: Chiama; let mod: Chiama;
before(async () => { m = await mondo(); });
after(() => m.chiudi());
beforeEach(async () => {
  await daCapo(m);
  capoId = await m.utente('Capo', { ruolo: 'gestore' });
  utenteId = await m.utente('Anna');
  modId = await m.utente('Mod', { ruolo: 'moderatore' });
  [capo, utente, mod] = [await naviga(m, capoId), await naviga(m, utenteId), await naviga(m, modId)];
});

const ROTTE_GESTORE: [string, string, unknown?][] = [
  ['GET', '/api/gestione/persone'], ['GET', '/api/gestione/marketplace'], ['POST', '/api/gestione/marketplace/vinted/sospendi', { motivo: 'x' }], ['POST', '/api/gestione/vinted/riprendi'], ['GET', '/api/gestione/bandiere'], ['PUT', '/api/gestione/bandiere/MAINTENANCE_MODE', { accesa: true }],
  ['GET', '/api/gestione/registro'], ['GET', '/api/gestione/errori'], ['GET', '/api/gestione/copie'], ['POST', '/api/gestione/copie/scarica'], ['GET', '/api/gestione/stato'], ['PUT', '/api/gestione/telegram', { token: 'x' }], ['DELETE', '/api/gestione/telegram'],
  ['POST', '/api/gestione/comunicazioni', { titolo: 'x' }], ['POST', '/api/gestione/manutenzioni', {}], ['PUT', '/api/gestione/conservazione', {}], ['GET', '/api/gestione/consumi'], ['POST', '/api/gestione/falliti/riprova', {}],
];

const ruoloSalvato = async (x: Mondo, id: string): Promise<string> => (await x.db.uno<{ ruolo: string }>('select ruolo from utenti where id = $1', [id]))!.ruolo;

describe('Ruoli', () => {
  it('chi non gestisce non apre niente, nemmeno chiamando le rotte a mano; il moderatore vede solo segnalazioni e panoramica', async () => {
    for (const [me, p, c] of [...ROTTE_GESTORE, ['GET', '/api/gestione/panoramica'], ['GET', '/api/gestione/segnalazioni']] as [string, string, unknown?][]) assert.equal((await utente(me, p, c)).stato, 403, `utente ${me} ${p}`);
    for (const [me, p, c] of ROTTE_GESTORE) assert.equal((await mod(me, p, c)).stato, 403, `moderatore ${me} ${p}`);
    assert.equal((await mod('GET', '/api/gestione/panoramica')).stato, 200);
    assert.equal((await mod('GET', '/api/gestione/segnalazioni')).stato, 200);
    const nessuno = await naviga(m, null);
    assert.equal((await nessuno('GET', '/api/gestione/panoramica')).stato, 401);
    // Nessuna rotta per promuovere sé stessi.
    assert.equal((await utente('PUT', '/api/io', { ruolo: 'gestore' })).stato, 200);
    assert.equal((await utente('POST', `/api/gestione/persone/${utenteId}/ruolo`, { ruolo: 'gestore' })).stato, 403);
    assert.equal((await m.db.uno<{ ruolo: string }>('select ruolo from utenti where id = $1', [utenteId]))!.ruolo, 'utente');
  });

  it('il primo amministratore viene da INITIAL_ADMIN_EMAIL; un ruolo dato dal pannello resta dopo un riavvio', async () => {
    const x = await mondo({ env: { INITIAL_ADMIN_EMAIL: 'Prima@Prova.it', SCOUTLY_GESTORI: 'altra@prova.it' } });
    try {
      assert.deepEqual(x.ctx.cfg.gestori, ['altra@prova.it', 'prima@prova.it']);
      const a = await x.utente('Prima', { email: 'prima@prova.it' }).catch(async () => { const id = await x.utente('Prima'); await x.db.q(`update utenti set email = 'prima@prova.it' where id = $1`, [id]); return id; });
      const b = await x.utente('Bea');
      await allineaRuoli(x.ctx);
      assert.deepEqual([await ruoloSalvato(x, a), await ruoloSalvato(x, b)], ['gestore', 'utente']);
      const io = await naviga(x, a);
      assert.equal((await io('POST', `/api/gestione/persone/${b}/ruolo`, { ruolo: 'moderatore' })).stato, 200);
      await allineaRuoli(x.ctx);
      assert.equal(await ruoloSalvato(x, b), 'moderatore');
      const c = await x.utente('Cino', { ruolo: 'gestore', ruolo_scelto: 'gestore' });
      const lui = await naviga(x, c);
      const no = await lui('POST', `/api/gestione/persone/${a}/ruolo`, { ruolo: 'utente' });
      assert.equal(no.stato, 409, 'chi è gestore per variabile d\'ambiente si cambia solo da lì');
      assert.equal((await lui('POST', `/api/gestione/persone/${c}/sospendi`, { motivo: 'x' })).stato, 409, 'non ci si chiude fuori da soli');
    } finally { await x.chiudi(); }
  });

  it('un riavvio non toglie il pannello all\'unica persona che lo gestisce, anche se l\'elenco manca o non le corrisponde', async () => {
    // Come su Railway il 23/12/2026: fino alla 0.6.0 il ruolo si decideva all'accesso e restava, e nelle variabili quell'email non c'era più.
    for (const elenco of ['', 'scritta-male@prova.it']) {
      const x = await mondo({ env: { SCOUTLY_GESTORI: elenco } });
      try {
        const [a, b] = [await x.utente('Andrea', { ruolo: 'gestore' }), await x.utente('Bea')];
        await allineaRuoli(x.ctx);
        assert.deepEqual([await ruoloSalvato(x, a), await ruoloSalvato(x, b)], ['gestore', 'utente'], elenco || 'elenco vuoto');
      } finally { await x.chiudi(); }
    }
  });

  it('se gestisce un altro account attivo, chi non è più nell\'elenco smette', async () => {
    const x = await mondo({ env: { SCOUTLY_GESTORI: 'nuovo@prova.it' } });
    try {
      const [vecchio, nuovo, scelto] = [await x.utente('Vecchio', { ruolo: 'gestore' }), await x.utente('Nuovo'), await x.utente('Scelto', { ruolo: 'gestore' })];
      // L'account dell'elenco c'è ma è sospeso: non può entrare, quindi non conta.
      await x.db.q(`update utenti set email = 'nuovo@prova.it', sospeso_il = now() where id = $1`, [nuovo]);
      await allineaRuoli(x.ctx);
      assert.deepEqual([await ruoloSalvato(x, vecchio), await ruoloSalvato(x, scelto)], ['gestore', 'gestore']);
      await x.db.q('update utenti set sospeso_il = null where id = $1', [nuovo]);
      await allineaRuoli(x.ctx);
      assert.deepEqual([await ruoloSalvato(x, vecchio), await ruoloSalvato(x, nuovo), await ruoloSalvato(x, scelto)], ['utente', 'gestore', 'utente']);
      // Lo stesso con un gestore nominato dal pannello e nessuno nell'elenco.
      await x.db.q(`update utenti set ruolo = 'gestore', ruolo_scelto = 'gestore' where id = $1`, [scelto]);
      await x.db.q(`update utenti set ruolo = 'gestore' where id = $1`, [vecchio]);
      await x.db.q('delete from utenti where id = $1', [nuovo]);
      await allineaRuoli(x.ctx);
      assert.deepEqual([await ruoloSalvato(x, vecchio), await ruoloSalvato(x, scelto)], ['utente', 'gestore']);
    } finally { await x.chiudi(); }
  });
});

describe('Verifica in due passaggi', () => {
  it('se obbligatoria, il pannello resta chiuso finché non si collega l\'app; poi chiede il codice a ogni sessione', async () => {
    const x = await mondo({ env: { SCOUTLY_2FA_GESTORI: 'obbligatoria' } });
    try {
      const id = await x.utente('Capo', { ruolo: 'gestore' });
      const io = await naviga(x, id);
      const chiuso = await io('GET', '/api/gestione/panoramica');
      assert.deepEqual([chiuso.stato, chiuso.j.serve], [403, '2fa-attiva']);
      const { segreto, indirizzo } = (await io('POST', '/api/due-fattori/inizia')).j as { segreto: string; indirizzo: string };
      assert.match(indirizzo, /^otpauth:\/\/totp\/Scoutly:/);
      assert.equal((await io('POST', '/api/due-fattori/attiva', { codice: '000000' })).stato, 400);
      const adesso = (): string => codice(segreto, passoDi(x.orologio.ora()));
      const riserva = (await io('POST', '/api/due-fattori/attiva', { codice: adesso() })).j.riserva as string[];
      assert.equal(riserva.length, 10);
      assert.equal((await io('GET', '/api/gestione/panoramica')).stato, 200);
      assert.doesNotMatch(JSON.stringify(await x.db.q('select totp_segreto, totp_riserva from utenti')), new RegExp(`${segreto}|${riserva[0]}`), 'cifrato e con impronte');
      // Un altro dispositivo riparte dal codice; uno già usato non vale.
      const la = await naviga(x, id);
      assert.deepEqual([(await la('GET', '/api/gestione/panoramica')).j.serve], ['2fa']);
      assert.equal((await la('POST', '/api/due-fattori/verifica', { codice: adesso() })).stato, 400, 'lo stesso codice due volte no');
      x.orologio.avanti(1);
      assert.equal((await la('POST', '/api/due-fattori/verifica', { codice: adesso() })).stato, 200);
      assert.equal((await la('GET', '/api/gestione/panoramica')).stato, 200);
      x.orologio.avanti(13 * 60);
      assert.equal((await la('GET', '/api/gestione/panoramica')).stato, 403, 'dopo dodici ore si richiede');
      assert.deepEqual((await la('POST', '/api/due-fattori/verifica', { codice: riserva[3] })).j, { restano: 9 });
      assert.equal((await la('POST', '/api/due-fattori/verifica', { codice: riserva[3] })).stato, 400, 'un codice di riserva vale una volta');
      for (let i = 0; i < 6; i++) await la('POST', '/api/due-fattori/verifica', { codice: '111111' });
      assert.equal((await la('POST', '/api/due-fattori/verifica', { codice: '111111' })).stato, 429, 'non si tira a indovinare');
    } finally { await x.chiudi(); }
  });
});

describe('Persone', () => {
  it('sospendere ferma tutto e lo dice alla persona; riattivare riprende; nel registro resta chi e perché', async () => {
    await m.canale(utenteId, 'telegram', '555');
    m.vinted.annunci = [{ id: 1, titolo: 'Azul', prezzo: 20 }];
    await salvaRicerca(m.ctx, utenteId, { spec: spec({ nome: 'Azul' }) });
    await m.leggi();
    assert.equal((await capo('POST', `/api/gestione/persone/${utenteId}/sospendi`, { motivo: '' })).stato, 400, 'serve un motivo');
    assert.equal((await capo('POST', `/api/gestione/persone/${utenteId}/sospendi`, { motivo: 'Troppe ricerche automatiche' })).stato, 200);
    const io = (await utente('GET', '/api/io')).j.fermo as { tipo: string; motivo: string };
    assert.deepEqual([io.tipo, io.motivo], ['sospeso', 'Troppe ricerche automatiche']);
    assert.equal((await utente('GET', '/api/ricerche')).stato, 403);
    assert.equal((await utente('POST', '/api/io/riprendi')).stato, 409, 'non si riattiva da sola');
    m.vinted.annunci.unshift({ id: 2, titolo: 'Azul nuovo', prezzo: 10 });
    m.orologio.avanti(24 * 60);
    assert.equal(await m.leggi(), 0);
    capo = await naviga(m, capoId);
    assert.equal((await capo('POST', `/api/gestione/persone/${utenteId}/riattiva`, {})).stato, 200);
    assert.ok(await m.leggi() > 0);
    const r = (await capo('GET', '/api/gestione/registro')).j.voci as { azione: string; oggetto: string; dettagli: { motivo?: string }; chi: string; richiesta: string }[];
    assert.deepEqual(r.map((x) => x.azione), ['persona: riattivata', 'persona: sospesa']);
    assert.equal(r[1]!.dettagli.motivo, 'Troppe ricerche automatiche');
    assert.ok(r[0]!.richiesta.length >= 8, 'si lega alla riga del registro tecnico');
  });

  it('cerca, scheda, piano, sessioni, cestino; la scheda non dice cosa cerca né cosa trova', async () => {
    m.vinted.annunci = [{ id: 1, titolo: 'Segretissimo', prezzo: 20 }];
    await salvaRicerca(m.ctx, utenteId, { spec: spec({ nome: 'Segretissimo' }) });
    await m.leggi();
    const c = (await capo('GET', '/api/gestione/persone?testo=anna')).j as { voci: { id: string; ricerche: number }[]; totale: number };
    assert.deepEqual([c.totale, c.voci[0]!.id, c.voci[0]!.ricerche], [1, utenteId, 1]);
    const s = await capo('GET', `/api/gestione/persone/${utenteId}`);
    assert.doesNotMatch(s.testo, /Segretissimo/);
    assert.equal((await capo('POST', `/api/gestione/persone/${utenteId}/piano`, { piano: 'pro', fino: '2027-01-01T00:00:00Z' })).stato, 200);
    assert.equal((await capo('POST', `/api/gestione/persone/${utenteId}/piano`, { piano: 'oro' })).stato, 400);
    assert.deepEqual((await capo('POST', `/api/gestione/persone/${utenteId}/sessioni`, {})).j, { chiuse: 1 });
    assert.equal((await utente('GET', '/api/io')).stato, 401);
    assert.equal((await capo('POST', `/api/gestione/persone/${utenteId}/elimina`, {})).stato, 400);
    assert.equal((await capo('POST', `/api/gestione/persone/${utenteId}/elimina`, { conferma: 'elimina' })).stato, 200);
    assert.equal(((await capo('GET', '/api/gestione/persone?stato=cestino')).j.voci as []).length, 1);
    assert.equal((await capo('GET', '/api/gestione/persone?testo=%25')).j.totale, 0, 'i caratteri speciali della ricerca non fanno da jolly');
  });
});

describe('Funzioni e manutenzione', () => {
  it('manutenzione: chi usa Scoutly vede il messaggio e nessun dato cambia; chi gestisce entra; sola lettura: si guarda ma non si scrive', async () => {
    assert.equal((await capo('PUT', '/api/gestione/bandiere/MAINTENANCE_MODE', { accesa: true, messaggio: 'Sistemo il database', finoA: '2026-12-15T08:00:00Z' })).stato, 200);
    const r = await utente('GET', '/api/ricerche');
    assert.deepEqual([r.stato, (r.j.manutenzione as { messaggio: string }).messaggio, r.r.headers.get('retry-after')], [503, 'Sistemo il database', '5400']);
    assert.equal((await mod('GET', '/api/ricerche')).stato, 503);
    assert.equal((await capo('GET', '/api/ricerche')).stato, 200);
    const pubblico = (await (await naviga(m, null))('GET', '/api/pubblico/info')).j.servizio as { stato: string };
    assert.equal(pubblico.stato, 'chiuso');
    await capo('PUT', '/api/gestione/bandiere/MAINTENANCE_MODE', { accesa: false });
    await capo('PUT', '/api/gestione/bandiere/READ_ONLY_MODE', { accesa: true });
    assert.equal((await utente('GET', '/api/ricerche')).stato, 200);
    const w = await utente('POST', '/api/gruppi', { nome: 'x' });
    assert.deepEqual([w.stato, w.j.solaLettura], [503, true]);
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from gruppi'))!.n, 0);
    assert.equal((await utente('POST', '/api/esci')).stato, 200, 'uscire si può sempre');
    await capo('PUT', '/api/gestione/bandiere/READ_ONLY_MODE', { accesa: false });
    const v = (await capo('GET', '/api/gestione/bandiere')).j.voci as { nome: string; accesa: boolean; storia: unknown[]; bloccata?: string }[];
    assert.equal(v.find((x) => x.nome === 'READ_ONLY_MODE')!.storia.length, 2);
    assert.equal((await capo('PUT', '/api/gestione/bandiere/COMMUNITY_ENABLED', { accesa: true })).stato, 409, 'non realizzata: non si finge');
    assert.equal((await capo('PUT', '/api/gestione/bandiere/INVENTATA', { accesa: true })).stato, 404);
  });

  it('manutenzione programmata: preavviso, chiusura all\'ora giusta, riapertura da sola; spostarla avvisa di nuovo', async () => {
    const d = { titolo: 'Database nuovo', testo: 'Dieci minuti.', inizio: '2026-12-16T02:00:00Z', durataMin: 30, modo: 'chiuso', preavvisoOre: 12, pubblica: true };
    const id = (await capo('POST', '/api/gestione/manutenzioni', d)).j.id as string;
    assert.equal(await notificaManutenzioni(m.ctx), 0, 'troppo presto');
    m.orologio.vai('2026-12-15T14:30:00Z');
    assert.equal(await notificaManutenzioni(m.ctx), 1);
    assert.equal(await notificaManutenzioni(m.ctx), 0, 'una volta');
    const n = (await m.db.q<{ testo: string; valori: string[] }>(`select testo, valori from notifiche where utente_id = $1`, [utenteId]))[0]!;
    assert.deepEqual([n.valori[0], n.valori[1]], ['Database nuovo', '2026-12-16T02:00:00.000Z']);
    const banner = ((await utente('GET', '/api/io')).j.banner as { cosa: string; inizio: string }[]);
    assert.equal(banner.length, 1);
    await utente('POST', '/api/chiusure', { cosa: banner[0]!.cosa });
    assert.equal(((await utente('GET', '/api/io')).j.banner as []).length, 0);
    await capo('PUT', `/api/gestione/manutenzioni/${id}`, { ...d, inizio: '2026-12-16T03:00:00Z' });
    m.orologio.vai('2026-12-15T15:30:00Z');
    assert.equal(await notificaManutenzioni(m.ctx), 1, 'ora nuova, avviso nuovo');
    assert.equal(((await utente('GET', '/api/io')).j.banner as []).length, 1);
    m.orologio.vai('2026-12-16T03:10:00Z');
    [utente, capo] = [await naviga(m, utenteId), await naviga(m, capoId)];
    await new Promise((r) => setTimeout(r, 5100)); // la memoria di cinque secondi delle funzioni
    assert.equal((await utente('GET', '/api/ricerche')).stato, 503);
    assert.equal((await capo('GET', '/api/ricerche')).stato, 200);
    m.orologio.vai('2026-12-16T03:31:00Z');
    await notificaManutenzioni(m.ctx);
    assert.equal((await utente('GET', '/api/ricerche')).stato, 200);
  });

  it('interruttore di un marketplace: ferma quello solo, si vede da chi usa Scoutly, resta scritto', async () => {
    assert.equal((await capo('POST', '/api/gestione/marketplace/ebay/sospendi', { motivo: 'Chiavi in revisione' })).stato, 200);
    assert.equal((await statoFonte(m.ctx, 'ebay')).stato, 'spenta');
    const v = (await utente('GET', '/api/marketplace')).j.voci as { id: string; statoMercato: string; motivo: string }[];
    assert.deepEqual(v.filter((x) => x.id === 'ebay').map((x) => [x.statoMercato, x.motivo]), [['spento', 'Chiavi in revisione']]);
    assert.equal(v.find((x) => x.id === 'vinted')!.statoMercato, 'attivo');
    await capo('POST', '/api/gestione/marketplace/ebay/riaccendi');
    assert.equal((await statoFonte(m.ctx, 'ebay')).stato, 'attiva');
    assert.equal((await capo('POST', '/api/gestione/marketplace/amazon/sospendi', {})).stato, 404);
  });

  it('Wallapop si spegne per tutti; con le iscrizioni chiuse la pagina di benvenuto lo sa', async () => {
    await capo('PUT', '/api/gestione/bandiere/WALLAPOP_ENABLED', { accesa: false });
    assert.ok(!((await utente('GET', '/api/marketplace')).j.voci as { id: string }[]).some((x) => x.id === 'wallapop'));
    await capo('PUT', '/api/gestione/bandiere/REGISTRATION_ENABLED', { accesa: false });
    assert.equal((await (await naviga(m, null))('GET', '/api/pubblico/info')).j.iscrizioni, false);
  });
});

describe('Comunicazioni', () => {
  it('arrivano solo a chi riguardano, una volta; il banner chiuso resta chiuso; ritirate spariscono', async () => {
    await m.canale(utenteId, 'telegram', '555');
    const b = async (c: Chiama): Promise<string[]> => ((await c('GET', '/api/io')).j.banner as { titolo: string }[]).map((x) => x.titolo);
    const id = (await capo('POST', '/api/gestione/comunicazioni', { titolo: 'Telegram lento', testo: 'Ci stiamo lavorando', tono: 'problema', destinatari: { tipo: 'canale', canale: 'telegram' }, notifica: true })).j.id as string;
    assert.equal(await notificaComunicazioni(m.ctx), 1);
    assert.equal(await notificaComunicazioni(m.ctx), 0);
    assert.deepEqual([await b(utente), await b(mod)], [['Telegram lento'], []]);
    await utente('POST', '/api/chiusure', { cosa: `comunicazione:${id}` });
    assert.deepEqual(await b(await naviga(m, utenteId)), []);
    m.orologio.avanti(1);
    await capo('POST', '/api/gestione/comunicazioni', { titolo: 'Per tutti' });
    assert.deepEqual([await b(utente), await b(mod)], [['Per tutti'], ['Per tutti']]);
    const e = ((await capo('GET', '/api/gestione/comunicazioni')).j.voci as { id: string; titolo: string; persone: number; chiusa: number }[]);
    assert.deepEqual(e.map((x) => [x.titolo, x.persone, x.chiusa]), [['Per tutti', 3, 0], ['Telegram lento', 1, 1]]);
    await capo('DELETE', `/api/gestione/comunicazioni/${e[0]!.id}`);
    assert.deepEqual(await b(mod), []);
    for (const x of [{ titolo: '' }, { titolo: 'x', url: 'javascript:alert(1)' }, { titolo: 'x', destinatari: { tipo: 'fonte', fonte: 'amazon' } }, { titolo: 'x', banner: false }, { titolo: 'x', dal: '2026-12-20', al: '2026-12-19' }]) assert.equal((await capo('POST', '/api/gestione/comunicazioni', x)).stato, 400, JSON.stringify(x));
  });
});

describe('Segnalazioni', () => {
  const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64')}`;
  it('si apre, chi gestisce risponde, la persona segue lo stato; una segnalazione si vede solo se è propria', async () => {
    await m.canale(capoId, 'telegram', '777');
    const s = (await utente('POST', '/api/segnalazioni', { categoria: 'telegram', titolo: 'Non arriva niente', testo: 'Da ieri', diagnostica: { nota: 'token 123456789:AAFintoKZ8WmR2zSjiQ7_v4TMAKdiHm9T0q e mario@rossi.it' }, immagine: PNG })).j as { id: string; codice: string };
    assert.match(s.codice, /^SC-[2-9A-HJ-NP-Z]{6}$/);
    assert.match(String(m.telegram.ultimo('sendMessage').text), new RegExp(s.codice));
    assert.equal((await mod('GET', `/api/segnalazioni/${s.id}`)).stato, 404);
    const vista = await mod('GET', `/api/gestione/segnalazioni/${s.id}`);
    assert.doesNotMatch(vista.testo, /AAFinto|mario@rossi/, 'il report si ripulisce anche sul server');
    assert.equal((await mod('GET', `/api/gestione/segnalazioni/${s.id}/immagine`)).r.headers.get('content-type'), 'image/png');
    assert.equal((await mod('POST', `/api/gestione/segnalazioni/${s.id}`, { testo: 'Che modello di telefono?', stato: 'in_attesa', priorita: 'alta' })).stato, 200);
    const n = (await utente('GET', '/api/notifiche?tipo=supporto')).j.voci as { url: string }[];
    assert.equal(n[0]!.url, `/supporto/${s.id}`);
    assert.equal((await utente('POST', `/api/segnalazioni/${s.id}/messaggi`, { testo: 'Un Pixel' })).stato, 200);
    const d = (await utente('GET', `/api/segnalazioni/${s.id}`)).j as { stato: string; messaggi: { da: string; stato: string | null }[]; email?: string };
    assert.deepEqual([d.stato, d.messaggi.map((x) => x.da), d.email], ['in_lavorazione', ['sistema', 'gestione', 'persona'], undefined]);
    await capo('POST', `/api/gestione/segnalazioni/${s.id}`, { stato: 'chiusa' });
    assert.equal((await utente('POST', `/api/segnalazioni/${s.id}/messaggi`, { testo: 'Ancora' })).stato, 409);
    const e = (await capo('GET', '/api/gestione/segnalazioni?stato=chiusa&testo=anna')).j as { voci: unknown[] };
    assert.equal(e.voci.length, 0, 'la ricerca è su email, titolo, testo e codice');
    assert.equal(((await capo('GET', `/api/gestione/segnalazioni?testo=${s.codice}`)).j.voci as []).length, 1);
  });

  it('rifiuta immagini finte, testi vuoti e raffiche', async () => {
    const x = { categoria: 'altro', titolo: 'a', testo: 'b' };
    assert.equal((await utente('POST', '/api/segnalazioni', { ...x, immagine: `data:image/png;base64,${Buffer.from('<svg onload=alert(1)>').toString('base64')}` })).stato, 400);
    assert.equal((await utente('POST', '/api/segnalazioni', { ...x, categoria: 'boh' })).stato, 400);
    assert.equal((await utente('POST', '/api/segnalazioni', { ...x, testo: '  ' })).stato, 400);
    const stati: number[] = [];
    for (let i = 0; i < 9; i++) stati.push((await utente('POST', '/api/segnalazioni', x)).stato);
    assert.deepEqual([stati[0], stati.at(-1)], [201, 429]);
  });
});

describe('Numeri, versioni, sorveglianza', () => {
  it('la panoramica conta le cose vere; chi è spento da un\'ora si vede', async () => {
    m.vinted.annunci = [{ id: 1, titolo: 'Azul', prezzo: 20 }];
    await salvaRicerca(m.ctx, utenteId, { spec: spec({ nome: 'Azul' }) });
    await m.leggi();
    await scriviImpostazione(m.ctx, 'battito', m.orologio.ora().toISOString());
    const p = (await capo('GET', '/api/gestione/panoramica')).j as { numeri: Record<string, number>; lavoro: { vivo: boolean }; andamento: unknown[]; macchina: { dbByte: number } };
    assert.deepEqual([p.numeri.utenti, p.numeri.ricercheAttive, p.numeri.scansioniOggi, p.numeri.annunciOggi, p.lavoro.vivo, p.andamento.length], [3, 1, 1, 1, true, 14]);
    assert.ok(p.macchina.dbByte > 1_000_000);
    const quanto = (await capo('GET', '/api/gestione/consumi')).j as { processo: { processore: number; memoriaMb: number; richieste: number; uscitiByte: number } };
    assert.ok(quanto.processo.processore > 0 && quanto.processo.memoriaMb > 50 && quanto.processo.richieste >= 0 && quanto.processo.uscitiByte >= 0, 'misure vere del processo');
    m.orologio.avanti(60);
    assert.equal(((await capo('GET', '/api/gestione/panoramica')).j.lavoro as { vivo: boolean }).vivo, false);
    const k = (await capo('GET', '/api/gestione/marketplace')).j.voci as { id: string; letture7: number; fallite: number | null; ricerche: number }[];
    assert.deepEqual([k.find((x) => x.id === 'vinted')!.letture7, k.find((x) => x.id === 'vinted')!.fallite, k.find((x) => x.id === 'vinted')!.ricerche], [1, 0, 1]);
  });

  it('una versione nuova si dice una volta sola a tutti; il registro tiene la storia', async () => {
    await m.db.q('delete from versioni');
    await m.db.q('update utenti set creato_il = $1', [m.orologio.ora()]);
    m.orologio.avanti(10);
    assert.equal((await segnaVersione(m.ctx)).nuova, true);
    assert.equal((await segnaVersione(m.ctx)).nuova, false);
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from notifiche where tipo = 'aggiornamento'`))!.n, 3);
    const v = (await capo('GET', '/api/gestione/versioni')).j as { voci: { avvii: number }[]; attuale: string };
    assert.deepEqual([v.voci.length, v.voci[0]!.avvii, v.attuale], [1, 2, m.ctx.versione]);
  });

  it('la sorveglianza si accorge di compiti fermi, code che crescono e consegne che falliscono, e lo dice una volta', async (t) => {
    // La memoria vera è quella del processo delle prove, con più database dentro: qui la si decide.
    const memoria = t.mock.method(process.memoryUsage, 'rss', () => 200 * 1048576);
    await m.canale(capoId, 'telegram', '777');
    assert.deepEqual(await controlla(m.ctx, []), []);
    memoria.mock.mockImplementationOnce(() => 1100 * 1048576);
    assert.deepEqual((await controlla(m.ctx, [])).map((x) => x.testo), ['Scoutly usa 1100 MB di memoria.']);
    const fermo = { nome: 'lettore', ogniMs: 1000, inizio: Date.now() - 20 * 60_000, ultimoBene: null, errori: 0, ultimoErrore: null };
    const c = await m.canale(utenteId, 'telegram', '555');
    await m.db.q(`insert into invii (utente_id, canale_id, tipo, forma, bene, errore, quando) select $1, $2, 'telegram', 'singolo', false, 'Bad Gateway', $3 from generate_series(1, 12)`, [utenteId, c, m.orologio.ora()]);
    await m.db.q(`insert into annunci (fonte, id_esterno, url, titolo) select 'vinted', 'c' || g, 'https://www.vinted.it/items/' || g, 't' from generate_series(1, 25) g`);
    await m.db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo, prossimo_il, creato_il) select $1, $2, id, '{}', 'nuovo', $3, $3 from annunci`, [utenteId, c, new Date(m.orologio.t - 40 * 60_000)]);
    const p = await sorveglia(m.ctx, [fermo]);
    assert.deepEqual(p.map((x) => x.chiave).sort(), ['coda', 'compito:lettore', 'consegne']);
    const detti = m.telegram.di('sendMessage').length;
    assert.equal(detti, 3);
    m.orologio.avanti(2);
    await sorveglia(m.ctx, [fermo]);
    assert.equal(m.telegram.di('sendMessage').length, detti, 'la stessa cosa non si ripete a ogni giro');
  });

  it('avvisi persi: si vedono per motivo e si rimandano in un riepilogo solo', async () => {
    const c = await m.canale(utenteId, 'telegram', '555');
    m.vinted.annunci = Array.from({ length: 8 }, (_, i) => ({ id: 10 + i, titolo: `Azul ${i}`, prezzo: 20 }));
    const r = await salvaRicerca(m.ctx, utenteId, { spec: spec({ nome: 'Azul' }) });
    await m.leggi();
    await m.db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo, stato, fallito_il, errore, creato_il) select $1, $2, id, array[$3]::uuid[], 'nuovo', 'fallito', $4, 'Bad Gateway', $4 from annunci`, [utenteId, c, r, m.orologio.ora()]);
    const g = (await capo('GET', '/api/gestione/falliti')).j.gruppi as { motivo: string; quanti: number; persone: number }[];
    assert.deepEqual([g[0]!.motivo, g[0]!.quanti, g[0]!.persone], ['Bad Gateway', 8, 1]);
    assert.equal((await capo('POST', '/api/gestione/falliti/riprova', { tipo: 'telegram' })).j.fatti, 8);
    m.telegram.chiamate = [];
    assert.equal(await consegna(m.ctx), 8);
    assert.equal(m.telegram.chiamate.filter((x) => x.metodo.startsWith('send')).length, 1);
  });

  it('conservazione: fuori dai limiti si torna al valore di serie, e resta scritto chi l\'ha cambiata', async () => {
    const r = (await capo('PUT', '/api/gestione/conservazione', { notifiche: 30, cestino: 5000 })).j.valori as { notifiche: number; cestino: number };
    assert.deepEqual([r.notifiche, r.cestino], [30, 30]);
    const g = (await capo('GET', '/api/gestione/registro')).j.voci as { azione: string; dettagli: object }[];
    assert.deepEqual([g[0]!.azione, g[0]!.dettagli], ['conservazione: cambiata', { notifiche: 30 }]);
  });
});

describe('Database che non risponde', () => {
  it('chi gestisce lo sa da Telegram una volta sola, anche se a chi scrivere sta nel database; e sa quando torna', async () => {
    const x = await mondo();
    try {
      const g = await x.utente('Gestore', { ruolo: 'gestore', lingua: 'en' });
      await x.canale(g, 'telegram', '4242');
      await x.canale(await x.utente('Anna'), 'telegram', '555');
      let giu = false;
      const cade = async (): Promise<never> => { throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }); };
      const ctx = { ...x.ctx, db: { ...x.db, q: ((sql: string, v?: unknown[]) => (giu ? cade() : x.db.q(sql, v))) as typeof x.db.q } };
      const ferma = avviaSentinella(ctx, { ogniMs: 5, dopoMs: 60 });
      const messaggi = (): string[] => x.telegram.di('sendMessage').map((c) => `${String(c.corpo.chat_id)} ${String(c.corpo.text)}`);
      const attesa = async (n: number): Promise<void> => { for (let i = 0; i < 400 && messaggi().length < n; i++) await aspetta(10); };
      await aspetta(60);
      assert.deepEqual(messaggi(), [], 'finché va tutto bene non dice niente');
      giu = true;
      await attesa(1);
      await aspetta(120);
      assert.equal(messaggi().length, 1, 'un messaggio, non uno a giro');
      assert.match(messaggi()[0]!, /^4242 ⚙️ The database has not been answering for 1 minutes/);
      giu = false;
      await attesa(2);
      await aspetta(60);
      ferma();
      assert.equal(messaggi().length, 2);
      assert.match(messaggi()[1]!, /^4242 ⚙️ The database is answering again/);
    } finally { await x.chiudi(); }
  });
});

describe('Salute', () => {
  it('health, ready e salute; ogni risposta ha il suo numero di richiesta', async () => {
    const x = await naviga(m, null);
    assert.deepEqual([(await x('GET', '/health')).stato, (await x('GET', '/salute')).stato], [200, 200]);
    await scriviImpostazione(m.ctx, 'battito', m.orologio.ora().toISOString());
    const r = await x('GET', '/ready');
    assert.equal(r.stato, 200);
    assert.equal((r.j.componenti as { database: string }).database, 'ok');
    const id = 'prova-richiesta-123';
    assert.equal((await x('GET', '/health', undefined, { 'x-request-id': id })).r.headers.get('x-request-id'), id);
    assert.notEqual((await x('GET', '/health', undefined, { 'x-request-id': '<script>' })).r.headers.get('x-request-id'), '<script>');
    assert.match((await x('GET', '/health')).r.headers.get('x-request-id')!, /^[0-9a-f-]{36}$/);
  });

  it('un corpo enorme si rifiuta prima di leggerlo tutto', async () => {
    assert.equal((await utente('POST', '/api/gruppi', { nome: 'x'.repeat(600_000) })).stato, 413);
  });
});
