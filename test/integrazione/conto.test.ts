// Il conto: niente si perde. Uscire, aggiornare, cambiare dispositivo, eliminare e ripensarci, esportare e rimettere dentro.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { segnaVersione } from '../../src/server/gestione/versioni.ts';
import { salva } from '../../src/server/motore/azioni.ts';
import { notificaPersona } from '../../src/server/motore/notifiche.ts';
import { pulisci } from '../../src/server/motore/pulizia.ts';
import { eliminaRicerca, salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { passoDi, codice, verifica } from '../../src/server/totp.ts';
import { daCapo, mondo, naviga, spec, type Mondo } from '../aiuti.ts';

let m: Mondo;
let u: string;
before(async () => { m = await mondo(); });
after(() => m.chiudi());
beforeEach(async () => {
  await daCapo(m);
  u = await m.utente('Anna');
});

const conAnnunci = async (nome = 'Wingspan', quanti = 3): Promise<string> => {
  m.vinted.annunci = Array.from({ length: quanti }, (_, i) => ({ id: 100 + i, titolo: `${nome} ${i}`, prezzo: 20 + i }));
  const id = await salvaRicerca(m.ctx, u, { spec: spec({ nome }) });
  await m.leggi();
  return id;
};
const riscontro = async (titolo: string): Promise<string> => (await m.db.uno<{ id: string }>('select r.id from riscontri_vivi r join annunci a on a.id = r.annuncio_id where a.titolo = $1', [titolo]))!.id;

describe('Sessioni', () => {
  it('uscire da Scoutly non scollega niente: canali, marketplace e ricerche restano e continuano', async () => {
    await m.canale(u, 'telegram', '555');
    await conAnnunci();
    await m.db.q(`insert into telegram_account (utente_id, sessione, nome) values ($1, $2, 'Anna')`, [u, m.ctx.cassaforte.chiudi('sessione-di-prova')]);
    const io = await naviga(m, u);
    assert.equal((await io('POST', '/api/esci')).stato, 200);
    assert.equal((await io('GET', '/api/io')).stato, 401);
    assert.equal((await m.db.uno<{ stato: string }>('select stato from canali'))!.stato, 'attivo');
    assert.equal((await m.db.uno<{ stato: string }>('select stato from telegram_account'))!.stato, 'attivo');
    m.vinted.annunci.unshift({ id: 900, titolo: 'Wingspan nuovo', prezzo: 10 });
    m.orologio.avanti(24 * 60);
    await m.leggi();
    assert.equal(await consegna(m.ctx), 1, 'gli avvisi arrivano anche a chi è uscito');
  });

  it('elenco dei dispositivi; si chiude uno, tutti gli altri, o tutti; quelle di un altro no', async () => {
    const qui = await naviga(m, u);
    const la = await naviga(m, u, { dispositivo: 'Safari su iPhone' });
    const altro = await naviga(m, await m.utente('Altro'));
    const voci = (await qui('GET', '/api/sessioni')).j.voci as { id: string; dispositivo: string; questa: boolean }[];
    assert.deepEqual(voci.map((v) => [v.dispositivo, v.questa]).sort(), [['Chrome su Windows', true], ['Safari su iPhone', false]]);
    assert.doesNotMatch(JSON.stringify(voci), /impronta/);
    assert.deepEqual((await altro('POST', '/api/sessioni/chiudi', { quale: voci[1]!.id })).j, { chiuse: 0 });
    assert.deepEqual((await qui('POST', '/api/sessioni/chiudi', { quale: 'altre' })).j, { chiuse: 1 });
    assert.equal((await la('GET', '/api/io')).stato, 401);
    assert.equal((await qui('GET', '/api/io')).stato, 200);
    assert.deepEqual((await qui('POST', '/api/sessioni/chiudi', { quale: 'tutte' })).j, { chiuse: 1 });
    assert.equal((await qui('GET', '/api/io')).stato, 401);
    assert.equal((await altro('GET', '/api/io')).stato, 200);
  });

  it('una sessione scaduta non entra', async () => {
    const io = await naviga(m, u);
    m.orologio.avanti(61 * 1440);
    assert.equal((await io('GET', '/api/io')).stato, 401);
  });
});

describe('Preferenze', () => {
  it('lingua, tema e disposizione stanno nel conto: un altro dispositivo li ritrova', async () => {
    const uno = await naviga(m, u);
    assert.equal((await uno('PUT', '/api/io/aspetto', { lingua: 'fr', tema: 'scuro', aspetto: { compatto: true, nascosti: ['giornata', 'inventato'], ordine: ['alert'] } })).stato, 200);
    const due = (await (await naviga(m, u))('GET', '/api/io')).j as { lingua: string; tema: string; aspetto: { compatto: boolean; nascosti: string[]; ordine: string[] } };
    assert.deepEqual([due.lingua, due.tema, due.aspetto.compatto, due.aspetto.nascosti, due.aspetto.ordine[0], due.aspetto.ordine.length], ['fr', 'scuro', true, ['giornata'], 'alert', 7]);
    assert.equal((await uno('PUT', '/api/io/aspetto', { lingua: 'xx' })).stato, 400);
    assert.equal((await uno('PUT', '/api/io/aspetto', { tema: 'viola' })).stato, 400);
  });

  it('l\'avvio guidato si riprende da dove si era e si può rifare da capo; i passi si vedono anche dai fatti', async () => {
    const io = await naviga(m, u);
    const passi = async (): Promise<string[]> => ((await io('GET', '/api/io')).j.avvio as { passi: string[] }).passi;
    assert.deepEqual(await passi(), []);
    await io('PUT', '/api/io/avvio', { fatti: ['profilo', 'lingua'], visita: 3 });
    await m.canale(u, 'telegram', '555');
    assert.deepEqual(await passi(), ['profilo', 'lingua', 'avvisi']);
    await conAnnunci();
    assert.deepEqual(await passi(), ['profilo', 'lingua', 'avvisi', 'ricerca', 'attiva']);
    await io('PUT', '/api/io/avvio', { saltatoIl: '2026-12-15T07:00:00Z' });
    const a = (await io('GET', '/api/io')).j.avvio as { saltatoIl: string; visita: number };
    assert.deepEqual([a.saltatoIl, a.visita], ['2026-12-15T07:00:00.000Z', 3]);
    await io('PUT', '/api/io/avvio', { daCapo: true });
    assert.equal(((await io('GET', '/api/io')).j.avvio as { saltatoIl: string | null }).saltatoIl, null);
  });

  it('limiti degli avvisi: valori fuori misura rifiutati', async () => {
    const io = await naviga(m, u);
    assert.equal((await io('PUT', '/api/io', { avvisiGiro: 0 })).stato, 400);
    assert.equal((await io('PUT', '/api/io', { avvisiOra: 500 })).stato, 400);
    assert.equal((await io('PUT', '/api/io', { cadenza: 'mai' })).stato, 400);
    assert.equal((await io('PUT', '/api/io', { avvisiGiro: 3, avvisiOra: 20, cadenza: 'giorno', soloOccasioni: true })).stato, 200);
    assert.deepEqual(await m.db.uno('select avvisi_giro, avvisi_ora, cadenza, solo_occasioni from utenti where id = $1', [u]), { avvisi_giro: 3, avvisi_ora: 20, cadenza: 'giorno', solo_occasioni: true });
  });
});

describe('Cestino', () => {
  it('una ricerca eliminata si riprende com\'era: annunci, note, ordine, stato; i salvati restano comunque nella watchlist', async () => {
    const id = await conAnnunci();
    const io = await naviga(m, u);
    await salva(m.ctx, u, await riscontro('Wingspan 1'), true);
    await io('PUT', `/api/trovati/${await riscontro('Wingspan 1')}/nota`, { nota: 'Chiedere le foto' });
    const e = await io('DELETE', `/api/ricerche/${id}`);
    assert.deepEqual([e.stato, e.j.salvati], [200, 1]);
    assert.deepEqual((await io('GET', '/api/ricerche')).j.voci, []);
    assert.equal(((await io('GET', '/api/trovati?vista=tutti')).j.voci as []).length, 1, 'resta il seguito');
    const w = ((await io('GET', '/api/trovati?vista=preferiti')).j.voci as { titolo: string; nota: string; seguito: boolean; ricerche: [] }[])[0]!;
    assert.deepEqual([w.titolo, w.nota, w.seguito, w.ricerche], ['Wingspan 1', 'Chiedere le foto', true, []]);
    m.orologio.avanti(24 * 60);
    const prima = m.vinted.letture.length;
    await m.leggi();
    assert.equal(m.vinted.letture.length, prima, 'nel cestino non si cerca');
    const c = (await io('GET', '/api/cestino')).j.voci as { id: string; titolo: string; trovati: number }[];
    assert.deepEqual([c[0]!.titolo, c[0]!.trovati], ['Wingspan', 3]);
    assert.deepEqual((await io('POST', `/api/cestino/${id}/riprendi`)).j, { stato: 'attiva' });
    assert.equal(((await io('GET', '/api/trovati?vista=tutti')).j.voci as []).length, 3);
    assert.equal(((await io('GET', '/api/ricerche')).j.voci as { stato: string }[])[0]!.stato, 'attiva');
  });

  it('dopo trenta giorni sparisce davvero, la watchlist no; un altro utente non può riprenderla', async () => {
    const id = await conAnnunci();
    await salva(m.ctx, u, await riscontro('Wingspan 0'), true);
    await eliminaRicerca(m.ctx, u, id);
    assert.equal((await (await naviga(m, await m.utente('Altro')))('POST', `/api/cestino/${id}/riprendi`)).stato, 404);
    m.orologio.avanti(29 * 1440); await pulisci(m.ctx);
    assert.ok(await m.db.uno('select 1 as c from ricerche where id = $1', [id]));
    m.orologio.avanti(2 * 1440); await pulisci(m.ctx);
    assert.equal(await m.db.uno('select 1 as c from ricerche where id = $1', [id]), null);
    const w = await m.db.q<{ titolo: string }>('select a.titolo from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.salvato_il is not null');
    assert.deepEqual(w.map((x) => x.titolo), ['Wingspan 0'], 'titolo e dati del salvato restano');
  });

  it('il conto eliminato si riprende per 14 giorni con tutto dentro, poi sparisce', async () => {
    await m.canale(u, 'telegram', '555');
    await conAnnunci();
    const io = await naviga(m, u);
    assert.equal((await io('DELETE', '/api/io', { conferma: 'no' })).stato, 400);
    assert.equal((await io('DELETE', '/api/io', { conferma: 'cancella' })).stato, 200);
    m.orologio.avanti(24 * 60);
    assert.equal(await m.leggi(), 0, 'tutto fermo');
    const di = await naviga(m, u);
    const fermo = (await di('GET', '/api/io')).j.fermo as { tipo: string; sparisceIl: string };
    assert.deepEqual([fermo.tipo, fermo.sparisceIl.slice(0, 10)], ['cestinato', '2026-12-29']);
    const no = await di('GET', '/api/ricerche');
    assert.deepEqual([no.stato, no.j.fermo], [403, 'cestinato']);
    assert.equal((await di('GET', '/api/io/esporta')).stato, 200, 'i dati si scaricano anche adesso');
    assert.equal((await di('POST', '/api/io/riprendi')).stato, 200);
    assert.equal(((await di('GET', '/api/ricerche')).j.voci as []).length, 1);
    m.orologio.avanti(24 * 60);
    assert.ok(await m.leggi() > 0, 'le ricerche ripartono');
    await di('DELETE', '/api/io', { conferma: 'cancella' });
    m.orologio.avanti(15 * 1440); await pulisci(m.ctx);
    for (const t of ['utenti', 'ricerche', 'riscontri', 'canali', 'avvisi', 'notifiche', 'sessioni']) assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from ${t}`))!.n, 0, t);
  });

  it('chi vuole sparire subito può farlo: non resta niente', async () => {
    await conAnnunci();
    const io = await naviga(m, u);
    assert.deepEqual((await io('DELETE', '/api/io', { conferma: 'cancella', subito: true })).j, { ok: true, sparisceIl: null });
    assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from utenti'))!.n, 0);
  });
});

describe('I propri dati', () => {
  it('esporta tutto e lo rimette dentro in un conto nuovo: ricerche, gruppi, watchlist con note, preferenze', async () => {
    const id = await conAnnunci();
    const io = await naviga(m, u);
    const g = (await io('POST', '/api/gruppi', { nome: 'Giochi' })).j.id;
    await io('PATCH', `/api/ricerche/${id}`, { gruppo: g });
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Cascadia', escluse: ['rotto'], prezzoA: 3000 }), orari: [8, 20], intervallo: 90, stato: 'pausa' });
    await salva(m.ctx, u, await riscontro('Wingspan 2'), true);
    await io('PUT', `/api/trovati/${await riscontro('Wingspan 2')}/nota`, { nota: 'Quello bello' });
    await io('PUT', '/api/io', { orari: [9, 21], silenzioDa: 23, silenzioA: 7 });
    const dati = (await io('GET', '/api/io/esporta')).j;
    assert.doesNotMatch(JSON.stringify(dati), /segreti|impronta|google_sub|totp|sessione"/);

    const nuovo = await m.utente('Bruno');
    const lui = await naviga(m, nuovo);
    const prova = (await lui('POST', '/api/io/importa', { dati, prova: true, preferenze: true })).j as { ricerche: { nuove: number }; watchlist: { nuovi: number }; gruppi: number };
    assert.deepEqual([prova.ricerche.nuove, prova.watchlist.nuovi, prova.gruppi], [2, 1, 1]);
    assert.equal(((await lui('GET', '/api/ricerche')).j.voci as []).length, 0, 'la prova non scrive niente');
    assert.equal((await lui('POST', '/api/io/importa', { dati, preferenze: true })).stato, 200);
    const sue = (await lui('GET', '/api/ricerche')).j.voci as { titolo: string; stato: string; gruppo: { nome: string } | null; orari: number[] | null; intervallo: number | null; spec: { escluse: string[]; prezzoA: number } }[];
    const c = sue.find((r) => r.titolo === 'Cascadia')!;
    assert.deepEqual([c.stato, c.orari, c.intervallo, c.spec.escluse, c.spec.prezzoA], ['pausa', [8, 20], 90, ['rotto'], 3000]);
    assert.equal(sue.find((r) => r.titolo === 'Wingspan')!.gruppo!.nome, 'Giochi');
    const w = ((await lui('GET', '/api/trovati?vista=preferiti')).j.voci as { titolo: string; nota: string }[]);
    assert.deepEqual(w.map((x) => [x.titolo, x.nota]), [['Wingspan 2', 'Quello bello']]);
    assert.deepEqual(await m.db.uno('select orari, silenzio_da, silenzio_a from utenti where id = $1', [nuovo]), { orari: [9, 21], silenzio_da: 23, silenzio_a: 7 });
    const due = (await lui('POST', '/api/io/importa', { dati })).j as { ricerche: { nuove: number; gia: number }; watchlist: { nuovi: number; gia: number } };
    assert.deepEqual([due.ricerche.nuove, due.ricerche.gia, due.watchlist.nuovi, due.watchlist.gia], [0, 2, 0, 1], 'due volte lo stesso file non raddoppia');
    assert.equal((await lui('POST', '/api/io/importa', { dati: { formato: 'altro' } })).stato, 400);
  });
});

describe('Centro notifiche', () => {
  it('una volta sola per fatto, si leggono, si archiviano, si filtrano; ognuno vede le sue', async () => {
    const io = await naviga(m, u);
    for (const k of ['a', 'a', 'b']) await notificaPersona(m.ctx, m.db, u, { tipo: k === 'b' ? 'errore' : 'ribasso', chiave: k, testo: 'Prova {0}', valori: [k] });
    const r = (await io('GET', '/api/notifiche')).j as { voci: { id: string; tipo: string }[]; daLeggere: number };
    assert.deepEqual([r.voci.length, r.daLeggere], [2, 2]);
    assert.equal(((await io('GET', '/api/notifiche?tipo=errore')).j.voci as []).length, 1);
    assert.deepEqual((await io('POST', '/api/notifiche/azioni', { azione: 'archivia', ids: [r.voci[0]!.id] })).j, { fatte: 1, daLeggere: 1 });
    assert.equal(((await io('GET', '/api/notifiche?archiviate=1')).j.voci as []).length, 1);
    assert.deepEqual((await io('POST', '/api/notifiche/azioni', { azione: 'lette' })).j, { fatte: 1, daLeggere: 0 });
    const altro = await naviga(m, await m.utente('Altro'));
    assert.deepEqual((await altro('POST', '/api/notifiche/azioni', { azione: 'elimina', ids: r.voci.map((v) => v.id) })).j, { fatte: 0, daLeggere: 0 });
    assert.equal((await io('POST', '/api/notifiche/azioni', { azione: 'elimina' })).j.fatte, 0, 'eliminare tutto senza scegliere non si può');
  });

  it('«avvisi non partiti»: la X lo chiude per sempre, su ogni dispositivo e dopo un aggiornamento; torna solo per fatti nuovi', async () => {
    const canale = await m.canale(u, 'telegram', '555');
    await conAnnunci();
    const io = await naviga(m, u);
    const falliti = async (): Promise<number> => (await io('GET', '/api/dashboard')).j.avvisiFalliti as number;
    const perdi = async (n: number): Promise<void> => { await m.db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo, stato, fallito_il, errore, prossimo_il, creato_il) select $1, $2, id, array(select id from ricerche), $4, 'fallito', $3, 'Bad Gateway', $3, $3 from annunci where id_esterno = $5`, [u, canale, m.orologio.ora(), n > 100 ? 'ribasso' : 'nuovo', String(n > 100 ? n - 10 : n)]); };
    await perdi(100);
    assert.equal(await falliti(), 1);
    m.orologio.avanti(5);
    assert.equal((await io('POST', '/api/chiusure', { cosa: 'avvisi-falliti' })).stato, 200);
    assert.equal(await falliti(), 0);
    // Un altro dispositivo, dopo un'uscita e una versione nuova.
    await io('POST', '/api/esci');
    await segnaVersione({ ...m.ctx, versione: '9.9.9' });
    const dopo = await naviga(m, u);
    assert.equal((await dopo('GET', '/api/dashboard')).j.avvisiFalliti, 0);
    m.orologio.avanti(5);
    await perdi(111);
    const d = (await dopo('GET', '/api/dashboard')).j as { avvisiFalliti: number; falliti: { tipo: string; motivo: string }[] };
    assert.deepEqual([d.avvisiFalliti, d.falliti[0]!.tipo, d.falliti[0]!.motivo], [1, 'telegram', 'Bad Gateway'], 'solo quello venuto dopo');
    assert.equal((await dopo('POST', '/api/chiusure', { cosa: 'qualsiasi cosa' })).stato, 400);
    // I persi si possono rimandare: partono sul canale che adesso funziona.
    assert.equal((await dopo('POST', '/api/avvisi-falliti/riprova')).j.fatti, 2);
    assert.equal(await consegna(m.ctx), 2);
    assert.equal(((await dopo('GET', '/api/avvisi-falliti')).j.voci as []).length, 0);
  });
});

describe('Codici a sei cifre', () => {
  it('sono quelli della RFC 6238, valgono un minuto e una volta sola', () => {
    // Appendice B della RFC, segreto «12345678901234567890», ultime sei cifre.
    const s = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    for (const [t, atteso] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']] as const) assert.equal(codice(s, Math.floor(t / 30)), atteso);
    const ora = new Date('2026-12-15T10:00:00Z');
    const p = passoDi(ora);
    assert.equal(verifica(s, codice(s, p), ora, null), p);
    assert.equal(verifica(s, codice(s, p), ora, p), null, 'già usato');
    assert.equal(verifica(s, codice(s, p - 1), ora, null), p - 1);
    assert.equal(verifica(s, codice(s, p - 3), ora, null), null);
  });
});
