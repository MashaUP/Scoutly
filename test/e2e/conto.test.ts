// 0.7.0, il conto: primo accesso, lingua e tema su ogni dispositivo, avvio guidato, dati che restano dopo il logout, copia dei dati,
// cancellazione con ripensamento, pagina senza rete. Tutto da clic veri.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { aggiornaSpec } from '../../src/condiviso/spec.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

const tema = (p: Page): Promise<string | undefined> => p.evaluate(() => document.documentElement.dataset.tema);
const fondo = (p: Page): Promise<string> => p.evaluate(() => getComputedStyle(document.body).backgroundColor);

describe('Il conto, dal primo accesso', () => {
  let p: Palco;
  let pagina: Page;
  let errori: string[];
  const uno = <T extends object>(sql: string): Promise<T> => p.db.uno<T>(sql) as Promise<T>;

  before(async () => {
    p = await palco();
    p.vinted.annunci = [{ id: 1, titolo: 'Terrorscape', prezzo: 40 }];
    ({ pagina, errori } = await p.finestra());
  });
  after(() => p.smonta());

  it('prima di entrare: lingua e tema si scelgono e restano, senza conto e senza biscotti', async () => {
    await pagina.goto(p.url);
    await pagina.getByRole('heading', { level: 1, name: 'Cerca una volta sola. Poi guarda lui.' }).waitFor();
    await pagina.getByRole('combobox', { name: 'Lingua' }).first().selectOption('de');
    await pagina.getByRole('link', { name: 'Mit Google anmelden' }).first().waitFor();
    const chiaro = await fondo(pagina);
    await pagina.getByRole('radio', { name: 'Dunkel' }).first().click();
    assert.equal(await tema(pagina), 'scuro');
    assert.notEqual(await fondo(pagina), chiaro);
    await pagina.reload();
    await pagina.getByRole('link', { name: 'Mit Google anmelden' }).first().waitFor();
    assert.equal(await tema(pagina), 'scuro');
    assert.deepEqual(await pagina.context().cookies(), []);
    await foto(pagina, 'conto-benvenuto-de');
    await pagina.getByRole('combobox', { name: 'Sprache' }).first().selectOption('it');
    await pagina.getByRole('radio', { name: 'Chiaro' }).first().click();
    await pagina.getByRole('link', { name: 'Entra con Google' }).first().waitFor();
  });

  it('la visita guidata indica i comandi veri, va avanti e indietro e porta ai sette passi', async () => {
    await p.entra(pagina, { visita: true });
    const v = pagina.getByRole('dialog', { name: 'Benvenuto in Scoutly' });
    await v.getByRole('button', { name: 'Fammi vedere' }).click();
    const titolo = pagina.locator('#visita-titolo');
    const visti: string[] = [];
    for (let i = 0; i < 6; i++) {
      visti.push((await titolo.textContent())!);
      // Il velo lascia scoperto proprio l'elemento di cui si parla.
      const buco = (await pagina.locator('.visita-velo').boundingBox())!;
      assert.ok(buco.width > 20 && buco.height > 20 && buco.width < 1200, `${visti.at(-1)}: ${JSON.stringify(buco)}`);
      if (i === 1) await foto(pagina, 'conto-visita');
      await pagina.locator('.visita').getByRole('button', { name: 'Avanti' }).click();
    }
    assert.deepEqual(visti, ['Scrivi qui cosa cerchi', 'Le tue ricerche', 'Gli annunci trovati', 'La watchlist', 'Le notifiche', 'Impostazioni e aiuto']);
    await pagina.locator('.visita').getByRole('button', { name: 'Indietro' }).click();
    assert.equal(await titolo.textContent(), 'Impostazioni e aiuto');
    await pagina.locator('.visita').getByRole('button', { name: 'Avanti' }).click();
    await pagina.locator('.visita').getByRole('link', { name: 'Cominciamo' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Avvio guidato' }).waitFor();
    assert.equal(await pagina.locator('.avvio-passo').count(), 7);
  });

  it('i passi si fanno con i comandi veri, si saltano e si riprendono: anche dopo essere usciti', async () => {
    await pagina.getByLabel('Come ti chiamo').fill('Lia');
    await pagina.getByRole('button', { name: 'Va bene così' }).click();
    await pagina.locator('#lingua').getByRole('button', { name: 'Va bene così' }).click();
    await pagina.locator('#marketplace').getByRole('button', { name: 'Ho capito' }).click();
    await pagina.locator('#prova').getByRole('button', { name: 'Manda una prova' }).click();
    await pagina.getByText('Partito. È arrivato?').waitFor();
    assert.ok(p.posta.per('andrea@prova.it').length >= 1, 'la prova è una email vera');
    const passi = async (): Promise<string[]> => (await uno<{ a: { fatti: string[] } }>('select avvio as a from utenti')).a.fatti;
    const prima = await passi();
    assert.deepEqual(['profilo', 'lingua', 'marketplace'].filter((x) => !prima.includes(x)), []);
    await pagina.getByRole('button', { name: 'Il tuo profilo' }).last().click();
    await pagina.getByRole('button', { name: 'Esci' }).click();
    await pagina.getByRole('link', { name: 'Entra con Google' }).first().click();
    await pagina.getByRole('heading', { level: 1, name: /Ciao Lia!/ }).waitFor();
    assert.deepEqual(await passi(), prima, 'uscire non azzera i passi');
    assert.equal(await pagina.getByRole('button', { name: 'Salta la visita' }).count(), 0, 'la visita già fatta non torna');
  });

  it('lingua e tema sono del conto: su un altro dispositivo si ritrovano, avvisi ed email compresi', async () => {
    await pagina.goto(`${p.url}/impostazioni#aspetto`);
    await pagina.getByRole('combobox', { name: 'Lingua' }).selectOption('en');
    await pagina.getByRole('heading', { level: 1, name: 'Settings' }).waitFor();
    await pagina.getByRole('radio', { name: 'Dark' }).click();
    await pagina.waitForFunction(() => document.documentElement.dataset.tema === 'scuro');
    for (let i = 0; i < 40 && (await uno<{ t: string }>('select tema as t from utenti')).t !== 'scuro'; i++) await pagina.waitForTimeout(50);
    assert.deepEqual(await uno('select lingua, tema from utenti'), { lingua: 'en', tema: 'scuro' });
    const altro = await p.finestra({ telefono: true });
    await altro.pagina.goto(p.url);
    await altro.pagina.getByRole('link', { name: 'Entra con Google' }).first().click();
    await altro.pagina.getByRole('link', { name: /^Searches/ }).first().waitFor();
    assert.equal(await tema(altro.pagina), 'scuro');
    assert.equal(await altro.pagina.evaluate(() => document.documentElement.lang), 'en');
    for (const [dove, titolo] of [['/ricerche', 'Searches'], ['/alert', 'Alerts'], ['/preferiti', 'Watchlist'], ['/guide', 'Guides and help'], ['/notifiche', 'Notifications']] as const) {
      await altro.pagina.goto(p.url + dove);
      await altro.pagina.getByRole('heading', { level: 1, name: titolo }).waitFor();
      assert.deepEqual(await sborda(altro.pagina), [], dove);
    }
    await foto(altro.pagina, 'conto-telefono-en');
    // La prova di un canale arriva nella lingua del conto.
    await pagina.goto(`${p.url}/impostazioni#avvisi`);
    const n = p.posta.per('andrea@prova.it').length;
    await pagina.locator('.canale', { hasText: 'andrea@prova.it' }).getByRole('button', { name: /test/i }).click();
    for (let i = 0; i < 60 && p.posta.per('andrea@prova.it').length === n; i++) await pagina.waitForTimeout(50);
    assert.match(String(p.posta.per('andrea@prova.it').at(-1)!.subject), /test/i);
    assert.doesNotMatch(String(p.posta.per('andrea@prova.it').at(-1)!.html), /prova di|avvisi|annunci/i);
    assert.deepEqual(altro.errori, []);
    await altro.contesto.close();
    await pagina.goto(`${p.url}/impostazioni#aspetto`);
    await pagina.getByRole('combobox', { name: 'Language' }).selectOption('it');
    await pagina.getByRole('radio', { name: 'Automatico' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Impostazioni' }).waitFor();
  });

  it('uscire e rientrare non perde niente: ricerche, ordine, orari, canali, aspetto', async () => {
    const u = (await uno<{ id: string }>('select id from utenti')).id;
    for (const nome of ['Root', 'Wingspan', 'Terrorscape']) await salvaRicerca(p.ctx, u, { spec: aggiornaSpec({ nome, fonti: ['vinted'], prezzoA: 4000, escluse: ['rotto'] }) });
    await p.db.q(`update ricerche set archiviata_il = now(), stato = 'pausa' where titolo = 'Root'`);
    const foto1 = async (): Promise<object> => ({
      ricerche: await p.db.q('select titolo, spec, stato, ordine, orari, intervallo, archiviata_il is not null as archiviata from ricerche order by titolo'), canali: await p.db.q('select tipo, indirizzo, stato from canali order by tipo, indirizzo'),
      conto: await uno('select nome, lingua, tema, orari, intervallo, silenzio_da, silenzio_a, aspetto, avvio from utenti'),
    });
    const prima = await foto1();
    await pagina.goto(`${p.url}/impostazioni#account`);
    await pagina.getByRole('button', { name: 'Esci da tutti, anche da qui' }).click();
    await pagina.getByRole('link', { name: 'Entra con Google' }).first().waitFor();
    assert.equal((await uno<{ n: number }>('select count(*)::int as n from sessioni')).n, 0);
    assert.deepEqual(await foto1(), prima);
    await pagina.getByRole('link', { name: 'Entra con Google' }).first().click();
    await pagina.getByRole('heading', { level: 1, name: /Ciao/ }).waitFor();
    await pagina.goto(`${p.url}/ricerche`);
    await pagina.getByText('Terrorscape').first().waitFor();
    assert.deepEqual((await pagina.locator('.ricerche .ricerca-testi strong').allTextContents()).sort(), ['Terrorscape', 'Wingspan']);
    await pagina.getByRole('tab', { name: 'Archiviate' }).click();
    await pagina.getByText('Root').first().waitFor();
    assert.deepEqual(await foto1(), prima);
  });

  it('i dispositivi collegati si vedono e si chiudono uno per uno', async () => {
    const altro = await p.finestra({ telefono: true });
    await p.entra(altro.pagina);
    await pagina.goto(`${p.url}/impostazioni#account`);
    await pagina.getByText('questo dispositivo').waitFor();
    await pagina.getByRole('button', { name: 'Esci da lì' }).click();
    await pagina.getByText('Uscito da quel dispositivo').waitFor();
    await altro.pagina.reload();
    await altro.pagina.getByRole('link', { name: 'Entra con Google' }).first().waitFor();
    await altro.contesto.close();
  });

  it('i dati si scaricano e si rimettono dentro: prima si vede cosa cambia', async () => {
    const [scarico] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('link', { name: 'Scarica i miei dati' }).click()]);
    const dove = (await scarico.path())!;
    const testo = readFileSync(dove, 'utf8');
    const j = JSON.parse(testo) as { ricerche: { titolo: string }[] };
    assert.deepEqual(j.ricerche.map((r) => r.titolo).sort(), ['Root', 'Terrorscape', 'Wingspan']);
    assert.doesNotMatch(testo, /segreti|impronta|totp|token/i);
    await p.db.q(`delete from ricerche where titolo in ('Root', 'Wingspan')`);
    await pagina.locator('input[type=file]').setInputFiles({ name: 'scoutly-dati.json', mimeType: 'application/json', buffer: Buffer.from(testo) });
    const f = pagina.getByRole('dialog', { name: 'Cosa entra nel tuo conto' });
    await f.getByText('2 ricerche nuove, 1 c\'è già').waitFor();
    assert.equal((await uno<{ n: number }>('select count(*)::int as n from ricerche where speciale is null')).n, 1, 'la prova non scrive niente');
    await f.getByRole('button', { name: 'Importa', exact: true }).click();
    await pagina.getByText('Importato').waitFor();
    assert.deepEqual((await p.db.q<{ titolo: string }>('select titolo from ricerche where speciale is null order by titolo')).map((r) => r.titolo), ['Root', 'Terrorscape', 'Wingspan']);
    await pagina.locator('input[type=file]').setInputFiles({ name: 'altro.json', mimeType: 'application/json', buffer: Buffer.from('non è JSON') });
    await pagina.getByText('Questo file non è un\'esportazione di Scoutly.').waitFor();
  });

  it('senza rete la pagina lo dice, tiene quello che aveva e si riprende da sola', async () => {
    await pagina.goto(`${p.url}/ricerche`);
    await pagina.getByText('Terrorscape').first().waitFor();
    await pagina.context().setOffline(true);
    await pagina.getByText('Sei senza rete.').first().waitFor();
    assert.ok(await pagina.getByText('Terrorscape').first().isVisible(), 'gli ultimi dati restano');
    await pagina.getByRole('link', { name: 'Alert' }).first().click();
    await pagina.getByRole('heading', { level: 1, name: 'Alert' }).waitFor();
    await pagina.getByRole('button', { name: 'Riprova', exact: true }).first().waitFor();
    assert.equal(await pagina.locator('.attesa').count(), 0, 'nessuna attesa senza fine');
    await foto(pagina, 'conto-senza-rete');
    await pagina.context().setOffline(false);
    await pagina.getByText('Sei senza rete.').first().waitFor({ state: 'detached' });
    await pagina.getByRole('heading', { level: 2 }).first().waitFor();
  });

  it('durante un riavvio del server si legge cosa succede, e un pezzo rotto non porta giù il resto', async () => {
    await pagina.route('**/api/**', (r) => r.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad gateway</h1>' }));
    await pagina.getByRole('link', { name: 'Ricerche' }).first().click();
    await pagina.getByText('Scoutly si sta riavviando.').first().waitFor();
    await pagina.unroute('**/api/**');
    await pagina.getByRole('button', { name: 'Riprova adesso' }).click();
    await pagina.getByText('Scoutly si sta riavviando.').first().waitFor({ state: 'detached' });
    await pagina.getByText('Terrorscape').first().waitFor();
    // Una risposta che la pagina non si aspetta rompe solo il suo riquadro.
    await pagina.route('**/api/guide-finte', (r) => r.abort());
    await pagina.route('**/api/notifiche?n=30', (r) => r.fulfill({ json: { voci: [{ id: 'x', tipo: 'annunci', testo: null, valori: null, letta: false, creataIl: null }], altri: null, daLeggere: 1 } }));
    await pagina.goto(`${p.url}/notifiche`);
    await pagina.getByRole('heading', { name: 'Qui qualcosa si è rotto' }).waitFor();
    assert.ok(await pagina.getByRole('link', { name: 'Ricerche' }).first().isVisible(), 'il menu resta');
    await foto(pagina, 'conto-pezzo-rotto');
    await pagina.unroute('**/api/notifiche?n=30');
    await pagina.getByRole('link', { name: 'Ricerche' }).first().click();
    await pagina.getByText('Terrorscape').first().waitFor();
    errori.length = 0; // Gli errori di questa prova sono voluti.
  });

  it('cancellare il conto tra quattordici giorni si può annullare rientrando', async () => {
    await pagina.goto(`${p.url}/impostazioni#account`);
    await pagina.getByRole('button', { name: 'Cancella il mio conto' }).click();
    const f = pagina.getByRole('dialog', { name: 'Cancella il tuo conto' });
    await f.getByLabel('Scrivi «cancella» per confermare').fill('cancella');
    await f.getByRole('button', { name: /^Cancella/ }).click();
    await pagina.getByRole('link', { name: 'Entra con Google' }).first().click();
    await pagina.getByRole('heading', { name: 'Il tuo conto sta per essere cancellato' }).waitFor();
    assert.equal((await uno<{ n: number }>(`select count(*)::int as n from piani where prossimo_il is not null and exists (select 1 from ricerche_piani x join ricerche r on r.id = x.ricerca_id join utenti u on u.id = r.utente_id where x.piano_id = piani.id and u.cestinato_il is null)`)).n, 0, 'nel frattempo non si legge niente per lei');
    await foto(pagina, 'conto-ripensamento');
    await pagina.getByRole('button', { name: 'Ci ho ripensato' }).click();
    await pagina.getByText('Bentornato: è tutto com\'era').waitFor();
    await pagina.goto(`${p.url}/ricerche`);
    await pagina.getByText('Terrorscape').first().waitFor();
  });

  it('niente errori nella console', () => { assert.deepEqual(errori, []); });
});
