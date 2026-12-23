// La 0.3.0: eBay con l'interfaccia ufficiale, le descrizioni di Vinted, regole per marketplace, notifiche, gestione di ricerche e annunci.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Hono } from 'hono';
import { giudica } from '../../src/condiviso/confronto.ts';
import { euro } from '../../src/condiviso/prezzi.ts';
import { aggiornaSpec } from '../../src/condiviso/spec.ts';
import { mandaRiepiloghi } from '../../src/server/avvisi/riepilogo.ts';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { apriInterno, migra } from '../../src/server/db.ts';
import { creaApp } from '../../src/server/http/app.ts';
import type { Utente } from '../../src/server/http/accesso.ts';
import { marketplace, trovati } from '../../src/server/http/dati.ts';
import { acquistato, etichetta, ignora, salva } from '../../src/server/motore/azioni.ts';
import { passo } from '../../src/server/motore/lettore.ts';
import { controllaPosta } from '../../src/server/motore/posta.ts';
import { pulisciEbay } from '../../src/server/motore/pulizia.ts';
import { aggiornaRicerca, azioneMultipla, creaGruppo, duplicaRicerca, eliminaGruppo, salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { mondo, spec, type Mondo } from '../aiuti.ts';
import { ROBOTS_VERO } from '../finti/vinted.ts';
import { ROBOTS_SUBITO } from '../finti/subito.ts';
import { CHIAVI_FINTE } from '../finti/ebay.ts';

const MIGRAZIONI = join(import.meta.dirname, '../../migrazioni');

type Riga = { titolo: string; fonte: string; esito: string; corrispondenza: string; iniziale: boolean; motivi: { testo: string }[] };
const riscontri = (m: Mondo, ricerca?: string): Promise<Riga[]> => m.db.q<Riga>(`select a.titolo, a.fonte, r.esito, r.corrispondenza, r.iniziale, r.motivi from riscontri r join annunci a on a.id = r.annuncio_id
  where $1::uuid is null or r.ricerca_id = $1 order by a.fonte, a.titolo`, [ricerca ?? null]);
const avvisi = async (m: Mondo, stato = 'in_attesa'): Promise<number> => (await m.db.uno<{ n: number }>('select count(*)::int as n from avvisi where stato = $1', [stato]))!.n;
const pulito = async (m: Mondo): Promise<void> => {
  await m.db.q('truncate utenti, piani, letture, annunci, stop_fonti, uso_fonti, errori restart identity cascade');
  await m.db.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null, errori_di_fila = 0, ultima_lettura = null, ultimo_successo = null, dati = '{}'`);
  m.orologio.vai('2026-12-15T06:30:00Z'); // le 7:30 a Roma
  m.vinted.comportamento = 'normale';
  m.vinted.robots = ROBOTS_VERO;
  m.ebay.comportamento = 'normale';
  m.vinted.annunci = [];
  m.ebay.oggetti = [];
  m.vinted.richieste = [];
  m.ebay.richieste = [];
  m.telegram.chiamate = [];
};

describe('aggiornamento dalla 0.2.0', () => {
  it('ricerche, annunci, preferiti e avvisi restano; le ricerche passano allo schema 2 e giudicano come prima', async () => {
    const d = mkdtempSync(join(tmpdir(), 'scoutly-'));
    const db = await apriInterno();
    try {
      for (const f of ['001_base.sql', '002_intervallo.sql']) copyFileSync(join(MIGRAZIONI, f), join(d, f));
      await migra(db, d);
      // Una ricerca come la salvava la 0.2.0, con tutti i campi dello schema 1.
      const vecchia = { schema: 1, nome: 'Terrorscape', altriNomi: ['Terror Scape'], variante: '', obbligatorie: ['ita'], escluse: ['espansione'], prezzoDa: null, prezzoA: 6000,
        condizioni: [6, 1, 2], categoria: { id: 4881, titolo: 'Giochi da tavolo' }, senzaAccessori: true, senzaEspansioni: false, modo: 'equilibrato', fonti: ['vinted', 'subito'], link: null };
      const u = (await db.uno<{ id: string }>(`insert into utenti (google_sub, email, nome, intervallo) values ('g1', 'io@prova.it', 'Io', 15) returning id`))!.id;
      const r = (await db.uno<{ id: string }>(`insert into ricerche (utente_id, titolo, spec, intervallo) values ($1, 'Terrorscape', $2, 5) returning id`, [u, JSON.stringify(vecchia)]))!.id;
      const p = (await db.uno<{ id: string }>(`insert into piani (fonte, chiave, indirizzo) values ('vinted', 'k1', 'https://www.vinted.it/catalog?search_text=terrorscape') returning id`))!.id;
      await db.q('insert into ricerche_piani (ricerca_id, piano_id, avviata_il) values ($1, $2, now())', [r, p]);
      const a = (await db.uno<{ id: string }>(`insert into annunci (fonte, id_esterno, url, titolo, prezzo, valuta, visto_il, ricontrollato_il) values ('vinted', '42', 'https://www.vinted.it/items/42-x', 'Terrorscape ITA completo', 4500, 'EUR', now(), now()) returning id`))!.id;
      await db.q(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, etichette, salvato_il) values ($1, $2, $3, 'avviso', 'precisa', 100, '[]', '{}', now())`, [u, r, a]);
      const c = (await db.uno<{ id: string }>(`insert into canali (utente_id, tipo, indirizzo) values ($1, 'telegram', '555') returning id`, [u]))!.id;
      await db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo) values ($1, $2, $3, array[$4]::uuid[], 'nuovo')`, [u, c, a, r]);

      assert.deepEqual(await migra(db), readdirSync(MIGRAZIONI).sort().slice(2));
      const dopo = (await db.uno<{ spec: Record<string, unknown>; intervallo: number; notifiche: boolean; gruppo_id: null }>('select spec, intervallo, notifiche, gruppo_id from ricerche'))!;
      assert.deepEqual(dopo.spec, { ...vecchia, schema: 2, alternative: [], esatta: false, tolleranza: true, varianti: true, ambito: 'titolo', mercati: {} });
      assert.deepEqual([dopo.intervallo, dopo.notifiche, dopo.gruppo_id], [5, true, null]);
      assert.deepEqual(aggiornaSpec(dopo.spec), aggiornaSpec(vecchia), 'lettura e migrazione danno la stessa ricerca');
      assert.equal(giudica(aggiornaSpec(dopo.spec), { titolo: 'Terrorscape ITA completo', prezzo: 4500, prezzoTotale: null, condizione: 'Ottime', valuta: 'EUR' }).esito, 'avviso');
      assert.deepEqual(await db.uno('select count(*)::int as riscontri, count(salvato_il)::int as preferiti, bool_and(ignorato_il is null) as nessuno_ignorato, max(cardinality(tag)) as tag from riscontri'), { riscontri: 1, preferiti: 1, nessuno_ignorato: true, tag: 0 });
      assert.deepEqual(await db.uno('select count(*)::int as n from avvisi'), { n: 1 });
      assert.deepEqual((await db.q<{ id: string }>('select id from fonti order by id')).map((x) => x.id), ['ebay', 'subito', 'telegram', 'vinted', 'wallapop']);
      assert.deepEqual(await db.uno('select riepilogo_ora, avvisa_ribassi, notifiche_ferme_fino from utenti'), { riepilogo_ora: null, avvisa_ribassi: true, notifiche_ferme_fino: null });
      await db.q(`insert into letture (fonte, motivo, indirizzo, chiave, annuncio_id) values ('vinted', 'dettaglio', 'x', 'y', $1)`, [a]);
      assert.deepEqual(await migra(db), [], 'la seconda volta non c\'è niente da fare');
    } finally { await db.chiudi(); rmSync(d, { recursive: true, force: true }); }
  });
});

describe('marketplace', () => {
  let m: Mondo;
  before(async () => { m = await mondo(); });
  after(() => m.chiudi());
  beforeEach(() => pulito(m));

  it('eBay: legge con l\'interfaccia ufficiale, ognuno col suo prezzo, e avvisa solo per i nuovi', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    m.vinted.annunci = [{ id: 1, titolo: 'Eldritch Horror completo', prezzo: 38 }, { id: 2, titolo: 'Eldritch Horror ITA', prezzo: 45 }];
    m.ebay.oggetti = [{ id: 'v1|111|0', titolo: 'Eldritch Horror gioco da tavolo', prezzo: 55 }, { id: 'v1|112|0', titolo: 'Eldritch Horror espansione', prezzo: 20 }];
    const s = spec({ nome: 'Eldritch Horror', prezzoA: 4000, fonti: ['vinted', 'ebay'], escluse: ['espansione'], mercati: { ebay: { prezzoA: 6000 } } });
    const r = await salvaRicerca(m.ctx, u, { spec: s });
    assert.equal(await m.leggi(), 1);
    assert.equal(await m.leggiEbay(), 1);
    const ric = m.ebay.ricerche[0]!;
    assert.equal(ric.parametri.get('q'), 'eldritch horror');
    assert.equal(ric.parametri.get('filter'), 'price:[0.00..60.00],priceCurrency:EUR');
    assert.deepEqual([ric.parametri.get('sort'), ric.parametri.get('limit'), ric.intestazioni['x-ebay-c-marketplace-id']], ['newlyListed', '100', 'EBAY_IT']);
    assert.deepEqual((await riscontri(m, r)).map((x) => [x.fonte, x.titolo, x.esito]), [
      ['ebay', 'Eldritch Horror espansione', 'scartato'], ['ebay', 'Eldritch Horror gioco da tavolo', 'avviso'], ['vinted', 'Eldritch Horror completo', 'avviso'],
    ], '55 € va bene su eBay (massimo 60); su Vinted il massimo è 40 e quello da 45 non arriva nemmeno');
    assert.equal(m.vinted.letture[0]!.parametri.get('price_to'), '40');
    assert.equal(await avvisi(m), 0, 'il primo giro fa da punto di partenza');
    m.ebay.oggetti.unshift({ id: 'v1|113|0', titolo: 'Eldritch Horror nuovo sigillato', prezzo: 59, spedizione: 5 });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggiEbay();
    assert.equal(await avvisi(m), 1);
    await consegna(m.ctx);
    const foto = m.telegram.ultimo('sendPhoto');
    assert.match(String(foto.caption), /Eldritch Horror nuovo sigillato/);
    assert.match(String(foto.caption), /🟢 Corrisponde in pieno/);
    assert.match(String(foto.caption), /con la spedizione/);
    assert.deepEqual(m.telegram.pulsanti(foto)[0]!.text, 'Apri su eBay');
    // Il venditore non si conserva: la licenza di eBay lo vieta.
    assert.doesNotMatch(JSON.stringify(await m.db.q('select * from annunci where fonte = \'ebay\'')), /venditore_finto/);
  });

  it('eBay: un errore di eBay non ferma Vinted; chiavi rifiutate e limite del giorno fermano solo eBay', async () => {
    const u = await m.utente();
    const capo = await m.utente('Capo', { ruolo: 'gestore' });
    await m.canale(capo, 'telegram', '777');
    m.vinted.annunci = [{ id: 1, titolo: 'HeroQuest base', prezzo: 50 }];
    m.ebay.oggetti = [{ id: 'v1|1|0', titolo: 'HeroQuest base', prezzo: 50 }];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'HeroQuest', fonti: ['vinted', 'ebay'] }) });
    m.ebay.comportamento = '401';
    await m.leggiEbay();
    const e = (await m.db.uno<{ stato: string; dati: Record<string, unknown> }>(`select stato, dati from fonti where id = 'ebay'`))!;
    assert.equal(e.stato, 'manuale');
    assert.match(String(e.dati.autenticazione), /accesso di Scoutly|chiavi/);
    assert.equal(await m.leggi(), 1, 'Vinted continua');
    assert.equal((await m.db.uno<{ stato: string }>(`select stato from fonti where id = 'vinted'`))!.stato, 'attiva');
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from stop_fonti where fonte = 'ebay'`))!.n, 0, 'non conta come blocco del sito');
    assert.match(String(m.telegram.chiamate.at(-1)?.corpo.text ?? ''), /eBay è fermo/);

    await m.db.q(`update fonti set stato = 'attiva', motivo = null, dati = '{}' where id = 'ebay'`);
    m.ebay.comportamento = '429';
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggiEbay();
    const f = (await m.db.uno<{ stato: string; fino_a: Date }>(`select stato, fino_a from fonti where id = 'ebay'`))!;
    assert.equal(f.stato, 'pausa');
    assert.ok(f.fino_a > m.orologio.ora(), 'riprende il giorno dopo');
  });

  it('eBay: asta o «Compralo subito» si rispettano anche se il filtro di eBay non basta', async () => {
    const u = await m.utente();
    m.ebay.oggetti = [{ id: 'v1|1|0', titolo: 'Root gioco', prezzo: 30, asta: true, offerta: 12 }, { id: 'v1|2|0', titolo: 'Root gioco ITA', prezzo: 35 }];
    // Il finto filtra per tipo di vendita: qui lo si spegne, come succede su eBay fuori dalle categorie foglia.
    m.ebay.cerca = function cerca(this: typeof m.ebay) { return this.oggetti; };
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root', fonti: ['ebay'], mercati: { ebay: { vendita: 'subito' } } }) });
    await m.leggiEbay();
    assert.equal(m.ebay.ricerche[0]!.parametri.get('filter'), 'buyingOptions:{FIXED_PRICE}');
    const righe = await riscontri(m, r);
    assert.deepEqual(righe.map((x) => [x.titolo, x.esito]), [['Root gioco', 'scartato'], ['Root gioco ITA', 'avviso']]);
    assert.match(righe[0]!.motivi[0]!.testo, /È un'asta/);
    // @ts-expect-error: si rimette il metodo della classe
    delete m.ebay.cerca;
  });

  it('eBay: dopo 6 ore senza aggiornamento i dati spariscono; i preferiti si ricontrollano prima', async () => {
    const u = await m.utente();
    m.ebay.oggetti = [{ id: 'v1|1|0', titolo: 'Brass Birmingham', prezzo: 70 }, { id: 'v1|2|0', titolo: 'Brass Lancashire', prezzo: 60 }];
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Brass', fonti: ['ebay'] }) });
    await m.leggiEbay();
    const preferito = (await m.db.uno<{ id: string }>(`select r.id from riscontri r join annunci a on a.id = r.annuncio_id where a.titolo = 'Brass Birmingham'`))!.id;
    await salva(m.ctx, u, preferito, true);
    // La ricerca in pausa non rilegge: restano solo i ricontrolli dei preferiti.
    await azioneMultipla(m.ctx, u, [r], 'pausa');
    m.orologio.avanti(5 * 60 + 30);
    m.ebay.oggetti[0]!.prezzo = 65;
    assert.equal(await m.leggiEbay(), 1, 'una pagina: il preferito');
    assert.equal(m.ebay.pagineOggetti.length, 1);
    m.orologio.avanti(60);
    assert.equal(await pulisciEbay(m.ctx), 1);
    const a = await m.db.q<{ titolo: string; svuotato: boolean; prezzo: number | null; url: string }>(`select titolo, svuotato, prezzo, url from annunci order by url`);
    assert.deepEqual(a.map((x) => [x.svuotato, x.titolo, x.prezzo]), [[false, 'Brass Birmingham', 6500], [true, '', null]]);
    assert.ok(a.every((x) => x.url.startsWith('https://www.ebay.it/itm/')), 'il link resta');
  });

  it('eBay: l\'indirizzo per la cancellazione degli account risponde come chiede eBay', async () => {
    const app = creaApp(m.ctx) as unknown as Hono;
    const r = await app.request('https://scoutly.prova/api/ebay/notifiche?challenge_code=abc123');
    const atteso = createHash('sha256').update('abc123').update('verifica_finta_scoutly_0123456789_abcdefghij').update('https://scoutly.prova/api/ebay/notifiche').digest('hex');
    assert.deepEqual([r.status, await r.json()], [200, { challengeResponse: atteso }]);
    assert.match(r.headers.get('content-type')!, /application\/json/);
    const p = await app.request('https://scoutly.prova/api/ebay/notifiche', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ metadata: { topic: 'MARKETPLACE_ACCOUNT_DELETION' }, notification: { data: { username: 'x', userId: 'y' } } }) });
    assert.equal(p.status, 204);
  });

  it('Vinted: nel titolo e nella descrizione legge la pagina dell\'annuncio solo quando serve, e poi decide', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    m.vinted.annunci = [{ id: 10, titolo: 'Gioco horror cooperativo', prezzo: 30, simile: true, descrizione: 'Vendo Eldritch Horror completo, in italiano' }, { id: 11, titolo: 'Eldritch Horror', prezzo: 35 }];
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Eldritch Horror', ambito: 'entrambi' }) });
    assert.equal(await passo(m.ctx), true);
    assert.deepEqual((await riscontri(m, r)).map((x) => x.titolo), ['Eldritch Horror'], 'quello col nome nel titolo subito, l\'altro aspetta la descrizione');
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from attese_descrizione'))!.n, 1);
    await m.leggi();
    assert.equal(m.vinted.pagineAnnunci.length, 1, 'subito dopo il giro, la pagina dell\'annuncio');
    assert.equal(m.vinted.pagineAnnunci[0]!.percorso, '/items/10-gioco-horror-cooperativo');
    const righe = await riscontri(m, r);
    assert.deepEqual(righe.map((x) => [x.titolo, x.corrispondenza, x.iniziale]), [['Eldritch Horror', 'precisa', true], ['Gioco horror cooperativo', 'parziale', true]]);
    assert.match(righe[1]!.motivi.map((x) => x.testo).join(' '), /nella descrizione, non nel titolo/);
    assert.deepEqual(await m.db.uno(`select pagine, dettagli from uso_fonti where fonte = 'vinted'`), { pagine: 2, dettagli: 1 });
    // Un annuncio nuovo così, dopo il primo giro, fa partire l'avviso.
    m.vinted.annunci.unshift({ id: 12, titolo: 'Scatola gioco Lovecraft', prezzo: 25, simile: true, descrizione: 'Eldritch Horror, mai giocato' });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggi();
    assert.equal(await avvisi(m), 1);
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from attese_descrizione'))!.n, 0);
  });

  it('Vinted: le pagine degli annunci hanno un tetto per giro e si fermano se robots.txt le chiude, le ricerche no', async () => {
    const u = await m.utente();
    m.vinted.annunci = Array.from({ length: 7 }, (_, i) => ({ id: 20 + i, titolo: `Gioco usato ${i}`, prezzo: 10, simile: true, descrizione: 'Root della Leder' }));
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root', ambito: 'entrambi' }) });
    await m.leggi();
    assert.equal(m.vinted.pagineAnnunci.length, 4, 'al massimo 4 dopo un giro');
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from attese_descrizione'))!.n, 3);
    m.vinted.robots = 'User-agent: *\nDisallow: /items\n';
    await m.db.q(`update fonti set dati = '{}' where id = 'vinted'`);
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggi();
    assert.equal(m.vinted.pagineAnnunci.length, 4, 'nessuna pagina di annuncio in più');
    const f = (await m.db.uno<{ stato: string; dati: Record<string, unknown> }>(`select stato, dati from fonti where id = 'vinted'`))!;
    assert.equal(f.stato, 'attiva');
    assert.match(String(f.dati.dettagli_motivo), /robots\.txt/);
    assert.ok(m.vinted.letture.length >= 2, 'le ricerche continuano');
  });

  it('Vinted: un preferito venduto si vede come non più disponibile', async () => {
    const u = await m.utente();
    m.vinted.annunci = [{ id: 30, titolo: 'Spirit Island', prezzo: 40 }];
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Spirit Island' }) });
    await m.leggi();
    await salva(m.ctx, u, (await m.db.uno<{ id: string }>('select id from riscontri'))!.id, true);
    await azioneMultipla(m.ctx, u, [r], 'pausa');
    m.vinted.annunci[0]!.venduto = true;
    m.orologio.avanti(25 * 60);
    await m.leggi();
    assert.deepEqual(await m.db.uno('select disponibilita from annunci'), { disponibilita: 'chiuso' });
    assert.equal(m.vinted.pagineAnnunci.length, 1);
  });
});

describe('notifiche', () => {
  let m: Mondo;
  before(async () => { m = await mondo(); });
  after(() => m.chiudi());
  beforeEach(() => pulito(m));

  it('avvisi spenti per ricerca, per marketplace o in pausa: gli annunci restano, gli avvisi no', async () => {
    const u = await m.utente('Andrea', { orari: Array.from({ length: 24 }, (_, i) => i) });
    await m.canale(u, 'telegram', '555');
    m.vinted.annunci = [{ id: 1, titolo: 'Cascadia', prezzo: 20 }];
    m.ebay.oggetti = [{ id: 'v1|1|0', titolo: 'Cascadia', prezzo: 25 }];
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Cascadia', fonti: ['vinted', 'ebay'], mercati: { ebay: { notifiche: false } } }) });
    await m.leggi(); await m.leggiEbay();
    m.vinted.annunci.unshift({ id: 2, titolo: 'Cascadia ITA', prezzo: 22 });
    m.ebay.oggetti.unshift({ id: 'v1|2|0', titolo: 'Cascadia nuovo', prezzo: 30 });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggi(); await m.leggiEbay();
    assert.equal(await avvisi(m), 1, 'solo Vinted');
    await m.db.q(`update avvisi set stato = 'annullato'`);

    await aggiornaRicerca(m.ctx, u, r, { notifiche: false });
    m.vinted.annunci.unshift({ id: 3, titolo: 'Cascadia Kickstarter', prezzo: 24 });
    m.orologio.vai('2026-12-15T08:00:30Z');
    await m.leggi();
    assert.equal(await avvisi(m), 0);
    assert.equal((await riscontri(m, r)).filter((x) => x.titolo === 'Cascadia Kickstarter').length, 1, 'trovato lo stesso');

    await aggiornaRicerca(m.ctx, u, r, { notifiche: true });
    await m.db.q('update utenti set notifiche_ferme_fino = $1', [new Date(m.orologio.ora().getTime() + 3 * 3600_000)]);
    m.vinted.annunci.unshift({ id: 4, titolo: 'Cascadia Landmarks', prezzo: 15 });
    m.orologio.vai('2026-12-15T09:00:30Z');
    await m.leggi();
    assert.equal(await avvisi(m), 0, 'in pausa');
    const storico = await m.db.q<{ cosa: string[] }>('select cosa from ricerche_modifiche where ricerca_id = $1 order by id', [r]);
    assert.deepEqual(storico.map((x) => x.cosa), [['Creata'], ['Avvisi: spenti'], ['Avvisi: accesi']]);
  });

  it('un preferito che scende di prezzo avvisa ogni volta che scende', async () => {
    const u = await m.utente('Andrea', { orari: Array.from({ length: 24 }, (_, i) => i) });
    await m.canale(u, 'telegram', '555');
    m.vinted.annunci = [{ id: 1, titolo: 'Ark Nova', prezzo: 60 }];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Ark Nova' }) });
    await m.leggi();
    await salva(m.ctx, u, (await m.db.uno<{ id: string }>('select id from riscontri'))!.id, true);
    for (const [i, prezzo] of [55, 49].entries()) {
      m.vinted.annunci[0]!.prezzo = prezzo;
      m.orologio.vai(`2026-12-15T0${7 + i}:00:30Z`);
      await m.leggi();
      assert.equal(await consegna(m.ctx), 1, `ribasso a ${prezzo}`);
      assert.match(String(m.telegram.ultimo('sendPhoto').caption), new RegExp(`${prezzo}`));
    }
    assert.deepEqual((await m.db.q<{ prezzo: number }>('select prezzo from prezzi_annunci order by quando')).map((x) => x.prezzo), [6000, 5500, 4900]);
    await m.db.q('update utenti set avvisa_ribassi = false');
    m.vinted.annunci[0]!.prezzo = 45;
    m.orologio.vai('2026-12-15T10:00:30Z');
    await m.leggi();
    assert.equal(await consegna(m.ctx), 0, 'ribassi dei preferiti spenti');
  });

  it('il riepilogo del giorno parte all\'ora scelta, una volta, con i link da guardare a mano', async () => {
    const u = await m.utente('Andrea', { riepilogo_ora: 21 });
    await m.canale(u, 'telegram', '555');
    m.vinted.annunci = [{ id: 1, titolo: 'Dune Imperium', prezzo: 30 }];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Dune Imperium', fonti: ['vinted', 'wallapop'], prezzoA: 4550 }) });
    await m.leggi();
    m.vinted.annunci.unshift({ id: 2, titolo: 'Dune Imperium Uprising', prezzo: 40 });
    m.orologio.vai('2026-12-15T12:00:30Z');
    await m.leggi();
    m.orologio.vai('2026-12-15T19:10:00Z'); // le 20:10 a Roma
    assert.equal(await mandaRiepiloghi(m.ctx), 0, 'non è ancora l\'ora');
    m.orologio.vai('2026-12-15T20:05:00Z'); // le 21:05
    assert.equal(await mandaRiepiloghi(m.ctx), 1);
    assert.equal(await mandaRiepiloghi(m.ctx), 0, 'una volta al giorno');
    const testo = String(m.telegram.ultimo('sendMessage').text);
    assert.match(testo, /1 annuncio nuovo nelle ultime 24 ore/);
    assert.match(testo, /Dune Imperium Uprising/);
    assert.match(testo, /href="https:\/\/it\.wallapop\.com\/search\?keywords=Dune\+Imperium&amp;max_sale_price=46&amp;order_by=newest"/);
  });
});

describe('gestione di ricerche e annunci', () => {
  let m: Mondo;
  before(async () => { m = await mondo(); });
  after(() => m.chiudi());
  beforeEach(() => pulito(m));

  it('duplicare, gruppi, azioni su più ricerche e storico delle modifiche', async () => {
    const u = await m.utente();
    const a = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terraforming Mars', prezzoA: 3000 }) });
    const copia = await duplicaRicerca(m.ctx, u, a);
    const c = (await m.db.uno<{ titolo: string; stato: string; spec: unknown }>('select titolo, stato, spec from ricerche where id = $1', [copia]))!;
    assert.deepEqual([c.titolo, c.stato, aggiornaSpec(c.spec).prezzoA], ['Terraforming Mars (copia)', 'pausa', 3000]);
    const g = await creaGruppo(m.ctx, u, 'Giochi da tavolo');
    await assert.rejects(creaGruppo(m.ctx, u, ' giochi  da tavolo '.trim().replace(/\s+/g, ' ').replace('giochi', 'Giochi')), /Hai già un gruppo/);
    assert.equal(await azioneMultipla(m.ctx, u, [a, copia], 'gruppo', g), 2);
    assert.equal(await azioneMultipla(m.ctx, u, [a, copia], 'pausa'), 2);
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terraforming Mars', prezzoA: 3500, fonti: ['vinted', 'ebay'], mercati: { ebay: { prezzoA: 5000 } } }), titolo: 'TM' }, a);
    await eliminaGruppo(m.ctx, u, g);
    const storico = (await m.db.q<{ cosa: string[] }>('select cosa from ricerche_modifiche where ricerca_id = $1 order by id', [a])).map((x) => x.cosa);
    assert.deepEqual(storico, [
      ['Creata'], ['Gruppo: Giochi da tavolo'], ['Messa in pausa'],
      ['Nome: «Terraforming Mars» → «TM»', `Prezzo massimo: ${euro(3000)} → ${euro(3500)}`, 'eBay: aggiunto', `Prezzo massimo su eBay: ${euro(5000)}`],
      ['Gruppo «Giochi da tavolo» eliminato'],
    ]);
    assert.deepEqual((await m.db.q<{ cosa: string[] }>('select cosa from ricerche_modifiche where ricerca_id = $1 order by id limit 1', [copia]))[0]!.cosa, ['Creata come copia di «Terraforming Mars»']);
    const altro = await m.utente('Altro');
    await assert.rejects(azioneMultipla(m.ctx, altro, [a], 'elimina'), /Nessuna delle ricerche/);
    assert.equal(await azioneMultipla(m.ctx, u, [a, copia], 'elimina'), 2);
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from ricerche_vive'))!.n, 0);
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from ricerche where cestinata_il is not null'))!.n, 2, 'nel cestino, si possono riprendere');
  });

  it('ignorare, acquistato, etichette, ricerca globale ed esportazione senza eBay', async () => {
    const u = await m.utente('Andrea', { fuso: 'Europe/Rome' });
    m.vinted.annunci = [{ id: 1, titolo: 'Wingspan base', prezzo: 35 }, { id: 2, titolo: 'Wingspan Europa', prezzo: 20 }, { id: 3, titolo: 'Wingspan nido', prezzo: 50 }];
    m.ebay.oggetti = [{ id: 'v1|1|0', titolo: 'Wingspan Oceania', prezzo: 25 }];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Wingspan', fonti: ['vinted', 'ebay'] }) });
    await m.leggi(); await m.leggiEbay();
    const id = async (titolo: string): Promise<string> => (await m.db.uno<{ id: string }>('select r.id from riscontri r join annunci a on a.id = r.annuncio_id where a.titolo = $1', [titolo]))!.id;
    await ignora(m.ctx, u, await id('Wingspan nido'), true);
    await acquistato(m.ctx, u, await id('Wingspan base'), true);
    assert.deepEqual(await etichetta(m.ctx, u, await id('Wingspan Europa'), ['Da valutare', ' da valutare ', 'x'.repeat(40), 3]), ['Da valutare', 'da valutare', 'x'.repeat(30)]);

    const utente = { id: u, email: '', nome: 'Andrea', ruolo: 'utente' as const, fuso: 'Europe/Rome', orari: [8], intervallo: 60, silenzio_da: null, silenzio_a: null, fonti_spente: [], indirizzo_subito: 'x', notifiche_ferme_fino: null, riepilogo_ora: null, avvisa_ribassi: true, lingua: null, tema: 'sistema' as const, aspetto: {}, avvio: {}, creato_il: m.orologio.ora(), sospeso_il: null, sospeso_motivo: null, cestinato_il: null, totp_attivo_il: null, avvisi_giro: 5, avvisi_ora: 30, cadenza: 'subito' as const, solo_occasioni: false, piano: 'free', piano_fino: null, sessione: null, verificata_il: null };
    const titoli = async (f: Parameters<typeof trovati>[2]): Promise<string[]> => (await trovati(m.ctx, utente, f)).voci.map((x) => x.titolo);
    assert.deepEqual(await titoli({ vista: 'tutti', ordine: 'prezzo', offset: 0 }), ['Wingspan Europa', 'Wingspan Oceania', 'Wingspan base'], 'l\'ignorato non c\'è');
    assert.deepEqual(await titoli({ vista: 'ignorati' }), ['Wingspan nido']);
    assert.deepEqual(await titoli({ vista: 'acquistati' }), ['Wingspan base']);
    assert.deepEqual(await titoli({ vista: 'tutti', testo: 'oceania' }), ['Wingspan Oceania']);
    assert.deepEqual(await titoli({ vista: 'tutti', prezzoDa: 2100, prezzoA: 3000, offset: 0, ordine: 'prezzo' }), ['Wingspan Oceania']);
    assert.deepEqual(await titoli({ vista: 'tutti', tag: 'Da valutare' }), ['Wingspan Europa']);
    assert.deepEqual(await titoli({ vista: 'tutti', fonte: 'ebay' }), ['Wingspan Oceania']);
    assert.deepEqual(await titoli({ vista: 'tutti', stato: 'acquistato' }), ['Wingspan base']);
    assert.deepEqual(await titoli({ vista: 'tutti', senzaEbay: true, ordine: '-prezzo', offset: 0 }), ['Wingspan base', 'Wingspan Europa']);
  });
});

describe('HTTP della 0.3.0', () => {
  const BASE = 'http://localhost:3999';
  let m: Mondo;
  let app: Hono;
  let u: string;
  const chiama = async (metodo: string, percorso: string, corpo?: unknown): Promise<{ stato: number; j: Record<string, unknown>; r: Response }> => {
    const r = await app.request(`${BASE}${percorso}`, { method: metodo, headers: { host: 'localhost:3999', ...(metodo === 'GET' ? {} : { origin: BASE, 'content-type': 'application/json' }) }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });
    return { stato: r.status, j: (await r.clone().json().catch(() => ({}))) as Record<string, unknown>, r };
  };
  before(async () => { m = await mondo({ modo: 'casa' }); app = creaApp(m.ctx) as unknown as Hono; });
  after(() => m.chiudi());
  beforeEach(async () => { await pulito(m); u = await m.utente('Andrea', { fuso: 'Europe/Rome' }); });

  it('esportazione CSV ed Excel: stessi filtri dell\'elenco, niente eBay', async () => {
    m.vinted.annunci = [{ id: 1, titolo: 'Azul =1+1', prezzo: 25 }, { id: 2, titolo: 'Azul; estate', prezzo: 30 }];
    m.ebay.oggetti = [{ id: 'v1|1|0', titolo: 'Azul eBay', prezzo: 20 }];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Azul', fonti: ['vinted', 'ebay'] }) });
    await m.leggi(); await m.leggiEbay();
    const c = await chiama('GET', '/api/trovati/esporta?formato=csv&vista=tutti&ordine=prezzo');
    assert.equal(c.stato, 200);
    assert.match(c.r.headers.get('content-disposition')!, /scoutly-annunci-2026-12-15\.csv/);
    const byte = Buffer.from(await c.r.arrayBuffer());
    assert.deepEqual([...byte.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'il BOM per Excel');
    const testo = byte.subarray(3).toString('utf8');
    assert.ok(testo.startsWith('Titolo;Prezzo;'));
    assert.doesNotMatch(testo, /eBay/);
    assert.match(testo, /'=1\+1|"Azul =1\+1"|Azul =1\+1/);
    assert.match(testo, /"Azul; estate";30,00;EUR;Vinted/);
    const x = await chiama('GET', '/api/trovati/esporta?formato=xlsx&vista=tutti');
    assert.equal(x.r.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const b = Buffer.from(await x.r.arrayBuffer());
    assert.equal(b.readUInt32LE(0), 0x04034b50, 'è uno zip');
    assert.ok(b.includes(Buffer.from('xl/worksheets/sheet1.xml')));
  });

  it('gruppi, rinomina, duplica, azioni multiple, storico e marketplace dalle API', async () => {
    const r = (await chiama('POST', '/api/ricerche', { spec: spec({ nome: 'Everdell' }) })).j.id as string;
    const g = (await chiama('POST', '/api/gruppi', { nome: 'Da regalare' })).j.id as string;
    assert.equal((await chiama('POST', '/api/gruppi', { nome: 'Da regalare' })).stato, 400);
    assert.equal((await chiama('PATCH', `/api/ricerche/${r}`, { titolo: 'Everdell base', gruppo: g })).stato, 200);
    const copia = (await chiama('POST', `/api/ricerche/${r}/duplica`)).j.id as string;
    assert.deepEqual((await chiama('POST', '/api/ricerche/azioni', { ids: [r, copia], azione: 'pausa' })).j, { fatte: 2 });
    assert.equal((await chiama('POST', '/api/ricerche/azioni', { ids: [r], azione: 'distruggi' })).stato, 400);
    const lista = (await chiama('GET', '/api/ricerche')).j.voci as { titolo: string; stato: string; gruppo: { nome: string } | null }[];
    assert.deepEqual(lista.map((x) => [x.titolo, x.stato, x.gruppo?.nome]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))), [['Everdell base', 'pausa', 'Da regalare'], ['Everdell base (copia)', 'pausa', 'Da regalare']]);
    const storico = (await chiama('GET', `/api/ricerche/${r}/modifiche`)).j.voci as { cosa: string[] }[];
    assert.deepEqual(storico.map((x) => x.cosa[0]), ['Messa in pausa', 'Nome: «Everdell» → «Everdell base»', 'Creata']);
    assert.deepEqual((await chiama('GET', '/api/gruppi')).j.voci, [{ id: g, nome: 'Da regalare', ricerche: 2 }]);
    const mercati = (await chiama('GET', '/api/marketplace')).j as { voci: { id: string; statoMercato: string; accesso: string }[]; ritmi: Record<string, unknown> };
    // 0.6.0: Telegram si aggiunge come quarto marketplace; finché la persona non collega il suo account è «da configurare».
    assert.deepEqual(mercati.voci.map((x) => [x.id, x.statoMercato, x.accesso]), [['vinted', 'attivo', 'pagina'], ['ebay', 'attivo', 'api'], ['subito', 'attivo', 'pagina'], ['telegram', 'non_configurato', 'account'], ['wallapop', 'solo_link', 'link']]);
    assert.deepEqual(Object.keys(mercati.ritmi), ['vinted', 'ebay', 'subito']);
  });

  it('pausa degli avvisi, riepilogo e ribassi dalle impostazioni', async () => {
    const fine = new Date(m.orologio.ora().getTime() + 2 * 3600_000).toISOString();
    assert.equal((await chiama('PUT', '/api/io', { notificheFermeFino: fine, riepilogoOra: 21, avvisaRibassi: false, giro: 5, ora: 30, cadenza: 'subito', soloOccasioni: false, daLeggere: 0 })).stato, 200);
    assert.deepEqual((await chiama('GET', '/api/io')).j.notifiche, { fermeFino: fine, riepilogoOra: 21, avvisaRibassi: false, giro: 5, ora: 30, cadenza: 'subito', soloOccasioni: false, daLeggere: 0 });
    assert.equal((await chiama('PUT', '/api/io', { notificheFermeFino: '2030-01-01T00:00:00Z' })).stato, 400, 'al massimo 30 giorni');
    assert.equal((await chiama('PUT', '/api/io', { notificheFermeFino: null, riepilogoOra: null })).stato, 200);
    assert.deepEqual((await chiama('GET', '/api/io')).j.notifiche, { fermeFino: null, riepilogoOra: null, avvisaRibassi: false, giro: 5, ora: 30, cadenza: 'subito', soloOccasioni: false, daLeggere: 0 });
  });
});

describe('eBay senza chiavi: le pagine del sito, come Vinted', () => {
  let m: Mondo;
  before(async () => { m = await mondo({ env: { EBAY_CLIENT_ID: '', EBAY_CLIENT_SECRET: '' } }); });
  after(() => m.chiudi());
  beforeEach(async () => { await pulito(m); m.ebay.sito = 'normale'; });

  it('legge la pagina dei risultati con il suo nome, i filtri nell\'indirizzo, senza interfaccia ufficiale né robots.txt', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    m.ebay.oggetti = [
      { id: 'v1|501|0', titolo: 'Eldritch Horror gioco da tavolo', prezzo: 55, spedizione: 7.5 },
      { id: 'v1|502|0', titolo: 'Eldritch Horror in asta', prezzo: 1, asta: true, offerta: 20 },
      { id: 'v1|503|0', titolo: 'Eldritch Horror da collezione', prezzo: 70 },
      { id: 'v1|504|0', titolo: 'Eldritch Horror spedito dall\'estero', prezzo: 30, estero: 'Stati Uniti' },
    ];
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Eldritch Horror', fonti: ['ebay'], mercati: { ebay: { prezzoA: 6000, vendita: 'subito', paese: 'IT' } } }) });
    await m.leggiEbay();
    assert.equal(m.ebay.pagineSito.length, 1);
    const p = m.ebay.pagineSito[0]!;
    assert.deepEqual(Object.fromEntries(p.parametri), { _nkw: 'eldritch horror', _udhi: '60', LH_BIN: '1', LH_PrefLoc: '1', _sop: '10' });
    assert.match(String(p.intestazioni['user-agent']), /^Scoutly\/\d+\.\d+\.\d+ /, 'si presenta con il suo nome');
    assert.equal(p.intestazioni.cookie, undefined);
    assert.equal(m.ebay.richieste.filter((x) => x.percorso.startsWith('/buy/') || x.percorso.startsWith('/identity/')).length, 0, 'niente interfaccia ufficiale');
    assert.equal(m.ebay.richieste.filter((x) => x.percorso === '/robots.txt').length, 0, 'per eBay il robots.txt non si legge: scelta del 18/12');
    assert.deepEqual((await riscontri(m, r)).map((x) => [x.fonte, x.titolo, x.esito, x.iniziale]), [['ebay', 'Eldritch Horror gioco da tavolo', 'avviso', true]]);
    assert.deepEqual(await m.db.uno(`select id_esterno, url, prezzo, prezzo_totale, foto, vendita, svuotato from annunci`), {
      id_esterno: 'v1|501|0', url: 'https://www.ebay.it/itm/501', prezzo: 5500, prezzo_totale: 6250, foto: 'https://i.ebayimg.com/images/g/finta501/s-l500.jpg', vendita: 'subito', svuotato: false,
    });
    m.ebay.oggetti.unshift({ id: 'v1|505|0', titolo: 'Eldritch Horror completo ITA', prezzo: 40 });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggiEbay();
    assert.equal(await avvisi(m), 1);
    await consegna(m.ctx);
    assert.match(String(m.telegram.ultimo('sendPhoto').caption), /Eldritch Horror completo ITA/);
    // Senza chiavi la licenza dell'interfaccia ufficiale non c'è: niente pulizia dopo 6 ore.
    m.orologio.avanti(8 * 60);
    assert.equal(await pulisciEbay(m.ctx), 0);
    const utente = (await m.db.uno<Utente>('select * from utenti where id = $1', [u]))!;
    assert.deepEqual((await marketplace(m.ctx, utente)).filter((v) => v.id === 'ebay').map((v) => [v.accesso, v.statoMercato, v.nota]), [['pagina', 'attivo', 'Cerca da solo, negli orari scelti']]);
  });

  it('403 o una verifica fermano solo eBay per mezza giornata; Vinted continua', async () => {
    const u = await m.utente();
    m.vinted.annunci = [{ id: 1, titolo: 'HeroQuest base', prezzo: 50 }];
    m.ebay.oggetti = [{ id: 'v1|1|0', titolo: 'HeroQuest base', prezzo: 50 }];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'HeroQuest', fonti: ['vinted', 'ebay'] }) });
    m.ebay.sito = '403';
    await m.leggiEbay();
    const e = (await m.db.uno<{ stato: string; motivo: string; fino_a: Date | null }>(`select stato, motivo, fino_a from fonti where id = 'ebay'`))!;
    assert.equal(e.stato, 'ferma');
    assert.match(e.motivo, /eBay ha rifiutato la lettura \(403\)/);
    assert.ok(e.fino_a && e.fino_a.getTime() > m.orologio.t + 11 * 3600_000 && e.fino_a.getTime() < m.orologio.t + 13 * 3600_000, 'circa dodici ore');
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from stop_fonti where fonte = 'ebay'`))!.n, 1);
    assert.equal(await m.leggi(), 1, 'Vinted continua');
    assert.deepEqual((await riscontri(m)).map((x) => x.fonte), ['vinted']);

    await m.db.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null, circuito = 'chiuso', dati = '{}' where id = 'ebay'`);
    m.ebay.sito = 'sfida';
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggiEbay();
    const v = (await m.db.uno<{ stato: string; motivo: string }>(`select stato, motivo from fonti where id = 'ebay'`))!;
    assert.equal(v.stato, 'ferma');
    assert.match(v.motivo, /verifica/);
    assert.equal(m.ebay.richieste.filter((x) => x.percorso === '/splashui/challenge').length, 1, 'la verifica si guarda e basta, non si risolve');
  });

  it('una pagina cambiata è un errore di contratto, non una lista vuota; «0 risultati» invece è una lista vuota', async () => {
    const u = await m.utente();
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Cosa che non esiste', fonti: ['ebay'] }) });
    await m.leggiEbay();
    assert.equal((await m.db.uno<{ stato: string }>(`select stato from fonti where id = 'ebay'`))!.stato, 'attiva', 'la carta finta «Shop on eBay» non conta');
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from annunci'))!.n, 0);
    m.ebay.sito = 'rotto';
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggiEbay();
    assert.match((await m.db.uno<{ motivo: string }>(`select motivo from fonti where id = 'ebay'`))!.motivo, /forma conosciuta/);
  });

  it('nella descrizione: apre la pagina dell\'annuncio e la descrizione; un preferito finito diventa «Venduto o chiuso»', async () => {
    const u = await m.utente();
    m.ebay.oggetti = [
      { id: 'v1|601|0', titolo: 'Gioco horror cooperativo', prezzo: 30, descrizione: 'Vendo Terrorscape completo, in italiano' },
      { id: 'v1|602|0', titolo: 'Terrorscape', prezzo: 35 },
      { id: 'v1|603|0', titolo: 'Terrorscape scatola base', prezzo: 38 },
    ];
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Terrorscape', fonti: ['ebay'], ambito: 'entrambi' }) });
    await m.leggiEbay();
    assert.equal(m.ebay.pagineSito[0]!.parametri.get('LH_TitleDesc'), '1');
    assert.deepEqual(m.ebay.pagineAnnunci.map((x) => x.percorso), ['/itm/601']);
    assert.deepEqual(m.ebay.pagineDescrizioni.map((x) => x.percorso), ['/itmdesc/601']);
    const righe = await riscontri(m, r);
    assert.deepEqual(righe.map((x) => [x.titolo, x.corrispondenza]).sort(), [['Gioco horror cooperativo', 'parziale'], ['Terrorscape scatola base', 'precisa'], ['Terrorscape', 'precisa']]);
    assert.match((await m.db.uno<{ descrizione: string }>(`select descrizione from annunci where id_esterno = 'v1|601|0'`))!.descrizione, /^Vendo Terrorscape completo/, 'solo il testo del venditore, senza menu né script');
    // Annuncio e descrizione contano come un dettaglio solo (due richieste a eBay): il tetto dei dettagli resta 150 al giorno.
    assert.deepEqual(await m.db.uno(`select pagine, dettagli from uso_fonti where fonte = 'ebay'`), { pagine: 2, dettagli: 1 });

    // Preferiti: si ricontrolla solo la pagina dell'annuncio, senza descrizione. Finito = «Venduto o chiuso»; tolto (404) = «Rimosso».
    for (const id of ['v1|602|0', 'v1|603|0']) await salva(m.ctx, u, (await m.db.uno<{ id: string }>(`select r.id from riscontri r join annunci a on a.id = r.annuncio_id where a.id_esterno = $1`, [id]))!.id, true);
    await azioneMultipla(m.ctx, u, [r], 'pausa');
    m.ebay.oggetti[1]!.finito = true;
    m.ebay.oggetti[2]!.cancellato = true;
    m.orologio.avanti(6 * 60);
    await m.leggiEbay();
    assert.deepEqual(await m.db.q(`select id_esterno, disponibilita from annunci where id_esterno <> 'v1|601|0' order by id_esterno`), [
      { id_esterno: 'v1|602|0', disponibilita: 'chiuso' }, { id_esterno: 'v1|603|0', disponibilita: 'rimosso' },
    ]);
    assert.deepEqual(m.ebay.pagineDescrizioni.map((x) => x.percorso), ['/itmdesc/601'], 'per un preferito la descrizione non serve');
  });
});

describe('eBay: dalle pagine alle chiavi', () => {
  it('se eBay rifiuta il server (403), con le chiavi salvate riparte subito con l\'interfaccia ufficiale', async () => {
    const m = await mondo({ modo: 'casa', env: { EBAY_CLIENT_ID: '', EBAY_CLIENT_SECRET: '', EBAY_TOKEN_VERIFICA: '' } });
    try {
      const app = creaApp(m.ctx) as unknown as Hono;
      const chiama = async (metodo: string, percorso: string, corpo?: unknown): Promise<{ stato: number; j: Record<string, unknown> }> => {
        const r = await app.request(`http://localhost:3999${percorso}`, { method: metodo, headers: { host: 'localhost:3999', ...(metodo === 'GET' ? {} : { origin: 'http://localhost:3999', 'content-type': 'application/json' }) }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });
        return { stato: r.status, j: (await r.json().catch(() => ({}))) as Record<string, unknown> };
      };
      const u = await m.utente('Andrea', { ruolo: 'gestore' });
      m.ebay.oggetti = [{ id: 'v1|801|0', titolo: 'Arkham Horror LCG', prezzo: 35 }];
      await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Arkham Horror', fonti: ['ebay'] }) });
      m.ebay.sito = '403';
      await m.leggiEbay();
      assert.equal((await m.db.uno<{ stato: string }>(`select stato from fonti where id = 'ebay'`))!.stato, 'ferma', 'come su Railway il 18/12: «Riprende domani»');
      const r = await chiama('PUT', '/api/gestione/ebay', { id: CHIAVI_FINTE.id, segreto: CHIAVI_FINTE.segreto, verifica: 'verifica_finta_scoutly_0123456789_abcdefghij' });
      assert.deepEqual([r.stato, r.j.ok], [200, true]);
      assert.deepEqual(await m.db.uno(`select stato, motivo, fino_a from fonti where id = 'ebay'`), { stato: 'attiva', motivo: null, fino_a: null }, 'niente attesa fino a domani');
      const pagineSito = m.ebay.pagineSito.length;
      m.orologio.avanti(1);
      await m.leggiEbay();
      assert.equal(m.ebay.ricerche.length, 1, 'adesso l\'interfaccia ufficiale');
      assert.equal(m.ebay.pagineSito.length, pagineSito, 'le pagine del sito non si aprono più');
      assert.deepEqual((await riscontri(m)).map((x) => x.titolo), ['Arkham Horror LCG']);
      const utente = (await m.db.uno<Utente>('select * from utenti where id = $1', [u]))!;
      assert.deepEqual((await marketplace(m.ctx, utente)).filter((v) => v.id === 'ebay').map((v) => [v.accesso, v.statoMercato]), [['api', 'attivo']]);
    } finally { await m.chiudi(); }
  });
});

describe('Subito dalle pagine del sito, come Vinted', () => {
  let m: Mondo;
  before(async () => { m = await mondo(); });
  after(() => m.chiudi());
  beforeEach(async () => { await pulito(m); m.subito.comportamento = 'normale'; m.subito.annunci = []; m.subito.richieste = []; m.subito.robots = ROBOTS_SUBITO; });

  it('legge la pagina dei risultati con il suo nome e il robots.txt; la descrizione arriva con i risultati', async () => {
    const u = await m.utente();
    await m.canale(u, 'telegram', '555');
    m.subito.annunci = [
      { id: 668613347, titolo: 'Eldritch Horror - Strane Rovine', prezzo: 30, citta: 'Fidenza', sigla: 'PR', data: '2026-11-16 16:19:43', condizione: 'Nuovo - mai usato in confezione originale' },
      { id: 664456104, titolo: 'Gioco da tavolo Lovecraft', prezzo: 50, descrizione: 'Eldritch Horror completo, in italiano', citta: 'Milano', sigla: 'MI' },
      { id: 643259096, titolo: 'Eldritch Horror Italiano', prezzo: 145 },
      { id: 600000001, titolo: 'Eldritch Horror in evidenza', prezzo: 20, evidenza: true },
    ];
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Eldritch Horror', prezzoA: 6000, fonti: ['subito'], ambito: 'entrambi' }) });
    await m.leggiSubito();
    assert.deepEqual(m.subito.richieste.map((x) => x.percorso), ['/robots.txt', '/annunci-italia/vendita/usato/'], 'robots.txt prima, poi una pagina');
    const p = m.subito.pagine[0]!;
    assert.deepEqual(Object.fromEntries(p.parametri), { q: 'eldritch horror', order: 'datedesc' }, 'nel titolo e nella descrizione: niente qso');
    assert.match(String(p.intestazioni['user-agent']), /^Scoutly\/\d+\.\d+\.\d+ /);
    assert.equal(p.intestazioni.cookie, undefined);
    assert.equal(m.subito.pagineAnnunci.length, 0, 'la descrizione c\'è già: nessuna pagina di annuncio');
    const righe = await riscontri(m, r);
    assert.deepEqual(righe.map((x) => [x.titolo, x.corrispondenza, x.esito]).sort(), [
      ['Eldritch Horror - Strane Rovine', 'precisa', 'avviso'], ['Eldritch Horror Italiano', 'esclusa', 'scartato'], ['Gioco da tavolo Lovecraft', 'parziale', 'avviso'],
    ], '145 € è oltre il massimo; quello in evidenza non si guarda');
    assert.deepEqual(await m.db.uno(`select id_esterno, url, prezzo, condizione, luogo, foto, pubblicato_il from annunci where id_esterno = '668613347'`), {
      id_esterno: '668613347', url: 'https://www.subito.it/hobby-collezionismo/eldritch-horror-strane-rovine-fidenza-668613347.htm', prezzo: 3000, condizione: 'Nuovo', luogo: 'Fidenza (PR)',
      foto: 'https://images.sbito.it/api/v1/sbt-ads-images-pro/images/f4/finta-668613347?rule=vertical-mini-card-1x-auto', pubblicato_il: new Date('2026-11-16T15:19:43Z'),
    });
    assert.doesNotMatch(JSON.stringify(await m.db.q(`select * from annunci where fonte = 'subito'`)), /126107328/, 'niente sul venditore');
    m.subito.annunci.unshift({ id: 670000001, titolo: 'Eldritch Horror base', prezzo: 40 });
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggiSubito();
    assert.equal(await avvisi(m), 1);
    assert.equal(m.subito.richieste.filter((x) => x.percorso === '/robots.txt').length, 1, 'robots.txt si rilegge una volta al giorno');
  });

  it('solo nel titolo: chiede qso=true; il robots.txt che dice di no ferma Subito, non Vinted', async () => {
    const u = await m.utente();
    m.vinted.annunci = [{ id: 1, titolo: 'Root gioco da tavolo', prezzo: 30 }];
    m.subito.annunci = [{ id: 610000001, titolo: 'Root gioco da tavolo', prezzo: 30 }];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Root', fonti: ['vinted', 'subito'] }) });
    m.subito.robots = 'User-agent: *\nDisallow: /annunci-italia/\n';
    await m.leggiSubito();
    assert.equal(m.subito.pagine.length, 0);
    const f = (await m.db.uno<{ stato: string; motivo: string }>(`select stato, motivo from fonti where id = 'subito'`))!;
    assert.equal(f.stato, 'ferma');
    assert.match(f.motivo, /robots\.txt di Subito/);
    assert.equal(await m.leggi(), 1, 'Vinted continua');
    await m.db.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null, dati = '{}' where id = 'subito'`);
    m.subito.robots = ROBOTS_SUBITO;
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggiSubito();
    assert.deepEqual(Object.fromEntries(m.subito.pagine[0]!.parametri), { q: 'root', qso: 'true', order: 'datedesc' });
    assert.deepEqual((await riscontri(m)).map((x) => x.fonte).sort(), ['subito', 'vinted']);
  });

  it('403 ferma solo Subito fino al giorno dopo; una pagina cambiata è un errore di contratto', async () => {
    const u = await m.utente();
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'HeroQuest', fonti: ['subito'] }) });
    m.subito.comportamento = '403';
    await m.leggiSubito();
    const f = (await m.db.uno<{ stato: string; motivo: string }>(`select stato, motivo from fonti where id = 'subito'`))!;
    assert.equal(f.stato, 'ferma');
    assert.match(f.motivo, /Subito ha rifiutato la lettura \(403\)/);
    await m.db.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null, dati = '{}' where id = 'subito'`);
    m.subito.comportamento = 'rotto';
    m.orologio.vai('2026-12-15T07:00:30Z');
    await m.leggiSubito();
    assert.match((await m.db.uno<{ motivo: string }>(`select motivo from fonti where id = 'subito'`))!.motivo, /forma conosciuta/);
  });

  it('un preferito tolto da Subito (410) diventa «Rimosso»; lo stesso annuncio via email non si sdoppia', async () => {
    const u = await m.utente();
    m.subito.annunci = [{ id: 655555555, titolo: 'Spirit Island', prezzo: 40 }];
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Spirit Island', fonti: ['subito'] }) });
    await m.leggiSubito();
    // Lo stesso annuncio arriva anche da un avviso email inoltrato: stesso numero, un annuncio solo.
    const mio = `scoutly.prova+${(await m.db.uno<{ c: string }>('select indirizzo_subito as c from utenti where id = $1', [u]))!.c}@gmail.com`;
    const html = Buffer.from('<p>Novità per la tua ricerca</p><a href="https://www.subito.it/hobby-collezionismo/spirit-island-roma-655555555.htm">Spirit Island</a> 40 €').toString('base64');
    m.imap.arriva(`Delivered-To: scoutly.prova@gmail.com\nX-Forwarded-To: ${mio}\nFrom: Subito <noreply@subito.it>\nTo: andrea@gmail.com\nSubject: Novita\nMessage-ID: <si@subito.it>\nMIME-Version: 1.0\nContent-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${html}\n`, m.orologio.ora());
    assert.equal(await controllaPosta(m.ctx), 1);
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from annunci where fonte = 'subito'`))!.n, 1);
    await salva(m.ctx, u, (await m.db.uno<{ id: string }>('select id from riscontri'))!.id, true);
    await azioneMultipla(m.ctx, u, [r], 'pausa');
    m.subito.annunci[0]!.cancellato = true;
    m.orologio.avanti(25 * 60);
    await m.leggiSubito();
    assert.deepEqual(await m.db.uno('select disponibilita from annunci'), { disponibilita: 'rimosso' });
    assert.equal(m.subito.pagineAnnunci.length, 1);
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from annunci where fonte = 'subito'`))!.n, 1);
  });
});

describe('Gmail in sola lettura', () => {
  const BASE = 'http://localhost:3999';
  const chiama = async (app: Hono, metodo: string, percorso: string, corpo?: unknown): Promise<{ stato: number; j: Record<string, unknown> }> => {
    const r = await app.request(`${BASE}${percorso}`, { method: metodo, headers: { host: 'localhost:3999', ...(metodo === 'GET' ? {} : { origin: BASE, 'content-type': 'application/json' }) }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });
    return { stato: r.status, j: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  };

  it('se il server non può spedire, la casella si collega per leggere e le email non si ritentano', async () => {
    // Porta 9 chiusa: come Railway gratuito, che blocca SMTP. IMAP invece risponde.
    const m = await mondo({ modo: 'casa', env: { GMAIL_INDIRIZZO: '', GMAIL_PASSWORD: '', SMTP_FINTO: '127.0.0.1:9' } });
    try {
      const app = creaApp(m.ctx) as unknown as Hono;
      const r = await chiama(app, 'PUT', '/api/gestione/gmail', { indirizzo: 'scoutly.prova@gmail.com', password: 'abcdabcdabcdabcd' });
      assert.deepEqual([r.stato, r.j.soloLettura], [200, true]);
      assert.equal(((await chiama(app, 'GET', '/api/gestione/stato')).j.gmail as { soloLettura: boolean }).soloLettura, true);
      assert.equal(((await chiama(app, 'GET', '/api/io')).j.servizi as { email: boolean }).email, false);
      const u = await m.utente();
      await m.canale(u, 'email', 'andrea@prova.it');
      m.vinted.annunci = [{ id: 1, titolo: 'Cascadia', prezzo: 20 }];
      await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Cascadia' }) });
      await m.leggi();
      m.vinted.annunci.unshift({ id: 2, titolo: 'Cascadia ITA', prezzo: 25 });
      m.orologio.t += 3600_000;
      await m.leggi();
      assert.equal(await avvisi(m), 1);
      await consegna(m.ctx);
      const [a] = await m.db.q<{ stato: string; tentativi: number; errore: string }>('select stato, tentativi, errore from avvisi');
      // Non è un avviso perso: l'annuncio è in Alert, e la pagina dei canali dice già che da qui le email non partono.
      assert.deepEqual([a!.stato, a!.tentativi], ['annullato', 0]);
      assert.match(a!.errore, /invio di email è chiuso/);
      assert.equal((await m.db.uno<{ stato: string }>('select stato from canali'))!.stato, 'attivo', 'la casella di chi riceve non c\'entra');
      assert.equal(m.posta.messaggi.length, 0);
    } finally { await m.chiudi(); }
  });

  it('con le variabili del server si dichiara con GMAIL_SOLO_LETTURA', async () => {
    const m = await mondo({ env: { GMAIL_SOLO_LETTURA: 'si' } });
    try {
      assert.equal((await m.ctx.servizi()).gmailSoloLettura, true);
    } finally { await m.chiudi(); }
    const n = await mondo();
    try {
      assert.equal((await n.ctx.servizi()).gmailSoloLettura, false);
    } finally { await n.chiudi(); }
  });
});
