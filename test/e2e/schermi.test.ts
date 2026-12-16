// Ogni pagina a ogni misura: dal telefono piccolo alla TV. Niente deve uscire di lato, e ogni comando deve avere un nome.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { spec } from '../aiuti.ts';
import { foto, palco, sborda, type Palco } from './aiuti.ts';

const MISURE = [['telefono piccolo', 320, 640], ['telefono', 390, 844], ['tablet', 768, 1024], ['portatile', 1280, 800], ['schermo', 1920, 1080], ['TV', 3840, 2160]] as const;
const PAGINE = ['/', '/ricerche', '/alert', '/preferiti', '/analytics', '/analytics?scheda=ricerche', '/analytics?scheda=marketplace', '/impostazioni#avvisi', '/impostazioni#orari', '/impostazioni#marketplace', '/impostazioni#account', '/impostazioni#gestione', '/impostazioni#informazioni', '/?nuova=1', '/privacy'];
let p: Palco;
let biscotti: Awaited<ReturnType<Palco['finestra']>>['contesto'] extends { cookies: () => Promise<infer C> } ? C : never;
let ricerca: string;
let annuncio: string;

describe('Schermi', () => {
  before(async () => {
    p = await palco({ quando: '2026-12-14T06:30:00Z', lavoro: false });
    const lungo = 'Terrorscape con un titolo davvero lunghissimo senza fine e una parolaininterrottachenonsispezzamaidavveromai';
    p.vinted.annunci = [{ id: 1, titolo: lungo, prezzo: 1234.5, marca: 'Marca dal nome interminabile', taglia: 'Unica / TU' }, { id: 2, titolo: 'Terrorscape', prezzo: 40 }, { id: 3, titolo: 'Portachiavi Terrorscape', prezzo: 5 }];
    const { pagina, contesto } = await p.finestra();
    await p.entra(pagina);
    biscotti = await contesto.cookies() as typeof biscotti;
    const u = (await p.db.uno<{ id: string }>('select id from utenti'))!.id;
    await p.db.q(`update utenti set ruolo = 'gestore', nome = 'Massimiliano Alessandro'`);
    ricerca = await salvaRicerca(p.ctx, u, { spec: spec({ nome: 'Terrorscape', altriNomi: ['Un altro nome piuttosto lungo per la stessa cosa'], escluse: ['francese', 'parolaininterrottachenonsispezzamaidavveromai'] }), titolo: lungo, orari: [7, 8, 10, 12, 14, 16, 18, 20, 22], intervallo: 7, canali: null, scadeIl: null });
    await p.leggi();
    p.vinted.annunci = [{ id: 4, titolo: `${lungo} bis`, prezzo: 99 }, { id: 5, titolo: 'Terrorscape ITA', prezzo: 45 }, ...p.vinted.annunci];
    p.orologio.vai('2026-12-14T17:00:05Z');
    await p.leggi();
    await p.canale(u, 'telegram', '555');
    await p.canale(u, 'email', 'un.indirizzo.davvero.molto.lungo.che.non.finisce.mai@un-dominio-altrettanto-lungo.esempio.it', { stato: 'da_confermare' });
    annuncio = (await p.db.uno<{ id: string }>(`select r.id from riscontri r join annunci a on a.id = r.annuncio_id where a.titolo like '% bis'`))!.id;
  });
  after(() => p.smonta());

  for (const [nome, larghezza, altezza] of MISURE) {
    it(`${nome}, ${larghezza}×${altezza}`, async () => {
      const { pagina, contesto, errori } = await p.finestra({ larghezza, altezza });
      await contesto.addCookies(biscotti as never);
      const guai: string[] = [];
      for (const dove of [...PAGINE, `/ricerche/${ricerca}`, `/alert/${annuncio}`]) {
        await pagina.goto('about:blank');
        await pagina.clock.setSystemTime(p.orologio.ora());
        await pagina.goto(p.url + dove);
        await pagina.locator('h1, h2').first().waitFor();
        await pagina.waitForFunction(() => !document.querySelector('.attesa'));
        const s = await sborda(pagina);
        if (s.length) guai.push(`${dove} esce di lato: ${s.join(' | ')}`);
        const muti = await pagina.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, a[href], input, select')].filter((e) => e.offsetParent !== null && !(e.textContent?.trim() || e.getAttribute('aria-label') || (e as HTMLInputElement).labels?.length || e.getAttribute('aria-labelledby'))).map((e) => e.outerHTML.slice(0, 120)));
        if (muti.length) guai.push(`${dove} senza nome: ${muti.join(' | ')}`);
        await foto(pagina, `schermi-${larghezza}-${dove.replace(/[^\w]+/g, '_').slice(0, 30)}`);
      }
      // Il modulo è la finestra più piena: si apre da una ricerca con un intervallo suo e si guarda fino in fondo.
      await pagina.goto(`${p.url}/ricerche/${ricerca}`);
      await pagina.getByRole('button', { name: 'Modifica' }).click();
      const minuti = pagina.getByLabel('Minuti tra uno sguardo e l\'altro');
      await minuti.waitFor();
      assert.equal(await minuti.inputValue(), '7');
      await pagina.locator('.riepilogo-orari').scrollIntoViewIfNeeded();
      const s = await sborda(pagina);
      if (s.length) guai.push(`modulo esce di lato: ${s.join(' | ')}`);
      await foto(pagina, `schermi-${larghezza}-modulo`);
      assert.deepEqual(guai, []);
      assert.deepEqual(errori, []);
      await contesto.close();
    });
  }

  it('chi non è entrato vede la sua pagina bene ovunque', async () => {
    for (const [, larghezza, altezza] of MISURE) {
      const { pagina, contesto, errori } = await p.finestra({ larghezza, altezza });
      await pagina.goto(p.url);
      await pagina.getByRole('heading', { level: 1 }).waitFor();
      assert.deepEqual([larghezza, await sborda(pagina), errori], [larghezza, [], []]);
      await foto(pagina, `schermi-${larghezza}-benvenuto`);
      await contesto.close();
    }
  });
});
