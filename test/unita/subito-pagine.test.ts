// Subito dal sito: la pagina dei risultati e quella di un annuncio, con la forma vista sul sito vero il 18/12/2026.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { centesimiSubito, controllaBloccoSubito, dataSubito, leggiPaginaSubito } from '../../src/server/fonti/subito-pagine.ts';
import { ErroreFonte } from '../../src/server/fonti/errori.ts';

/** Una voce come in `initialState.items.originalList`, copiata dalla forma vera (valori inventati). */
const voce = (campi: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: 'AdItem', urn: 'id:ad:3b456419-0427-4a3b-8088-d62cf384dcc7:list:668613347', type: { key: 's', value: 'In vendita', weight: 0 },
  category: { id: '21', label: 'Collezionismo', parentId: '18', friendlyName: 'hobby-collezionismo', weight: 42 },
  subject: 'Eldritch Horror - Strane Rovine ', body: 'Gioco da tavolo in italiano...\nNuovo, ancora nel cellophane', date: '2026-11-16 16:19:43',
  images: [{ cdnBaseUrl: 'https://images.sbito.it/api/v1/sbt-ads-images-pro/images/f4/f4611a00-c510-44f1-b2a4-a40a0242e2bf' }],
  features: {
    '/item_condition': { type: 'list', uri: '/item_condition', label: 'Condizione', values: [{ key: '10', value: 'Nuovo - mai usato in confezione originale', weight: 1 }] },
    '/price': { type: 'list', uri: '/price', label: 'Prezzo', values: [{ key: '30', value: '30 €' }] },
    '/item_shipping_cost_tuttosubito': { values: [{ key: '0,99', value: '0,99 €' }] },
  },
  advertiser: { name: '', type: 0, userId: '126107328', company: false },
  geo: { uri: '/geo', type: 'geo', label: 'Comune', region: { value: 'Emilia-Romagna' }, city: { value: 'Parma', shortName: 'PR' }, town: { value: 'Fidenza' } },
  urls: { default: 'https://www.subito.it/hobby-collezionismo/eldritch-horror-strane-rovine-parma-668613347.htm', mobile: 'https://www.subito.it/hobby-collezionismo/eldritch-horror-strane-rovine-parma-668613347.htm' },
  ...campi,
});
const pagina = (lista: unknown[], total = lista.length): string => `<!DOCTYPE html><html lang="it"><head><title>x</title></head><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { initialState: { items: { total, totalPages: 1, originalList: lista, galleryList: [], boostedItems: [voce({ subject: 'In evidenza' })] } } } }, page: '/listing' })}</script></body></html>`;

describe('Subito: pagina dei risultati', () => {
  it('un annuncio: titolo, prezzo, condizione, luogo, data di Roma, foto di Subito, descrizione; niente venditore', () => {
    const p = leggiPaginaSubito(pagina([voce()]));
    assert.deepEqual(p, { totale: 1, note: [], annunci: [{
      id: '668613347', url: 'https://www.subito.it/hobby-collezionismo/eldritch-horror-strane-rovine-parma-668613347.htm', titolo: 'Eldritch Horror - Strane Rovine', marca: null, taglia: null,
      condizione: 'Nuovo', prezzo: 3000, valuta: 'EUR', prezzoTotale: null,
      foto: 'https://images.sbito.it/api/v1/sbt-ads-images-pro/images/f4/f4611a00-c510-44f1-b2a4-a40a0242e2bf?rule=vertical-mini-card-1x-auto',
      promosso: false, descrizione: 'Gioco da tavolo in italiano...\nNuovo, ancora nel cellophane', pubblicatoIl: '2026-11-16T15:19:43.000Z', luogo: 'Fidenza (PR)', vendita: null,
    }] });
    assert.doesNotMatch(JSON.stringify(p), /126107328/);
  });

  it('salta cosa non è in vendita, link fuori da Subito e foto da altri siti; gli annunci in evidenza non si guardano', () => {
    const p = leggiPaginaSubito(pagina([
      voce({ type: { key: 'k', value: 'Cerco' } }),
      voce({ urls: { default: 'https://www.subito.it.altro.com/x-1.htm' } }),
      voce({ urn: 'id:ad:x:list:668613348', images: [{ cdnBaseUrl: 'https://altro.it/foto.jpg' }], features: { '/price': { values: [{ key: '12,50', value: '12,50 €' }] } } }),
    ]));
    assert.deepEqual(p.annunci.map((a) => [a.id, a.foto, a.prezzo, a.condizione]), [['668613348', null, 1250, null]]);
    assert.deepEqual(p.note, ['1 annunci di Subito senza i dati minimi, saltati']);
  });

  it('nessun risultato è una lista vuota; una pagina cambiata è un errore di contratto; una verifica è un blocco', () => {
    assert.deepEqual(leggiPaginaSubito(pagina([], 0)), { annunci: [], totale: 0, note: [] });
    assert.throws(() => leggiPaginaSubito('<html><body>Tutto nuovo</body></html>'), (e: unknown) => e instanceof ErroreFonte && e.classe === 'contratto');
    assert.throws(() => leggiPaginaSubito('<html><head><title>Access Denied</title></head><body>captcha</body></html>'), (e: unknown) => e instanceof ErroreFonte && e.classe === 'blocco');
  });

  it('403 e 429 fermano Subito; 5xx è temporaneo', () => {
    const classe = (stato: number): string => { try { controllaBloccoSubito(stato, new Headers(), ''); return 'nessuna'; } catch (e) { return (e as ErroreFonte).classe; } };
    assert.deepEqual([403, 429, 503, 200].map(classe), ['blocco', 'blocco', 'temporaneo', 'nessuna']);
  });

  it('prezzi e date come li scrive Subito', () => {
    assert.deepEqual(['30', '12,50', '1.200', '', 'gratis'].map(centesimiSubito), [3000, 1250, 120000, null, null]);
    assert.equal(dataSubito('2026-07-16 16:19:43'), '2026-07-16T14:19:43.000Z', 'd\'estate Roma è a +2');
    assert.equal(dataSubito('16/11/2026'), null);
  });
});
