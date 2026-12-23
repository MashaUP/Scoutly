// Quello che succede a chi non entra in Scoutly: i link nelle email, la privacy, l'accesso rifiutato.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { spec } from '../aiuti.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

let p: Palco;
let padrone: Page;

const link = (html: unknown, inizio: string): string => String(html).match(new RegExp(`href="(${p.url}${inizio}[^"]+)"`))![1]!.replace(/&amp;/g, '&');
const aspetta = async (f: () => unknown, ms = 12_000): Promise<void> => { const fine = Date.now() + ms; while (!(await f())) { if (Date.now() > fine) throw new Error('Non è successo in tempo'); await new Promise((r) => setTimeout(r, 100)); } };

describe('Senza entrare', () => {
  before(async () => {
    p = await palco();
    padrone = (await p.finestra()).pagina;
    await p.entra(padrone);
  });
  after(() => p.smonta());

  it('la persona aggiunta conferma dal link, senza account e con un clic vero', async () => {
    await padrone.goto(`${p.url}/impostazioni#avvisi`);
    await padrone.getByRole('button', { name: /^Email/ }).click();
    await padrone.getByLabel('Indirizzo').fill('amica@esempio.it');
    await padrone.getByRole('button', { name: 'Aggiungi', exact: true }).click();
    await aspetta(() => p.posta.per('amica@esempio.it').length);
    const { pagina, errori } = await p.finestra({ telefono: true });
    await pagina.goto(link(p.posta.per('amica@esempio.it')[0]!.html, '/conferma/'));
    await pagina.getByRole('heading', { name: 'Vuoi ricevere questi avvisi?' }).waitFor();
    // Aprire il link non basta: i programmi che controllano la posta lo fanno da soli.
    assert.equal((await p.db.uno<{ stato: string }>(`select stato from canali where indirizzo = 'amica@esempio.it'`))!.stato, 'da_confermare');
    await foto(pagina, 'conferma-tel');
    await pagina.getByRole('button', { name: 'Sì, mandatemi gli avvisi' }).click();
    await pagina.getByText('Gli avvisi arriveranno a amica@esempio.it.').waitFor();
    assert.equal((await p.db.uno<{ stato: string }>(`select stato from canali where indirizzo = 'amica@esempio.it'`))!.stato, 'attivo');
    assert.deepEqual([errori, await sborda(pagina), await pagina.context().cookies()], [[], [], []]);
    await pagina.context().close();
  });

  it('«Non c\'entra» dall\'email insegna la parola; un link inventato non apre niente', async () => {
    const u = (await p.db.uno<{ id: string }>('select id from utenti'))!.id;
    p.vinted.annunci = [{ id: 1, titolo: 'Terrorscape', prezzo: 40 }];
    await salvaRicerca(p.ctx, u, { spec: spec({ nome: 'Terrorscape' }), titolo: '', orari: null, canali: null, scadeIl: null });
    await aspetta(async () => (await p.db.uno<{ n: number }>('select count(*)::int as n from riscontri'))!.n > 0);
    p.vinted.annunci = [{ id: 2, titolo: 'Terrorscape artbook', prezzo: 20 }, ...p.vinted.annunci];
    p.orologio.t = (await p.db.uno<{ q: Date }>('select prossimo_il as q from piani'))!.q.getTime() + 1000;
    await aspetta(() => p.posta.per('amica@esempio.it').length > 1);
    const m = p.posta.per('amica@esempio.it').at(-1)!;
    const { pagina } = await p.finestra();
    await pagina.goto(link(m.html, '/a/'));
    await pagina.getByText('Ricerca: Terrorscape').waitFor();
    await pagina.getByRole('button', { name: 'Non c\'entra' }).click();
    await pagina.getByRole('button', { name: /Escludi «artbook»/ }).click();
    await pagina.getByText('D\'ora in poi «Terrorscape» ignora gli annunci con «artbook».').waitFor();
    assert.deepEqual((await p.db.uno<{ e: string[] }>(`select spec->'escluse' as e from ricerche`))!.e, ['artbook']);
    await pagina.goto(`${p.url}/a/inventato.firma`);
    await pagina.getByRole('heading', { name: 'Link non valido' }).waitFor();

    await pagina.goto(link(m.html, '/disiscrivi/'));
    await pagina.getByRole('button', { name: 'Non mandatemi più email' }).click();
    await pagina.getByText('A amica@esempio.it non arriverà più niente da Scoutly.').waitFor();
    assert.equal((await p.db.uno<{ stato: string }>(`select stato from canali where indirizzo = 'amica@esempio.it'`))!.stato, 'rifiutato');
    await padrone.reload();
    await padrone.getByText('Chi usa questo indirizzo ha chiesto di non ricevere più email.').waitFor();
    // Il pulsante di Gmail manda una POST senza aprire pagine.
    const r = await fetch(link(p.posta.per('andrea@prova.it').at(-1)!.html, '/disiscrivi/'), { method: 'POST', body: 'List-Unsubscribe=One-Click' });
    assert.equal(r.status, 200);
    assert.equal((await p.db.uno<{ stato: string }>(`select stato from canali where indirizzo = 'andrea@prova.it'`))!.stato, 'rifiutato');
  });

  it('se Google dice di no lo si legge, e chi arriva da un link torna lì dopo l\'accesso', async () => {
    const { pagina } = await p.finestra();
    p.google.rifiuta = true;
    await pagina.goto(p.url);
    await pagina.getByRole('link', { name: 'Entra con Google' }).click();
    await pagina.getByText('L\'accesso con Google non è riuscito. Riprova.').waitFor();
    p.google.rifiuta = false;
    p.google.persona = { sub: '2002', email: 'bianca@prova.it', nome: 'Bianca' };
    await pagina.goto(`${p.url}/preferiti`);
    await pagina.getByRole('link', { name: 'Entra con Google' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Watchlist' }).waitFor();
    // Bianca non vede niente di Andrea.
    await pagina.goto(`${p.url}/ricerche`);
    await pagina.getByText('Ancora nessuna ricerca').waitFor();
    await pagina.goto(`${p.url}/ricerche/${(await p.db.uno<{ id: string }>('select id from ricerche'))!.id}`);
    await pagina.getByText('Questa ricerca non esiste più.').waitFor();
    await pagina.getByRole('button', { name: 'Il tuo profilo' }).last().click();
    await pagina.getByRole('button', { name: 'Esci' }).click();
    await pagina.getByRole('heading', { name: /Cerca una volta sola/ }).waitFor();
    assert.equal((await p.db.uno<{ n: number }>(`select count(*)::int as n from sessioni s join utenti u on u.id = s.utente_id where u.nome = 'Bianca'`))!.n, 0);
  });

  it('privacy e condizioni si leggono, i link vengono da links.json', async () => {
    const { pagina, errori } = await p.finestra();
    await pagina.route('**/links.json', (r) => r.fulfill({ json: { links: { discord: { url: 'https://discord.gg/altro', enabled: true, label: 'Il nostro Discord' }, kofi: { url: 'https://sito-cattivo.it', enabled: true, label: 'Ko-fi' } } } }));
    await pagina.goto(`${p.url}/privacy`);
    await pagina.getByRole('heading', { name: 'Cosa conserva' }).waitFor();
    assert.equal(await pagina.getByRole('link', { name: 'Il nostro Discord' }).getAttribute('href'), 'https://discord.gg/altro');
    assert.equal(await pagina.getByRole('link', { name: 'Ko-fi' }).getAttribute('href'), 'https://ko-fi.com/mashaup');
    await pagina.getByRole('link', { name: 'Condizioni' }).click();
    await pagina.getByRole('heading', { name: 'Cosa non può garantire' }).waitFor();
    assert.deepEqual(errori, []);
  });

  it('«Cancella il mio conto» chiede la conferma scritta ed elimina tutto', async () => {
    await padrone.goto(`${p.url}/impostazioni#account`);
    await padrone.getByRole('button', { name: 'Cancella il mio conto' }).click();
    const f = padrone.getByRole('dialog', { name: 'Cancella il tuo conto' });
    await f.getByRole('radio', { name: /^Subito/ }).check();
    const via = f.getByRole('button', { name: 'Cancella tutto adesso' });
    assert.equal(await via.isDisabled(), true, 'serve la parola scritta');
    await f.getByLabel('Scrivi «cancella» per confermare').fill('cancella');
    await via.click();
    await padrone.getByRole('heading', { name: /Cerca una volta sola/ }).waitFor();
    const n = await p.db.uno<{ n: number }>(`select (select count(*) from utenti where nome = 'Andrea')::int + (select count(*) from ricerche)::int + (select count(*) from riscontri)::int + (select count(*) from canali where indirizzo in ('andrea@prova.it', 'amica@esempio.it'))::int as n`);
    assert.equal(n!.n, 0);
  });
});
