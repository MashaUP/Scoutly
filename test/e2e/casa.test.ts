// La prova sul proprio computer: niente accesso, tutto da configurare dalla pagina.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { VERSIONE } from '../aiuti.ts';
import { TOKEN_FINTO } from '../finti/telegram.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

let p: Palco;
let pagina: Page;
let errori: string[];

describe('A casa', () => {
  before(async () => {
    p = await palco({ modo: 'casa', env: { TELEGRAM_TOKEN: '', GMAIL_INDIRIZZO: '', GMAIL_PASSWORD: '' } });
    ({ pagina, errori } = await p.finestra());
    p.vinted.annunci = [{ id: 1, titolo: 'HeroQuest italiano', prezzo: 60, categoria: 4881 }];
  });
  after(() => p.smonta());

  it('si apre subito, senza accesso e senza «Esci»', async () => {
    await pagina.goto(p.url);
    await pagina.getByRole('heading', { level: 1, name: /^Ciao!/ }).waitFor();
    await pagina.getByRole('button', { name: 'Salta la visita' }).click();
    await pagina.getByRole('button', { name: 'Il tuo profilo' }).last().click();
    assert.equal(await pagina.getByRole('button', { name: 'Esci' }).count(), 0);
    await pagina.keyboard.press('Escape');
    await pagina.goto(`${p.url}/impostazioni#account`);
    await pagina.getByLabel('Come ti chiamo').fill('Andrea');
    await pagina.getByRole('button', { name: 'Salva' }).click();
    await pagina.getByText('Il tuo Scoutly').waitFor({ state: 'detached' });
    await foto(pagina, 'casa-account');
  });

  it('il bot di Telegram si collega dalla pagina, e un codice sbagliato si capisce', async () => {
    await pagina.goto(`${p.url}/gestione/collegamenti`);
    const campo = pagina.getByLabel('Codice del bot');
    await campo.fill('non è un codice');
    await pagina.getByRole('button', { name: 'Collega il bot' }).click();
    await pagina.getByText(/Non sembra il codice di un bot/).waitFor();
    await campo.fill('999999999:AAQuestoNonEsisteDavveroDavveroDavvero');
    await pagina.getByRole('button', { name: 'Collega il bot' }).click();
    await pagina.getByText(/Telegram non riconosce questo codice/).waitFor();
    await campo.fill(TOKEN_FINTO);
    await pagina.getByRole('button', { name: 'Collega il bot' }).click();
    await pagina.getByRole('link', { name: '@ScoutlyProvaBot' }).waitFor();
    // Nel database resta cifrato.
    const v = await p.db.uno<{ valore: string; cifrato: boolean }>(`select valore, cifrato from impostazioni where chiave = 'telegram_token'`);
    assert.equal(v!.cifrato, true);
    assert.equal(v!.valore.includes('AAFinto'), false);
    await foto(pagina, 'casa-gestione', true);
  });

  it('una ricerca per categoria, con l\'elenco che arriva dalla prima lettura', async () => {
    await pagina.getByRole('button', { name: 'Nuova ricerca' }).first().click();
    const f = pagina.getByRole('dialog', { name: 'Nuova ricerca' });
    await f.getByRole('tab', { name: 'Categoria' }).click();
    await f.getByText('L\'elenco completo arriva con la prima lettura di Vinted.').waitFor();
    await f.getByRole('button', { name: 'Hobby e collezionismo' }).click();
    await f.getByRole('button', { name: 'Anteprima risultati' }).click();
    await f.getByRole('button', { name: 'Corrispondenze precise 1' }).waitFor({ timeout: 15_000 });
    await f.getByText('È nella categoria scelta').waitFor();
    await f.getByRole('button', { name: 'Cambia' }).click();
    await f.getByLabel('Categoria').fill('giochi da t');
    await f.getByRole('button', { name: 'Giochi da tavolo con miniature' }).waitFor();
    await f.getByRole('button', { name: /^Giochi da tavolo(?! con)/ }).click();
    await f.getByText('Hai cambiato cosa cercare: questi numeri sono di prima.').waitFor();
    await f.getByRole('button', { name: 'Attiva senza anteprima' }).click();
    await pagina.getByRole('heading', { level: 1, name: /Giochi da tavolo/ }).waitFor();
  });

  it('il report si copia e non contiene niente di personale', async () => {
    await pagina.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: p.url });
    await pagina.getByRole('button', { name: 'Copia il report' }).click();
    await pagina.getByText('Report copiato').waitFor();
    const t = await pagina.evaluate(() => navigator.clipboard.readText());
    const r = JSON.parse(t) as Record<string, unknown>;
    assert.deepEqual([r.app, r.versione, r.pagina, r.modo], ['Scoutly', VERSIONE, VERSIONE, 'casa']);
    assert.doesNotMatch(t, /Andrea|Giochi da tavolo|HeroQuest|AAFinto|chiave/i);
  });

  it('se il server è più nuovo della pagina, lo dice', async () => {
    await pagina.getByRole('button', { name: 'Cerca aggiornamento' }).click();
    await pagina.getByText('Hai già l\'ultima').waitFor();
    await pagina.route('**/version.json', (r) => r.fulfill({ json: { version: '99.0.0', date: '2026-12-20', notes: ['Arriva eBay'] } }));
    await pagina.getByRole('button', { name: 'Hai già l\'ultima' }).click();
    await pagina.getByText('C\'è la 99.0.0: Arriva eBay').waitFor();
  });

  it('un altro sito non può usare Scoutly di casa', async () => {
    const porta = new URL(p.url).port;
    const { request } = await import('node:http');
    const stato = (host: string, metodo = 'GET', origine?: string): Promise<number> => new Promise((r) => { const q = request({ host: '127.0.0.1', port: porta, path: '/api/io', method: metodo, headers: { host, ...(origine ? { origin: origine, 'content-type': 'application/json' } : {}) } }, (s) => { s.resume(); r(s.statusCode!); }); q.end(metodo === 'GET' ? undefined : '{}'); });
    assert.equal(await stato(`localhost:${porta}`), 200);
    assert.equal(await stato('sito-cattivo.it'), 421, 'un nome che punta a questo computer');
    assert.equal(await stato(`localhost:${porta}`, 'PUT', 'https://sito-cattivo.it'), 403, 'una pagina aperta altrove');
    assert.deepEqual([errori, await sborda(pagina)], [[], []]);
  });
});
