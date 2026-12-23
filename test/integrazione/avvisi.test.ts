import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { mondo, spec, type Mondo } from '../aiuti.ts';
import { ascolta, avanzaBozze } from '../../src/server/avvisi/bot.ts';
import { aggiungiEmail, codiceTelegram, confermaCodice, confermaLink, disiscrivi, mandaConferma } from '../../src/server/avvisi/canali.ts';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { escludiParola, nonCentra, salva } from '../../src/server/motore/azioni.ts';
import { indirizzoPersonale, ricevi } from '../../src/server/motore/posta.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';

const stati = async (m: Mondo): Promise<Record<string, number>> => Object.fromEntries((await m.db.q<{ stato: string; n: number }>('select stato, count(*)::int as n from avvisi group by 1')).map((r) => [r.stato, r.n]));

describe('avvisi', () => {
  let m: Mondo;
  let u: string;
  before(async () => { m = await mondo(); });
  after(() => m.chiudi());
  beforeEach(async () => {
    await m.db.q('truncate utenti, piani, letture, annunci, rifiuti, errori restart identity cascade');
    await m.db.q('delete from impostazioni where chiave = \'telegram_offset\'');
    await m.db.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null, errori_di_fila = 0, ultima_lettura = null`);
    m.orologio.vai('2026-12-15T06:30:00Z');
    m.vinted.annunci = [{ id: 1, titolo: 'Terrorscape', prezzo: 45 }];
    m.vinted.richieste = []; m.telegram.chiamate = []; m.telegram.coda = []; m.telegram.errori = [];
    m.posta.messaggi = []; m.posta.rifiuta = null;
    u = await m.utente();
  });

  /** Una ricerca già avviata e `n` annunci nuovi al giro delle 8. */
  async function nuovi(n: number, campi: Partial<Parameters<typeof salvaRicerca>[2]> = {}): Promise<string> {
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }), ...campi });
    await m.leggi();
    for (let i = 0; i < n; i++) m.vinted.annunci.unshift({ id: 100 + i, titolo: `Terrorscape copia ${i}`, prezzo: 20 + i, foto: 'https://images1.vinted.net/t/x.webp' });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggi();
    return r;
  }

  it('email a più indirizzi: ognuno con il suo messaggio, nessuna a chi non ha confermato', async () => {
    for (const a of ['io@prova.it', 'lui@prova.it', 'lei@prova.it']) await aggiungiEmail(m.ctx, u, a);
    assert.equal(m.posta.messaggi.length, 3);
    const ids = await m.db.q<{ id: string; indirizzo: string }>('select id, indirizzo from canali order by creato_il, indirizzo');
    const codice = (a: string): string => m.posta.per(a)[0]!.text!.match(/Codice: (\d{6})/)![1]!;
    for (const a of ['io@prova.it', 'lui@prova.it']) await confermaCodice(m.ctx, u, ids.find((x) => x.indirizzo === a)!.id, ` ${codice(a)} `);
    await assert.rejects(confermaCodice(m.ctx, u, ids.find((x) => x.indirizzo === 'lei@prova.it')!.id, '000000'), /non è giusto/);
    m.posta.messaggi = [];
    await nuovi(3);
    assert.equal(await consegna(m.ctx), 6);
    assert.deepEqual(m.posta.messaggi.map((x) => x.a[0]).sort(), ['io@prova.it', 'lui@prova.it']);
    const e = m.posta.per('io@prova.it')[0]!;
    assert.equal(e.subject, '3 annunci nuovi: Terrorscape');
    assert.match(String(e.html), /Terrorscape copia 2/);
    assert.match(String(e.html), /scoutly\.prova\/a\//);
    assert.match(JSON.stringify(e.headers.get('list')), /scoutly\.prova\/disiscrivi/);
  });

  it('il link di conferma e quello per dire basta funzionano senza accesso', async () => {
    await aggiungiEmail(m.ctx, u, 'amica@prova.it');
    const link = (t: string | undefined, dove: string): string => decodeURIComponent(t!.match(new RegExp(`${dove}/([\\w.-]+)`))![1]!);
    const primo = link(m.posta.per('amica@prova.it')[0]!.text, 'conferma');
    await assert.rejects(mandaConferma(m.ctx, u, (await m.db.uno<{ id: string }>('select id from canali'))!.id), /aspetta un minuto/);
    m.orologio.avanti(2);
    await mandaConferma(m.ctx, u, (await m.db.uno<{ id: string }>('select id from canali'))!.id);
    await assert.rejects(confermaLink(m.ctx, primo), /più recente/);
    assert.equal(await confermaLink(m.ctx, link(m.posta.per('amica@prova.it')[1]!.text, 'conferma')), 'amica@prova.it');
    await assert.rejects(confermaLink(m.ctx, 'falso.biglietto'), /non è più valido/);
    await nuovi(1);
    await consegna(m.ctx);
    await disiscrivi(m.ctx, link(m.posta.per('amica@prova.it').at(-1)!.text, 'disiscrivi'));
    assert.equal((await m.db.uno<{ stato: string }>('select stato from canali'))!.stato, 'rifiutato');
    const altra = await m.utente('Altra');
    await assert.rejects(aggiungiEmail(m.ctx, altra, 'AMICA@prova.it'), /non ricevere/);
  });

  it('conferme: al massimo sei all\'ora, indirizzi sbagliati e doppioni rifiutati', async () => {
    for (let i = 0; i < 6; i++) await aggiungiEmail(m.ctx, u, `a${i}@prova.it`);
    await assert.rejects(aggiungiEmail(m.ctx, u, 'a7@prova.it'), /un'ora/);
    for (const x of ['', 'ciao', 'a@b', 'a b@c.it', 'a@b.it>', '"x"@y.it']) await assert.rejects(aggiungiEmail(m.ctx, u, x), /non sembra giusto/);
  });

  it('un\'email sola per giro: aspetta che le altre ricerche siano lette', async () => {
    await m.canale(u, 'email', 'io@prova.it');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'HeroQuest' }) });
    await m.leggi();
    m.vinted.annunci.push({ id: 50, titolo: 'Terrorscape bis', prezzo: 10 }, { id: 51, titolo: 'HeroQuest', prezzo: 11 });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggi(1);
    assert.equal(await consegna(m.ctx), 0, 'manca ancora una ricerca');
    await m.leggi();
    m.orologio.avanti(2);
    assert.equal(await consegna(m.ctx), 2);
    assert.equal(m.posta.messaggi.length, 1);
    assert.match(m.posta.messaggi[0]!.m.subject!, /^2 annunci nuovi: (?:HeroQuest, Terrorscape|Terrorscape, HeroQuest)$/);
  });

  it('con giri fitti le email restano raccolte: al massimo una all\'ora, Telegram subito', async () => {
    await m.canale(u, 'email', 'io@prova.it');
    await m.canale(u, 'telegram', '555');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }), orari: [7, 8, 9, 10], intervallo: 5 });
    await m.leggi();
    for (let i = 0; i < 4; i++) {
      m.vinted.annunci.unshift({ id: 300 + i, titolo: `Terrorscape giro ${i}`, prezzo: 20 });
      m.orologio.vai(`2026-12-15T07:${String(5 * i).padStart(2, '0')}:10Z`);
      await m.leggi(1);
      await consegna(m.ctx);
    }
    assert.equal(m.telegram.in('555').length, 4);
    assert.equal(m.posta.messaggi.length, 1);
    m.orologio.vai('2026-12-15T07:56:30Z');
    await m.leggi(); m.orologio.avanti(2);
    await consegna(m.ctx);
    assert.equal(m.posta.messaggi.length, 2);
    assert.match(m.posta.messaggi[1]!.m.subject!, /^3 annunci nuovi/);
    assert.deepEqual(await stati(m), { inviato: 8 });
  });

  it('contro le raffiche: fino a cinque uno per uno, oltre un messaggio solo con i cinque più rilevanti e il link a tutti', async () => {
    await m.canale(u, 'telegram', '555');
    await nuovi(5);
    assert.equal(await consegna(m.ctx), 5);
    assert.equal(m.telegram.di('sendPhoto').length, 5);
    m.telegram.chiamate = [];
    m.vinted.annunci.unshift(...Array.from({ length: 80 }, (_, i) => ({ id: 900 + i, titolo: `Terrorscape raffica ${i}`, prezzo: 90 - i * 0.5 })));
    m.orologio.avanti(24 * 60);
    await m.leggi();
    assert.equal(await consegna(m.ctx), 80);
    assert.equal(m.telegram.di('sendPhoto').length, 0);
    assert.equal(m.telegram.di('sendMessage').length, 1, 'un messaggio per ottanta annunci');
    const testo = String(m.telegram.ultimo('sendMessage').text);
    assert.match(testo, /^<b>80 annunci nuovi<\/b>/);
    assert.equal(testo.match(/<a href=/g)!.length, 5);
    assert.match(testo, /Gli altri 75 sono in Alert/);
    assert.deepEqual(m.telegram.pulsanti(m.telegram.ultimo('sendMessage')).map((p) => p.url), ['https://scoutly.prova/alert?vista=nuovi']);
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from riscontri_vivi where not iniziale and esito = 'avviso'`))!.n, 85, 'in Alert ci sono tutti');
  });

  it('il tetto orario: finiti i messaggi dell\'ora gli altri aspettano e partono insieme; gli urgenti passano', async () => {
    await m.db.q('update utenti set avvisi_ora = 5');
    await m.canale(u, 'telegram', '555');
    await nuovi(4);
    assert.equal(await consegna(m.ctx), 4);
    m.vinted.annunci.unshift({ id: 901, titolo: 'Terrorscape uno', prezzo: 20 }, { id: 902, titolo: 'Terrorscape due', prezzo: 21 }, { id: 903, titolo: 'Terrorscape tre', prezzo: 22 });
    m.telegram.chiamate = [];
    await m.db.q(`update piani set prossimo_il = $1`, [m.orologio.ora()]);
    m.orologio.avanti(2); await m.leggi();
    // Resta un messaggio solo: i tre annunci ci stanno in uno.
    assert.equal(await consegna(m.ctx), 3);
    assert.equal(m.telegram.chiamate.filter((c) => c.metodo.startsWith('send')).length, 1);
    m.vinted.annunci.unshift({ id: 904, titolo: 'Terrorscape quattro', prezzo: 20 });
    await m.db.q(`update piani set prossimo_il = $1`, [m.orologio.ora()]);
    m.orologio.avanti(2); await m.leggi();
    assert.equal(await consegna(m.ctx), 0, 'il tetto è pieno');
    assert.deepEqual((await m.db.q<{ stato: string }>(`select stato from avvisi where stato = 'in_attesa'`)).length, 1, 'non si perde');
    await m.db.q(`update avvisi set urgente = true, volte = 1 where stato = 'in_attesa'`);
    await m.db.q(`update avvisi set prossimo_il = $1 where stato = 'in_attesa'`, [m.orologio.ora()]);
    assert.equal(await consegna(m.ctx), 1, 'un urgente non aspetta');
  });

  it('riepiloghi: con la cadenza scelta gli avvisi si raccolgono; una ricerca con priorità alta non aspetta', async () => {
    await m.db.q(`update utenti set cadenza = 'tre_ore'`);
    await m.canale(u, 'telegram', '555');
    await nuovi(3);
    assert.equal(await consegna(m.ctx), 0);
    const quando = (await m.db.q<{ prossimo_il: Date }>('select prossimo_il from avvisi')).map((a) => a.prossimo_il.toISOString().slice(11, 13));
    assert.ok(quando.every((h) => h === '08'), `le 9 in Italia: ${quando.join()}`);
    m.orologio.vai('2026-12-15T08:20:00Z');
    assert.equal(await consegna(m.ctx), 3);
    assert.equal(m.telegram.di('sendMessage').length, 1);
    await m.db.q('update ricerche set priorita = 1');
    m.vinted.annunci.unshift({ id: 950, titolo: 'Terrorscape subito', prezzo: 20 });
    m.orologio.vai('2026-12-15T12:00:30Z');
    await m.leggi();
    assert.equal(await consegna(m.ctx), 1, 'priorità alta: subito');
  });

  it('ore di silenzio: Telegram aspetta la fine, l\'email no', async () => {
    await m.db.q('update utenti set silenzio_da = 22, silenzio_a = 9');
    await m.canale(u, 'telegram', '555');
    await m.canale(u, 'email', 'io@prova.it');
    await nuovi(1);
    assert.equal(await consegna(m.ctx), 1);
    assert.equal(m.posta.messaggi.length, 1);
    m.orologio.vai('2026-12-15T08:00:10Z'); // le 9
    // È un avviso in ritardo: prima si guarda se l'annuncio c'è ancora.
    assert.equal(await consegna(m.ctx), 0);
    await m.leggi(2);
    assert.ok(m.vinted.richieste.some((r) => r.percorso.startsWith('/items/')), 'la pagina dell\'annuncio è stata riaperta');
    assert.equal(await consegna(m.ctx), 1);
    assert.equal(m.telegram.di('sendPhoto').length, 1);
    assert.match(String(m.telegram.ultimo('sendPhoto').caption), /Ancora disponibile alle 9:/);
  });

  it('un annuncio venduto mentre l\'avviso aspettava non si manda; se la pagina non risponde, dopo qualche minuto si manda lo stesso', async () => {
    await m.db.q('update utenti set silenzio_da = 22, silenzio_a = 9');
    await m.canale(u, 'telegram', '555');
    await nuovi(2);
    assert.equal(await consegna(m.ctx), 0);
    const [venduto] = await m.db.q<{ id: string; id_esterno: string }>(`select n.id, n.id_esterno from avvisi a join annunci n on n.id = a.annuncio_id order by n.id_esterno limit 1`);
    await m.db.q(`update annunci set disponibilita = 'chiuso', disponibilita_il = $2 where id = $1`, [venduto!.id, m.orologio.ora()]);
    m.vinted.comportamento = 'errore500';
    m.orologio.vai('2026-12-15T08:00:10Z');
    assert.equal(await consegna(m.ctx), 0, 'aspetta la verifica');
    m.orologio.avanti(7);
    assert.equal(await consegna(m.ctx), 1, 'senza risposta si manda comunque');
    assert.deepEqual(await stati(m), { inviato: 1, annullato: 1 });
    m.vinted.comportamento = 'normale';
  });

  it('se Telegram è giù riprova tre volte, poi l\'avviso resta segnato come fallito', async () => {
    await m.canale(u, 'telegram', '555');
    await nuovi(1);
    for (let i = 0; i < 4; i++) { m.telegram.errori.push({ metodo: 'sendPhoto', codice: 502, descrizione: 'Bad Gateway' }); await consegna(m.ctx); m.orologio.avanti(30); }
    assert.deepEqual(await stati(m), { fallito: 1 });
    assert.equal(m.telegram.di('sendPhoto').length, 4);
  });

  it('Telegram dice di aspettare: si aspetta quanto dice', async () => {
    await m.canale(u, 'telegram', '555');
    await nuovi(1);
    m.telegram.errori.push({ metodo: 'sendPhoto', codice: 429, descrizione: 'Too Many Requests', parametri: { retry_after: 40 } });
    await consegna(m.ctx);
    m.orologio.avanti(0.5);
    assert.equal(await consegna(m.ctx), 0);
    m.orologio.avanti(0.5);
    assert.equal(await consegna(m.ctx), 1);
  });

  const troppi = (retry_after: number, metodo = 'sendPhoto'): void => void m.telegram.errori.push({ metodo, codice: 429, descrizione: 'Too Many Requests', parametri: { retry_after } });

  it('i rifiuti per troppi messaggi non consumano i tentativi: l\'avviso arriva comunque', async () => {
    await m.canale(u, 'telegram', '555');
    await nuovi(2);
    for (let i = 0; i < 6; i++) { troppi(40); await consegna(m.ctx); m.orologio.avanti(1); }
    assert.deepEqual(await stati(m), { in_attesa: 2 });
    assert.equal(await consegna(m.ctx), 2);
    assert.deepEqual(await stati(m), { inviato: 2 });
  });

  it('durante l\'attesa chiesta da Telegram in quella chat non parte niente, nemmeno gli avvisi nuovi; le altre vanno avanti', async () => {
    await m.canale(u, 'telegram', '555');
    await nuovi(1);
    troppi(300);
    await consegna(m.ctx);
    assert.equal(m.telegram.in('555').length, 1);
    await m.canale(u, 'telegram', '777');
    await m.db.q(`update avvisi set prossimo_il = $1`, [m.orologio.ora()]); // come un avviso appena nato
    await m.db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo, prossimo_il, creato_il) select a.utente_id, c.id, a.annuncio_id, a.ricerche, a.tipo, a.prossimo_il, a.creato_il from avvisi a, canali c where c.indirizzo = '777'`);
    m.orologio.avanti(1);
    assert.equal(await consegna(m.ctx), 1, 'solo l\'altra chat');
    assert.equal(m.telegram.in('555').length, 1, 'insistere allunga il blocco');
    m.orologio.avanti(5);
    assert.equal(await consegna(m.ctx), 1);
  });

  it('i messaggi nella stessa chat sono distanziati, di più nei gruppi, e una chat non ferma le altre', async () => {
    Object.assign(m.ctx.cfg.telegram, { spazioMs: { chat: 60, gruppo: 180 } });
    try {
      await m.canale(u, 'telegram', '801');
      await m.canale(u, 'gruppo', '-802');
      await m.db.q('update utenti set avvisi_giro = 10');
      await nuovi(6);
      const inizio = performance.now();
      assert.equal(await consegna(m.ctx), 12);
      const durata = performance.now() - inizio;
      for (const [chat, minimo] of [['801', 60], ['-802', 180]] as const) {
        const t = m.telegram.in(chat).map((x) => x.quando);
        assert.equal(t.length, 6);
        // Il tempo si misura all'arrivo: si tollera qualche millesimo di rete.
        for (let i = 1; i < t.length; i++) assert.ok(t[i]! - t[i - 1]! >= minimo - 25, `${chat}: ${Math.round(t[i]! - t[i - 1]!)} ms`);
      }
      assert.ok(durata < 5 * 180 + 5 * 60 + 150, `in parallelo, non in fila: ${Math.round(durata)} ms`);
      assert.ok(m.telegram.in('801').at(-1)!.quando < m.telegram.in('-802').at(-1)!.quando);
    } finally { Object.assign(m.ctx.cfg.telegram, { spazioMs: { chat: 0, gruppo: 0 } }); }
  });

  it('se Scoutly si spegne a metà di una fila, il resto parte alla riapertura: niente perso, niente doppio', async () => {
    Object.assign(m.ctx.cfg.telegram, { spazioMs: { chat: 80, gruppo: 80 } });
    try {
      await m.canale(u, 'telegram', '803');
      await nuovi(4);
      const stop = new AbortController();
      setTimeout(() => stop.abort(), 100);
      const prima = await consegna(m.ctx, stop.signal);
      assert.ok(prima > 0 && prima < 4, `partiti ${prima}`);
      assert.deepEqual(await stati(m), { inviato: prima, in_attesa: 4 - prima });
      assert.equal(await consegna(m.ctx), 4 - prima);
      assert.equal(new Set(m.telegram.in('803').map((x) => x.corpo.caption)).size, 4);
      assert.equal(m.telegram.in('803').length, 4);
    } finally { Object.assign(m.ctx.cfg.telegram, { spazioMs: { chat: 0, gruppo: 0 } }); }
  });

  it('bot: se Telegram chiede di aspettare, l\'anteprima arriva dopo invece di sparire', async () => {
    await m.canale(u, 'telegram', '555');
    m.telegram.scrive('Terrorscape max 60');
    await ascolta(m.ctx, { attesaSec: 0 });
    await m.leggi();
    troppi(20, 'editMessageText');
    await avanzaBozze(m.ctx);
    await avanzaBozze(m.ctx);
    assert.equal(m.telegram.di('editMessageText').length, 1, 'non insiste');
    m.orologio.avanti(1);
    await avanzaBozze(m.ctx);
    assert.match(String(m.telegram.ultimo('editMessageText').text), /Risultati individuati/);
    assert.equal(m.telegram.di('editMessageText').length, 2);
  });

  it('bot bloccato o foto sparita: il canale si segna guasto, la foto no', async () => {
    const c = await m.canale(u, 'telegram', '555');
    await nuovi(2);
    m.telegram.errori.push({ metodo: 'sendPhoto', codice: 400, descrizione: 'Bad Request: wrong file identifier/HTTP URL specified' });
    m.telegram.errori.push({ metodo: 'sendPhoto', codice: 403, descrizione: 'Forbidden: bot was blocked by the user' });
    assert.equal(await consegna(m.ctx), 1, 'il primo è partito senza foto');
    assert.equal(m.telegram.di('sendMessage').length, 1);
    assert.equal((await m.db.uno<{ stato: string }>('select stato from canali where id = $1', [c]))!.stato, 'guasto');
    assert.deepEqual(await stati(m), { inviato: 1, fallito: 1 });
  });

  it('una casella che rifiuta i messaggi non si riprova', async () => {
    await m.canale(u, 'email', 'sparita@prova.it');
    await nuovi(1);
    m.posta.rifiuta = 550;
    await consegna(m.ctx);
    assert.deepEqual(await stati(m), { fallito: 1 });
  });

  it('un annuncio giusto per due ricerche: un avviso che le nomina tutte e due', async () => {
    await m.canale(u, 'telegram', '555');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }), titolo: 'Horror' });
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'gioco tavolo' }), titolo: 'Giochi' });
    await m.leggi();
    m.vinted.annunci.push({ id: 60, titolo: 'Terrorscape gioco tavolo', prezzo: 10 });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggi();
    await consegna(m.ctx);
    assert.equal(m.telegram.di('sendPhoto').length, 1);
    assert.match(String(m.telegram.ultimo('sendPhoto').caption), /Giochi, Horror/);
  });

  it('i canali scelti per una ricerca sostituiscono quelli di serie', async () => {
    await m.canale(u, 'telegram', '555');
    const g = await m.canale(u, 'gruppo', '-100', { di_serie: false });
    await nuovi(1, { canali: [g] });
    await consegna(m.ctx);
    assert.deepEqual(m.telegram.di('sendPhoto').map((c) => c.corpo.chat_id), ['-100']);
  });

  it('«non c\'entra»: propone la parola giusta, escludendola toglie gli altri e ferma gli avvisi in coda', async () => {
    await m.canale(u, 'email', 'io@prova.it');
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape', senzaAccessori: false }) });
    await m.leggi();
    m.vinted.annunci.push({ id: 70, titolo: 'Terrorscape maglietta nera', prezzo: 10 }, { id: 71, titolo: 'Terrorscape shirt', prezzo: 11 }, { id: 72, titolo: 'Terrorscape completo', prezzo: 50 });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggi();
    const id = async (t: string): Promise<string> => (await m.db.uno<{ id: string }>('select r.id from riscontri r join annunci a on a.id = r.annuncio_id where a.titolo = $1', [t]))!.id;
    const p = await nonCentra(m.ctx, u, await id('Terrorscape maglietta nera'));
    assert.equal(p.proposte[0]!.parola, 'maglietta');
    assert.ok(p.proposte[0]!.anche.includes('shirt'));
    const e = await escludiParola(m.ctx, u, await id('Terrorscape maglietta nera'), 'maglietta');
    assert.equal(e.tolti, 2, 'toglie anche la versione inglese');
    assert.equal(await consegna(m.ctx), 1);
    assert.match(m.posta.messaggi[0]!.m.subject!, /Terrorscape completo/);
    assert.deepEqual((await m.db.uno<{ spec: { escluse: string[] } }>('select spec from ricerche where id = $1', [r]))!.spec.escluse, ['maglietta']);
    const altro = await m.utente('Altro');
    await assert.rejects(nonCentra(m.ctx, altro, await id('Terrorscape completo')), /non è più/);
    await assert.rejects(salva(m.ctx, altro, await id('Terrorscape completo'), true), /non è più/);
    await assert.rejects(escludiParola(m.ctx, u, await id('Terrorscape completo'), 'inventata'), /non è nel titolo/);
  });

  // ── Bot ────────────────────────────────────────────────────────────────────────────────────────────────────
  const bot = (): Promise<number> => ascolta(m.ctx, { attesaSec: 0 });

  it('bot: collega, crea una ricerca dal messaggio con l\'anteprima, la attiva', async () => {
    m.telegram.scrive('ciao');
    await bot();
    assert.match(String(m.telegram.ultimo('sendMessage').text), /collega prima/);
    const c = await codiceTelegram(m.ctx, u, false);
    assert.match(c.link, /^https:\/\/t\.me\/ScoutlyProvaBot\?start=/);
    m.telegram.scrive(`/start ${c.codice}`);
    m.telegram.scrive('/start codice-usato-o-falso');
    await bot();
    assert.deepEqual(m.telegram.di('sendMessage').slice(-2).map((x) => /Collegato|scaduto/.exec(String(x.corpo.text))?.[0]), ['Collegato', 'scaduto']);

    m.vinted.annunci.push({ id: 2, titolo: 'Terrorscape scatola vuota', prezzo: 5 }, { id: 3, titolo: 'Terorscape gioco', prezzo: 30 }, { id: 4, titolo: 'Puzzle ~', prezzo: 3 });
    m.vinted.cerca = function cerca(this: typeof m.vinted) { return this.annunci; };
    m.telegram.scrive('terrorscape max 60');
    await bot();
    assert.match(String(m.telegram.ultimo('sendMessage').text), /Guardo su Vinted/);
    await m.leggi();
    await avanzaBozze(m.ctx);
    const a = m.telegram.ultimo('editMessageText');
    for (const riga of [/individuati: <b>3</, /precise: <b>1</, /parziali: <b>1</, /esclusi: <b>1</]) assert.match(String(a.text), riga);
    const attiva = m.telegram.pulsanti(a)[0]!;
    m.telegram.preme(attiva.callback_data!);
    m.telegram.preme(attiva.callback_data!);
    await bot();
    const r = await m.db.q<{ titolo: string; spec: { prezzoA: number } }>('select titolo, spec from ricerche');
    assert.deepEqual(r.map((x) => [x.titolo, x.spec.prezzoA]), [['terrorscape', 6000]], 'due tocchi, una ricerca');
    assert.match(String(m.telegram.ultimo('editMessageText').text), /È attiva/);
    // @ts-expect-error: si rimette il metodo della classe
    delete m.vinted.cerca;
  });

  it('bot: salva, non c\'entra ed esclusione dai pulsanti dell\'avviso', async () => {
    await m.canale(u, 'telegram', '555');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape', senzaAccessori: false }) });
    await m.leggi();
    m.vinted.annunci.push({ id: 80, titolo: 'Terrorscape shirt', prezzo: 10 });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggi();
    await consegna(m.ctx);
    const [, salvaP, noP] = m.telegram.pulsanti(m.telegram.ultimo('sendPhoto'));
    m.telegram.preme(salvaP!.callback_data!, 1001);
    await bot();
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from riscontri where salvato_il is not null'))!.n, 1);
    m.telegram.preme(noP!.callback_data!, 1001);
    await bot();
    const proposte = m.telegram.pulsanti(m.telegram.ultimo('editMessageReplyMarkup'));
    assert.equal(proposte[0]!.text, 'Escludi «shirt»');
    // In un gruppo, o da un'altra persona, i pulsanti non fanno niente.
    m.telegram.preme(proposte[0]!.callback_data!, 1001, { id: 555, type: 'private' }, { id: 999 });
    await bot();
    assert.match(String(m.telegram.ultimo('answerCallbackQuery').text), /solo chi ha collegato/);
    m.telegram.preme(proposte[0]!.callback_data!, 1001);
    await bot();
    assert.deepEqual((await m.db.uno<{ spec: { escluse: string[] } }>('select spec from ricerche'))!.spec.escluse, ['shirt']);
  });

  it('bot nei gruppi: comanda solo chi l\'ha collegato, la ricerca avvisa solo lì', async () => {
    const gruppo = { id: -100123, type: 'supergroup', title: 'Serata giochi' };
    const c = await codiceTelegram(m.ctx, u, true);
    m.telegram.scrive(`/start@ScoutlyProvaBot ${c.codice}`, gruppo);
    m.telegram.scrive('/nuova HeroQuest', gruppo, { id: 42 });
    await bot();
    assert.equal(m.telegram.di('sendMessage').length, 1, 'all\'estraneo non risponde');
    m.telegram.scrive('/nuova Terrorscape', gruppo);
    await bot();
    await m.leggi();
    await avanzaBozze(m.ctx);
    m.telegram.preme(m.telegram.pulsanti(m.telegram.ultimo('editMessageText'))[0]!.callback_data!, 1, gruppo);
    await bot();
    assert.deepEqual((await m.db.q<{ tipo: string }>('select c.tipo from ricerche_canali rc join canali c on c.id = rc.canale_id')).map((x) => x.tipo), ['gruppo']);
    m.telegram.scrive('/ricerche', gruppo);
    m.telegram.esce(gruppo);
    await bot();
    assert.match(String(m.telegram.ultimo('sendMessage').text), /🟢 Terrorscape/);
    assert.equal((await m.db.uno<{ stato: string }>('select stato from canali'))!.stato, 'guasto');
  });

  // ── Subito ─────────────────────────────────────────────────────────────────────────────────────────────────
  it('Subito: l\'email inoltrata si confronta con le ricerche, una volta sola, e solo per il suo destinatario', async () => {
    await m.canale(u, 'telegram', '555');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape', prezzoA: 6000, fonti: ['subito'] }) });
    const codice = (await m.db.uno<{ indirizzo_subito: string }>('select indirizzo_subito from utenti where id = $1', [u]))!.indirizzo_subito;
    const a = indirizzoPersonale('scoutly.prova@gmail.com', codice);
    assert.match(a, /^scoutly\.prova\+[0-9a-f]{12}@gmail\.com$/);
    // FORMA DEDOTTA: nessuna email vera di Subito è ancora stata vista.
    const html = `<table><tr><td><a href="https://click.esempio.it/L0/https%3A%2F%2Fwww.subito.it%2Fhobby-collezionismo%2Fterrorscape-gioco-milano-555000111.htm%3Futm=1"><img src="x"></a>
      <a href="https://click.esempio.it/L0/https%3A%2F%2Fwww.subito.it%2Fhobby-collezionismo%2Fterrorscape-gioco-milano-555000111.htm">Terrorscape gioco completo</a><br>45 € Milano (MI)</td></tr>
      <tr><td><a href="https://www.subito.it/hobby-collezionismo/terrorscape-torino-555000222.htm">Terrorscape nuovo</a> 120 €<a href="https://www.subito.it/hobby-collezionismo/terrorscape-torino-555000222.htm">Vedi annuncio</a></td></tr></table>`;
    const lettera = { idMessaggio: '<1@subito>', destinatari: `mario@gmail.com ${a}`, da: 'noreply@esempio.it', oggetto: 'Nuovi annunci', html, testo: '' };
    assert.deepEqual(await ricevi(m.ctx, lettera), { tipo: 'annunci', quanti: 2 });
    assert.equal((await ricevi(m.ctx, lettera))!.tipo, 'gia_letta');
    const r = await m.db.q('select a.fonte, a.titolo, a.prezzo, a.url, r.esito from riscontri r join annunci a on a.id = r.annuncio_id order by a.id_esterno');
    assert.deepEqual(r, [
      { fonte: 'subito', titolo: 'Terrorscape gioco completo', prezzo: 4500, url: 'https://www.subito.it/hobby-collezionismo/terrorscape-gioco-milano-555000111.htm', esito: 'avviso' },
      { fonte: 'subito', titolo: 'Terrorscape nuovo', prezzo: 12000, url: 'https://www.subito.it/hobby-collezionismo/terrorscape-torino-555000222.htm', esito: 'scartato' },
    ]);
    assert.equal(await consegna(m.ctx), 1);
    assert.equal(m.telegram.pulsanti(m.telegram.ultimo('sendMessage'))[0]!.text, 'Apri su Subito');
    // 0.6.0, corretto: dopo «☆ Salva» il bot ridisegnava i pulsanti con «Apri su Vinted» per qualsiasi marketplace.
    const salvaS = m.telegram.pulsanti(m.telegram.ultimo('sendMessage')).find((p) => p.text === '☆ Salva')!;
    m.telegram.preme(salvaS.callback_data!, 1);
    await bot();
    assert.deepEqual(m.telegram.pulsanti(m.telegram.ultimo('editMessageReplyMarkup')).map((p) => p.text), ['Apri su Subito', '★ Salvato', 'Non c\'entra']);
    assert.equal(m.vinted.letture.length, 0);
    assert.equal(await ricevi(m.ctx, { ...lettera, idMessaggio: '<2@x>', destinatari: 'scoutly.prova+000000000000@gmail.com' }), null);
    assert.equal(await ricevi(m.ctx, { ...lettera, idMessaggio: '<3@x>', destinatari: 'scoutly.prova@gmail.com' }), null);
  });

  it('Subito: conferma di inoltro di Gmail e messaggi che non si riconoscono', async () => {
    const codice = (await m.db.uno<{ indirizzo_subito: string }>('select indirizzo_subito from utenti where id = $1', [u]))!.indirizzo_subito;
    const a = `scoutly.prova+${codice}@gmail.com`;
    await ricevi(m.ctx, { idMessaggio: '<g>', destinatari: a, da: 'forwarding-noreply@google.com', oggetto: '(#123456789) Conferma inoltro di Gmail - Ricevi posta da mario@gmail.com', html: '', testo: 'apri https://mail-settings.google.com/mail/vf-abc per confermare' });
    await ricevi(m.ctx, { idMessaggio: '<h>', destinatari: a, da: 'forwarding-noreply@truffa.com', oggetto: '(#999999999) Conferma', html: '', testo: '' });
    await ricevi(m.ctx, { idMessaggio: '<i>', destinatari: a, da: 'x@subito.it', oggetto: 'Novità', html: '<a href="https://www.subito.it/aiuto">Aiuto</a>', testo: '' });
    assert.deepEqual(await m.db.q('select tipo, codice, collegamento from posta order by id'), [
      { tipo: 'conferma', codice: '123456789', collegamento: 'https://mail-settings.google.com/mail/vf-abc' }, { tipo: 'estranea', codice: null, collegamento: null }, { tipo: 'non_riconosciuta', codice: null, collegamento: null },
    ]);
  });
});
