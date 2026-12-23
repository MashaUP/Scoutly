// Dalla frase alla ricerca, dalla ricerca all'annuncio, dall'annuncio alla watchlist: tutto dalle stesse strade che usa la pagina.

import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { daRisposta, interpretaCon } from '../../src/server/fonti/assistente.ts';
import { scordaBandiere } from '../../src/server/gestione/bandiere.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import type { Spec } from '../../src/condiviso/tipi.ts';
import type { NomeBandiera } from '../../src/condiviso/bandiere.ts';
import { daCapo, mondo, naviga, spec, type Chiama, type Mondo } from '../aiuti.ts';

let m: Mondo;
let u: string;
let io: Chiama;
before(async () => { m = await mondo(); });
after(() => m.chiudi());
beforeEach(async () => { await daCapo(m); m.vinted.comportamento = 'normale'; m.ebay.comportamento = 'normale'; m.ebay.oggetti = []; u = await m.utente('Anna'); io = await naviga(m, u); });

const cerca = async (nome: string, titoli: [string, number][], campi: Partial<Spec> = {}): Promise<string> => {
  m.vinted.annunci = titoli.map(([titolo, prezzo], i) => ({ id: 100 + i, titolo, prezzo }));
  const id = await salvaRicerca(m.ctx, u, { spec: spec({ nome, ...campi }) });
  await m.leggi();
  return id;
};
type Voce = { id: string; titolo: string; stato: string; salvato: boolean; prezzo: number | null; nota: string | null; passo: string | null; archiviato: boolean; seguito: boolean; prezzoSalvato: number | null };
const voci = async (q = ''): Promise<Voce[]> => (await io('GET', `/api/trovati${q}`)).j.voci as Voce[];
const id = async (titolo: string, q = ''): Promise<string> => (await voci(q)).find((v) => v.titolo === titolo)!.id;
const cambia = async (nome: NomeBandiera, si: boolean): Promise<void> => { await m.db.q('insert into bandierine (nome, accesa, cambiata_il) values ($1, $2, $3) on conflict (nome) do update set accesa = excluded.accesa', [nome, si, m.orologio.ora()]); scordaBandiere(m.ctx); };
const PNG = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120, 7)]).toString('base64')}`;

describe('Capire cosa si cerca', () => {
  it('una frase diventa una ricerca, con le coordinate del luogo e senza modello esterno', async () => {
    const r = await io('POST', '/api/interpreta', { testo: 'Cerca una Nintendo Switch OLED sotto i 150 euro, in buone condizioni e preferibilmente vicino a Roma.' });
    const s = r.j.spec as Spec;
    assert.deepEqual([r.stato, r.j.come, s.nome, s.prezzoA, s.condizioni, s.distanza], [200, 'regole', 'Nintendo Switch OLED', 15000, [6, 1, 2, 3], { luogo: 'Roma', lat: 41.89, lon: 12.51, km: 50, senza: true }]);
    assert.equal((await io('POST', '/api/ricerche', { spec: s })).stato, 201, 'quello che si è capito si può salvare così com\'è');
    const f = await io('POST', '/api/interpreta', { testo: 'Nintendo Switch AND (OLED OR versione bianca) vicino a Atlantide' });
    assert.deepEqual([(f.j.spec as Spec).clausole, f.j.luogoSconosciuto], [[['OLED', 'versione bianca']], 'Atlantide']);
    const no = await io('POST', '/api/interpreta', { testo: 'Azul AND (Root' });
    assert.deepEqual([no.stato, no.j.errore], [400, 'Manca una parentesi chiusa.']);
    assert.deepEqual(((await io('GET', '/api/luoghi?q=avez')).j.voci as { nome: string }[]).map((x) => x.nome), ['Avezzano']);
  });

  it('una lista di desideri crea le ricerche in un gruppo; le righe sbagliate si dicono, le altre passano', async () => {
    const l = (await io('POST', '/api/interpreta-lista', { testo: '- Wingspan max 30\n- Azul 20€\nmax 10' })).j.voci as { riga: string; spec: Spec | null; errore: string | null }[];
    assert.deepEqual(l.map((x) => [x.riga, x.spec?.nome ?? null, x.errore !== null]), [['Wingspan max 30', 'Wingspan', false], ['Azul 20€', 'Azul', false], ['max 10', null, true]]);
    const r = await io('POST', '/api/ricerche/lista', { gruppo: 'Desideri', voci: [{ spec: l[0]!.spec }, { spec: { ...l[1]!.spec, nome: '' } }, { spec: l[1]!.spec }] });
    assert.deepEqual([r.stato, (r.j.ids as string[]).length, (r.j.rifiutate as { riga: number }[]).map((x) => x.riga)], [201, 2, [1]]);
    const ric = (await io('GET', '/api/ricerche')).j.voci as { titolo: string; gruppo: { nome: string } | null }[];
    assert.deepEqual(ric.map((x) => [x.titolo, x.gruppo?.nome]).sort(), [['Azul', 'Desideri'], ['Wingspan', 'Desideri']]);
    await io('POST', '/api/ricerche/lista', { gruppo: 'desideri', voci: [{ spec: { ...l[1]!.spec, nome: 'Root' } }] });
    assert.equal(((await io('GET', '/api/gruppi')).j.voci as unknown[]).length, 1, 'lo stesso gruppo si riusa');
  });

  it('una foto trova il nome su eBay; spenta, senza chiavi o a circuito aperto lo dice', async () => {
    m.ebay.oggetti = ['Nintendo Switch OLED weiß', 'Nintendo Switch OLED Konsole OVP', 'Nintendo Switch OLED gebraucht'].map((titolo, i) => ({ id: `v1|${1000 + i}|0`, titolo, prezzo: 200 + i }) as never);
    const r = await io('POST', '/api/ricerca-immagine', { immagine: PNG });
    assert.deepEqual([r.stato, r.j.nome, (r.j.annunci as unknown[]).length], [200, 'nintendo switch oled', 3]);
    assert.equal((await m.db.uno<{ pagine: number }>(`select pagine from uso_fonti where fonte = 'ebay'`))!.pagine, 1, 'conta nel tetto del giorno');
    assert.equal((await io('POST', '/api/ricerca-immagine', { immagine: 'data:image/svg+xml;base64,PHN2Zz4=' })).stato, 400);
    await m.db.q(`update fonti set stato = 'ferma', motivo = 'Ferma per prova', fino_a = $1 where id = 'ebay'`, [new Date(m.orologio.t + 3600_000)]);
    assert.equal((await io('POST', '/api/ricerca-immagine', { immagine: PNG })).stato, 503);
    await cambia('IMAGE_SEARCH_ENABLED', false);
    assert.equal((await io('POST', '/api/ricerca-immagine', { immagine: PNG })).stato, 409);
  });

  it('con un modello esterno: manda solo la frase, controlla la risposta, e se sbaglia usa le regole', async () => {
    const chieste: { corpo: string; chiave?: string }[] = [];
    let rispondi = JSON.stringify({ nome: 'Nintendo Switch OLED', prezzoA: 150, condizioni: ['buone', 'inventata'], fonti: ['ebay', 'amazon'], citta: 'Roma', km: 30, spec: 'ignorami', link: 'https://male.example' });
    let stato = 200;
    const modello: Server = createServer((q, s) => { let c = ''; q.on('data', (x) => { c += x; }); q.on('end', () => { chieste.push({ corpo: c, chiave: q.headers.authorization }); s.writeHead(stato, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content: rispondi } }] })); }); });
    await new Promise<void>((r) => { modello.listen(0, '127.0.0.1', r); });
    const prima = m.ctx.cfg.assistente;
    m.ctx.cfg.assistente = { indirizzo: `http://127.0.0.1:${(modello.address() as AddressInfo).port}/v1`, chiave: 'chiave-di-prova', modello: 'prova' };
    try {
      assert.equal((await interpretaCon(m.ctx, 'una switch')).come, 'regole', 'spento di serie: niente esce');
      assert.equal(chieste.length, 0);
      await cambia('AI_ASSISTANT_ENABLED', true);
      const r = await io('POST', '/api/interpreta', { testo: 'una switch bella sui centocinquanta' });
      const s = r.j.spec as Spec;
      assert.deepEqual([r.j.come, s.nome, s.prezzoA, s.condizioni, s.fonti, s.link, s.distanza?.luogo], ['assistente', 'Nintendo Switch OLED', 15000, [3], ['ebay'], null, 'Roma']);
      assert.doesNotMatch(chieste[0]!.corpo, /Anna|persona\d@|utente/, 'del conto non parte niente');
      rispondi = 'Ecco la tua ricerca!';
      assert.equal(((await io('POST', '/api/interpreta', { testo: 'Azul max 20' })).j as { come: string }).come, 'regole');
      stato = 500;
      assert.equal(((await io('POST', '/api/interpreta', { testo: 'Azul max 20' })).j as { come: string }).come, 'regole');
      assert.ok((await m.db.uno<{ n: number }>(`select count(*)::int as n from errori where dove = 'assistente'`))!.n > 0);
    } finally { m.ctx.cfg.assistente = prima; await new Promise((r) => { modello.close(r); }); }
    assert.equal(daRisposta('{"nome":""}').ok, false);
  });

  it('l\'anteprima dice cosa ha guardato e quanto ci ha messo, e non lascia avvisi', async () => {
    m.vinted.annunci = [{ id: 1, titolo: 'Azul', prezzo: 20 }, { id: 2, titolo: 'Altro', prezzo: 20 }];
    await m.canale(u, 'telegram', '555');
    const { letture } = (await io('POST', '/api/anteprima', { spec: spec({ nome: 'Azul' }) })).j as { letture: string[] };
    await m.leggi();
    const r = (await io('GET', `/api/anteprima?ids=${letture.join(',')}`)).j as { stato: string; letture: { fonte: string; bene: boolean; annunci: number; ms: number }[]; annunci: object[] };
    assert.deepEqual([r.stato, r.letture.map((x) => [x.fonte, x.bene, x.annunci, typeof x.ms])], ['pronta', [['vinted', true, 1, 'number']]]);
    assert.ok(r.annunci.every((a) => 'coord' in a));
    assert.deepEqual(await m.db.uno('select (select count(*)::int from avvisi) as avvisi, (select count(*)::int from riscontri) as riscontri, (select count(*)::int from ricerche) as ricerche'), { avvisi: 0, riscontri: 0, ricerche: 0 });
  });

  it('le regole nuove si controllano sul server', async () => {
    const prova = async (x: object): Promise<string> => String((await io('POST', '/api/ricerche', { spec: { ...spec({ nome: 'Azul' }), ...x } })).j.errore ?? 'ok');
    assert.match(await prova({ prezzoFlessibile: 80 }), /tolleranza/);
    assert.match(await prova({ distanza: { luogo: 'Roma', lat: 41.89, lon: 12.51, km: 5000, senza: true } }), /raggio/);
    assert.match(await prova({ clausole: Array.from({ length: 9 }, () => ['a', 'b']) }), /Al massimo 5 gruppi/);
    assert.equal(await prova({ prezzoFlessibile: 10, clausole: [['a', 'b']], distanza: { luogo: 'Roma', lat: 41.89, lon: 12.51, km: 50, senza: true } }), 'ok');
  });
});

describe('Annunci: azioni, note, stati', () => {
  const quattro: [string, number][] = [['Azul uno', 20], ['Azul due', 25], ['Azul tre', 30], ['Azul quattro', 35]];

  it('archivia, salva, scarta, togli e rimetti, su più annunci insieme', async () => {
    await cerca('Azul', quattro);
    const tutti = await voci('?vista=tutti');
    assert.equal(tutti.length, 4);
    const [a, b, c, d] = tutti.map((x) => x.id) as [string, string, string, string];
    const fai = async (azione: string, ids: string[], altro: object = {}): Promise<unknown> => (await io('POST', '/api/trovati/azioni', { azione, ids, ...altro })).j.fatte;
    assert.equal(await fai('salva', [a, b]), 2);
    assert.equal(await fai('archivia', [b, c]), 2);
    assert.deepEqual([(await voci('?vista=tutti')).length, (await voci('?vista=archiviati')).length, (await voci('?vista=preferiti')).length], [2, 2, 1]);
    assert.equal(await fai('disarchivia', [b]), 1);
    assert.equal((await voci('?vista=preferiti')).length, 2, 'l\'archivio non aveva tolto il preferito');
    assert.equal(await fai('togli', [d]), 1);
    assert.equal((await voci('?vista=tutti')).some((x) => x.id === d), false);
    assert.equal(await fai('rimetti', [d]), 1);
    assert.equal((await voci('?vista=tutti')).some((x) => x.id === d), true);
    assert.equal(await fai('scarta', [d]), 1);
    assert.deepEqual((await voci('?vista=ignorati')).map((x) => x.id), [d]);
    // Quelli di un'altra persona non si toccano, né si vedono.
    const altro = await naviga(m, await m.utente('Altro'));
    assert.equal((await altro('POST', '/api/trovati/azioni', { azione: 'togli', ids: [a, b] })).j.fatte, 0);
    assert.equal((await altro('GET', `/api/trovati/${a}`)).stato, 404);
    assert.equal((await io('POST', '/api/trovati/azioni', { azione: 'esplodi', ids: [a] })).stato, 400);
  });

  it('note e stati personali; gli stati si escludono; l\'esportazione porta la nota', async () => {
    await cerca('Azul', quattro);
    const a = await id('Azul uno', '?vista=tutti');
    assert.equal((await io('PUT', `/api/trovati/${a}/nota`, { nota: '  Scritto a Marco, risponde lunedì  ' })).j.nota, 'Scritto a Marco, risponde lunedì');
    for (const passo of ['da_valutare', 'contattato']) await io('POST', '/api/trovati/azioni', { azione: 'passo', passo, ids: [a] });
    assert.deepEqual((await voci('?vista=tutti&stato=contattato')).map((x) => [x.titolo, x.passo, x.nota]), [['Azul uno', 'contattato', 'Scritto a Marco, risponde lunedì']]);
    assert.equal((await voci('?vista=tutti&stato=da_valutare')).length, 0);
    await io('POST', '/api/trovati/azioni', { azione: 'passo', passo: 'acquistato', ids: [a] });
    assert.deepEqual((await voci('?vista=acquistati')).map((x) => [x.titolo, x.passo]), [['Azul uno', null]]);
    assert.equal((await voci('?vista=annotati')).length, 1);
    assert.match((await io('GET', '/api/trovati/esporta?vista=annotati&formato=csv')).testo, /Scritto a Marco/);
    const j = JSON.parse((await io('GET', '/api/trovati/esporta?vista=annotati&formato=json')).testo) as { annunci: { nota: string }[] } | { nota: string }[];
    assert.match(JSON.stringify(j), /Scritto a Marco/);
  });

  it('seguire da un link: si legge la pagina, si vede il prezzo di quando è entrato, e resta anche senza ricerche', async () => {
    m.vinted.annunci = [{ id: 777, titolo: 'Fotocamera Fujifilm X100V', prezzo: 900 }];
    const r = await io('POST', '/api/seguiti', { link: 'https://www.vinted.it/items/777-fotocamera-fujifilm-x100v?referrer=catalog' });
    assert.deepEqual([r.stato, r.j.nuovo, r.j.fonte], [201, true, 'vinted']);
    await m.leggi();
    const [v] = await voci('?vista=preferiti');
    assert.deepEqual([v!.titolo, v!.prezzo, v!.seguito, v!.salvato], ['Fotocamera Fujifilm X100V', 90000, true, true]);
    assert.equal((await io('POST', '/api/seguiti', { link: 'https://www.vinted.it/items/777-x' })).j.nuovo, false, 'due volte non raddoppia');
    assert.equal((await io('GET', '/api/ricerche')).j.voci instanceof Array && ((await io('GET', '/api/ricerche')).j.voci as unknown[]).length, 0, 'il contenitore non è una ricerca');
    for (const link of ['https://www.amazon.it/dp/B0', 'ciao', 'https://www.vinted.it/member/1', 'javascript:alert(1)']) assert.equal((await io('POST', '/api/seguiti', { link })).stato, 400, link);
  });

  it('un ribasso su un annuncio seguito avvisa una volta sola e resta nella sua storia', async () => {
    await m.canale(u, 'telegram', '555');
    m.vinted.annunci = [{ id: 777, titolo: 'Fujifilm X100V', prezzo: 900, descrizione: 'Con una batteria' }];
    await io('POST', '/api/seguiti', { link: 'https://www.vinted.it/items/777-x' });
    await m.leggi();
    m.vinted.annunci[0]!.prezzo = 800;
    m.vinted.annunci[0]!.descrizione = 'Ora con due batterie';
    m.orologio.avanti(26 * 60);
    await m.leggi();
    await consegna(m.ctx);
    m.orologio.avanti(26 * 60);
    await m.leggi();
    await consegna(m.ctx);
    const testi = m.telegram.chiamate.filter((c) => /sendPhoto|sendMessage/.test(c.metodo)).map((c) => JSON.stringify(c));
    assert.equal(testi.filter((t) => /800/.test(t)).length, 1, 'un ribasso, un messaggio');
    const d = (await io('GET', `/api/trovati/${(await voci('?vista=preferiti'))[0]!.id}`)).j as { voce: Voce; storia: { cosa: string }[]; storico: { prezzo: number }[] };
    assert.deepEqual([d.voce.prezzo, d.voce.prezzoSalvato, d.storico.map((x) => x.prezzo)], [80000, 90000, [90000, 80000]]);
    assert.deepEqual(d.storia.map((x) => x.cosa).sort(), ['avviso', 'descrizione', 'prezzo', 'trovato']);
    const n = (await io('GET', '/api/notifiche')).j.voci as { tipo: string }[];
    assert.ok(n.some((x) => x.tipo === 'ribasso'), 'e nel centro notifiche');
  });

  it('eliminare una ricerca tiene i salvati nella watchlist; dal cestino torna com\'era', async () => {
    const r = await cerca('Azul', quattro);
    await io('POST', '/api/trovati/azioni', { azione: 'salva', ids: [await id('Azul due', '?vista=tutti')] });
    assert.deepEqual((await io('DELETE', `/api/ricerche/${r}`)).j, { ok: true, salvati: 1 });
    assert.deepEqual((await voci('?vista=preferiti')).map((x) => [x.titolo, x.seguito]), [['Azul due', true]]);
    assert.equal(((await io('GET', '/api/cestino')).j.voci as unknown[]).length, 1);
    assert.equal((await io('POST', `/api/cestino/${r}/riprendi`)).stato, 200);
    assert.equal((await voci('?vista=tutti')).length, 4, 'ogni annuncio una volta sola');
  });

  it('lo stesso oggetto su un altro marketplace, e il confronto tra scelti', async () => {
    m.vinted.annunci = [{ id: 1, titolo: 'Sony WH-1000XM5 nere', prezzo: 200 }];
    m.subito.annunci = [{ id: 612345678, titolo: 'Sony WH-1000XM5 nere come nuove', prezzo: 190 } as never];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Sony WH-1000XM5', fonti: ['vinted', 'subito'] }) });
    await m.leggi(); await m.leggiSubito();
    const tutti = await voci('?vista=tutti');
    assert.equal(tutti.length, 2, JSON.stringify(tutti.map((x) => x.titolo)));
    const d = (await io('GET', `/api/trovati/${tutti.find((x) => x.titolo.endsWith('nere'))!.id}`)).j as { gemelli: { titolo: string }[] };
    assert.deepEqual(d.gemelli.map((g) => g.titolo), ['Sony WH-1000XM5 nere come nuove']);
    assert.equal((await voci(`?vista=tutti&ids=${tutti.map((x) => x.id).join(',')}`)).length, 2, 'il confronto li chiede per numero');
  });
});

describe('Statistiche', () => {
  type Totali = { letture: number; fallite: number; ribassi: number; occasioni: number; trovati: number };
  const totali = async (): Promise<Totali> => (await io('GET', '/api/analytics?giorni=30')).j.totali as Totali;

  it('prezzi bassi, ribassi e letture non riuscite si contano dai fatti, una volta per annuncio e solo i propri', async () => {
    await cerca('Azul', [['Azul zero', 30]]);
    assert.deepEqual([(await totali()).ribassi, (await totali()).occasioni, (await totali()).fallite], [0, 0, 0]);
    // Nove a prezzo normale e uno a un terzo: usciti dopo l'attivazione.
    m.vinted.annunci = [...Array.from({ length: 9 }, (_, i) => ({ id: 200 + i, titolo: `Azul copia ${i}`, prezzo: 30 + i })), { id: 300, titolo: 'Azul in saldo', prezzo: 10 }, ...m.vinted.annunci];
    m.orologio.avanti(26 * 60);
    await m.leggi();
    assert.deepEqual([(await totali()).trovati, (await totali()).occasioni], [10, 1], 'solo quello a meno di tre quarti del prezzo di mezzo');
    for (const prezzo of [28, 27]) { m.vinted.annunci.find((x) => x.id === 203)!.prezzo = prezzo; m.orologio.avanti(26 * 60); await m.leggi(); }
    assert.equal((await totali()).ribassi, 1, 'due ribassi dello stesso annuncio sono un annuncio sceso');
    const prima = await totali();
    m.vinted.comportamento = 'errore500';
    m.orologio.avanti(26 * 60);
    await m.leggi(1);
    const dopo = await totali();
    assert.deepEqual([dopo.fallite - prima.fallite, dopo.letture - prima.letture], [1, 0], 'una lettura non riuscita non conta fra le lette');
    const altro = await naviga(m, await m.utente('Altro'));
    const suoi = (await altro('GET', '/api/analytics?giorni=30')).j.totali as Totali;
    assert.deepEqual([suoi.letture, suoi.fallite, suoi.ribassi, suoi.occasioni], [0, 0, 0, 0]);
  });
});

describe('Condividere', () => {
  it('una ricerca con un link: chi lo apre ne fa una copia sua; revocato non vale più; chi non entra non vede niente', async () => {
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Azul', prezzoA: 3000 }), titolo: 'Azul per Natale' });
    const { link } = (await io('POST', '/api/condivisioni', { tipo: 'ricerca', id: r, nota: 'Guarda questa' })).j as { link: string };
    const codice = link.split('/').at(-1)!;
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from condivisioni where impronta = $1', [codice]))!.n, 0, 'nel database solo l\'impronta');
    assert.equal((await (await naviga(m, null))('GET', `/api/condiviso/${codice}`)).stato, 401);
    const marco = await naviga(m, await m.utente('Marco'));
    const g = (await marco('GET', `/api/condiviso/${codice}`)).j as { da: string; nota: string; ricerca: { titolo: string } };
    assert.deepEqual([g.da, g.nota, g.ricerca.titolo], ['Anna', 'Guarda questa', 'Azul per Natale']);
    assert.doesNotMatch(JSON.stringify(g), /@prova\.it/, 'l\'email di chi condivide non si vede');
    const { dove } = (await marco('POST', `/api/condiviso/${codice}`)).j as { dove: string };
    assert.match(dove, /^\/ricerche\/[0-9a-f-]{36}$/);
    const sue = (await marco('GET', '/api/ricerche')).j.voci as { titolo: string; spec: Spec }[];
    assert.deepEqual(sue.map((x) => [x.titolo, x.spec.prezzoA]), [['Azul per Natale', 3000]]);
    const [c] = (await io('GET', '/api/condivisioni')).j.voci as { id: string; usata: number }[];
    assert.equal(c!.usata, 1);
    await io('DELETE', `/api/condivisioni/${c!.id}`);
    assert.equal((await marco('GET', `/api/condiviso/${codice}`)).stato, 410);
    // Scaduto: lo stesso.
    const due = ((await io('POST', '/api/condivisioni', { tipo: 'ricerca', id: r })).j as { link: string }).link.split('/').at(-1)!;
    m.orologio.avanti(31 * 24 * 60);
    assert.equal((await (await naviga(m, await m.utente('Tardi')))('GET', `/api/condiviso/${due}`)).stato, 410);
  });

  it('in comune: chi può modificare cambia le regole di tutti, chi guarda no; risultati e canali restano di ognuno', async () => {
    const r = await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Azul' }) });
    const invita = async (ruolo: string): Promise<string> => ((await io('POST', '/api/condivisioni', { tipo: 'collabora', id: r, ruolo })).j as { link: string }).link.split('/').at(-1)!;
    const [ue, ul] = [await m.utente('Editore'), await m.utente('Lettore')];
    const [e, l] = [await naviga(m, ue), await naviga(m, ul)];
    const re = ((await e('POST', `/api/condiviso/${await invita('editore')}`)).j as { dove: string }).dove.split('/').at(-1)!;
    const rl = ((await l('POST', `/api/condiviso/${await invita('lettore')}`)).j as { dove: string }).dove.split('/').at(-1)!;
    assert.equal((await e('PUT', `/api/ricerche/${re}`, { spec: spec({ nome: 'Azul', prezzoA: 2500 }) })).stato, 200);
    const massimo = async (x: string): Promise<number | null> => (await m.db.uno<{ spec: Spec }>('select spec from ricerche where id = $1', [x]))!.spec.prezzoA;
    assert.deepEqual([await massimo(r), await massimo(re), await massimo(rl)], [2500, 2500, 2500]);
    const no = await l('PUT', `/api/ricerche/${rl}`, { spec: spec({ nome: 'Azul', prezzoA: 100 }) });
    assert.equal(no.stato, 403);
    assert.equal(await massimo(r), 2500);
    assert.deepEqual(((await io('GET', `/api/ricerche/${r}/comune`)).j.voci as { nome: string; ruolo: string }[]).map((x) => [x.nome, x.ruolo]), [['Anna', 'proprietario'], ['Editore', 'editore'], ['Lettore', 'lettore']]);
    // Un annuncio salvato da uno non compare agli altri.
    m.vinted.annunci = [{ id: 5, titolo: 'Azul', prezzo: 20 }];
    await m.leggi();
    await io('POST', '/api/trovati/azioni', { azione: 'salva', ids: [(await voci('?vista=tutti'))[0]!.id] });
    assert.equal(((await e('GET', '/api/trovati?vista=preferiti')).j.voci as unknown[]).length, 0);
    // Esce chi l'ha creata: gli altri tengono la loro copia, indipendente.
    await io('DELETE', `/api/ricerche/${r}/comune`);
    assert.equal((await l('PUT', `/api/ricerche/${rl}`, { spec: spec({ nome: 'Azul', prezzoA: 100 }) })).stato, 200);
    assert.deepEqual([await massimo(r), await massimo(rl)], [2500, 100]);
  });

  it('un annuncio: entra nella watchlist di chi apre il link; con la funzione spenta non si crea né si apre', async () => {
    await cerca('Azul', [['Azul uno', 20]]);
    const a = await id('Azul uno', '?vista=tutti');
    const codice = ((await io('POST', '/api/condivisioni', { tipo: 'annuncio', id: a })).j as { link: string }).link.split('/').at(-1)!;
    const marco = await naviga(m, await m.utente('Marco'));
    const { dove } = (await marco('POST', `/api/condiviso/${codice}`)).j as { dove: string };
    assert.match(dove, /^\/alert\//);
    assert.deepEqual(((await marco('GET', '/api/trovati?vista=preferiti')).j.voci as Voce[]).map((x) => x.titolo), ['Azul uno']);
    await cambia('SHARING_ENABLED', false);
    assert.ok((await io('POST', '/api/condivisioni', { tipo: 'annuncio', id: a })).stato >= 400);
    assert.ok((await marco('GET', `/api/condiviso/${codice}`)).stato >= 400);
  });
});

describe('Diagnostica account', () => {
  it('prova davvero database, lavoro, canali, marketplace e ricerche, senza segreti', async () => {
    await m.canale(u, 'telegram', '555000111');
    await m.canale(u, 'email', 'segreta@prova.it');
    await cerca('Ricerca riservatissima', [['x', 1]]);
    await m.db.q(`insert into impostazioni (chiave, valore) values ('battito', $1) on conflict (chiave) do update set valore = excluded.valore`, [JSON.stringify(m.orologio.ora().toISOString())]).catch(() => undefined);
    const r = await io('POST', '/api/diagnostica/prove');
    const p = r.j.prove as { area: string; nome: string; esito: string; testo: string }[];
    assert.equal(r.stato, 200);
    assert.equal(p.find((x) => x.nome === 'Database')!.esito, 'bene');
    assert.equal(p.find((x) => x.nome === 'Telegram')!.esito, 'bene');
    assert.ok(m.telegram.chiamate.some((c) => c.metodo === 'sendChatAction'), 'il bot prova la chat senza scrivere');
    assert.equal(m.telegram.chiamate.some((c) => c.metodo === 'sendMessage'), false);
    assert.deepEqual([...new Set(p.map((x) => x.area))].sort(), ['avvisi', 'marketplace', 'ricerche', 'servizio']);
    assert.doesNotMatch(r.testo, /555000111|segreta@prova|riservatissima|chiave|Bearer|abcdabcd/i);
    assert.ok((r.j.scansioni as unknown[]).length >= 1);
  });
});
