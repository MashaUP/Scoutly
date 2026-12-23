// Il giro completo, dall'interfaccia: entro, cerco, guardo l'anteprima, attivo, esce un annuncio, dico «non c'entra».

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

const FOTO = 'https://images1.vinted.net/t/prova/310x430/x.webp?forma=scatola';
let p: Palco;
let pagina: Page;
let errori: string[];

describe('Una ricerca dall\'inizio alla fine', () => {
  before(async () => {
    p = await palco();
    let id = 8_100_000_000;
    const a = (titolo: string, prezzo: number, simile = false) => ({ id: ++id, titolo, prezzo, simile, foto: `${FOTO}&n=${id}` });
    p.vinted.annunci = [a('Terrorscape gioco da tavolo ITA', 48), a('Terrorscape + bustine protettive', 55), a('Terorscape gioco in scatola', 40, true), a('Terrorscape scatola vuota', 5), a('Cerco Terrorscape', 50), a('Espansione Terrorscape Amorphous', 30), a('Puzzle castello', 12, true), a('Monopoly classico', 15, true)];
    ({ pagina, errori } = await p.finestra());
  });
  after(() => p.smonta());

  it('si entra con Google e chi è nuovo vede da dove partire', async () => {
    await pagina.goto(p.url);
    await pagina.getByRole('heading', { level: 1, name: 'Cerca una volta sola. Poi guarda lui.' }).waitFor();
    assert.equal(await pagina.getByText('4 su 7 ti sarebbero arrivati').isVisible(), true);
    await pagina.getByRole('button', { name: 'Air Force 1' }).click();
    assert.equal(await pagina.getByText('Sembra qualcosa per «Air Force 1», non l\'oggetto').isVisible(), true);
    await p.entra(pagina);
    await pagina.getByRole('heading', { name: /Si parte da qui|Ti manca poco/ }).waitFor();
    const biscotti = await pagina.context().cookies();
    assert.deepEqual(biscotti.map((b) => [b.name, b.httpOnly, b.sameSite]), [['scoutly', true, 'Lax']]);
  });

  it('scrivo una frase nella barra e l\'anteprima conta precise, parziali ed esclusi', async () => {
    const barra = pagina.getByRole('combobox', { name: /Le tue ricerche/ });
    await barra.fill('Terrorscape max 60');
    await pagina.getByRole('option', { name: /Cerca «Terrorscape»/ }).click();
    const f = pagina.getByRole('dialog', { name: 'Nuova ricerca' });
    assert.equal(await f.getByLabel('Cosa cerchi').inputValue(), 'Terrorscape');
    assert.equal(await f.getByLabel('Prezzo massimo').inputValue(), '60');
    await f.getByRole('button', { name: 'Anteprima risultati' }).click();
    await f.getByRole('button', { name: 'Risultati individuati 6' }).waitFor({ timeout: 15_000 });
    for (const nome of ['Corrispondenze precise 3', 'Corrispondenze parziali 1', 'Risultati esclusi 2']) assert.equal(await f.getByRole('button', { name: nome }).isVisible(), true, nome);
    assert.equal(await f.getByText('Vinted ha mostrato anche 2 annunci che non nominano «Terrorscape»').isVisible(), true);
    await foto(pagina, 'anteprima');
    await f.getByRole('button', { name: 'Risultati esclusi' }).click();
    assert.equal(await f.getByText('Non è l\'oggetto intero: «scatola vuota»').isVisible(), true);
    assert.equal(await f.getByText('È una richiesta d\'acquisto: inizia con «cerco»').isVisible(), true);
    await f.getByRole('button', { name: 'Risultati individuati' }).click();
  });

  it('le regole si ritoccano e i numeri cambiano subito, senza tornare su Vinted', async () => {
    const prima = p.vinted.letture.length;
    const f = pagina.getByRole('dialog', { name: 'Nuova ricerca' });
    const riga = f.locator('.lista-anteprima > li', { hasText: 'Espansione Terrorscape Amorphous' });
    await riga.getByRole('button', { name: 'Non c\'entra' }).click();
    await riga.getByRole('button', { name: /Escludi «espansione»/ }).click();
    await f.getByRole('button', { name: 'Corrispondenze precise 2' }).waitFor();
    assert.equal(await f.getByRole('button', { name: 'Risultati esclusi 3' }).isVisible(), true);
    assert.equal(await f.getByRole('button', { name: 'Togli espansione' }).isVisible(), true);
    await f.getByLabel('Prezzo massimo').fill('50');
    await f.getByRole('button', { name: 'Corrispondenze precise 1' }).waitFor();
    assert.equal(p.vinted.letture.length, prima);
    // Alzare il prezzo chiede annunci che non ha ancora visto: lo dice e propone di rifarla.
    await f.getByLabel('Prezzo massimo').fill('80');
    await f.getByText('Hai cambiato cosa cercare: questi numeri sono di prima.').waitFor();
    assert.equal(await f.getByRole('button', { name: 'Attiva senza anteprima' }).isVisible(), true);
    await f.getByLabel('Prezzo massimo').fill('60');
    await f.getByRole('button', { name: 'Attiva la ricerca' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Terrorscape' }).waitFor();
    const r = await p.db.uno<{ spec: { escluse: string[]; prezzoA: number } }>('select spec from ricerche');
    assert.deepEqual([r!.spec.escluse, r!.spec.prezzoA], [['espansione'], 6000]);
    // La pagina dell'anteprima vale come prima lettura: niente avvisi per quello che c'era già.
    assert.equal(p.vinted.letture.length, prima);
    await pagina.getByText('c\'era già').first().waitFor();
    assert.equal((await p.db.uno<{ n: number }>('select count(*)::int as n from avvisi'))!.n, 0);
  });

  it('esce un annuncio: arriva l\'email e il menu mostra «+1», come su Vinted', async () => {
    await pagina.getByRole('link', { name: 'Dashboard', exact: true }).first().click();
    p.vinted.annunci = [{ id: 8_200_000_001, titolo: 'Terrorscape nuovo sigillato', prezzo: 52, foto: FOTO }, { id: 8_200_000_002, titolo: 'Portachiavi Terrorscape', prezzo: 8, foto: FOTO }, { id: 8_200_000_003, titolo: 'Terrorscape artbook', prezzo: 25, foto: FOTO }, ...p.vinted.annunci];
    p.orologio.t = (await p.db.uno<{ q: Date }>('select min(prossimo_il) as q from piani'))!.q.getTime() + 1000;
    const fine = Date.now() + 15_000;
    while (!p.posta.per('andrea@prova.it').length && Date.now() < fine) await pagina.waitForTimeout(200);
    const [m] = p.posta.per('andrea@prova.it');
    assert.equal(m?.subject, '2 annunci nuovi: Terrorscape');
    assert.match(String(m!.html), /Terrorscape nuovo sigillato[\s\S]*52\s€[\s\S]*Apri su Vinted/);
    assert.doesNotMatch(String(m!.html), /Portachiavi/);
    await pagina.reload();
    await pagina.getByRole('combobox', { name: /Le tue ricerche/ }).click();
    const voce = pagina.getByRole('option', { name: /Terrorscape/ });
    assert.match((await voce.textContent())!, /^\+2/);
    await foto(pagina, 'menu');
    assert.equal(await pagina.getByRole('link', { name: 'Alert 2 nuovi' }).first().isVisible(), true);
    await voce.click();
    await pagina.getByText('+2 nuovi').waitFor();
    // Aprirla la segna come vista: dopo un momento il «+2» sparisce dal menu ma resta sulla pagina aperta.
    await pagina.waitForTimeout(3200);
    await pagina.getByRole('combobox', { name: /Le tue ricerche/ }).click();
    assert.doesNotMatch((await pagina.getByRole('option', { name: /Terrorscape/ }).textContent())!, /^\+/);
    await pagina.keyboard.press('Escape');
    await pagina.keyboard.press('Escape');
  });

  it('«Non c\'entra» propone la parola, la ricerca impara e il dubbio resta da controllare', async () => {
    const scheda = pagina.getByRole('article', { name: 'Terrorscape artbook' });
    await scheda.getByRole('button', { name: 'Non c\'entra' }).click();
    await foto(pagina, 'non-centra');
    await scheda.getByRole('button', { name: /Escludi «artbook»/ }).click();
    await pagina.getByText('D\'ora in poi niente «artbook»').waitFor();
    await scheda.waitFor({ state: 'detached' });
    await pagina.getByText('senza espansione, artbook').waitFor();
    await pagina.getByRole('tab', { name: /Da controllare/ }).click();
    await pagina.getByRole('article', { name: 'Portachiavi Terrorscape' }).getByText('Potrebbe essere un accessorio: «portachiavi»').waitFor();
    await pagina.getByRole('tab', { name: 'Scartati' }).click();
    await pagina.getByRole('article', { name: 'Terrorscape artbook' }).getByText('Hai detto che non c\'entra: «artbook»').waitFor();
  });

  it('dalla notifica «Non c\'entra» si arriva già alla scelta della parola', async () => {
    const r = await p.db.uno<{ id: string }>(`select r.id from riscontri r join annunci a on a.id = r.annuncio_id where a.titolo = 'Terrorscape + bustine protettive'`);
    await pagina.goto(`${p.url}/alert/${r!.id}?non-centra=1`);
    const f = pagina.getByRole('dialog', { name: 'Dettaglio alert' });
    await f.getByText('Vuoi evitare quelli simili? Scegli la parola di troppo.').waitFor();
    assert.ok((await p.db.uno<{ q: Date | null }>('select non_centra_il as q from riscontri where id = $1', [r!.id]))!.q);
    await f.getByRole('button', { name: 'Annulla' }).click();
    await f.getByRole('button', { name: 'Non c\'entra' }).waitFor();
    assert.equal((await p.db.uno<{ q: Date | null }>('select non_centra_il as q from riscontri where id = $1', [r!.id]))!.q, null);
    await f.getByRole('button', { name: 'Chiudi' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Alert' }).waitFor();
    assert.equal(new URL(pagina.url()).pathname + new URL(pagina.url()).search, '/alert');
    await pagina.getByRole('article', { name: 'Terrorscape nuovo sigillato' }).getByRole('button', { name: 'Salva' }).waitFor();
    await pagina.goto(`${p.url}/ricerche/${(await p.db.uno<{ id: string }>('select id from ricerche'))!.id}`);
  });

  it('il dettaglio si apre sopra la pagina, dice perché, e il tasto Indietro lo chiude', async () => {
    await pagina.getByRole('tab', { name: /Trovati/ }).click();
    await pagina.getByRole('button', { name: 'Dettagli di Terrorscape nuovo sigillato' }).click();
    const f = pagina.getByRole('dialog', { name: 'Dettaglio alert' });
    await f.getByText('52 €, entro il tuo massimo di 60 €').waitFor();
    assert.match((await f.getByRole('link', { name: 'Apri su Vinted' }).getAttribute('href'))!, /^https:\/\/www\.vinted\.it\/items\/8200000001-/);
    await f.getByText(/Prezzi chiesti adesso in \d+ annunci/).waitFor();
    await f.getByRole('button', { name: 'Salva' }).click();
    await f.getByRole('button', { name: 'Salvato' }).waitFor();
    await pagina.goBack();
    await f.waitFor({ state: 'detached' });
    await pagina.getByRole('link', { name: 'Watchlist' }).first().click();
    await pagina.getByRole('article', { name: 'Terrorscape nuovo sigillato' }).waitFor();
  });

  it('modifica, pausa, cestino e ripresa', async () => {
    await pagina.getByRole('link', { name: 'Ricerche' }).first().click();
    await pagina.getByRole('switch', { name: 'Terrorscape attiva' }).click();
    await pagina.getByText('In pausa', { exact: true }).waitFor();
    await pagina.locator('.ricerca-link').click();
    await pagina.getByRole('button', { name: 'Riattiva' }).click();
    await pagina.getByRole('button', { name: 'Pausa' }).waitFor();
    await pagina.getByRole('button', { name: 'Modifica' }).click();
    const f = pagina.getByRole('dialog', { name: 'Modifica la ricerca' });
    assert.deepEqual(await f.locator('.campo', { hasText: 'Parole da escludere' }).locator('.parola').allTextContents(), ['espansione', 'artbook']);
    await f.getByLabel('Prezzo massimo').fill('45,50');
    await f.getByText('Alle 8:00, 13:00, 18:00 e 22:00.').waitFor();
    await f.getByLabel('Ogni quanto').selectOption({ label: 'Personalizza…' });
    await f.getByLabel('Minuti tra uno sguardo e l\'altro').fill('2');
    assert.equal(await f.getByRole('button', { name: 'Salva senza anteprima' }).count(), 0, 'un intervallo sbagliato non si salva');
    await f.getByLabel('Minuti tra uno sguardo e l\'altro').fill('10');
    await f.getByText('Ogni 10 minuti, dalle 8:00 alle 8:50').waitFor();
    await foto(pagina, 'modulo-intervallo');
    await f.getByRole('button', { name: 'Salva senza anteprima' }).click();
    await f.waitFor({ state: 'detached' });
    await pagina.locator('.mercato-ricerca').getByText('fino a 45,50 €').waitFor();
    await pagina.getByText('Ogni 10 minuti, dalle 8:00 alle 8:50').waitFor();
    assert.deepEqual(await p.db.uno('select intervallo, orari from ricerche'), { intervallo: 10, orari: null });
    await pagina.getByRole('button', { name: 'Elimina' }).click();
    await pagina.getByRole('dialog').getByRole('button', { name: 'Elimina' }).click();
    await pagina.getByText('Ancora nessuna ricerca').waitFor();
    // Va nel cestino con tutti i suoi annunci: si riprende com'era, in pausa. Solo svuotarlo cancella davvero.
    const conto = async (): Promise<number> => (await p.db.uno<{ n: number }>('select (select count(*) from ricerche)::int + (select count(*) from riscontri)::int as n'))!.n;
    const prima = await conto();
    assert.ok(prima > 1);
    await pagina.getByRole('tab', { name: 'Cestino' }).click();
    await pagina.getByRole('button', { name: 'Riprendi' }).click();
    await pagina.getByText('Ripresa: ricomincia a guardare').waitFor();
    await pagina.getByText('Il cestino è vuoto').waitFor();
    assert.equal(await conto(), prima);
    await pagina.getByRole('tab', { name: 'Ricerche' }).click();
    await pagina.locator('.ricerca-link').click();
    await pagina.getByRole('button', { name: 'Elimina' }).click();
    await pagina.getByRole('dialog').getByRole('button', { name: 'Elimina' }).click();
    await pagina.getByRole('tab', { name: 'Cestino' }).click();
    await pagina.getByRole('button', { name: 'Svuota il cestino' }).click();
    await pagina.getByRole('dialog').getByRole('button', { name: 'Svuota' }).click();
    await pagina.getByText('Cestino svuotato').waitFor();
    // Resta solo l'annuncio salvato, che la watchlist tiene anche senza la sua ricerca.
    assert.deepEqual(await p.db.q(`select a.titolo, q.speciale from riscontri r join annunci a on a.id = r.annuncio_id join ricerche q on q.id = r.ricerca_id`), [{ titolo: 'Terrorscape nuovo sigillato', speciale: 'seguiti' }]);
    assert.equal((await p.db.uno<{ n: number }>('select count(*)::int as n from ricerche where speciale is null'))!.n, 0);
  });

  it('ricerca da link: i filtri di Vinted si leggono e si vedono', async () => {
    p.vinted.annunci = [{ id: 1, titolo: 'Felpa con cappuccio', prezzo: 18, marca: 'Nike', taglia: 'M' }, { id: 2, titolo: 'Maglia basic', prezzo: 9, marca: 'Hasbro', taglia: 'L' }];
    await pagina.getByRole('button', { name: 'Nuova ricerca' }).last().click();
    const f = pagina.getByRole('dialog', { name: 'Nuova ricerca' });
    await f.getByRole('tab', { name: 'Link' }).click();
    await f.getByLabel('Link di una ricerca Vinted').fill('https://www.vinted.it/items/123-felpa');
    await f.getByText('È il link di un annuncio. Serve quello della pagina dei risultati').waitFor();
    await f.getByLabel('Link di una ricerca Vinted').fill('https://www.vinted.it/catalog?brand_ids[]=53&price_to=20&currency=EUR&search_start_type=typed');
    await f.getByRole('button', { name: 'Anteprima risultati' }).click();
    await f.getByText('Filtri letti da Vinted: Nike').waitFor({ timeout: 15_000 });
    await f.getByRole('button', { name: 'Corrispondenze precise 1' }).waitFor();
    await f.getByRole('button', { name: 'Attiva la ricerca' }).click();
    await pagina.getByRole('heading', { level: 1 }).waitFor();
    await pagina.getByText('Nike', { exact: true }).first().waitFor();
  });

  it('niente errori nella console e niente che esce di lato', async () => {
    assert.deepEqual(errori, []);
    assert.deepEqual(await sborda(pagina), []);
  });
});
