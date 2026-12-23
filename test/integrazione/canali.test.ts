// La casella di Scoutly letta davvero via IMAP, e le notifiche del browser cifrate davvero.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { aggiungiBrowser } from '../../src/server/avvisi/canali.ts';
import { controllaPosta } from '../../src/server/motore/posta.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { mondo, spec, type Mondo } from '../aiuti.ts';
import { SpinteFinte } from '../finti/spinte.ts';

const crea = (m: Mondo, u: string, s: object): Promise<string> => salvaRicerca(m.ctx, u, { spec: spec(s), titolo: '', orari: null, canali: null, scadeIl: null });

describe('La casella di Scoutly', () => {
  let m: Mondo;
  let u: string;
  let mio: string;
  before(async () => {
    m = await mondo({ quando: '2026-12-15T10:00:00Z' });
    u = await m.utente();
    mio = `scoutly.prova+${(await m.db.uno<{ c: string }>('select indirizzo_subito as c from utenti'))!.c}@gmail.com`;
    await m.canale(u, 'telegram', '555');
    await crea(m, u, { nome: 'Terrorscape', fonti: ['subito'] });
  });
  after(() => m.chiudi());

  it('legge le lettere inoltrate, le segna come lette e lascia stare le altre', async () => {
    const ora = m.orologio.ora();
    // FORMA DEDOTTA: nessuna email vera di Subito è ancora stata vista.
    const html = Buffer.from('<p>Novità per la tua ricerca</p><a href="https://www.subito.it/hobby-collezionismo/terrorscape-gioco-da-tavolo-milano-612345678.htm">Terrorscape gioco da tavolo</a> 55 €').toString('base64').replace(/(.{76})/g, '$1\n');
    m.imap.arriva(`Delivered-To: scoutly.prova@gmail.com\nX-Forwarded-To: ${mio}\nFrom: Subito <noreply@subito.it>\nTo: andrea@gmail.com\nSubject: =?UTF-8?B?${Buffer.from('Novità per «terrorscape»').toString('base64')}?=\nMessage-ID: <uno@subito.it>\nMIME-Version: 1.0\nContent-Type: multipart/alternative; boundary=xx\n\n--xx\nContent-Type: text/plain; charset=utf-8\n\nNovita\n--xx\nContent-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${html}\n--xx--\n`, ora);
    m.imap.arriva(`Delivered-To: ${mio}\nFrom: Team di Gmail <forwarding-noreply@google.com>\nTo: ${mio}\nSubject: (#123456789) Conferma inoltro di Gmail - Ricevi posta da andrea@gmail.com\nMessage-ID: <due@google.com>\nContent-Type: text/plain\n\nCodice di conferma: 123456789\n`, ora);
    const altrui = m.imap.arriva('From: x@y.it\nTo: scoutly.prova@gmail.com\nSubject: Ciao\nMessage-ID: <tre@y.it>\n\nCiao\n', ora);
    const giorni = (n: number): Date => new Date(ora.getTime() - n * 86_400_000);
    const vecchia = m.imap.arriva(`X-Forwarded-To: ${mio}\nFrom: noreply@subito.it\nSubject: Vecchia\nMessage-ID: <4@s.it>\n\nx\n`, giorni(9), true);
    const vecchiaAltrui = m.imap.arriva('From: x@y.it\nTo: scoutly.prova@gmail.com\nSubject: Vecchia\nMessage-ID: <5@y.it>\n\nx\n', giorni(9), true);

    assert.equal(await controllaPosta(m.ctx), 2);
    assert.deepEqual(m.imap.accessi, ['scoutly.prova@gmail.com']);
    const righe = await m.db.q<{ tipo: string; quanti: number; codice: string | null }>('select tipo, quanti, codice from posta order by tipo');
    assert.deepEqual(righe.map((r) => [r.tipo, r.quanti, r.codice]), [['annunci', 1, null], ['conferma', 0, '123456789']]);
    const ci = new Map(m.imap.lettere.map((l) => [l.uid, l.letta]));
    assert.equal(ci.get(altrui), false, 'una lettera che non è per Scoutly resta da leggere');
    assert.deepEqual([ci.has(vecchia), ci.has(vecchiaAltrui)], [false, true], 'si cancellano solo quelle inoltrate, dopo una settimana');
    await consegna(m.ctx);
    assert.match(String(m.telegram.ultimo('sendMessage').text), /Terrorscape gioco da tavolo<\/b>[\s\S]*55\s€/);
    assert.equal(await controllaPosta(m.ctx), 0, 'la seconda volta non c\'è niente di nuovo');
  });

  it('una lettera con l\'HTML annidato apposta non rallenta e non ferma quelle dopo', async () => {
    const ora = m.orologio.ora();
    const lettera = (id: string, html: string): string => `X-Forwarded-To: ${mio}\nFrom: noreply@subito.it\nSubject: Prova\nMessage-ID: <${id}@s.it>\nMIME-Version: 1.0\nContent-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${Buffer.from(html).toString('base64').replace(/(.{76})/g, '$1\n')}\n`;
    m.imap.arriva(lettera('annidata', `${'<b><i>'.repeat(120_000)}ciao`), ora);
    m.imap.arriva(lettera('dopo', '<a href="https://www.subito.it/hobby-collezionismo/terrorscape-nuovo-roma-612345999.htm">Terrorscape nuovo</a> 50 €'), ora);
    const da = performance.now();
    assert.equal(await controllaPosta(m.ctx), 2);
    assert.ok(performance.now() - da < 3000, `${Math.round(performance.now() - da)} ms`);
    assert.deepEqual((await m.db.q<{ tipo: string; quanti: number }>(`select tipo, quanti from posta where id_messaggio in ('<annidata@s.it>', '<dopo@s.it>') order by quanti`)).map((r) => [r.tipo, r.quanti]), [['non_riconosciuta', 0], ['annunci', 1]]);
  });

  it('con la password sbagliata si ferma con un errore, senza scriverla nel registro', async () => {
    m.imap.password = 'cambiata';
    await assert.rejects(controllaPosta(m.ctx), (e) => !String((e as Error).message).includes('abcdabcd'));
  });
});

describe('Notifiche del browser', () => {
  let m: Mondo;
  let spinte: SpinteFinte;
  before(async () => { spinte = await new SpinteFinte().apri(); m = await mondo({ quando: '2026-12-15T07:30:00Z' }); });
  after(async () => { await m.chiudi(); await spinte.chiudi(); });

  it('fino a tre annunci uno per uno, di più in una notifica sola; se il browser si disiscrive il canale si ferma', async () => {
    const u = await m.utente();
    const id = await aggiungiBrowser(m.ctx, u, spinte.iscrizione, 'Chrome su Windows');
    await crea(m, u, { nome: 'Terrorscape' });
    m.vinted.annunci = [];
    await m.leggi();
    m.vinted.annunci = Array.from({ length: 3 }, (_, i) => ({ id: 10 + i, titolo: `Terrorscape numero ${i}`, prezzo: 40 + i }));
    m.orologio.vai('2026-12-15T12:00:30Z');
    await m.leggi();
    assert.equal(await consegna(m.ctx), 3);
    assert.equal(spinte.ricevute.length, 3);
    const [prima] = spinte.ricevute;
    assert.equal(prima!.testo.titolo, 'Terrorscape numero 0');
    assert.match(String(prima!.testo.testo), /^40\s€.*Terrorscape$/);
    assert.match(String(prima!.testo.url), /^\/alert\/[0-9a-f-]{36}$/);
    // I pulsanti della notifica viaggiano già tradotti: il browser non sa in che lingua è il conto.
    assert.deepEqual(prima!.testo.pulsanti, { apri: 'Guarda', no: 'Non c\'entra' });
    m.vinted.annunci.unshift(...Array.from({ length: 5 }, (_, i) => ({ id: 50 + i, titolo: `Terrorscape altro ${i}`, prezzo: 40 + i })));
    m.orologio.vai('2026-12-15T17:00:30Z');
    await m.leggi();
    assert.equal(await consegna(m.ctx), 5);
    assert.equal(spinte.ricevute.length, 4);
    assert.equal(spinte.ricevute[3]!.testo.titolo, '5 annunci nuovi');

    spinte.stato = 410;
    m.vinted.annunci.unshift({ id: 99, titolo: 'Terrorscape ultimo', prezzo: 30 });
    m.orologio.vai('2026-12-16T06:00:30Z');
    await m.leggi();
    assert.equal(await consegna(m.ctx), 0);
    const c = await m.db.uno<{ stato: string; motivo: string }>('select stato, motivo from canali where id = $1', [id]);
    assert.deepEqual([c!.stato, c!.motivo], ['guasto', 'Il browser ha tolto il permesso: riattiva le notifiche.']);
    // Riattivandolo dalla pagina torna a funzionare, senza un secondo canale.
    spinte.stato = 201;
    assert.equal(await aggiungiBrowser(m.ctx, u, spinte.iscrizione, 'Chrome su Windows'), id);
    assert.equal((await m.db.uno<{ stato: string }>('select stato from canali where id = $1', [id]))!.stato, 'attivo');
  });

  it('un\'iscrizione verso un indirizzo qualsiasi non si accetta', async () => {
    const { iscrizioneValida } = await import('../../src/server/avvisi/push.ts');
    const k = spinte.iscrizione.keys;
    for (const endpoint of ['https://cattivo.it/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.cattivo.it/x', 'https://169.254.169.254/latest', 'http://127.0.0.1:5432/']) assert.equal(iscrizioneValida({ endpoint, keys: k }), null, endpoint);
    for (const endpoint of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.ok(iscrizioneValida({ endpoint, keys: k }), endpoint);
  });
});
