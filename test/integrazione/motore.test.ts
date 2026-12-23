import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { lettureAlGiorno } from '../../src/condiviso/orari.ts';
import { mondo, spec, type Mondo, VERSIONE } from '../aiuti.ts';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { riaccendiFonte, riprendiFonte, sospendiFonte, statoFonte } from '../../src/server/motore/fonti.ts';
import { AGENTE, passo, recuperaInterrotte } from '../../src/server/motore/lettore.ts';
import { cambiaStato, chiediAnteprima, eliminaRicerca, livello, pausaMinima, ripianifica, ritmo, salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { pulisci } from '../../src/server/motore/pulizia.ts';

type R = { titolo: string; esito: string; iniziale: boolean; ribasso: boolean; utente_id: string };
const riscontri = (m: Mondo, ricerca?: string): Promise<R[]> => m.db.q<R>('select a.titolo, r.esito, r.iniziale, r.ribasso, r.utente_id from riscontri r join annunci a on a.id = r.annuncio_id where $1::uuid is null or r.ricerca_id = $1 order by a.id_esterno', [ricerca ?? null]);
const avvisi = async (m: Mondo): Promise<number> => (await m.db.uno<{ n: number }>('select count(*)::int as n from avvisi'))!.n;

describe('motore', () => {
  let m: Mondo;
  before(async () => { m = await mondo(); });
  after(() => m.chiudi());
  beforeEach(async () => {
    await m.db.q('truncate utenti, piani, letture, annunci, stop_fonti, uso_fonti, errori restart identity cascade');
    await m.db.q(`update fonti set stato = 'attiva', circuito = 'chiuso', aperture = 0, aperto_il = null, sospesa_il = null, motivo = null, fino_a = null, errori_di_fila = 0, ultima_lettura = null, dati = '{}'`);
    m.orologio.vai('2026-12-15T06:30:00Z'); // le 7:30 a Roma
    m.vinted.comportamento = 'normale';
    m.vinted.annunci = [{ id: 1, titolo: 'Terrorscape gioco da tavolo', prezzo: 45 }, { id: 2, titolo: 'Terrorscape scatola vuota', prezzo: 5 }, { id: 3, titolo: 'Miniature ~ resina', prezzo: 3 }];
    m.vinted.richieste = [];
    m.telegram.chiamate = [];
  });

  it('la prima lettura fa da punto di partenza, la seconda avvisa solo per i nuovi', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    assert.equal(await m.leggi(), 1);
    assert.deepEqual((await riscontri(m, r)).map((x) => [x.titolo, x.esito, x.iniziale]), [['Terrorscape gioco da tavolo', 'avviso', true], ['Terrorscape scatola vuota', 'scartato', true]], 'quello che non nomina l\'oggetto non si conserva');
    assert.equal(await avvisi(m), 0);

    m.vinted.annunci.unshift({ id: 4, titolo: 'Terrorscape nuovo ITA', prezzo: 60 });
    m.orologio.vai('2026-12-15T07:00:30Z'); // le 8:00
    assert.equal(await m.leggi(), 1);
    assert.equal(await avvisi(m), 1);
    assert.equal(await consegna(m.ctx), 1);
    const foto = m.telegram.ultimo('sendPhoto');
    assert.match(String(foto.caption), /Terrorscape nuovo ITA/);
    assert.match(String(foto.caption), /60/);
    assert.deepEqual(m.telegram.pulsanti(foto).map((p) => p.text), ['Apri su Vinted', '☆ Salva', 'Non c\'entra']);

    m.orologio.vai('2026-12-15T12:00:30Z'); // le 13: stessi annunci, nessun secondo avviso
    assert.equal(await m.leggi(), 1);
    assert.equal(await consegna(m.ctx), 0);
    assert.equal(await avvisi(m), 1);
  });

  it('due persone con la stessa ricerca: una lettura, due avvisi, ognuno vede solo il suo', async () => {
    const [a, b] = [await m.utente('Anna'), await m.utente('Bruno')];
    await m.canale(a, 'telegram', '1');
    await m.canale(b, 'telegram', '2');
    const ra = await salvaRicerca(m.ctx, a, { spec: spec({ nome: 'Terrorscape' }) });
    const rb = await salvaRicerca(m.ctx, b, { spec: spec({ nome: 'terrorscape ' }) });
    assert.equal(await m.leggi(), 1, 'una pagina sola');
    m.vinted.annunci.unshift({ id: 9, titolo: 'Terrorscape', prezzo: 30 });
    m.orologio.vai('2026-12-15T07:01:00Z');
    assert.equal(await m.leggi(), 1);
    assert.equal(await consegna(m.ctx), 2);
    assert.deepEqual(m.telegram.di('sendPhoto').map((c) => c.corpo.chat_id).sort(), ['1', '2']);
    assert.ok((await riscontri(m, ra)).every((x) => x.utente_id === a));
    assert.ok((await riscontri(m, rb)).every((x) => x.utente_id === b));
    await assert.rejects(eliminaRicerca(m.ctx, b, ra), /non esiste/);
    await assert.rejects(cambiaStato(m.ctx, b, ra, 'pausa'), /non esiste/);
    await assert.rejects(salvaRicerca(m.ctx, b, { spec: spec({ nome: 'altro' }) }, ra), /non esiste/);
  });

  it('l\'anteprima diventa il punto di partenza: attivando non si rilegge e non si avvisa', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    const s = spec({ nome: 'Terrorscape', altriNomi: ['Terror scape gioco'] });
    const l = await chiediAnteprima(m.ctx, u, s);
    assert.equal(l.length, 2, 'una lettura per nome');
    assert.equal(await m.leggi(), 2);
    const r = await salvaRicerca(m.ctx, u, { spec: s });
    assert.equal((await riscontri(m, r)).length, 2);
    assert.equal(await m.leggi(), 0, 'niente da leggere fino alle 8');
    const p = await m.db.q<{ prossimo_il: Date }>('select prossimo_il from piani');
    assert.ok(p.every((x) => x.prossimo_il.toISOString() === '2026-12-15T07:00:00.000Z'));
    assert.deepEqual((await chiediAnteprima(m.ctx, u, s)).map((x) => x.pronta), [true, true], 'un\'anteprima fresca si riusa');
  });

  it('tra una pagina e l\'altra passano almeno 30 secondi, senza biscotti e presentandosi come Scoutly', async () => {
    const u = await m.utente();
    for (const nome of ['Terrorscape', 'HeroQuest', 'Puzzle']) await salvaRicerca(m.ctx, u, { spec: spec({ nome }) });
    assert.equal(await passo(m.ctx), true);
    assert.equal(await passo(m.ctx), false, 'subito dopo non legge');
    m.orologio.t += 29_000;
    assert.equal(await passo(m.ctx), false);
    m.orologio.t += 1_500;
    assert.equal(await passo(m.ctx), true);
    assert.equal(m.vinted.letture.length, 2);
    for (const r of m.vinted.richieste) {
      assert.equal(r.metodo, 'GET');
      assert.equal(r.biscotti, undefined);
      assert.ok(r.agente.startsWith(`${AGENTE}/${VERSIONE}`) && !/mozilla|chrome/i.test(r.agente), r.agente);
    }
    assert.equal(m.vinted.letture[0]!.parametri.get('order'), 'newest_first');
  });

  for (const [come, testo] of [['403', /rifiutato/], ['429', /troppe/], ['verifica', /verifica/], ['cambiata', /non riconosce/], ['accesso', /accedere/]] as const) {
    it(`il circuito si apre al primo rifiuto (${come}), poi una prova sola, poi riprende`, async () => {
      const u = await m.utente();
      for (const nome of ['Terrorscape', 'HeroQuest']) await salvaRicerca(m.ctx, u, { spec: spec({ nome }) });
      m.vinted.comportamento = come;
      assert.equal(await m.leggi(), 1, 'una richiesta, nessun altro tentativo');
      const f = await statoFonte(m.ctx, 'vinted');
      assert.deepEqual([f.stato, f.circuito, f.aperture], ['ferma', 'aperto', 1]);
      assert.match(f.motivo!, testo);
      assert.match(f.ultimo_errore!, testo);
      const ore = (f.fino_a!.getTime() - m.orologio.t) / 3600_000;
      assert.ok(ore > 11 && ore < 13, `circa dodici ore: ${ore}`);
      m.orologio.avanti(10 * 60);
      assert.equal(await m.leggi(), 0, 'durante la sospensione nessuna richiesta');
      m.vinted.comportamento = 'normale';
      m.orologio.t = f.fino_a!.getTime() + 1000;
      const p = await statoFonte(m.ctx, 'vinted');
      assert.deepEqual([p.stato, p.circuito], ['attiva', 'semiaperto']);
      assert.equal(await m.leggi(), 2, 'la prova riesce e la lettura riprende');
      assert.equal((await statoFonte(m.ctx, 'vinted')).circuito, 'chiuso');
    });
  }

  it('se anche la prova viene rifiutata si riapre per il doppio del tempo, senza insistere; chi gestisce e chi cerca lo sanno', async () => {
    const g = await m.utente('Gestore', { ruolo: 'gestore' });
    const u = await m.utente('Anna');
    await m.canale(g, 'telegram', '777');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    m.vinted.comportamento = '403';
    const durate: number[] = [];
    for (let giro = 0; giro < 6; giro++) {
      const prima = m.vinted.letture.length;
      await m.leggi();
      assert.equal(m.vinted.letture.length, prima + 1, 'una richiesta sola per ogni prova');
      const f = await statoFonte(m.ctx, 'vinted');
      assert.deepEqual([f.stato, f.aperture], ['ferma', giro + 1]);
      durate.push((f.fino_a!.getTime() - f.aperto_il!.getTime()) / 3600_000);
      m.orologio.t = f.fino_a!.getTime() + 60_000;
    }
    for (const [i, attese] of [12, 24, 48, 96, 168, 168].entries()) assert.ok(Math.abs(durate[i]! - attese) <= attese * 0.06, `stop ${i + 1}: ${durate[i]!.toFixed(1)} ore invece di ${attese}`);
    const avvisi = m.telegram.di('sendMessage').filter((c) => c.corpo.chat_id === '777').map((c) => String(c.corpo.text));
    assert.equal(avvisi.length, 3, 'al primo stop, poi ogni tre: non a ogni prova');
    assert.match(avvisi[1]!, /stop numero 3 di fila/);
    const sue = await m.db.q<{ testo: string; valori: string[] }>('select testo, valori from notifiche where utente_id = $1', [u]);
    assert.equal(sue.length, 1, 'una notifica per stop, non per prova');
    assert.match(sue[0]!.testo, /è fermo/);
    m.vinted.comportamento = 'normale';
    assert.equal(await m.leggi(), 1);
    assert.equal((await m.db.q('select 1 as c from notifiche where utente_id = $1 and testo like $2', [u, '%ha ripreso%'])).length, 1);
    // Una ripresa a mano azzera il conto.
    m.vinted.comportamento = '403'; m.orologio.avanti(600); await m.leggi();
    await riprendiFonte(m.ctx, 'vinted');
    assert.deepEqual([(await statoFonte(m.ctx, 'vinted')).stato, (await statoFonte(m.ctx, 'vinted')).aperture], ['attiva', 0]);
  });

  it('se il sito dice quanto aspettare (Retry-After), si aspetta almeno quello', async () => {
    const u = await m.utente();
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    m.vinted.comportamento = '429';
    m.vinted.riprovaDopo = String(3 * 86_400);
    await m.leggi();
    const f = await statoFonte(m.ctx, 'vinted');
    assert.ok(f.fino_a!.getTime() - f.aperto_il!.getTime() >= 3 * 86_400_000);
  });

  it('l\'interruttore di chi gestisce ferma tutti e resta dopo un riavvio; riacceso, si riprende da dove si era', async () => {
    const u = await m.utente();
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    await sospendiFonte(m.ctx, 'vinted', 'Lavori in corso');
    assert.equal(await m.leggi(), 0);
    const f = await statoFonte(m.ctx, 'vinted');
    assert.deepEqual([f.stato, f.motivo], ['spenta', 'Lavori in corso']);
    m.orologio.avanti(7 * 1440);
    assert.equal((await statoFonte(m.ctx, 'vinted')).stato, 'spenta', 'non scade da solo');
    await riaccendiFonte(m.ctx, 'vinted');
    assert.equal(await m.leggi(), 1);
  });

  it('un errore di rete non ferma la fonte: riprova dopo 1, 5 e 30 minuti', async () => {
    const u = await m.utente();
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    m.vinted.comportamento = 'errore500';
    assert.equal(await passo(m.ctx), true);
    assert.equal((await statoFonte(m.ctx, 'vinted')).stato, 'attiva');
    const dopo = (await m.db.uno<{ prossimo_il: Date; tentativi: number }>('select prossimo_il, tentativi from piani'))!;
    const minuti = (dopo.prossimo_il.getTime() - m.orologio.t) / 60_000;
    assert.ok(minuti >= 1 && minuti <= 1.3, String(minuti));
    m.vinted.comportamento = 'muto';
    m.orologio.avanti(2);
    assert.equal(await passo(m.ctx), true, 'anche il silenzio è temporaneo');
    m.vinted.comportamento = 'normale';
    m.orologio.avanti(7);
    assert.equal(await passo(m.ctx), true);
    assert.equal((await riscontri(m)).length, 2);
  });

  it('robots.txt: se un giorno dicesse di no, Scoutly si ferma senza leggere', async () => {
    const u = await m.utente();
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    const vero = m.vinted.robots;
    m.vinted.robots = 'User-agent: *\nDisallow: /catalog\n';
    await m.leggi();
    assert.equal(m.vinted.letture.length, 0);
    assert.match((await statoFonte(m.ctx, 'vinted')).motivo!, /robots/);
    m.vinted.robots = vero;
  });

  it('un annuncio troppo caro che scende di prezzo fa partire un avviso di ribasso', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    // Il link non ha il prezzo: così Vinted mostra anche gli annunci cari e Scoutly li tiene d'occhio.
    const s = spec({ nome: 'Terrorscape', prezzoA: 4000 });
    m.vinted.cerca = function cerca(this: typeof m.vinted) { return this.annunci; };
    await salvaRicerca(m.ctx, u, { spec: s });
    await m.leggi();
    m.vinted.annunci[0]!.prezzo = 39;
    m.orologio.vai('2026-12-15T07:01:00Z');
    await m.leggi();
    const r = (await riscontri(m)).find((x) => x.titolo === 'Terrorscape gioco da tavolo')!;
    assert.deepEqual([r.esito, r.ribasso, r.iniziale], ['avviso', true, false]);
    await consegna(m.ctx);
    assert.match(String(m.telegram.ultimo('sendPhoto').caption), /39.*prima 45/);
    // @ts-expect-error: si rimette il metodo della classe
    delete m.vinted.cerca;
  });

  it('cambiare le regole rigiudica quello che c\'è, senza avvisi', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    await m.leggi();
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape', escluse: ['gioco'] }) }, r);
    assert.deepEqual((await riscontri(m, r)).map((x) => x.esito), ['scartato', 'scartato']);
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape', senzaAccessori: false }) }, r);
    assert.deepEqual((await riscontri(m, r)).map((x) => x.esito), ['avviso', 'avviso']);
    await m.leggi();
    assert.equal(await avvisi(m), 0);
  });

  it('pausa e ripresa: niente raffica di avvisi per quello che è uscito nel frattempo', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    await m.leggi();
    await cambiaStato(m.ctx, u, r, 'pausa');
    m.vinted.annunci.unshift({ id: 5, titolo: 'Terrorscape usato', prezzo: 20 });
    m.orologio.vai('2026-12-15T12:01:00Z');
    assert.equal(await m.leggi(), 0);
    await cambiaStato(m.ctx, u, r, 'attiva');
    assert.equal(await m.leggi(), 1);
    assert.equal(await avvisi(m), 0);
    assert.equal((await riscontri(m, r)).length, 3);
  });

  it('un riavvio a metà lettura non perde il giro e non duplica gli avvisi', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    await m.leggi();
    m.vinted.annunci.unshift({ id: 6, titolo: 'Terrorscape', prezzo: 20 });
    m.orologio.vai('2026-12-15T07:01:00Z');
    // Il processo si ferma dopo aver preso il lavoro e prima di finirlo.
    await m.db.q('update piani set in_corso_da = $1', [m.orologio.ora()]);
    await m.db.q(`insert into letture (fonte, motivo, indirizzo, chiave, stato, iniziata_il) values ('vinted', 'giro', 'x', 'x', 'in_corso', $1)`, [m.orologio.ora()]);
    assert.equal(await m.leggi(), 0);
    await recuperaInterrotte(m.ctx, true);
    assert.equal(await m.leggi(), 1);
    assert.equal(await consegna(m.ctx), 1);
    assert.equal(await consegna(m.ctx), 0);
  });

  it('con tante ricerche i giri rallentano per tutti e nessuna resta ferma', async () => {
    const uguali = (n: number, d: number): number | null => livello(Array.from({ length: n }, () => d), 1000);
    assert.deepEqual([1, 237, 238, 475, 5000].map((n) => uguali(n, 4)), [null, null, 3, 2, 1]);
    assert.equal(pausaMinima(null), 0);
    assert.ok(pausaMinima(2) / 3600_000 > 5 && pausaMinima(2) / 3600_000 <= 8);
    // Chi chiede poco ha tutto: rallentano solo quelle fitte.
    assert.equal(uguali(4, 228), null, 'quattro ricerche ogni 5 minuti ci stanno');
    assert.equal(livello([4, 4, 19, 228, 228, 228, 228, 228], 1000), 184);
  });

  it('ogni quanto: la singola ricerca può guardare più spesso delle altre, e i nuovi arrivano al giro dopo', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    const fitta = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }), orari: [7, 8, 9], intervallo: 5 });
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'HeroQuest' }), orari: [7, 8, 9] });
    await m.leggi();
    m.orologio.vai('2026-12-15T07:02:00Z');
    await m.leggi();
    const prossimi = async (): Promise<Record<string, string>> => Object.fromEntries((await m.db.q<{ titolo: string; t: Date }>('select r.titolo, p.prossimo_il as t from ricerche r join ricerche_piani rp on rp.ricerca_id = r.id join piani p on p.id = rp.piano_id')).map((x) => [x.titolo, x.t.toISOString().slice(11, 16)]));
    assert.deepEqual(await prossimi(), { Terrorscape: '07:05', HeroQuest: '08:00' });
    m.vinted.annunci.unshift({ id: 77, titolo: 'Terrorscape appena uscito', prezzo: 30 });
    m.orologio.vai('2026-12-15T07:05:10Z');
    assert.equal(await m.leggi(1), 1);
    assert.equal(await consegna(m.ctx), 1);
    // Un'ora di giri: uno ogni cinque minuti, non di più.
    const prima = (await m.db.uno<{ n: number }>(`select count(*)::int as n from letture where motivo = 'giro'`))!.n;
    for (m.orologio.vai('2026-12-15T07:06:00Z'); m.orologio.t < Date.parse('2026-12-15T07:56:00Z'); m.orologio.t += 31_000) await passo(m.ctx);
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from letture where motivo = 'giro'`))!.n - prima, 10);
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }), orari: [7, 8, 9] }, fitta);
    assert.equal((await prossimi()).Terrorscape, '08:00', 'senza scelta propria segue le altre');
    await m.db.q('update utenti set intervallo = 20');
    await ripianifica(m.ctx, u);
    assert.deepEqual(await prossimi(), { Terrorscape: '08:00', HeroQuest: '08:00' });
    m.orologio.vai('2026-12-15T08:15:00Z');
    await ripianifica(m.ctx, u);
    assert.deepEqual(await prossimi(), { Terrorscape: '08:20', HeroQuest: '08:20' });
  });

  it('con troppe ricerche fitte quelle rallentano, le altre no, e il tetto non si supera', async () => {
    const u = await m.utente('Fitta', { orari: Array.from({ length: 24 }, (_, i) => i), intervallo: 5 });
    const b = await m.utente('Calma');
    await salvaRicerca(m.ctx, b, { spec: spec({ nome: 'HeroQuest' }) });
    for (let i = 0; i < 5; i++) await salvaRicerca(m.ctx, u, { spec: spec({ nome: `Terrorscape ${'abcde'[i]}` }) });
    const r = await ritmo(m.db, 'vinted', 1000);
    assert.deepEqual([r.ricerche, r.previste, r.giri], [6, 5 * 288 + 4, 189]);
    await m.leggi();
    m.orologio.vai('2026-12-15T09:01:00Z');
    await ripianifica(m.ctx, u);
    await ripianifica(m.ctx, b);
    const p = await m.db.q<{ nome: string; t: Date }>('select u.nome, p.prossimo_il as t from piani p join ricerche_piani rp on rp.piano_id = p.id join ricerche r on r.id = rp.ricerca_id join utenti u on u.id = r.utente_id');
    // 24 ore divise per 189 giri: uno ogni 8 minuti, contati da mezzanotte.
    for (const x of p) assert.equal(x.t.toISOString().slice(11, 16), x.nome === 'Calma' ? '12:00' : '09:08');
    assert.ok(lettureAlGiorno(Array.from({ length: 24 }, (_, i) => i), 8) * 5 + 4 <= 950);
  });

  it('cambiare orari e fuso sposta il prossimo giro; ricerca eliminata, nessun giro', async () => {
    const u = await m.utente('Nora', { fuso: 'America/New_York', orari: [9] });
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    await m.leggi();
    const quando = async (): Promise<string | undefined> => (await m.db.uno<{ prossimo_il: Date | null }>('select prossimo_il from piani'))?.prossimo_il?.toISOString();
    assert.equal(await quando(), '2026-12-15T14:00:00.000Z');
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }), orari: [7, 12] }, r);
    assert.equal(await quando(), '2026-12-15T12:00:00.000Z');
    await eliminaRicerca(m.ctx, u, r);
    assert.equal(await quando(), undefined);
  });

  it('pulizia: dopo 30 giorni il contenuto sparisce, ma l\'annuncio non torna come nuovo', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape' }) });
    await m.leggi();
    await m.db.q('update riscontri set salvato_il = now() where ricerca_id = $1 and esito = \'scartato\'', [r]);
    const tolti = m.vinted.annunci.splice(0);
    m.orologio.vai('2027-01-20T07:00:30Z');
    await pulisci(m.ctx);
    assert.deepEqual((await riscontri(m, r)).map((x) => x.titolo), ['', 'Terrorscape scatola vuota'], 'i preferiti restano');
    m.vinted.annunci = tolti;
    await m.leggi();
    assert.equal(await avvisi(m), 0);
    assert.equal((await riscontri(m, r))[0]!.titolo, 'Terrorscape gioco da tavolo');
  });
});
