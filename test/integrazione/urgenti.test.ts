// 0.6.0: gli avvisi urgenti dal giro vero: chi lo diventa, il silenzio e la pausa, la fila, le ripetizioni, «Visto», email e browser.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { mondo, spec, type Mondo } from '../aiuti.ts';
import { SpinteFinte } from '../finti/spinte.ts';
import { ascolta } from '../../src/server/avvisi/bot.ts';
import { aggiungiBrowser } from '../../src/server/avvisi/canali.ts';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { URGENZA_DI_SERIE } from '../../src/condiviso/spec.ts';
import type { Urgenza } from '../../src/condiviso/tipi.ts';

const urgenza = (c: Partial<Urgenza>): Urgenza => ({ ...URGENZA_DI_SERIE, attiva: true, ...c });
type Riga = { titolo: string; urgente: boolean; stato: string; volta: number; volte: number; ogni_min: number; fissato: string | null; prossimo_il: Date };

describe('Avvisi urgenti', () => {
  let m: Mondo;
  let spinte: SpinteFinte;
  let u: string;
  const avvisi = (): Promise<Riga[]> => m.db.q<Riga>(`select a.titolo, v.urgente, v.stato, v.volta, v.volte, v.ogni_min, v.fissato, v.prossimo_il from avvisi v join annunci a on a.id = v.annuncio_id join canali c on c.id = v.canale_id
    where c.tipo = 'telegram' order by a.titolo`);
  const bot = (): Promise<number> => ascolta(m.ctx, { attesaSec: 0 });
  before(async () => { spinte = await new SpinteFinte().apri(); m = await mondo(); });
  after(async () => { await m.chiudi(); await spinte.chiudi(); });
  beforeEach(async () => {
    // Si torna indietro con l'orologio: anche le fonti devono dimenticare l'ultima lettura, o aspetterebbero il «futuro».
    await m.db.q('truncate utenti, piani, letture, annunci, avvisi, stop_fonti, uso_fonti, errori restart identity cascade');
    await m.db.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null, errori_di_fila = 0, ultima_lettura = null, ultimo_successo = null, dati = '{}'`);
    m.orologio.vai('2026-12-15T09:30:00Z'); // le 10:30 a Roma
    m.vinted.annunci = [];
    m.telegram.chiamate = [];
    spinte.ricevute = [];
    // Ogni ora e ogni mezz'ora: così ogni «avanti» di 31 minuti porta una lettura.
    u = await m.utente('Andrea', { silenzio_da: 23, silenzio_a: 8, orari: Array.from({ length: 24 }, (_, i) => i), intervallo: 30 });
    await m.canale(u, 'telegram', '555');
  });

  it('urgente solo l\'annuncio con le parole giuste: davanti agli altri, da solo, fissato, con «Visto»', async () => {
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Gloomhaven', urgenza: urgenza({ sempre: false, parole: ['jaws of the lion'], volte: 3, ogniMin: 5 }) }) });
    await m.leggi();
    // Sei annunci normali e uno urgente, arrivato per ultimo: parte per primo e da solo, gli altri come sempre (cinque da soli, poi il riepilogo).
    m.vinted.annunci = [{ id: 7, titolo: 'Gloomhaven Jaws of the Lion ITA', prezzo: 35 }, ...Array.from({ length: 6 }, (_, i) => ({ id: 10 + i, titolo: `Gloomhaven numero ${i}`, prezzo: 60 + i }))];
    m.orologio.vai('2026-12-15T10:00:30Z');
    await m.leggi();
    const prima = await avvisi();
    assert.deepEqual(prima.filter((r) => r.urgente).map((r) => [r.titolo, r.volte, r.ogni_min]), [['Gloomhaven Jaws of the Lion ITA', 3, 5]]);
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from riscontri where urgente'))!.n, 1);
    await consegna(m.ctx);
    const mandati = m.telegram.chiamate.filter((c) => c.metodo.startsWith('send'));
    assert.match(String(mandati[0]!.corpo.caption ?? mandati[0]!.corpo.text), /^<b>🚨 URGENTE \(1 di 3\)<\/b>\n<b>Gloomhaven Jaws of the Lion ITA<\/b>/);
    assert.deepEqual(m.telegram.pulsanti(mandati[0]!.corpo).map((p) => p.text), ['Apri su Vinted', '👀 Visto', '☆ Salva', 'Non c\'entra']);
    assert.equal(mandati.length, 7, 'l\'urgente, cinque da soli e un riepilogo');
    assert.match(String(mandati[6]!.corpo.text), /^<b>Un altro annuncio<\/b>/);
    assert.deepEqual(m.telegram.di('pinChatMessage').map((c) => [c.corpo.chat_id, c.corpo.disable_notification]), [['555', true]]);
    const dopo = (await avvisi()).find((r) => r.urgente)!;
    assert.deepEqual([dopo.stato, dopo.volta, dopo.fissato !== null], ['in_attesa', 2, true], 'torna in fila per la seconda volta');
    assert.equal(dopo.prossimo_il.getTime() - m.orologio.ora().getTime(), 5 * 60_000);

    // Cinque minuti dopo: la seconda volta.
    m.telegram.chiamate = [];
    m.orologio.avanti(5);
    assert.equal(await consegna(m.ctx), 1);
    assert.match(String(m.telegram.chiamate.find((c) => c.metodo.startsWith('send'))!.corpo.caption ?? m.telegram.ultimo('sendMessage').text), /🚨 URGENTE \(2 di 3\)/);
    assert.equal(m.telegram.di('pinChatMessage').length, 0, 'si fissa solo la prima volta');

    // «Visto» da Telegram: niente terza volta e il messaggio si stacca dalla cima.
    const visto = m.telegram.pulsanti(mandati[0]!.corpo).find((p) => p.text === '👀 Visto')!;
    m.telegram.chiamate = [];
    m.telegram.preme(visto.callback_data!, Number(dopo.fissato));
    await bot();
    assert.equal(m.telegram.di('answerCallbackQuery')[0]!.corpo.text, 'Visto: non te lo ripeto');
    assert.deepEqual(m.telegram.pulsanti(m.telegram.ultimo('editMessageReplyMarkup')).map((p) => p.text), ['Apri su Vinted', '✓ Visto', '☆ Salva', 'Non c\'entra']);
    assert.deepEqual(m.telegram.di('unpinChatMessage').map((c) => c.corpo.message_id), [Number(dopo.fissato)]);
    m.orologio.avanti(10);
    m.telegram.chiamate = [];
    assert.equal(await consegna(m.ctx), 0);
    assert.equal(m.telegram.chiamate.filter((c) => c.metodo.startsWith('send')).length, 0);
    assert.deepEqual((await avvisi()).filter((r) => r.urgente).map((r) => [r.stato, r.fissato]), [['inviato', null]]);
  });

  it('passa le ore di silenzio e la pausa; gli altri aspettano o non partono', async () => {
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root', urgenza: urgenza({ sempre: false, prezzoSotto: 3000, volte: 1 }) }) });
    m.orologio.vai('2026-12-15T22:30:00Z'); // le 23:30 a Roma: silenzio
    await m.leggi();
    m.vinted.annunci = [{ id: 1, titolo: 'Root gioco da tavolo', prezzo: 25 }, { id: 2, titolo: 'Root edizione deluxe', prezzo: 80 }];
    m.orologio.avanti(31);
    await m.leggi();
    assert.equal(await consegna(m.ctx), 1, 'di notte parte solo l\'urgente');
    assert.match(String(m.telegram.ultimo('sendMessage').text ?? m.telegram.ultimo('sendPhoto').caption), /🚨 URGENTE<\/b>\n<b>Root gioco da tavolo/, 'una volta sola: niente «1 di 1»');
    const normale = (await avvisi()).find((r) => !r.urgente)!;
    assert.equal(normale.stato, 'in_attesa');
    assert.equal(normale.prossimo_il.toISOString(), '2026-12-16T07:00:00.000Z', 'alle 8 di Roma');

    // In pausa per un'ora: l'urgente passa, il normale non entra nemmeno in fila.
    await m.db.q('truncate avvisi');
    await m.db.q('update utenti set notifiche_ferme_fino = $1', [new Date(m.orologio.ora().getTime() + 3600_000)]);
    m.vinted.annunci = [{ id: 3, titolo: 'Root gioco completo', prezzo: 10 }, { id: 4, titolo: 'Root seconda edizione', prezzo: 45 }];
    m.orologio.avanti(31);
    await m.leggi();
    assert.deepEqual((await avvisi()).map((r) => [r.titolo, r.urgente]), [['Root gioco completo', true]]);
  });

  it('email: l\'urgente parte subito e da solo, anche se un\'email è appena partita; il browser lo tiene a schermo', async () => {
    const email = await m.canale(u, 'email', 'andrea@prova.it');
    await aggiungiBrowser(m.ctx, u, spinte.iscrizione, 'Chrome su Windows');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Wingspan', urgenza: urgenza({ volte: 2, ogniMin: 3 }) }) });
    await m.leggi();
    // Un'email partita dieci minuti fa: un avviso normale aspetterebbe un'ora.
    const a0 = (await m.db.uno<{ id: string }>(`insert into annunci (fonte, id_esterno, url, titolo, valuta, visto_il, ricontrollato_il) values ('vinted', '999', 'https://www.vinted.it/items/999-x', 'Vecchio', 'EUR', now(), now()) returning id`))!.id;
    await m.db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo, stato, inviato_il) values ($1, $2, $3, '{}', 'nuovo', 'inviato', $4)`, [u, email, a0, new Date(m.orologio.ora().getTime() - 10 * 60_000)]);
    m.vinted.annunci = [{ id: 5, titolo: 'Wingspan europa', prezzo: 30 }];
    m.orologio.avanti(31);
    await m.leggi();
    await consegna(m.ctx);
    const posta = m.posta.messaggi.at(-1)!.m;
    assert.match(posta.subject ?? '', /^🚨 URGENTE: Wingspan europa, 30/);
    const spinta = spinte.ricevute.at(-1)!;
    assert.deepEqual([spinta.testo.urgente, spinta.testo.titolo], [true, '🚨 URGENTE (1 di 2): Wingspan europa']);
    assert.equal(spinta.intestazioni.urgency, 'high');
    const righe = await m.db.q<{ tipo: string; stato: string; volta: number }>('select c.tipo, v.stato, v.volta from avvisi v join canali c on c.id = v.canale_id where v.urgente order by c.tipo');
    assert.deepEqual(righe.map((r) => [r.tipo, r.stato, r.volta]), [['browser', 'in_attesa', 2], ['email', 'inviato', 1], ['telegram', 'in_attesa', 2]], 'l\'email una volta, gli altri si ripetono');
    // Aperto in Scoutly: le ripetizioni non partono più.
    await m.db.q('update riscontri set visto_il = now()');
    m.orologio.avanti(3);
    spinte.ricevute = [];
    m.telegram.chiamate = [];
    assert.equal(await consegna(m.ctx), 0);
    assert.equal(spinte.ricevute.length, 0);
  });

  it('prezzo basso: con almeno otto annunci della ricerca, sotto il 75% della mediana; mai su eBay', async () => {
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terraforming Mars', fonti: ['vinted', 'ebay'], urgenza: urgenza({ sempre: false, prezzoBasso: true, volte: 1 }) }) });
    m.vinted.annunci = Array.from({ length: 8 }, (_, i) => ({ id: 100 + i, titolo: `Terraforming Mars copia ${i}`, prezzo: 40 }));
    await m.leggi();
    m.ebay.oggetti = [];
    await m.leggiEbay();
    m.vinted.annunci = [{ id: 200, titolo: 'Terraforming Mars occasione', prezzo: 29 }, { id: 201, titolo: 'Terraforming Mars quasi', prezzo: 31 }];
    m.ebay.oggetti = [{ id: 'v1|300|0', titolo: 'Terraforming Mars eBay', prezzo: 10 }];
    m.orologio.avanti(31);
    await m.leggi();
    await m.leggiEbay();
    const urgenti = await m.db.q<{ titolo: string }>('select a.titolo from riscontri x join annunci a on a.id = x.annuncio_id where x.urgente and x.ricerca_id = $1 order by 1', [r]);
    assert.deepEqual(urgenti.map((x) => x.titolo), ['Terraforming Mars occasione'], '29 € è sotto i 30 (75% di 40); eBay mai');
  });
});
