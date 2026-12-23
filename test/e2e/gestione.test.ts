// 0.7.0, chi gestisce Scoutly e chi lo usa, davanti a due schermi: verifica in due passaggi, funzioni spente e riaccese, marketplace fermato per tutti,
// segnalazioni con risposta, comunicazioni, manutenzione, sospensione, ruoli, copie di sicurezza, registro.

import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { aggiornaSpec } from '../../src/condiviso/spec.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { codice, passoDi } from '../../src/server/totp.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

/** Un'immagine vera di un punto: basta a provare che lo screenshot arriva. */
const PUNTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('Chi gestisce e chi usa', () => {
  let p: Palco;
  let capo: Page;
  let lei: Page;
  let errori: string[][];
  let segreto = '';
  let riserva: string[] = [];
  const cartella = mkdtempSync(join(tmpdir(), 'scoutly-copie-'));
  const uno = <T extends object>(sql: string): Promise<T> => p.db.uno<T>(sql) as Promise<T>;
  const parte = async (nome: string): Promise<void> => { await capo.getByRole('navigation', { name: 'Parti del pannello' }).getByRole('link', { name: nome }).click(); };

  before(async () => {
    p = await palco({ env: { INITIAL_ADMIN_EMAIL: 'andrea@prova.it', SCOUTLY_2FA_GESTORI: 'obbligatoria', COPIE_CARTELLA: cartella } });
    p.vinted.annunci = [{ id: 1, titolo: 'Terrorscape', prezzo: 40 }];
    const a = await p.finestra();
    await p.entra(a.pagina);
    p.google.persona = { sub: '2002', email: 'bianca@prova.it', nome: 'Bianca' };
    const b = await p.finestra();
    await p.entra(b.pagina);
    [capo, lei, errori] = [a.pagina, b.pagina, [a.errori, b.errori]];
    await salvaRicerca(p.ctx, (await uno<{ id: string }>(`select id from utenti where nome = 'Bianca'`)).id, { spec: aggiornaSpec({ nome: 'Terrorscape', fonti: ['vinted'] }) });
  });
  after(async () => { await p.smonta(); rmSync(cartella, { recursive: true, force: true }); });

  it('chi non gestisce non vede il pannello, nemmeno scrivendo l\'indirizzo o chiamando il server', async () => {
    await lei.goto(`${p.url}/impostazioni`);
    await lei.getByRole('heading', { name: 'Impostazioni', level: 1 }).waitFor();
    assert.equal(await lei.getByRole('link', { name: 'Gestione' }).count(), 0);
    await lei.goto(`${p.url}/admin`);
    await lei.getByRole('heading', { name: 'Questa pagina è di chi gestisce Scoutly' }).waitFor();
    assert.match((await lei.locator('.vuoto').textContent())!, /Sei entrato con bianca@prova\.it, che non è tra i gestori/);
    assert.equal(await lei.getByRole('link', { name: 'Gestione' }).count(), 0);
    await foto(lei, 'gestione-non-gestore');
    const stati = await lei.evaluate(async () => Promise.all(['panoramica', 'persone', 'copie', 'registro', 'bandiere'].map(async (x) => (await fetch(`/api/gestione/${x}`)).status)));
    assert.deepEqual([...new Set(stati)], [403]);
    errori[1]!.length = 0;
  });

  it('chi gestisce ma è entrato con un\'altra email lo capisce, cambia account e trova «Gestione» nelle Impostazioni', async () => {
    p.google.persona = { sub: '3003', email: 'andrea.personale@prova.it', nome: 'Andrea' };
    const f = await p.finestra();
    await p.entra(f.pagina);
    await f.pagina.goto(`${p.url}/gestione`);
    await f.pagina.getByText('Sei entrato con andrea.personale@prova.it, che non è tra i gestori.').waitFor();
    await f.pagina.getByRole('button', { name: 'Entra con un\'altra email' }).click();
    p.google.persona = { sub: '1001', email: 'andrea@prova.it', nome: 'Andrea' };
    await f.pagina.getByRole('link', { name: 'Entra con Google' }).first().click();
    await f.pagina.getByRole('heading', { level: 1, name: /Ciao/ }).waitFor();
    await f.pagina.goto(`${p.url}/impostazioni`);
    await f.pagina.locator('#pagina').getByRole('link', { name: 'Gestione' }).click();
    await f.pagina.getByRole('heading', { name: 'Prima accendi la verifica in due passaggi' }).waitFor();
    await f.contesto.close();
    await p.db.q(`delete from utenti where email = 'andrea.personale@prova.it'`);
  });

  it('il primo gestore viene dalla configurazione, e il pannello si apre solo con la verifica in due passaggi', async () => {
    await capo.goto(`${p.url}/admin`);
    await capo.getByRole('heading', { name: 'Prima accendi la verifica in due passaggi' }).waitFor();
    assert.equal(await capo.evaluate(async () => (await fetch('/api/gestione/persone')).status), 403, 'il server non si fida della pagina');
    await capo.getByRole('button', { name: /^Accendi|^Comincia|verifica/i }).first().click();
    await capo.getByRole('img', { name: 'Codice QR da inquadrare con l\'app dei codici' }).waitFor();
    segreto = (await capo.locator('.passaggi code').textContent())!.replace(/\s/g, '');
    await foto(capo, 'gestione-due-passaggi');
    const campo = capo.getByLabel('Codice dell\'app');
    await campo.fill('000000');
    await capo.getByRole('button', { name: 'Accendi la verifica' }).click();
    await capo.getByText(/Codice sbagliato|non è giusto|Riprova/i).first().waitFor();
    await campo.fill(codice(segreto, passoDi(p.orologio.ora())));
    await capo.getByRole('button', { name: 'Accendi la verifica' }).click();
    await capo.getByText('È accesa. Salva questi codici di riserva:').waitFor();
    riserva = await capo.locator('.codici code').allTextContents();
    assert.ok(riserva.length >= 6 && new Set(riserva).size === riserva.length);
    await capo.getByRole('button', { name: 'Li ho salvati' }).click();
    await capo.getByRole('heading', { name: 'Il server' }).waitFor();
    // Nel database il segreto è cifrato e i codici di riserva sono impronte.
    const u = await uno<{ s: string; r: string[] }>(`select totp_segreto as s, totp_riserva as r from utenti where nome = 'Andrea'`);
    assert.ok(!u.s.includes(segreto) && !riserva.some((x) => u.r.includes(x)));
    await foto(capo, 'gestione-panoramica', true);
    assert.deepEqual(await sborda(capo), []);
    errori[0]!.length = 0;
  });

  it('una funzione si spegne senza pubblicare: sparisce per tutti e il server la rifiuta; la community resta bloccata', async () => {
    await lei.goto(`${p.url}/ricerche`);
    await lei.locator('.ricerca-link').first().click();
    await lei.getByRole('button', { name: 'Condividi' }).first().waitFor();
    await parte('Funzioni e manutenzione');
    assert.equal(await capo.getByRole('switch', { name: 'Bacheca pubblica' }).isDisabled(), true);
    await capo.getByRole('switch', { name: /Condivision/ }).click();
    await capo.getByText(/^Spenta: «/).waitFor();
    await lei.reload();
    await lei.getByRole('heading', { level: 1, name: 'Terrorscape' }).waitFor();
    assert.equal(await lei.getByRole('button', { name: 'Condividi' }).count(), 0);
    assert.ok([403, 404, 409, 503].includes(await lei.evaluate(async () => (await fetch('/api/condivisioni', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status)));
    await capo.getByRole('switch', { name: /Condivision/ }).click();
    await capo.getByText(/^Accesa: «/).waitFor();
    await lei.reload();
    await lei.getByRole('button', { name: 'Condividi' }).first().waitFor();
    errori[1]!.length = 0;
  });

  it('un marketplace si spegne per tutti con un motivo che le persone leggono, e resta spento finché non si riaccende', async () => {
    await parte('Marketplace');
    const vinted = capo.getByRole('region', { name: 'Vinted' });
    await vinted.getByRole('button', { name: 'Spegni per tutti' }).click();
    const f = capo.getByRole('dialog', { name: 'Spegni Vinted per tutti' });
    await f.getByLabel('Motivo').fill('Controllo un problema di lettura');
    await f.getByRole('button', { name: 'Spegni', exact: true }).click();
    await vinted.getByText('Spento per tutti').waitFor();
    await foto(capo, 'gestione-marketplace', true);
    await lei.goto(`${p.url}/impostazioni#marketplace`);
    await lei.locator('.market', { hasText: 'Vinted' }).getByText(/Controllo un problema di lettura/).waitFor();
    assert.ok((await uno<{ s: Date | null }>(`select sospesa_il as s from fonti where id = 'vinted'`)).s);
    await vinted.getByRole('button', { name: 'Riaccendi' }).click();
    await vinted.getByText('Funziona', { exact: true }).waitFor();
  });

  it('una segnalazione con screenshot arriva a chi gestisce, la risposta torna tra le notifiche e la conversazione resta', async () => {
    await lei.goto(`${p.url}/supporto`);
    await lei.getByLabel('Di cosa si tratta').selectOption({ index: 1 });
    await lei.getByLabel('In poche parole').fill('Non arrivano gli avvisi');
    await lei.getByLabel('Cosa hai fatto, cosa ti aspettavi, cosa è successo').fill('Ho collegato Telegram ma non arriva niente. <script>alert(1)</script>');
    await lei.locator('input[type=file]').setInputFiles({ name: 'schermo.png', mimeType: 'image/png', buffer: PUNTO });
    await lei.getByRole('img', { name: 'L\'immagine che allego' }).waitFor();
    await lei.getByRole('button', { name: 'Invia' }).click();
    await lei.getByRole('heading', { level: 1, name: 'Non arrivano gli avvisi' }).waitFor({ timeout: 20_000 });
    await lei.getByText('Ho collegato Telegram ma non arriva niente. <script>alert(1)</script>').waitFor();
    await parte('Segnalazioni');
    await capo.getByRole('button', { name: 'Non arrivano gli avvisi' }).click();
    const f = capo.getByRole('dialog', { name: 'Segnalazione' });
    await f.getByRole('img', { name: 'Screenshot allegato' }).waitFor();
    await f.getByText('Diagnostica allegata').click();
    const allegata = (await f.locator('pre').textContent())!;
    assert.doesNotMatch(allegata, /bianca@prova\.it|Terrorscape|token|cookie/i, 'niente di personale nella diagnostica');
    await f.getByLabel('Risposta').fill('Apri il bot e premi Avvia: poi riprova.');
    await f.getByLabel('Stato').selectOption('in_attesa');
    await f.getByRole('button', { name: 'Invia' }).click();
    await capo.getByText('Aggiornata: la persona lo vede tra le notifiche').waitFor();
    await foto(capo, 'gestione-segnalazione');
    await f.getByRole('button', { name: 'Chiudi' }).click();
    await lei.goto(p.url);
    await lei.getByRole('button', { name: /^Notifiche: \d+ da leggere/ }).click();
    await lei.getByRole('dialog', { name: 'Notifiche' }).getByRole('button', { name: /segnalazione/i }).first().click();
    await lei.getByText('Apri il bot e premi Avvia: poi riprova.').waitFor();
    await lei.getByLabel('Aggiungi un messaggio').fill('Risolto, grazie!');
    await lei.getByRole('button', { name: 'Invia' }).click();
    await lei.getByText('Risolto, grazie!').waitFor();
    await foto(lei, 'gestione-segnalazione-persona');
    // Nessun altro la può leggere, nemmeno sapendo l'indirizzo.
    const id = new URL(lei.url()).pathname.split('/').at(-1);
    assert.equal(await capo.evaluate(async (x) => (await fetch(`/api/segnalazioni/${x}`)).status, id), 404);
    errori[0]!.length = 0;
  });

  it('una comunicazione si vede in cima, si chiude con la X e non torna', async () => {
    await parte('Comunicazioni');
    await capo.getByLabel('Titolo').fill('Domani arriva una novità');
    await capo.getByRole('button', { name: 'Pubblica' }).click();
    await capo.getByText('Domani arriva una novità').first().waitFor();
    await lei.goto(`${p.url}/ricerche`);
    const striscia = lei.locator('.striscia', { hasText: 'Domani arriva una novità' });
    await striscia.waitFor();
    await striscia.getByRole('button', { name: /^Chiudi/ }).click();
    await striscia.waitFor({ state: 'detached' });
    await lei.reload();
    await lei.getByText('Terrorscape').first().waitFor();
    assert.equal(await striscia.count(), 0);
  });

  it('manutenzione: gli altri vedono la pagina con il messaggio e la vera ora, chi gestisce continua; alla fine si riapre', async () => {
    await parte('Funzioni e manutenzione');
    await capo.getByRole('switch', { name: /manutenzione/i }).click();
    const f = capo.getByRole('dialog');
    await f.getByLabel('Messaggio per le persone').fill('Sposto il database, dieci minuti.');
    await f.getByRole('button', { name: 'Accendi adesso' }).click();
    await capo.getByText('Manutenzione in corso.').waitFor();
    await lei.goto(`${p.url}/ricerche`);
    await lei.getByRole('heading', { name: 'Scoutly è in manutenzione' }).waitFor();
    await lei.getByText('Sposto il database, dieci minuti.').waitFor();
    await foto(lei, 'gestione-manutenzione');
    assert.equal(await lei.evaluate(async () => (await fetch('/api/ricerche')).status), 503, 'il blocco è del server');
    await capo.getByRole('switch', { name: /manutenzione/i }).click();
    await capo.getByText('Manutenzione in corso.').waitFor({ state: 'detached' });
    await lei.getByRole('button', { name: 'Controlla adesso' }).click();
    await lei.getByText('Terrorscape').first().waitFor();
    errori[1]!.length = 0;
  });

  it('sola lettura: si guarda tutto ma non si salva, e lo si legge', async () => {
    await capo.getByRole('switch', { name: /sola lettura/i }).click();
    await capo.getByRole('dialog').getByRole('button', { name: 'Accendi adesso' }).click();
    await lei.reload();
    await lei.getByText('Scoutly è in sola lettura.').waitFor();
    await lei.getByRole('switch', { name: 'Terrorscape attiva' }).click();
    await lei.waitForTimeout(400);
    assert.equal((await uno<{ s: string }>(`select stato as s from ricerche where titolo = 'Terrorscape'`)).s, 'attiva');
    await capo.getByRole('switch', { name: /sola lettura/i }).click();
    await capo.getByText(/^Spenta: «/).first().waitFor();
    errori[1]!.length = 0;
  });

  it('sospendere una persona ferma tutto e glielo dice; riattivarla rimette tutto com\'era', async () => {
    await parte('Persone');
    await capo.getByRole('button', { name: 'Bianca' }).click();
    const f = capo.getByRole('dialog', { name: 'Persona' });
    assert.equal(await f.getByText('Terrorscape').count(), 0, 'le parole cercate non si vedono');
    await f.getByLabel('Sospendi, con il motivo che leggerà').fill('Verifica in corso');
    await f.getByRole('button', { name: 'Sospendi' }).click();
    await f.getByText(/^Sospesa/).first().waitFor();
    await lei.goto(p.url);
    await lei.getByRole('heading', { name: 'Il tuo conto è sospeso' }).waitFor();
    await lei.getByText('Verifica in corso').waitFor();
    await f.getByRole('button', { name: 'Riattiva' }).click();
    await f.getByLabel('Sospendi, con il motivo che leggerà').waitFor();
    // Diventa moderatrice: vede la panoramica e le segnalazioni, non il resto.
    await f.getByLabel('Ruolo').selectOption('moderatore');
    await capo.getByText('Ruolo cambiato').waitFor();
    await f.getByRole('button', { name: 'Chiudi' }).click();
    await lei.goto(`${p.url}/ricerche`);
    await lei.getByText('Terrorscape').first().waitFor();
    assert.equal(await lei.evaluate(async () => (await fetch('/api/gestione/persone')).status), 403);
    errori[1]!.length = 0;
  });

  it('una copia di sicurezza si fa dal pannello, è cifrata, si verifica e si scarica', async () => {
    await parte('Copie di sicurezza');
    await capo.getByRole('button', { name: 'Fai una copia adesso' }).click();
    await capo.getByText('Copia fatta').waitFor({ timeout: 40_000 });
    const [nome] = readdirSync(cartella);
    const dentro = readFileSync(join(cartella, nome!)).toString('latin1');
    assert.ok(!dentro.includes('bianca@prova.it') && !dentro.includes('Terrorscape'), 'cifrata');
    // Quella automatica dell'avvio può esserci già, provata da sola: qui si prova quella appena fatta.
    await capo.getByRole('row', { name: /A mano/ }).getByRole('button', { name: 'Verifica' }).click();
    await capo.getByRole('row', { name: /A mano/ }).locator('.bollo-bene').waitFor({ timeout: 40_000 });
    assert.ok((await uno<{ v: Date | null }>(`select verificata_il as v from copie where motivo = 'a_mano'`)).v, 'ripristinata in un database vuoto e contata');
    const [scarico] = await Promise.all([capo.waitForEvent('download'), capo.getByRole('button', { name: 'Scarica una copia' }).click()]);
    assert.match(scarico.suggestedFilename(), /\.copia$/);
    assert.ok(!readFileSync((await scarico.path())!).toString('latin1').includes('bianca@prova.it'));
    await foto(capo, 'gestione-copie');
    assert.deepEqual(await sborda(capo), []);
  });

  it('il registro dice chi ha fatto cosa, senza segreti; e un accesso nuovo richiede di nuovo il codice', async () => {
    await parte('Registri');
    await capo.getByRole('heading', { name: 'Registro del pannello' }).waitFor();
    const testo = (await capo.locator('.pannello').textContent())!;
    for (const x of [/andrea@prova\.it/, /sospe/, /MAINTENANCE_MODE/, /persona: ruolo/, /copie: fatta/]) assert.match(testo, x);
    assert.ok(!testo.includes(segreto) && !riserva.some((x) => testo.includes(x)));
    await foto(capo, 'gestione-registri');
    await capo.goto(`${p.url}/impostazioni#account`);
    p.google.persona = { sub: '1001', email: 'andrea@prova.it', nome: 'Andrea' };
    await capo.getByRole('button', { name: 'Il tuo profilo' }).last().click();
    await capo.getByRole('button', { name: 'Esci' }).last().click();
    await capo.getByRole('link', { name: 'Entra con Google' }).first().click();
    await capo.getByRole('heading', { level: 1, name: /Ciao/ }).waitFor();
    await capo.goto(`${p.url}/gestione`);
    await capo.getByRole('heading', { name: 'Conferma che sei tu' }).waitFor();
    const campo = capo.getByLabel('Codice dell\'app, o uno di riserva');
    await campo.fill('123456');
    await capo.getByRole('button', { name: 'Entra nel pannello' }).click();
    await capo.waitForTimeout(300);
    assert.equal(await capo.getByRole('heading', { name: 'Conferma che sei tu' }).count(), 1);
    await campo.fill(riserva[0]!);
    await capo.getByRole('button', { name: 'Entra nel pannello' }).click();
    await capo.getByRole('heading', { name: 'Il server' }).waitFor();
    assert.equal((await uno<{ n: number }>(`select cardinality(totp_riserva) as n from utenti where nome = 'Andrea'`)).n, riserva.length - 1, 'un codice di riserva vale una volta');
    errori[0]!.length = 0;
  });

  it('il pannello sul telefono: ogni parte sta nello schermo', async () => {
    const t = await p.finestra({ telefono: true });
    await t.contesto.addCookies(await capo.context().cookies());
    for (const x of ['panoramica', 'segnalazioni', 'marketplace', 'persone', 'funzioni', 'comunicazioni', 'collegamenti', 'copie', 'consumi', 'registri', 'conservazione']) {
      await t.pagina.goto(`${p.url}/gestione/${x}`);
      await t.pagina.locator('.pannello .riquadro, .pannello .blocco').first().waitFor();
      await t.pagina.waitForFunction(() => !document.querySelector('.attesa'));
      assert.deepEqual(await sborda(t.pagina), [], x);
    }
    assert.deepEqual(t.errori, []);
    await t.contesto.close();
  });

  it('niente errori nella console', () => { assert.deepEqual(errori, [[], []]); });
});
