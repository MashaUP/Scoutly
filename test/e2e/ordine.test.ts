// 0.6.0: le ricerche si mettono nell'ordine che si vuole, dalla pagina Ricerche. L'ordine si salva e vale ovunque.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { aggiornaSpec } from '../../src/condiviso/spec.ts';
import { creaGruppo, salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

describe('Ordine delle ricerche', () => {
  let p: Palco;
  let pagina: Page;
  let errori: string[];
  let u: string;
  const titoli = (): Promise<string[]> => pagina.locator('.ricerche .ricerca-testi strong').allTextContents();

  before(async () => {
    p = await palco();
    ({ pagina, errori } = await p.finestra());
    await p.entra(pagina);
    u = (await p.db.uno<{ id: string }>('select id from utenti'))!.id;
    // Create in quest'ordine: le nuove vanno in cima.
    for (const nome of ['Root', 'Wingspan', 'Terrorscape']) await salvaRicerca(p.ctx, u, { spec: aggiornaSpec({ nome, fonti: ['vinted'] }) });
  });
  after(() => p.smonta());

  it('le nuove vanno in cima, e con «Riordina» si spostano con le frecce, anche da tastiera', async () => {
    await pagina.goto(`${p.url}/ricerche`);
    await pagina.getByText('Terrorscape').first().waitFor();
    assert.deepEqual(await titoli(), ['Terrorscape', 'Wingspan', 'Root']);
    await pagina.getByRole('button', { name: 'Riordina' }).click();
    await pagina.getByText('Sposta le ricerche con le frecce').waitFor();
    assert.equal(await pagina.getByRole('button', { name: 'Sposta più su «Terrorscape»' }).isDisabled(), true, 'la prima non sale');
    assert.equal(await pagina.getByRole('button', { name: 'Sposta più giù «Root»' }).isDisabled(), true, 'l\'ultima non scende');
    // Root in cima: due volte su, con la tastiera. Il pulsante resta quello di Root.
    await pagina.getByRole('button', { name: 'Sposta più su «Root»' }).focus();
    await pagina.keyboard.press('Enter');
    await pagina.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Sposta più su «Root»');
    await pagina.keyboard.press('Enter');
    await pagina.waitForFunction(() => [...document.querySelectorAll('.ricerche .ricerca-testi strong')].map((e) => e.textContent).join() === 'Root,Terrorscape,Wingspan');
    await pagina.getByText('«Root» ora è 1ª di 3').waitFor({ state: 'attached' });
    await pagina.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Sposta più su «Root»' || document.activeElement?.tagName === 'BODY');
    // Il server l'ha salvato: dopo il ricaricamento l'ordine resta.
    await pagina.waitForTimeout(300);
    assert.deepEqual((await p.db.q<{ titolo: string }>('select titolo from ricerche where utente_id = $1 order by ordine', [u])).map((r) => r.titolo), ['Root', 'Terrorscape', 'Wingspan']);
    await pagina.reload();
    await pagina.getByText('Root').first().waitFor();
    assert.deepEqual(await titoli(), ['Root', 'Terrorscape', 'Wingspan']);
    await foto(pagina, 'ordine-ricerche');
  });

  it('una ricerca in pausa resta dove l\'hai messa, e con i gruppi si sposta solo nel suo', async () => {
    await p.db.q(`update ricerche set stato = 'pausa' where titolo = 'Root'`);
    const g = await creaGruppo(p.ctx, u, 'Giochi');
    await p.db.q(`update ricerche set gruppo_id = $1 where titolo in ('Wingspan', 'Root')`, [g]);
    await pagina.reload();
    await pagina.getByRole('heading', { name: /^Giochi/ }).waitFor();
    const giochi = pagina.locator('section[aria-label="Giochi"] .ricerca-testi strong');
    assert.deepEqual(await giochi.allTextContents(), ['Root', 'Wingspan'], 'in pausa, ma resta prima');
    await pagina.getByRole('button', { name: 'Riordina' }).click();
    assert.equal(await pagina.getByRole('button', { name: 'Sposta più giù «Wingspan»' }).isDisabled(), true, 'ultima del suo gruppo');
    assert.equal(await pagina.getByRole('button', { name: 'Sposta più su «Terrorscape»' }).isDisabled(), true, 'prima (e unica) senza gruppo');
    await pagina.getByRole('button', { name: 'Sposta più su «Wingspan»' }).click();
    await pagina.waitForFunction(() => [...document.querySelectorAll('section[aria-label="Giochi"] .ricerca-testi strong')].map((e) => e.textContent).join() === 'Wingspan,Root');
    await pagina.getByRole('button', { name: 'Fatto' }).click();
    await pagina.getByRole('switch', { name: 'Wingspan attiva' }).waitFor();
  });

  it('sul telefono le frecce stanno nella riga', async () => {
    const { pagina: tel } = await p.finestra({ telefono: true, larghezza: 320, altezza: 640 });
    await p.entra(tel);
    await tel.goto(`${p.url}/ricerche`);
    await tel.getByRole('button', { name: 'Riordina' }).click();
    await tel.getByRole('button', { name: 'Sposta più su «Root»' }).waitFor();
    assert.deepEqual(await sborda(tel), []);
    await foto(tel, 'ordine-telefono');
  });

  it('niente errori nella console', () => {
    assert.deepEqual(errori, []);
  });
});
