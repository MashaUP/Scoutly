// Dove arrivano gli avvisi: email con codice, Telegram, gruppo e browser, tutto dai pulsanti.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { BrowserContext, Page } from 'playwright-core';
import { SpinteFinte } from '../finti/spinte.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

let p: Palco;
let pagina: Page;
let contesto: BrowserContext;
let errori: string[];
let spinte: SpinteFinte;

describe('Canali degli avvisi', () => {
  before(async () => {
    spinte = await new SpinteFinte().apri();
    p = await palco();
    ({ pagina, contesto, errori } = await p.finestra({
      prima: async (c) => {
        await c.grantPermissions(['notifications'], { origin: p.url });
        // Il browser di prova non ha un servizio di notifiche: si finge solo l'iscrizione, il resto è vero.
        await c.addInitScript((i) => {
          let attiva = false;
          const finta = { ...i, options: { applicationServerKey: null }, toJSON: () => i, unsubscribe: () => { attiva = false; return Promise.resolve(true); } };
          PushManager.prototype.subscribe = function (o) { if (!o?.applicationServerKey || (o.applicationServerKey as Uint8Array).length !== 65) return Promise.reject(new Error('chiave')); attiva = true; return Promise.resolve(finta as unknown as PushSubscription); };
          PushManager.prototype.getSubscription = () => Promise.resolve(attiva ? finta as unknown as PushSubscription : null);
        }, spinte.iscrizione);
      },
    }));
    await p.entra(pagina);
    await pagina.goto(`${p.url}/impostazioni#avvisi`);
  });
  after(async () => { await p.smonta(); await spinte.chiudi(); });

  const riga = (nome: string | RegExp): ReturnType<Page['locator']> => pagina.locator('.canale', { hasText: nome });

  it('l\'indirizzo con cui si entra è già pronto e la prova arriva', async () => {
    await riga('andrea@prova.it').getByRole('button', { name: 'Prova', exact: true }).click();
    await pagina.getByText('Avviso di prova mandato').waitFor();
    assert.equal(p.posta.per('andrea@prova.it').at(-1)?.subject, 'Prova di Scoutly: gli avvisi funzionano');
    await riga('andrea@prova.it').getByRole('switch').click();
    await pagina.waitForFunction(() => document.querySelector('.canale [role=switch]')?.getAttribute('aria-checked') === 'false');
    await riga('andrea@prova.it').getByRole('switch').click();
  });

  it('un altro indirizzo si conferma con il codice, e quello sbagliato non passa', async () => {
    await pagina.getByRole('button', { name: /^Email/ }).click();
    await pagina.getByLabel('Indirizzo').fill('amica@esempio.it');
    await pagina.getByRole('button', { name: 'Aggiungi', exact: true }).click();
    const r = riga('amica@esempio.it');
    await r.getByLabel('Codice di conferma').waitFor();
    await foto(pagina, 'email-da-confermare');
    const m = p.posta.per('amica@esempio.it').at(-1)!;
    const codice = m.subject!.match(/^\d{6}/)![0];
    assert.match(m.text!, /Andrea vuole mandare a questo indirizzo/);
    await r.getByLabel('Codice di conferma').fill(codice === '000000' ? '111111' : '000000');
    await r.getByRole('button', { name: 'Conferma', exact: true }).click();
    await pagina.getByText('Il codice non è giusto.').waitFor();
    await r.getByLabel('Codice di conferma').fill(codice);
    await r.getByRole('button', { name: 'Conferma', exact: true }).click();
    await r.getByText('Email, ancora nessun avviso').waitFor();
  });

  it('Telegram: si apre il bot, si preme Avvia e la pagina se ne accorge', async () => {
    await pagina.getByRole('button', { name: /^Telegram/ }).click();
    await pagina.getByRole('button', { name: 'Prepara il link' }).click();
    const link = pagina.getByRole('link', { name: 'Apri Telegram' });
    const codice = (await link.getAttribute('href'))!.match(/^https:\/\/t\.me\/ScoutlyProvaBot\?start=([\w-]+)$/)![1]!;
    await foto(pagina, 'telegram');
    p.telegram.scrive(`/start ${codice}`);
    await riga(/Telegram, ancora nessun avviso/).waitFor({ timeout: 10_000 });
    assert.equal(await link.isVisible(), false);
    await riga(/Telegram, ancora nessun avviso/).getByRole('button', { name: 'Prova', exact: true }).click();
    for (let i = 0; i < 50 && !/Annuncio di prova/.test(String(p.telegram.ultimo('sendMessage').text)); i++) await pagina.waitForTimeout(100);
    assert.match(String(p.telegram.ultimo('sendMessage').text), /Annuncio di prova/);
  });

  it('Gruppo: solo chi ha il codice lo collega', async () => {
    await pagina.getByRole('button', { name: /^Gruppo Telegram/ }).click();
    await pagina.getByRole('button', { name: 'Prepara il link per il gruppo' }).click();
    const codice = (await pagina.getByRole('link', { name: 'Apri Telegram' }).getAttribute('href'))!.match(/startgroup=([\w-]+)$/)![1]!;
    const gruppo = { id: -1001, type: 'supergroup', title: 'Giochi del venerdì' };
    p.telegram.scrive('/start@ScoutlyProvaBot codice-inventato', gruppo);
    p.telegram.scrive(`/start@ScoutlyProvaBot ${codice}`, gruppo);
    await riga('Giochi del venerdì').waitFor({ timeout: 10_000 });
    // Un gruppo non riceve tutto da subito: lo si sceglie ricerca per ricerca.
    assert.equal(await riga('Giochi del venerdì').getByRole('switch').getAttribute('aria-checked'), 'false');
  });

  it('Browser: permesso, iscrizione e notifica cifrata', async () => {
    await pagina.getByRole('button', { name: /^Questo browser/ }).click();
    await pagina.getByText('Notifiche attive su questo browser').waitFor();
    await riga(/^Chrome su/).getByRole('button', { name: 'Prova', exact: true }).click();
    for (let i = 0; i < 50 && !spinte.ricevute.length; i++) await pagina.waitForTimeout(100);
    const [n] = spinte.ricevute;
    assert.equal(n?.intestazioni['content-encoding'], 'aes128gcm');
    assert.match(String(n!.intestazioni.authorization), /^vapid t=.+, k=.+/);
    assert.deepEqual(n!.testo, { titolo: 'Gli avvisi funzionano', testo: 'Ti scrivo qui quando esce quello che cerchi.', url: '/alert', etichetta: 'prova' });
    assert.equal(await pagina.getByRole('button', { name: /^Questo browser/ }).isDisabled(), true);
    await foto(pagina, 'canali', true);
  });

  it('la notifica si vede a pagina chiusa e «Non c\'entra» apre la scelta', async () => {
    const lavoratore = contesto.serviceWorkers()[0] ?? await contesto.waitForEvent('serviceworker');
    const cdp = await contesto.newCDPSession(pagina);
    const trovata = new Promise<string>((bene) => cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { const r = e.registrations.find((x) => x.scopeURL.startsWith(p.url)); if (r) bene(r.registrationId); }));
    await cdp.send('ServiceWorker.enable');
    const registrazione = await trovata;
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: p.url, registrationId: registrazione, data: JSON.stringify({ titolo: 'Terrorscape nuovo', testo: '52 €. Terrorscape', url: '/alert/abc', etichetta: 'abc', riscontro: 'abc' }) });
    const vista = await lavoratore.evaluate(async () => {
      const io = self as unknown as ServiceWorkerGlobalScope;
      for (let i = 0; i < 20; i++) { const [n] = await io.registration.getNotifications(); if (n) return { titolo: n.title, testo: n.body, dati: n.data as unknown, etichetta: n.tag, azioni: (n as Notification & { actions?: { action: string }[] }).actions?.map((a) => a.action) }; await new Promise((r) => setTimeout(r, 100)); }
      return null;
    });
    assert.deepEqual(vista, { titolo: 'Terrorscape nuovo', testo: '52 €. Terrorscape', dati: { url: '/alert/abc', riscontro: 'abc' }, etichetta: 'abc', azioni: ['apri', 'non-centra'] });
  });

  it('togliere un canale lo toglie davvero', async () => {
    const n = await pagina.locator('.canale').count();
    await pagina.getByRole('button', { name: 'Togli amica@esempio.it' }).click();
    await riga('amica@esempio.it').waitFor({ state: 'detached' });
    assert.equal(await pagina.locator('.canale').count(), n - 1);
    await pagina.getByRole('button', { name: /^Togli Chrome su/ }).click();
    await riga(/^Chrome su/).waitFor({ state: 'detached' });
    assert.equal(await pagina.evaluate(() => localStorage.getItem('scoutly:browser')), null);
    assert.equal(await pagina.getByRole('button', { name: /^Questo browser/ }).isEnabled(), true);
  });

  it('ore di silenzio e orari si salvano', async () => {
    await pagina.getByRole('switch', { name: 'Ore di silenzio' }).click();
    await pagina.locator('.silenzio label', { hasText: /^fino alle/ }).getByRole('combobox').selectOption('7');
    await pagina.getByText('Salvato').last().waitFor();
    await pagina.getByRole('tab', { name: 'Orari' }).click();
    await pagina.getByRole('button', { name: '20:00' }).click();
    await pagina.getByText('Alle 8:00, 13:00, 18:00, 20:00 e 22:00.').waitFor();
    await pagina.waitForTimeout(300);
    const u = await p.db.uno<{ orari: number[]; silenzio_da: number; silenzio_a: number }>('select orari, silenzio_da, silenzio_a from utenti');
    assert.deepEqual([u!.orari, u!.silenzio_da, u!.silenzio_a], [[8, 13, 18, 20, 22], 23, 7]);
  });

  it('ogni quanto: un intervallo pronto, uno a piacere, e quelli sbagliati non si salvano', async () => {
    const salvato = async (): Promise<number> => (await p.db.uno<{ intervallo: number }>('select intervallo from utenti'))!.intervallo;
    const finche = async (n: number): Promise<void> => { for (let i = 0; i < 40 && (await salvato()) !== n; i++) await pagina.waitForTimeout(50); assert.equal(await salvato(), n); };
    assert.equal(await salvato(), 60);
    await pagina.getByLabel('Ogni quanto').selectOption('15');
    await finche(15);
    await pagina.getByText('Ogni 15 minuti, dalle 8:00 alle 8:45').waitFor();
    assert.equal(await pagina.getByText('Più spesso guardo').count(), 0);
    await pagina.getByLabel('Ogni quanto').selectOption({ label: 'Personalizza…' });
    const minuti = pagina.getByLabel('Minuti tra uno sguardo e l\'altro');
    await minuti.fill('3');
    await pagina.getByText('Un numero intero da 5 a 240.').waitFor();
    await minuti.press('Enter');
    await minuti.fill('12');
    await minuti.press('Enter');
    await finche(12);
    await pagina.getByText('Ogni 12 minuti').waitFor();
    await pagina.getByText('Più spesso guardo, più è facile che Vinted rifiuti').waitFor();
    await foto(pagina, 'intervallo');
    await pagina.reload();
    assert.equal(await pagina.getByLabel('Minuti tra uno sguardo e l\'altro').inputValue(), '12');
    await pagina.getByLabel('Ogni quanto').selectOption('60');
    await finche(60);
    assert.deepEqual(errori, []);
    assert.deepEqual(await sborda(pagina), []);
  });
});
