import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { mondo, spec, type Mondo, VERSIONE } from '../aiuti.ts';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { statoFonte, riprendiFonte } from '../../src/server/motore/fonti.ts';
import { AGENTE, passo, recuperaInterrotte } from '../../src/server/motore/lettore.ts';
import { cambiaStato, chiediAnteprima, eliminaRicerca, giriAlGiorno, pausaMinima, salvaRicerca } from '../../src/server/motore/ricerche.ts';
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
    await m.db.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null, errori_di_fila = 0, ultima_lettura = null, dati = '{}'`);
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
    it(`si ferma al primo segno di blocco: ${come}`, async () => {
      const u = await m.utente();
      for (const nome of ['Terrorscape', 'HeroQuest']) await salvaRicerca(m.ctx, u, { spec: spec({ nome }) });
      m.vinted.comportamento = come;
      assert.equal(await m.leggi(), 1, 'una richiesta, nessun altro tentativo');
      const f = await statoFonte(m.ctx, 'vinted');
      assert.equal(f.stato, 'ferma');
      assert.match(f.motivo!, testo);
      m.orologio.vai('2026-12-15T20:00:00Z');
      assert.equal(await m.leggi(), 0, 'ferma per tutto il giorno');
      m.vinted.comportamento = 'normale';
      m.orologio.vai('2026-12-16T07:10:00Z');
      assert.equal((await statoFonte(m.ctx, 'vinted')).stato, 'attiva');
      assert.equal(await m.leggi(), 2, 'il giorno dopo riprende da sola');
    });
  }

  it('tre stop in sette giorni: riparte solo a mano, e chi gestisce lo sa', async () => {
    const g = await m.utente('Gestore', { ruolo: 'gestore' });
    await m.canale(g, 'telegram', '777');
    await salvaRicerca(m.ctx, g, { spec: spec({ nome: 'Terrorscape' }) });
    m.vinted.comportamento = '403';
    for (const giorno of ['15', '16', '17']) { m.orologio.vai(`2026-12-${giorno}T12:30:00Z`); await m.leggi(); }
    assert.equal((await statoFonte(m.ctx, 'vinted')).stato, 'manuale');
    assert.equal(m.telegram.di('sendMessage').filter((c) => c.corpo.chat_id === '777').length, 3);
    assert.match(String(m.telegram.ultimo('sendMessage').text), /terzo stop/);
    m.vinted.comportamento = 'normale';
    m.orologio.vai('2026-12-25T12:30:00Z');
    assert.equal(await m.leggi(), 0);
    await riprendiFonte(m.ctx, 'vinted');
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
    assert.deepEqual([1, 250, 251, 500, 501, 5000].map((n) => giriAlGiorno(n, 1000)), [1000, 4, 3, 2, 1, 1]);
    assert.equal(pausaMinima(10, 1000), 0);
    const ore = (n: number): number => pausaMinima(n, 1000) / 3600_000;
    assert.ok(ore(250) < 4, 'con 250 ricerche le quattro fasce di serie ci stanno tutte');
    assert.ok(ore(500) > 5 && ore(500) <= 8);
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
