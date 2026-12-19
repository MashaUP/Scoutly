// 0.6.0 dall'interfaccia: i gruppi Telegram (accesso, scelta, uscita) e gli avvisi urgenti (modulo, riepilogo, fascia, scheda).
// Telegram è finto: il client vero non è provato qui.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { aggiornaSpec } from '../../src/condiviso/spec.ts';
import { leggiGruppi } from '../../src/server/motore/gruppi.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

describe('Gruppi Telegram e avvisi urgenti', () => {
  let p: Palco;
  let pagina: Page;
  let errori: string[];
  let u: string;

  before(async () => {
    p = await palco({ env: { SCOUTLY_GESTORI: 'andrea@prova.it' }, lavoro: false });
    ({ pagina, errori } = await p.finestra());
    await p.entra(pagina);
    u = (await p.db.uno<{ id: string }>('select id from utenti'))!.id;
    await salvaRicerca(p.ctx, u, { spec: aggiornaSpec({ nome: 'Root', fonti: ['vinted'] }) });
  });
  after(() => p.smonta());

  it('collega Telegram con codice e password, sceglie i gruppi e li usa con tutte le ricerche', async () => {
    p.gruppi.passwordConto = 'segreta';
    await pagina.goto(`${p.url}/impostazioni#telegram`);
    const blocco = pagina.locator('section', { has: pagina.getByRole('heading', { name: 'Gruppi Telegram' }) });
    await blocco.getByText('Non scrive, non apre le chat private.', { exact: false }).waitFor();
    await blocco.getByLabel('Il tuo numero di Telegram').fill('333 123 4567');
    await blocco.getByRole('button', { name: 'Manda il codice' }).click();
    await blocco.getByText('(+39 ••• 567)', { exact: false }).waitFor();
    assert.deepEqual(p.gruppi.di('chiediCodice'), ['+393331234567']);
    await blocco.getByLabel('Codice').fill('11111');
    await blocco.getByRole('button', { name: 'Entra' }).click();
    await pagina.getByText('Il codice non è giusto: controllalo nell\'app Telegram.').waitFor();
    await blocco.getByLabel('Codice').fill('12345');
    await blocco.getByRole('button', { name: 'Entra' }).click();
    await blocco.getByText('Suggerimento: il solito').waitFor();
    await blocco.getByLabel('Password di Telegram').fill('segreta');
    await blocco.getByRole('button', { name: 'Entra' }).click();
    await pagina.getByText('Collegato come Andrea M.: ora scegli i gruppi').waitFor();
    await blocco.getByText('Nessun gruppo scelto', { exact: false }).waitFor();
    await foto(pagina, 'gruppi-collegato');

    await blocco.getByRole('button', { name: 'Scegli i gruppi' }).click();
    const finestra = pagina.getByRole('dialog', { name: 'Scegli i gruppi da leggere' });
    await finestra.getByText('Mercatino giochi da tavolo').waitFor();
    await finestra.getByLabel('Cerca tra i tuoi gruppi').fill('offerte');
    assert.deepEqual(await finestra.locator('.scelta-gruppi li').allTextContents(), ['Offerte giochi usati · Canale, pubblico']);
    await finestra.getByRole('checkbox').check();
    await finestra.getByLabel('Cerca tra i tuoi gruppi').fill('');
    await finestra.getByRole('checkbox', { name: /Mercatino/ }).check();
    await foto(pagina, 'gruppi-scelta');
    await finestra.getByRole('button', { name: 'Salva (2)' }).click();
    await pagina.getByText('2 gruppi scelti: si parte dai prossimi messaggi').waitFor();
    await blocco.locator('.gruppi-scelti li').nth(1).waitFor();
    assert.deepEqual(await blocco.locator('.gruppi-scelti li').allTextContents(), ['Mercatino giochi da tavolo · Gruppo', 'Offerte giochi usati · Canale']);
    await blocco.getByText('Nessuna ricerca guarda ancora nei gruppi.', { exact: false }).waitFor();
    await blocco.getByRole('button', { name: 'Cerca nei gruppi con tutte le ricerche attive' }).click();
    await pagina.getByText('Telegram aggiunto alle ricerche attive').waitFor();
    await blocco.locator('.nota', { hasText: 'Nessuna ricerca' }).waitFor({ state: 'detached' });
    assert.deepEqual(aggiornaSpec((await p.db.uno<{ spec: unknown }>('select spec from ricerche'))!.spec).fonti, ['vinted', 'telegram']);
    await pagina.locator('.market', { hasText: 'Telegram' }).getByText('Attivo', { exact: true }).waitFor();

    // Un messaggio nuovo nel gruppo: l'annuncio arriva con il link al messaggio.
    const id = p.gruppi.scrivi('1001', 'Vendo Root 40€, zona Avezzano');
    await leggiGruppi(p.ctx);
    await pagina.goto(`${p.url}/alert`);
    const scheda = pagina.locator('article.scheda', { hasText: 'Root' }).first();
    await scheda.waitFor();
    await scheda.locator('.mercato', { hasText: 'Telegram' }).waitFor();
    assert.equal(await scheda.getByRole('link', { name: 'Apri su Telegram' }).getAttribute('href'), `https://t.me/c/1001/${id}`);
    await foto(pagina, 'gruppi-annuncio');
  });

  it('sul telefono il riquadro e la scelta dei gruppi stanno nello schermo', async () => {
    const { pagina: tel, errori: sbagli } = await p.finestra({ telefono: true, larghezza: 320 });
    await p.entra(tel);
    await tel.goto(`${p.url}/impostazioni#telegram`);
    await tel.getByRole('button', { name: 'Cambia i gruppi' }).click();
    await tel.getByRole('dialog', { name: 'Scegli i gruppi da leggere' }).getByText('Amici del giovedì').waitFor();
    assert.deepEqual(await sborda(tel), []);
    await foto(tel, 'gruppi-telefono');
    await tel.keyboard.press('Escape');
    assert.deepEqual(await sborda(tel), []);
    assert.deepEqual(sbagli, []);
    await tel.context().close();
  });

  it('avvisi urgenti dal modulo: condizioni, riepilogo, etichetta della ricerca, fascia, titolo e scheda «Urgenti»', async () => {
    const r = (await p.db.uno<{ id: string }>('select id from ricerche'))!.id;
    await pagina.goto(`${p.url}/ricerche/${r}`);
    await pagina.getByRole('button', { name: 'Modifica' }).click();
    const modulo = pagina.getByRole('dialog', { name: 'Modifica la ricerca' });
    await modulo.getByRole('switch', { name: 'Avvisi urgenti' }).click();
    await modulo.getByLabel('Solo se…').check();
    await modulo.getByText('Scegli almeno una condizione, oppure «Ogni annuncio».').waitFor();
    await modulo.getByLabel('Costa al massimo').fill('45');
    await modulo.locator('.riepilogo-urgenza').getByText(/^🚨 Urgente fino a 45/).waitFor();
    await foto(pagina, 'urgenza-modulo');
    await modulo.getByRole('button', { name: 'Salva senza anteprima' }).click();
    await pagina.getByText('Ricerca aggiornata').waitFor();
    await pagina.getByText(/🚨 Urgente fino a 45/).first().waitFor();
    const u2 = aggiornaSpec((await p.db.uno<{ spec: unknown }>('select spec from ricerche'))!.spec).urgenza;
    assert.deepEqual([u2.attiva, u2.sempre, u2.prezzoSotto], [true, false, 4500]);

    p.gruppi.scrivi('1001', 'Vendo Root big box 42€');
    await p.db.q('update telegram_account set prossimo_il = $1', [new Date(p.orologio.ora().getTime() - 1000)]);
    await leggiGruppi(p.ctx);
    await pagina.goto(`${p.url}/`);
    const fascia = pagina.locator('.urgenti-fascia');
    await fascia.getByText('Un annuncio urgente da guardare').waitFor();
    assert.match(await pagina.title(), /^🚨 /);
    await foto(pagina, 'urgenti-fascia');
    await fascia.getByRole('link', { name: 'Guardali' }).click();
    await pagina.getByRole('tab', { name: /Urgenti/, selected: true }).waitFor();
    const scheda = pagina.locator('article.scheda', { hasText: 'Root big box' }).first();
    await scheda.locator('.chip-urgente', { hasText: '🚨 Urgente' }).waitFor();
    await foto(pagina, 'urgenti-scheda');
    await scheda.locator('.scheda-titolo button').click();
    await pagina.getByRole('dialog', { name: 'Dettaglio alert' }).getByText('Root big box').first().waitFor();
    await pagina.goto(`${p.url}/`);
    await pagina.getByRole('heading', { level: 1 }).waitFor();
    assert.equal(await pagina.locator('.urgenti-fascia').count(), 0, 'visto: la fascia sparisce');
    assert.doesNotMatch(await pagina.title(), /🚨/);
  });

  it('scollegare chiude l\'accesso, anche su Telegram, e torna al numero', async () => {
    await pagina.goto(`${p.url}/impostazioni#telegram`);
    const blocco = pagina.locator('section', { has: pagina.getByRole('heading', { name: 'Gruppi Telegram' }) });
    await blocco.getByRole('button', { name: 'Scollega' }).click();
    await pagina.getByText('Telegram scollegato: accesso chiuso anche su Telegram').waitFor();
    await blocco.getByLabel('Il tuo numero di Telegram').waitFor();
    assert.equal(p.gruppi.di('esci').length, 1);
  });

  it('chi gestisce vede l\'app Telegram registrata sul server, con le persone collegate', async () => {
    await pagina.goto(`${p.url}/impostazioni#gestione`);
    const blocco = pagina.locator('section', { has: pagina.getByRole('heading', { name: 'App Telegram per i gruppi' }) });
    await blocco.getByText('Registrata').waitFor();
    await blocco.getByText('Impostata sul server.').waitFor();
    await blocco.getByText('api_id 123… · 0 persone collegate').waitFor();
    await foto(pagina, 'gestione-app-telegram');
  });

  it('niente errori nella console', () => {
    assert.deepEqual(errori, []);
  });
});
