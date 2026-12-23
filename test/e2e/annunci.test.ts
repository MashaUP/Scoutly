// 0.7.0, cercare e seguire: la frase scritta a parole, l'indicatore di qualità, la prova a vuoto, la lista dei desideri, la watchlist senza ricerche,
// ribassi e notifiche, confronto, azioni su più annunci, liste lunghe, condivisione tra due persone.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

const FOTO = 'https://images1.vinted.net/t/prova/310x430/x.webp?forma=scatola';

describe('Cercare e seguire', () => {
  let p: Palco;
  let pagina: Page;
  let errori: string[];
  const quanti = async (sql: string): Promise<number> => (await p.db.uno<{ n: number }>(`select count(*)::int as n from ${sql}`))!.n;
  const finche = async (f: () => Promise<boolean>, cosa: string, ms = 12_000): Promise<void> => { const fine = Date.now() + ms; while (!(await f())) { if (Date.now() > fine) throw new Error(`Non è successo in tempo: ${cosa}`); await new Promise((r) => setTimeout(r, 100)); } };

  before(async () => {
    p = await palco();
    p.vinted.annunci = Array.from({ length: 40 }, (_, i) => ({ id: 9_000_000_000 + i, titolo: `Terrorscape copia ${i + 1}`, prezzo: 30 + i, foto: `${FOTO}&n=${i}` }));
    ({ pagina, errori } = await p.finestra());
    await p.entra(pagina);
  });
  after(() => p.smonta());

  it('una frase riempie il modulo, l\'indicatore dice cosa non va e i suggerimenti si applicano', async () => {
    await pagina.goto(`${p.url}/?nuova=1`);
    const f = pagina.getByRole('dialog', { name: 'Nuova ricerca' });
    await f.getByRole('button', { name: 'Dillo a parole' }).click();
    await f.getByLabel('Descrivi cosa cerchi').fill('Terrorscape sotto i 60 euro in buone condizioni, vicino a Roma, no francese');
    await f.getByRole('button', { name: 'Compila' }).click();
    await f.getByText(/Ho capito:/).waitFor();
    assert.equal(await f.getByRole('textbox', { name: 'Cosa cerchi', exact: true }).inputValue(), 'Terrorscape');
    assert.equal(await f.getByLabel('Prezzo massimo', { exact: true }).first().inputValue(), '60');
    assert.ok(await f.getByRole('button', { name: 'Togli francese' }).isVisible());
    await f.getByText('Letto con le regole di Scoutly, senza mandare niente fuori.').waitFor();
    assert.equal(await quanti('ricerche'), 0, 'niente si salva da solo');
    await f.locator('.qualita').waitFor();
    await foto(pagina, 'annunci-frase');
    assert.deepEqual(await sborda(pagina), []);
    await f.getByRole('button', { name: 'Chiudi' }).click();
  });

  it('«Anteprima risultati» è una prova a vuoto: numeri veri, niente ricerche, annunci o avvisi salvati', async () => {
    await pagina.goto(`${p.url}/?nuova=1`);
    const f = pagina.getByRole('dialog', { name: 'Nuova ricerca' });
    await f.getByRole('textbox', { name: 'Cosa cerchi', exact: true }).fill('Terrorscape');
    await f.getByLabel('Prezzo massimo', { exact: true }).first().fill('49');
    await f.getByRole('button', { name: 'Anteprima risultati' }).click();
    await f.getByRole('button', { name: /^Risultati individuati \d+/ }).waitFor({ timeout: 20_000 });
    await f.getByText(/Cosa ho guardato: \d+ annunci in \d+ second/).click();
    await f.getByText('È una prova: non salva niente e non manda avvisi.').waitFor();
    await f.getByText(/Regole applicate: \d+\./).waitFor();
    assert.deepEqual([await quanti('ricerche'), await quanti('riscontri'), await quanti('avvisi'), await quanti('notifiche'), await quanti('piani')], [0, 0, 0, 0, 0]);
    assert.equal(p.posta.per('andrea@prova.it').length, 0);
    await foto(pagina, 'annunci-prova-a-vuoto');
    await f.getByRole('button', { name: 'Attiva la ricerca' }).click();
    await pagina.getByRole('heading', { level: 1, name: 'Terrorscape' }).waitFor();
  });

  it('una lista lunga si carica a pezzi scorrendo, e sullo schermo resta solo la parte vicina', async () => {
    await p.db.q(`update ricerche set spec = jsonb_set(spec, '{prezzoA}', 'null')`);
    // Trecento annunci già trovati: si guarda quanti ne disegna la pagina.
    await p.db.q(`insert into annunci (fonte, id_esterno, titolo, url, prezzo, valuta, foto, visto_il, ricontrollato_il) select 'vinted', 'z' || n, 'Terrorscape lotto ' || n, 'https://www.vinted.it/items/' || n, 1000 + n, 'EUR', null, now() - n * interval '1 minute', now() from generate_series(1, 300) n`);
    await p.db.q(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, trovato_il) select r.utente_id, r.id, a.id, 'avviso', 'precisa', 90, '[]', a.visto_il from ricerche r, annunci a where a.id_esterno like 'z%'`);
    await pagina.goto(`${p.url}/alert`);
    await pagina.getByRole('article').first().waitFor();
    const schede = (): Promise<number> => pagina.getByRole('article').count();
    const viste = new Set<string>();
    for (let i = 0; i < 60; i++) {
      for (const t of await pagina.locator('.scheda-titolo').allTextContents()) viste.add(t);
      if (viste.size >= 300) break;
      await pagina.mouse.wheel(0, 2600);
      await pagina.waitForTimeout(120);
    }
    assert.ok(viste.size >= 300, `scorrendo se ne vedono ${viste.size}`);
    assert.ok(await schede() < 200, `nella pagina ne restano ${await schede()}, non tutti`);
    await p.db.q(`delete from annunci where id_esterno like 'z%'`);
  });

  it('più annunci insieme: si confrontano, si salvano, si scartano e si torna indietro', async () => {
    await pagina.goto(`${p.url}/ricerche`);
    await pagina.locator('.ricerca-link').first().click();
    await pagina.getByRole('article').first().waitFor();
    await pagina.getByRole('button', { name: 'Scegli più annunci' }).click();
    await pagina.getByRole('checkbox', { name: 'Scegli Terrorscape copia 1', exact: true }).check();
    const barra = pagina.getByRole('toolbar', { name: 'Azioni sugli annunci scelti' });
    assert.equal(await barra.getByRole('button', { name: 'Confronta' }).isDisabled(), true, 'uno solo non si confronta');
    await pagina.getByRole('checkbox', { name: 'Scegli Terrorscape copia 5', exact: true }).check();
    await barra.getByRole('button', { name: 'Confronta' }).click();
    const f = pagina.getByRole('dialog', { name: 'Confronta 2 annunci' });
    await f.getByText('il più basso').waitFor();
    assert.match((await f.getByRole('row', { name: /^Prezzo/ }).textContent())!, /30\s€ il più basso34\s€/);
    await foto(pagina, 'annunci-confronto');
    await f.getByRole('button', { name: 'Chiudi' }).click();
    await barra.getByRole('button', { name: 'Scarta' }).click();
    await pagina.getByText('Scartati (2)').waitFor();
    assert.equal(await quanti('riscontri where ignorato_il is not null'), 2);
    await pagina.getByRole('button', { name: 'Annulla' }).last().click();
    await finche(async () => (await quanti('riscontri where ignorato_il is not null')) === 0, 'annullare lo scarto');
    await pagina.getByRole('button', { name: 'Scegli più annunci' }).click();
    await pagina.getByRole('checkbox', { name: 'Scegli Terrorscape copia 1', exact: true }).check();
    await pagina.getByRole('checkbox', { name: 'Scegli Terrorscape copia 2', exact: true }).check();
    await pagina.getByRole('toolbar', { name: 'Azioni sugli annunci scelti' }).getByRole('button', { name: 'Salva' }).click();
    await pagina.getByText('Aggiunti alla watchlist (2)').waitFor();
    assert.equal(await quanti('riscontri where salvato_il is not null'), 2);
    // Lo stato si cambia su tutti insieme.
    await pagina.getByRole('button', { name: 'Scegli più annunci' }).click();
    for (const i of [1, 2]) await pagina.getByRole('checkbox', { name: `Scegli Terrorscape copia ${i}`, exact: true }).check();
    await barra.getByLabel('Cambia lo stato').selectOption('contattato');
    await pagina.getByText('Segnati contattati (2)').waitFor();
    assert.equal(await quanti(`riscontri where passo = 'contattato'`), 2);
    // Esportare solo quelli scelti, e toglierne uno con la conferma.
    await pagina.getByRole('button', { name: 'Scegli più annunci' }).click();
    await pagina.getByRole('checkbox', { name: 'Scegli Terrorscape copia 3', exact: true }).check();
    await pagina.getByRole('checkbox', { name: 'Scegli Terrorscape copia 4', exact: true }).check();
    const [scarico] = await Promise.all([pagina.waitForEvent('download'), barra.getByRole('link', { name: 'Esporta' }).click()]);
    const righe = readFileSync((await scarico.path())!, 'utf8').trim().split(/\r?\n/);
    assert.equal(righe.length, 3, 'intestazione e due annunci');
    assert.ok(righe.some((x) => x.includes('Terrorscape copia 3;')) && righe.some((x) => x.includes('Terrorscape copia 4;')));
    await pagina.getByRole('checkbox', { name: 'Scegli Terrorscape copia 4', exact: true }).uncheck();
    await barra.getByRole('button', { name: 'Togli' }).click();
    const conferma = pagina.getByRole('dialog', { name: 'Togli dagli elenchi' });
    await conferma.getByText('1 annuncio sparisce da ogni elenco e non torna come nuovo.').waitFor();
    await conferma.getByRole('button', { name: 'Togli', exact: true }).click();
    await pagina.getByRole('article', { name: 'Terrorscape copia 3', exact: true }).waitFor({ state: 'detached' });
    assert.equal(await quanti('riscontri where nascosto_il is not null'), 1);
  });

  it('la watchlist segue anche un link, senza ricerche, con stato e nota', async () => {
    p.vinted.annunci = [{ id: 7_700_000_001, titolo: 'HeroQuest edizione classica', prezzo: 75, foto: FOTO }, ...p.vinted.annunci];
    await pagina.goto(`${p.url}/preferiti`);
    await pagina.getByLabel('Link di un annuncio da seguire').fill('https://www.vinted.it/items/7700000001-heroquest-edizione-classica');
    await pagina.getByRole('button', { name: 'Segui', exact: true }).click();
    const f = pagina.getByRole('dialog', { name: 'Dettaglio alert' });
    await f.waitFor();
    await f.getByRole('button', { name: 'Chiudi' }).click();
    // Titolo, prezzo e foto li legge Scoutly dalla pagina dell'annuncio, al primo giro libero.
    await finche(() => quanti(`annunci where id_esterno = '7700000001' and prezzo = 7500`).then((n) => n === 1), 'leggere l\'annuncio seguito', 20_000);
    await pagina.reload();
    const scheda = pagina.getByRole('article', { name: 'HeroQuest edizione classica' });
    await scheda.getByText('Lo segui tu').waitFor();
    await scheda.getByRole('button', { name: /Altre azioni per/ }).click();
    await scheda.getByRole('menuitem', { name: 'Ho contattato il venditore' }).click();
    await scheda.getByText('Contattato', { exact: true }).waitFor();
    await scheda.getByRole('button', { name: /Altre azioni per/ }).click();
    await scheda.getByRole('menuitem', { name: 'Aggiungi una nota' }).click();
    await scheda.getByRole('textbox').fill('Chiede se va bene la spedizione');
    await scheda.getByRole('button', { name: 'Salva' }).last().click();
    await scheda.getByText('Chiede se va bene la spedizione').waitFor();
    await foto(pagina, 'annunci-watchlist');
    await pagina.reload();
    await pagina.getByText('Chiede se va bene la spedizione').waitFor();
  });

  it('se scende di prezzo arriva la notifica: si legge dalla campana, si apre l\'annuncio e lì c\'è la storia', async () => {
    p.vinted.annunci = p.vinted.annunci.map((a) => (a.id === 7_700_000_001 ? { ...a, prezzo: 60 } : a));
    await p.db.q(`update annunci set disponibilita_il = now() - interval '3 days', ricontrollato_il = now() - interval '3 days' where id_esterno = '7700000001'`);
    await finche(() => quanti(`notifiche where tipo = 'ribasso'`).then((n) => n === 1), 'il ribasso', 25_000);
    await pagina.goto(p.url);
    await pagina.getByRole('button', { name: /^Notifiche: \d+ da leggere/ }).click();
    const menu = pagina.getByRole('dialog', { name: 'Notifiche' });
    await foto(pagina, 'annunci-campana');
    await menu.getByRole('button', { name: /«HeroQuest edizione classica» è sceso da 75\s€ a 60\s€/ }).click();
    const f = pagina.getByRole('dialog', { name: 'Dettaglio alert' });
    await f.getByText(/Prezzo da 75\s€ a 60\s€/).waitFor();
    await f.getByText('Prezzo nel tempo').waitFor();
    await f.getByText('prima 75').waitFor();
    await foto(pagina, 'annunci-storia');
    await f.getByRole('button', { name: 'Chiudi' }).click();
    await finche(() => quanti(`notifiche where tipo = 'ribasso' and letta_il is not null`).then((n) => n === 1), 'aprirla la segna letta', 4000);
    await pagina.goto(`${p.url}/notifiche`);
    await pagina.getByRole('checkbox', { name: 'Scegli questa notifica' }).first().check();
    await pagina.getByRole('toolbar', { name: 'Azioni sulle notifiche scelte' }).getByRole('button', { name: 'Archivia' }).click();
    await pagina.getByText('Archiviate').first().waitFor();
    await pagina.getByRole('tab', { name: 'Archivio' }).click();
    await pagina.locator('.lista-notifiche > li').first().waitFor();
    assert.equal(await pagina.locator('.lista-notifiche > li').count(), 1);
  });

  it('avvisi non partiti: la X li chiude, restano chiusi dopo il ricaricamento e tornano solo per un guasto nuovo', async () => {
    const u = (await p.db.uno<{ id: string }>('select id from utenti'))!.id;
    const canale = await p.canale(u, 'telegram', '555');
    const guasto = (n: number): Promise<object[]> => p.db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, tipo, stato, creato_il, fallito_il, errore, ricerche, tentativi) select $1, $2, id, 'nuovo', 'fallito', now(), now(), 'Bad Gateway', array(select id from ricerche), 5 from annunci order by id_esterno offset $3 limit 1`, [u, canale, n]);
    await guasto(0);
    await pagina.goto(p.url);
    await pagina.getByText('1 avviso non è partito').waitFor();
    await foto(pagina, 'annunci-falliti');
    await pagina.getByRole('button', { name: /^Chiudi/ }).first().click();
    await pagina.getByText('1 avviso non è partito').waitFor({ state: 'detached' });
    await pagina.reload();
    await pagina.getByRole('heading', { level: 1, name: /Ciao/ }).waitFor();
    await pagina.getByText('Marketplace attivi').first().waitFor();
    assert.equal(await pagina.getByText('1 avviso non è partito').count(), 0, 'chiuso resta chiuso');
    await guasto(1);
    await pagina.reload();
    await pagina.getByText('1 avviso non è partito').waitFor();
  });

  it('una ricerca in comune: chi riceve il link la segue con il suo conto, e una modifica vale per tutti e due', async () => {
    await pagina.goto(`${p.url}/ricerche`);
    await pagina.locator('.ricerca-link').first().click();
    await pagina.getByRole('button', { name: 'Condividi' }).first().click();
    const f = pagina.getByRole('dialog', { name: 'Condividi la ricerca' });
    await f.getByRole('radio', { name: /^In comune/ }).check();
    await f.getByLabel('Gli altri possono').selectOption('editore');
    await f.getByLabel('Un messaggio').fill('Cerchiamolo insieme');
    await f.getByRole('button', { name: 'Crea il link' }).click();
    const link = (await f.locator('.copia code').textContent())!;
    assert.match(link, new RegExp(`^${p.url}/condiviso/[\\w-]{20,}$`));
    await f.getByRole('button', { name: 'Fatto' }).click();

    p.google.persona = { sub: '2002', email: 'bianca@prova.it', nome: 'Bianca' };
    const lei = await p.finestra({ telefono: true });
    await lei.pagina.goto(link);
    await lei.pagina.getByRole('link', { name: 'Entra con Google' }).first().click();
    await lei.pagina.getByRole('heading', { level: 1, name: 'Andrea ti invita a seguire una ricerca insieme' }).waitFor();
    await lei.pagina.getByText('Cerchiamolo insieme').waitFor();
    assert.deepEqual(await sborda(lei.pagina), []);
    await foto(lei.pagina, 'annunci-condiviso');
    await lei.pagina.getByRole('button', { name: 'Seguiamola insieme' }).click();
    await lei.pagina.getByRole('heading', { level: 1, name: 'Terrorscape' }).waitFor();
    await lei.pagina.getByRole('button', { name: 'Modifica' }).click();
    const m = lei.pagina.getByRole('dialog', { name: 'Modifica la ricerca' });
    await m.getByLabel('Prezzo massimo', { exact: true }).first().fill('33');
    await m.getByRole('button', { name: /^Salva/ }).last().click();
    await m.waitFor({ state: 'detached' });
    const prezzi = await p.db.q<{ nome: string; a: number }>(`select u.nome, (r.spec->>'prezzoA')::int as a from ricerche r join utenti u on u.id = r.utente_id where r.speciale is null order by u.nome`);
    assert.deepEqual(prezzi, [{ nome: 'Andrea', a: 3300 }, { nome: 'Bianca', a: 3300 }]);
    // Preferiti e note restano di ognuno.
    await lei.pagina.goto(`${p.url}/preferiti`);
    await lei.pagina.getByText('La watchlist è vuota').waitFor();
    // Chi l'ha condivisa revoca il link: non si apre più a nessun altro.
    await pagina.goto(`${p.url}/ricerche?parte=condivisioni`);
    await pagina.getByRole('button', { name: 'Revoca' }).first().click();
    await pagina.getByText('revocato').first().waitFor();
    p.google.persona = { sub: '3003', email: 'carlo@prova.it', nome: 'Carlo' };
    const lui = await p.finestra();
    await lui.pagina.goto(link);
    await lui.pagina.getByRole('link', { name: 'Entra con Google' }).first().click();
    await lui.pagina.getByRole('heading', { name: 'Questo link non si apre' }).waitFor();
    assert.deepEqual([lei.errori, lui.errori], [[], []]);
    await lei.contesto.close();
    await lui.contesto.close();
  });

  it('una lista dei desideri diventa tante ricerche, e le righe non capite si vedono prima', async () => {
    await pagina.goto(`${p.url}/ricerche`);
    const prima = await quanti('ricerche where speciale is null');
    await pagina.getByRole('button', { name: 'Da una lista' }).click();
    const f = pagina.getByRole('dialog', { name: 'Ricerche da una lista' });
    await f.getByLabel('La tua lista').fill('Wingspan max 30\nAzul 20 € -espansione\nTerraforming Mars / Terraformazione di Marte\n!!!');
    await f.getByLabel('Gruppo').fill('Desideri');
    await f.getByRole('button', { name: 'Leggi la lista' }).click();
    await f.getByText('fino a 30 €').waitFor();
    assert.equal(await quanti('ricerche where speciale is null'), prima, 'leggere non crea niente');
    await foto(pagina, 'annunci-lista');
    await f.getByRole('button', { name: 'Crea 3 ricerche' }).click();
    await pagina.getByText('Ricerche create e attive').waitFor();
    assert.deepEqual((await p.db.q<{ titolo: string; g: string; a: number | null }>(`select r.titolo, g.nome as g, (r.spec->>'prezzoA')::int as a from ricerche r join gruppi g on g.id = r.gruppo_id order by r.titolo`)).map((r) => [r.titolo, r.g, r.a]), [['Azul', 'Desideri', 2000], ['Terraforming Mars', 'Desideri', null], ['Wingspan', 'Desideri', 3000]]);
  });

  it('niente errori nella console', () => { assert.deepEqual(errori, []); });
});
