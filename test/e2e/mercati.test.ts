// La 0.3.0 dall'interfaccia: ricerca su più marketplace con regole proprie, gruppi e azioni su più ricerche,
// ricerca globale ed esportazione, azioni sugli annunci, pausa e riepilogo degli avvisi, chiavi di eBay.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { aggiornaSpec } from '../../src/condiviso/spec.ts';
import { controllaPosta } from '../../src/server/motore/posta.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

const FOTO = 'https://images1.vinted.net/t/prova/310x430/x.webp?forma=scatola';
let p: Palco;
let pagina: Page;
let errori: string[];

describe('Più marketplace', () => {
  before(async () => {
    p = await palco({ env: { SCOUTLY_GESTORI: 'andrea@prova.it' } });
    let id = 8_300_000_000;
    const a = (titolo: string, prezzo: number) => ({ id: ++id, titolo, prezzo, foto: `${FOTO}&n=${id}` });
    p.vinted.annunci = [a('Eldritch Horror completo ITA', 38), a('Eldritch Horror espansione', 20), a('Eldritch Horror base', 45)];
    p.ebay.oggetti = [{ id: 'v1|501|0', titolo: 'Eldritch Horror gioco da tavolo', prezzo: 55 }, { id: 'v1|502|0', titolo: 'Eldritch Horror asta', prezzo: 25, asta: true, offerta: 25 }];
    ({ pagina, errori } = await p.finestra());
    await p.entra(pagina);
  });
  after(() => p.smonta());

  it('una ricerca su Vinted, eBay e Wallapop, con prezzo e regole proprie di eBay', async () => {
    await pagina.getByRole('button', { name: 'Nuova ricerca' }).first().click();
    const f = pagina.getByRole('dialog', { name: 'Nuova ricerca' });
    await f.getByLabel('Cosa cerchi').fill('Eldritch Horror');
    await f.getByLabel('Prezzo massimo').fill('40');
    await f.getByRole('checkbox', { name: /^eBay/ }).check();
    await f.getByRole('checkbox', { name: /^Wallapop/ }).check();
    const ebay = f.locator('.scelta-mercato', { hasText: 'Regole per eBay' });
    await ebay.getByRole('button', { name: /Regole per eBay/ }).click();
    await ebay.getByLabel('Prezzo massimo').fill('60');
    await ebay.getByLabel('Tipo di vendita').selectOption('subito');
    await ebay.getByRole('button', { name: /Regole per eBay: fino a 60\s€/ }).waitFor();
    assert.match((await f.getByLabel('Riepilogo').textContent())!, /eBayfino a 60\s€.*solo «Compralo subito»/);
    await f.getByRole('link', { name: 'Apri la ricerca su Wallapop' }).waitFor();
    assert.equal(await f.getByRole('link', { name: 'Apri la ricerca su Wallapop' }).getAttribute('href'), 'https://it.wallapop.com/search?keywords=Eldritch+Horror&max_sale_price=40&order_by=newest');
    await f.getByRole('button', { name: 'Anteprima risultati' }).click();
    // Vinted applica il prezzo (il 45 € non arriva); eBay con «solo Compralo subito» non restituisce l'asta.
    await f.getByText('Vinted: 2 da segnalare su 2 · eBay: 1 da segnalare su 1').waitFor({ timeout: 20_000 });
    await foto(pagina, 'mercati-anteprima');
    assert.deepEqual(await sborda(pagina), []);
    await f.getByRole('button', { name: 'Attiva la ricerca' }).click();
    await f.waitFor({ state: 'detached' });
    await pagina.locator('.mercato-ricerca', { hasText: 'eBay' }).getByText(/fino a 60\s€, solo nel titolo, solo «Compralo subito»/).waitFor();
    const s = aggiornaSpec((await p.db.uno<{ spec: unknown }>('select spec from ricerche'))!.spec);
    assert.deepEqual([s.fonti, s.prezzoA, s.mercati], [['vinted', 'ebay', 'wallapop'], 4000, { ebay: { prezzoA: 6000, vendita: 'subito' } }]);
    await foto(pagina, 'mercati-ricerca');
  });

  it('nella ricerca si vede da dove arriva ogni annuncio, con la priorità', async () => {
    await pagina.getByRole('article', { name: 'Eldritch Horror gioco da tavolo' }).locator('.mercato', { hasText: 'eBay' }).waitFor({ timeout: 20_000 });
    const scheda = pagina.getByRole('article', { name: 'Eldritch Horror gioco da tavolo' });
    await scheda.getByText('Priorità alta').waitFor();
    await scheda.getByText(/Dati di eBay delle \d{1,2}:\d{2}/).waitFor();
    assert.equal(await scheda.getByRole('link', { name: 'Apri su eBay' }).getAttribute('href'), 'https://www.ebay.it/itm/501');
  });

  it('gruppi, scelta di più ricerche, pausa e spostamento insieme, duplicato e storico', async () => {
    await pagina.getByRole('button', { name: 'Duplica' }).click();
    await pagina.getByText('Copia creata, in pausa: modificala e attivala').waitFor();
    await pagina.getByRole('heading', { level: 1, name: 'Eldritch Horror (copia)' }).waitFor();
    await pagina.getByRole('link', { name: 'Ricerche' }).first().click();
    await pagina.getByRole('button', { name: 'Gruppi' }).click();
    await pagina.getByLabel('Nome del nuovo gruppo').fill('Giochi da tavolo');
    await pagina.getByRole('button', { name: 'Crea' }).click();
    await pagina.getByText('Gruppo creato').waitFor();
    await pagina.getByRole('checkbox', { name: 'Scegli tutte' }).check();
    const barra = pagina.getByRole('toolbar', { name: 'Azioni sulle ricerche scelte' });
    await barra.getByText('2 scelte').waitFor();
    await foto(pagina, 'mercati-barra');
    await barra.getByLabel('Sposta nel gruppo').selectOption({ label: 'Giochi da tavolo' });
    await pagina.getByText('Ricerche spostate').waitFor();
    await pagina.getByRole('heading', { level: 2, name: /Giochi da tavolo/ }).waitFor();
    await pagina.getByRole('checkbox', { name: 'Scegli tutte' }).check();
    await pagina.getByRole('toolbar', { name: 'Azioni sulle ricerche scelte' }).getByRole('button', { name: 'Pausa' }).click();
    await pagina.getByText('Ricerche in pausa').waitFor();
    assert.deepEqual((await p.db.q<{ stato: string }>('select distinct stato from ricerche')).map((r) => r.stato), ['pausa']);
    await pagina.getByRole('checkbox', { name: 'Scegli tutte' }).check();
    await pagina.getByRole('toolbar', { name: 'Azioni sulle ricerche scelte' }).getByRole('button', { name: 'Riattiva' }).click();
    await pagina.getByText('Ricerche riattivate').waitFor();
    // La ricerca originale (la copia nasce in pausa: per lei la pausa non cambia niente e non finisce nello storico).
    await pagina.locator('.ricerca-link', { has: pagina.locator('strong', { hasText: /Eldritch Horror$/ }) }).click();
    await pagina.getByRole('button', { name: 'Storico delle modifiche' }).click();
    await pagina.locator('.storico').getByText('Gruppo: Giochi da tavolo').waitFor();
    assert.match((await pagina.locator('.storico').textContent())!, /Riattivata.*Messa in pausa.*Gruppo: Giochi da tavolo.*Creata/s);
    assert.deepEqual(await sborda(pagina), []);
  });

  it('ricerca globale: testo, marketplace, ordine; esportazione senza eBay', async () => {
    await pagina.getByRole('link', { name: 'Alert' }).first().click();
    await pagina.getByRole('tab', { name: 'Tutti' }).click();
    await pagina.getByRole('searchbox', { name: 'Cerca nei titoli' }).fill('completo');
    // Il filtro parte dopo una breve pausa e la lista si aggiorna dopo la risposta: si aspetta il risultato, non si conta subito
    // (su GitHub, più lento, il conto immediato trovava ancora la lista di prima).
    await pagina.waitForURL(/testo=completo/);
    await pagina.getByRole('article', { name: 'Eldritch Horror gioco da tavolo' }).waitFor({ state: 'detached' });
    await pagina.getByRole('article', { name: 'Eldritch Horror completo ITA' }).waitFor();
    await pagina.getByRole('button', { name: 'Togli i filtri' }).first().click();
    await pagina.getByLabel('Marketplace').selectOption('ebay');
    // Stessa attesa: l'annuncio di eBay c'era già, quello di Vinted deve sparire.
    await pagina.getByRole('article', { name: 'Eldritch Horror completo ITA' }).waitFor({ state: 'detached' });
    await pagina.getByRole('article', { name: 'Eldritch Horror gioco da tavolo' }).waitFor();
    await pagina.getByLabel('Marketplace').selectOption('');
    await pagina.getByLabel('Ordina').selectOption('-prezzo');
    await pagina.waitForFunction(() => [...document.querySelectorAll('.scheda-titolo')].map((x) => x.textContent).join('|') === 'Eldritch Horror gioco da tavolo|Eldritch Horror completo ITA|Eldritch Horror espansione');
    await foto(pagina, 'mercati-alert');
    const [scarico] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('link', { name: 'CSV' }).click()]);
    assert.match(scarico.suggestedFilename(), /^scoutly-annunci-\d{4}-\d{2}-\d{2}\.csv$/);
    const testo = readFileSync((await scarico.path())!, 'utf8');
    assert.match(testo, /Eldritch Horror completo ITA;38,00;EUR;Vinted/);
    assert.doesNotMatch(testo, /eBay|gioco da tavolo/);
  });

  it('ignorare, etichette e acquistato dal menu dell\'annuncio', async () => {
    const scheda = pagina.getByRole('article', { name: 'Eldritch Horror completo ITA' });
    await scheda.getByRole('button', { name: /Altre azioni per/ }).click();
    await scheda.getByRole('menuitem', { name: 'Etichette' }).click();
    await scheda.getByRole('button', { name: '+ Da valutare' }).click();
    await scheda.locator('.chip-tag', { hasText: 'Da valutare' }).waitFor();
    await scheda.getByRole('button', { name: 'Fatto' }).click();
    await scheda.getByRole('button', { name: /Altre azioni per/ }).click();
    await scheda.getByRole('menuitem', { name: 'Ignora' }).click();
    await pagina.getByText('Ignorato: non lo vedrai più negli elenchi').waitFor();
    await scheda.waitFor({ state: 'detached' });
    await pagina.getByRole('tab', { name: 'Ignorati' }).click();
    const ignorato = pagina.getByRole('article', { name: 'Eldritch Horror completo ITA' });
    await ignorato.getByText('Ignorato', { exact: true }).waitFor();
    await ignorato.getByRole('button', { name: /Altre azioni per/ }).click();
    await ignorato.getByRole('menuitem', { name: 'Rimetti tra gli annunci' }).click();
    await ignorato.waitFor({ state: 'detached' });
    await pagina.getByRole('tab', { name: 'Tutti' }).click();
    const comprato = pagina.getByRole('article', { name: 'Eldritch Horror completo ITA' });
    await comprato.getByRole('button', { name: /Altre azioni per/ }).click();
    await comprato.getByRole('menuitem', { name: 'Segna come acquistato' }).click();
    await pagina.getByText('Segnato come acquistato').waitFor();
    await pagina.getByRole('tab', { name: 'Acquistati' }).click();
    await pagina.getByRole('article', { name: 'Eldritch Horror completo ITA' }).getByText('Acquistato', { exact: true }).waitFor();
    await pagina.waitForFunction(() => document.querySelectorAll('article').length === 1);
    assert.deepEqual(await p.db.uno(`select r.tag, r.ignorato_il is null as rimesso, r.acquistato_il is not null as comprato from riscontri r join annunci a on a.id = r.annuncio_id where a.titolo = 'Eldritch Horror completo ITA'`), { tag: ['Da valutare'], rimesso: true, comprato: true });
  });

  it('pausa degli avvisi e riepilogo del giorno dalle impostazioni', async () => {
    await pagina.goto(`${p.url}/impostazioni#avvisi`);
    await pagina.getByRole('button', { name: 'Per un\'ora' }).click();
    await pagina.getByText('In pausa', { exact: true }).waitFor();
    await pagina.getByRole('switch', { name: 'Riepilogo del giorno' }).click();
    await pagina.getByText('Salvato').first().waitFor();
    await pagina.getByLabel('alle').last().selectOption('20');
    await foto(pagina, 'mercati-impostazioni', true);
    await pagina.waitForFunction(() => true);
    const u = (await p.db.uno<{ ferme: Date | null; ora: number | null }>('select notifiche_ferme_fino as ferme, riepilogo_ora as ora from utenti'))!;
    assert.ok(u.ferme && u.ferme.getTime() > Date.now());
    await pagina.getByRole('button', { name: 'Riprendi adesso' }).click();
    await pagina.getByText('Avvisi ripresi').waitFor();
    assert.deepEqual(await p.db.uno('select notifiche_ferme_fino, riepilogo_ora from utenti'), { notifiche_ferme_fino: null, riepilogo_ora: 20 });
  });

  it('chi gestisce vede eBay collegato, l\'indirizzo per eBay e lo stato dei marketplace', async () => {
    await pagina.goto(`${p.url}/gestione/collegamenti`);
    const blocco = pagina.locator('section', { has: pagina.getByRole('heading', { name: 'eBay' }) });
    await blocco.getByText('Collegato').waitFor();
    await blocco.getByText('Chiavi impostate sul server.').waitFor();
    assert.equal(await blocco.locator('.copia code').textContent(), `${p.url}/api/ebay/notifiche`);
    await blocco.getByText('Codice di verifica impostato sul server: eBay può confermare l\'indirizzo.').waitFor();
    await pagina.goto(`${p.url}/impostazioni#marketplace`);
    const righe = pagina.locator('.lista-market .market');
    await righe.first().waitFor();
    assert.deepEqual(await righe.locator('.mercato').allTextContents(), ['Vinted', 'eBay', 'Subito', 'Telegram', 'Wallapop']);
    await pagina.locator('.market', { hasText: 'Telegram' }).getByText('Collega il tuo account Telegram e scegli i gruppi.').waitFor();
    await pagina.locator('.market', { hasText: 'eBay' }).getByText('Attivo', { exact: true }).waitFor();
    await pagina.locator('.market', { hasText: 'Subito' }).getByText('Attivo', { exact: true }).waitFor();
    await pagina.locator('.market', { hasText: 'Wallapop' }).getByText('Solo link').waitFor();
    await foto(pagina, 'mercati-stati');
  });

  it('sul telefono il modulo a sezioni e la barra delle azioni stanno nello schermo', async () => {
    const t = await p.finestra({ telefono: true });
    await t.contesto.addCookies(await pagina.context().cookies());
    await t.pagina.goto(`${p.url}/?nuova=1`);
    const f = t.pagina.getByRole('dialog', { name: 'Nuova ricerca' });
    await f.getByLabel('Cosa cerchi').fill('Root');
    await f.getByRole('checkbox', { name: /^eBay/ }).check();
    await f.locator('.scelta-mercato', { hasText: 'Regole per eBay' }).getByRole('button', { name: /Regole per eBay/ }).click();
    await f.getByLabel('Tipo di vendita').waitFor();
    assert.deepEqual(await sborda(t.pagina), []);
    await foto(t.pagina, 'mercati-telefono-modulo', true);
    await t.pagina.goto(`${p.url}/ricerche`);
    await t.pagina.getByRole('checkbox', { name: 'Scegli tutte' }).check();
    await t.pagina.getByRole('toolbar', { name: 'Azioni sulle ricerche scelte' }).waitFor();
    assert.deepEqual(await sborda(t.pagina), []);
    await foto(t.pagina, 'mercati-telefono-barra');
    await t.pagina.goto(`${p.url}/alert?vista=avvisi`);
    await t.pagina.getByRole('button', { name: /Altri filtri/ }).click();
    await t.pagina.getByLabel('Priorità').waitFor();
    assert.deepEqual(await sborda(t.pagina), []);
    await foto(t.pagina, 'mercati-telefono-alert');
    assert.deepEqual(t.errori, []);
    await t.contesto.close();
  });

  it('niente errori nella console', () => {
    assert.deepEqual(errori, []);
  });
});

describe('eBay e Subito senza collegare niente', () => {
  let q: Palco;
  let schermo: Page;
  let sbagli: string[];
  before(async () => {
    q = await palco({ env: { SCOUTLY_GESTORI: 'andrea@prova.it', EBAY_CLIENT_ID: '', EBAY_CLIENT_SECRET: '', EBAY_TOKEN_VERIFICA: '' } });
    q.ebay.oggetti = [{ id: 'v1|701|0', titolo: 'Terrorscape gioco da tavolo', prezzo: 45 }, { id: 'v1|702|0', titolo: 'Terrorscape scatola vuota', prezzo: 10 }];
    ({ pagina: schermo, errori: sbagli } = await q.finestra());
    await q.entra(schermo);
  });
  after(() => q.smonta());

  it('una ricerca con eBay funziona senza collegare niente: Scoutly legge la pagina dei risultati', async () => {
    await schermo.getByRole('button', { name: 'Nuova ricerca' }).first().click();
    const f = schermo.getByRole('dialog', { name: 'Nuova ricerca' });
    await f.getByLabel('Cosa cerchi').fill('Terrorscape');
    await f.getByLabel('Prezzo massimo').fill('60');
    await f.getByRole('checkbox', { name: /^eBay/ }).check();
    await f.locator('.scelta-mercato', { hasText: 'eBay' }).getByText('Guarda da solo negli orari scelti').waitFor();
    await f.getByRole('button', { name: 'Anteprima risultati' }).click();
    await f.getByText('Terrorscape gioco da tavolo').waitFor({ timeout: 20_000 });
    assert.ok(q.ebay.pagineSito.length >= 1, 'la pagina dei risultati del sito');
    assert.equal(q.ebay.richieste.filter((x) => x.percorso.startsWith('/buy/') || x.percorso.startsWith('/identity/')).length, 0, 'niente chiavi, niente interfaccia ufficiale');
    await f.getByRole('button', { name: 'Attiva la ricerca' }).click();
    await f.waitFor({ state: 'detached' });
    await schermo.getByRole('article', { name: 'Terrorscape gioco da tavolo' }).locator('.mercato', { hasText: 'eBay' }).waitFor({ timeout: 20_000 });
    await foto(schermo, 'ebay-senza-chiavi');
  });

  it('anche Subito: la ricerca legge la sua pagina dei risultati, senza email da inoltrare', async () => {
    q.subito.annunci = [{ id: 668613347, titolo: 'Root gioco da tavolo', prezzo: 30, citta: 'Fidenza', sigla: 'PR' }];
    await schermo.goto(`${q.url}/?nuova=1`);
    const f = schermo.getByRole('dialog', { name: 'Nuova ricerca' });
    await f.getByLabel('Cosa cerchi').fill('Root');
    await f.getByRole('checkbox', { name: /^Subito/ }).check();
    await f.locator('.scelta-mercato', { hasText: 'Subito' }).getByText('Guarda da solo negli orari scelti').waitFor();
    await f.getByRole('button', { name: 'Anteprima risultati' }).click();
    await f.getByText('Root gioco da tavolo').waitFor({ timeout: 20_000 });
    assert.ok(q.subito.pagine.length >= 1, 'la pagina dei risultati di Subito');
    await f.getByRole('button', { name: 'Attiva la ricerca' }).click();
    await f.waitFor({ state: 'detached' });
    const scheda = schermo.getByRole('article', { name: 'Root gioco da tavolo' });
    await scheda.locator('.mercato', { hasText: 'Subito' }).waitFor({ timeout: 20_000 });
    await scheda.getByText(/Fidenza \(PR\)/).waitFor();
    assert.equal(await scheda.getByRole('link', { name: 'Apri su Subito' }).getAttribute('href'), 'https://www.subito.it/hobby-collezionismo/root-gioco-da-tavolo-fidenza-668613347.htm');
    await foto(schermo, 'subito-dal-sito');
  });

  it('le chiavi di eBay sono facoltative e il marketplace è attivo', async () => {
    await schermo.goto(`${q.url}/gestione/collegamenti`);
    const blocco = schermo.locator('section', { has: schermo.getByRole('heading', { name: 'eBay' }) });
    await blocco.getByText(/Facoltativo\. Senza chiavi Scoutly legge le pagine pubbliche del sito/).waitFor();
    await blocco.getByRole('button', { name: 'Prova e salva le chiavi' }).waitFor();
    await schermo.goto(`${q.url}/impostazioni#marketplace`);
    const ebay = schermo.locator('.market', { hasText: 'eBay' });
    await ebay.getByText('Attivo', { exact: true }).waitFor();
    await schermo.locator('.market', { hasText: 'Subito' }).getByText('Attivo', { exact: true }).waitFor();
    await schermo.getByRole('heading', { name: 'Avvisi email di Subito' }).waitFor();
    assert.deepEqual(sbagli, []);
  });

  it('il codice di verifica di eBay resta a schermo dopo il salvataggio, e si può cambiare', async () => {
    await schermo.goto(`${q.url}/gestione/collegamenti`);
    const blocco = schermo.locator('section', { has: schermo.getByRole('heading', { name: 'eBay' }) });
    await blocco.getByRole('button', { name: 'Genera' }).click();
    const campo = blocco.getByLabel('Codice di verifica');
    const codice = await campo.inputValue();
    assert.match(codice, /^[0-9a-f]{48}$/);
    await blocco.getByRole('button', { name: 'Salva solo il codice' }).click();
    await schermo.getByText('Codice salvato: incollalo su eBay').waitFor();
    // Fino alla 0.5.0 qui il campo spariva e il codice non si poteva più copiare.
    assert.equal(await campo.inputValue(), codice);
    await blocco.getByRole('button', { name: 'Copia il codice' }).waitFor();
    const prova = await (await fetch(`${q.url}/api/ebay/notifiche?challenge_code=prova123`)).json() as { challengeResponse: string };
    assert.equal(prova.challengeResponse, createHash('sha256').update('prova123').update(codice).update(`${q.url}/api/ebay/notifiche`).digest('hex'), 'eBay riceve la risposta fatta con il codice mostrato');
    await schermo.reload();
    await blocco.getByText(/Codice di verifica salvato: eBay può confermare l'indirizzo/).waitFor();
    assert.equal(await blocco.getByLabel('Codice di verifica').count(), 0, 'dopo aver lasciato la pagina il codice non si rivede');
    await blocco.getByRole('button', { name: 'Cambia il codice' }).click();
    const nuovo = await blocco.getByLabel('Codice di verifica').inputValue();
    assert.ok(nuovo.length === 48 && nuovo !== codice);
    await blocco.getByRole('button', { name: 'Salva solo il codice' }).click();
    await schermo.getByText('Codice cambiato: mettilo anche su eBay').waitFor();
    await foto(schermo, 'ebay-codice');
  });

  it('Gmail conferma l\'inoltro con un link: il riquadro di Subito lo mostra, solo se è di Google', async () => {
    const codice = (await q.db.uno<{ c: string }>('select indirizzo_subito as c from utenti'))!.c;
    const mio = `scoutly.prova+${codice}@gmail.com`;
    // FORMA DEDOTTA dal 19/12: Gmail ha scritto «è stato inviato un link di conferma» e la 0.5.0 ha registrato una conferma senza codice.
    q.imap.arriva(`Delivered-To: ${mio}\nFrom: Team di Gmail <forwarding-noreply@google.com>\nTo: ${mio}\nSubject: Conferma inoltro di Gmail - Ricevi posta da andrea@gmail.com\nMessage-ID: <link@google.com>\nContent-Type: text/plain\n\nandrea@gmail.com ha chiesto di inoltrare automaticamente la posta al tuo indirizzo.\nPer confermare, fai clic sul link riportato di seguito:\n\nhttps://mail-settings.google.com/mail/vf-%5BANGjdJ_prova%5D-AbCdEf\n`, new Date());
    await controllaPosta(q.ctx);
    await schermo.goto(`${q.url}/impostazioni#marketplace`);
    const guida = schermo.locator('section', { has: schermo.getByRole('heading', { name: 'Avvisi email di Subito' }) });
    const link = guida.getByRole('link', { name: 'Apri il link di conferma' });
    assert.equal(await link.getAttribute('href'), 'https://mail-settings.google.com/mail/vf-%5BANGjdJ_prova%5D-AbCdEf');
    await guida.getByText('Conferma di Gmail').waitFor();
    await guida.getByText(/Lascia «Disattiva inoltro»/).waitFor();
    await guida.getByText('noreply@email.subito.it').waitFor();
    await foto(schermo, 'subito-conferma-link');
    // Un link che non porta a Google non diventa un pulsante, anche se arriva scritto nel registro.
    await q.db.q(`update posta set collegamento = 'https://mail-settings.google.com.altro.it/mail/x' where tipo = 'conferma'`);
    await schermo.reload();
    await guida.getByText('Appena arriva la trovi qui.').waitFor();
    assert.equal(await guida.getByRole('link', { name: 'Apri il link di conferma' }).count(), 0);
  });

  it('Subito con le pagine rifiutate ma le email che arrivano risulta attivo, e lo dice', async () => {
    const u = (await q.db.uno<{ id: string }>('select id from utenti'))!.id;
    await q.db.q(`update fonti set stato = 'ferma', motivo = 'Subito ha rifiutato la lettura (403)', fino_a = $1 where id = 'subito'`, [new Date(Date.now() + 18 * 3600_000)]);
    await q.db.q(`insert into posta (utente_id, id_messaggio, ricevuta_il, tipo, quanti) values ($1, '<annunci@subito.it>', now() - interval '20 minutes', 'annunci', 2)`, [u]);
    // Stesso indirizzo della prova prima: senza ricaricare, la pagina terrebbe i dati vecchi fino al prossimo aggiornamento.
    await schermo.goto(`${q.url}/impostazioni#marketplace`);
    await schermo.reload();
    const riga = schermo.locator('.market', { hasText: 'Subito' });
    await riga.getByText('Attivo', { exact: true }).waitFor();
    await riga.getByText(/Legge gli avvisi email, l'ultimo .* · le pagine le rifiuta questo server, riprova/).waitFor();
    await schermo.getByText('Consigliato: da questo server Subito rifiuta la lettura delle pagine.').waitFor();
    await foto(schermo, 'subito-email-attivo');
    await q.db.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null where id = 'subito'`);
    await q.db.q(`delete from posta where id_messaggio = '<annunci@subito.it>'`);
  });
});
