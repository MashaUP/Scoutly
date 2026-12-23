// eBay: dalla risposta della ricerca agli annunci, e dall'HTML della descrizione al testo.
// Le forme sono quelle della documentazione di eBay (docs/SITE_NOTES.md): con chiavi vere non sono ancora state viste.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { annuncioEbay, leggiRisultatiEbay, testoDaHtml } from '../../src/server/fonti/ebay.ts';
import { ErroreFonte } from '../../src/server/fonti/errori.ts';

const base = {
  itemId: 'v1|110551234567|0', title: 'Eldritch Horror gioco da tavolo', itemWebUrl: 'https://www.ebay.it/itm/110551234567',
  price: { value: '55.00', currency: 'EUR' }, buyingOptions: ['FIXED_PRICE'], condition: 'Usato',
  image: { imageUrl: 'https://i.ebayimg.com/images/g/abc/s-l225.jpg' }, itemLocation: { city: 'Pescara', country: 'IT' },
  shippingOptions: [{ shippingCost: { value: '7.50', currency: 'EUR' } }], itemCreationDate: '2026-12-18T08:30:00.000Z',
};

describe('eBay: annunci dalla ricerca', () => {
  it('prezzo, spedizione, tipo di vendita, luogo e data', () => {
    assert.deepEqual(annuncioEbay(base), {
      id: 'v1|110551234567|0', url: 'https://www.ebay.it/itm/110551234567', titolo: 'Eldritch Horror gioco da tavolo', marca: null, taglia: null,
      condizione: 'Usato', prezzo: 5500, valuta: 'EUR', prezzoTotale: 6250, foto: 'https://i.ebayimg.com/images/g/abc/s-l225.jpg', promosso: false,
      pubblicatoIl: '2026-12-18T08:30:00.000Z', luogo: 'Pescara, IT', vendita: 'subito',
    });
  });

  it('un\'asta vale per l\'offerta attuale', () => {
    const a = annuncioEbay({ ...base, buyingOptions: ['AUCTION'], price: { value: '1.00', currency: 'EUR' }, currentBidPrice: { value: '23.50', currency: 'EUR' } })!;
    assert.deepEqual([a.prezzo, a.vendita], [2350, 'asta']);
  });

  it('foto solo dal server di immagini di eBay; link solo verso eBay', () => {
    assert.equal(annuncioEbay({ ...base, image: { imageUrl: 'https://altro.com/ebayimg.com.jpg' }, thumbnailImages: [{ imageUrl: 'http://i.ebayimg.com/x.jpg' }] })!.foto, null);
    assert.equal(annuncioEbay({ ...base, image: {}, thumbnailImages: [{ imageUrl: 'https://i.ebayimg.com/thumbs/images/g/abc/s-l140.jpg' }] })!.foto, 'https://i.ebayimg.com/thumbs/images/g/abc/s-l140.jpg');
    assert.equal(annuncioEbay({ ...base, itemWebUrl: 'https://ebay.it.truffa.com/itm/1' }), null);
    assert.equal(annuncioEbay({ ...base, title: '  ' }), null);
  });

  it('spedizione gratuita o sconosciuta: niente totale', () => {
    assert.equal(annuncioEbay({ ...base, shippingOptions: [{ shippingCost: { value: '0.00', currency: 'EUR' } }] })!.prezzoTotale, null);
    assert.equal(annuncioEbay({ ...base, shippingOptions: undefined })!.prezzoTotale, null);
  });

  it('la risposta: annunci validi, totale, avvisi di eBay e quanti sono stati saltati', () => {
    const p = leggiRisultatiEbay(JSON.stringify({ total: 2, itemSummaries: [base, { itemId: 'x' }], warnings: [{ message: 'Filtro ignorato' }] }));
    assert.deepEqual([p.annunci.length, p.totale, p.note], [1, 2, ['Filtro ignorato', '1 annunci senza i dati minimi, saltati']]);
    assert.deepEqual(leggiRisultatiEbay('{"total":0}'), { annunci: [], totale: 0, note: [] });
  });

  it('una risposta rotta è un errore di contratto, non una lista vuota', () => {
    for (const t of ['<html>', '{"itemSummaries":{}}', 'null']) {
      assert.throws(() => leggiRisultatiEbay(t), (e: unknown) => e instanceof ErroreFonte && e.classe === 'contratto', t);
    }
  });

  it('descrizione: tag e script via, a capo dove servono, entità sciolte', () => {
    assert.equal(testoDaHtml('<div><p>Gioco <b>completo</b> &amp; perfetto</p><script>x()</script><ul><li>Senza espansioni</li></ul>Ritiro a mano<br>Pescara</div>'),
      'Gioco completo & perfetto\nSenza espansioni\nRitiro a mano\nPescara');
  });
});

// Le pagine del sito, lette senza chiavi. Gli esempi copiano la forma vista sul sito vero il 18/12/2026:
// attributi spesso senza virgolette, carta finta «Shop on eBay» in testa, prezzi «EUR 9,12», righe di attributi.
import { controllaBloccoEbay, descrizioneEbay, euroDaTesto, leggiOggettoEbay, leggiPaginaEbay } from '../../src/server/fonti/ebay-pagine.ts';
import { paginaEbay } from '../../src/condiviso/richieste.ts';

const FINTA = '<li class="s-card s-card--vertical s-card--pagination-below" data-view=mi:1686|iid:1 id="" data-listingid=2500219655424533><div class="su-card-container su-card-container--vertical"><a class="s-card__link image-treatment" href=https://ebay.com/itm/123456?itmmeta=012DEW30YG0MEEKND7NH&hash=item123546><img class=s-card__image src=https://ir.ebaystatic.com/rs/v/fxxj3ttftm5ltcqnto1o4baovyl.png alt="Shop on eBay"></a><a href=https://ebay.com/itm/123456?itmmeta=012DEW30YG0MEEKND7NH><div role=heading aria-level=3 class=s-card__title><span class="su-styled-text primary default">Shop on eBay</span></div></a><div class=s-card__subtitle-row><div class=s-card__subtitle><span class="su-styled-text secondary default">Brand New</span></div></div><div class=s-card__attribute-row><span class="su-styled-text primary bold large-1 s-card__price">$20.00</span></div></div></li>';
const riga = (t: string): string => `<div class=s-card__attribute-row><span class="su-styled-text secondary large">${t}</span></div>`;
const carta = (id: string, titolo: string, sottotitolo: string, prezzi: string, righe: string[], foto: string): string =>
  `<li class="s-card s-card--vertical s-card--pagination-below s-card--overflow" data-gr4=1 data-viewport='{"trackableId":"01MA"}' data-view=mi:1686|iid:1 id=itemdf97da1bea data-listingid=${id} data-item-pos=1><div class="su-card-container su-card-container--vertical"><div class=su-card-container__media><div class="su-media-container s-card__media-wrapper"><div class=su-image><a class="s-card__link image-treatment" href=https://www.ebay.it/itm/${id}?_skw=eldritch+horror&itmmeta=01MA&hash=itemdf97da1bea:g:DgkA target=_blank><img class=s-card__image loading=lazy src=${foto} alt="x"></a></div></div></div><div class=su-card-container__content><a class=s-card__link href=https://www.ebay.it/itm/${id}?_skw=eldritch+horror><div role=heading aria-level=3 class=s-card__title><span class="su-styled-text primary default">${titolo}</span><span class=clipped>viene aperta una nuova finestra o scheda</span></div></a><div class=s-card__subtitle-row><div class=s-card__subtitle>${sottotitolo}</div></div><div class=su-card-container__attributes><div class=s-card__attribute-row>${prezzi}</div>${righe.map(riga).join('')}</div><div class=s-card__footer><div class=s-card__sep>otazzirosnopS</div></div></div></div></li>`;
const pagina = (h1: string, carte: string): string => `<!DOCTYPE html><html lang=it><head><title>x | eBay</title><meta name="robots" content="noindex" /></head><body><h1 class=srp-controls__count-heading><span class=BOLD>${h1}</span></h1><div wire-region=results><ul class="srp-results srp-grid clearfix">${FINTA}${carte}</ul></div></body></html>`;

describe('eBay: pagine del sito', () => {
  it('la richiesta diventa la pagina dei risultati con i parametri del sito', () => {
    const api = 'https://api.ebay.com/buy/browse/v1/item_summary/search?q=eldritch+horror&filter=price%3A%5B10.00..59.50%5D%2CpriceCurrency%3AEUR%2Cconditions%3A%7BUSED%7D%2CbuyingOptions%3A%7BFIXED_PRICE%7D%2CitemLocationCountry%3AIT%2CmaxDeliveryCost%3A0%2CsearchInDescription%3Atrue&sort=newlyListed&limit=100';
    assert.equal(paginaEbay(api), 'https://www.ebay.it/sch/i.html?_nkw=eldritch+horror&_udlo=10&_udhi=60&LH_ItemCondition=4&LH_BIN=1&LH_PrefLoc=1&LH_FS=1&LH_TitleDesc=1&_sop=10');
    assert.equal(paginaEbay('https://api.ebay.com/buy/browse/v1/item_summary/search?q=root&filter=price%3A%5B0.00..40.00%5D%2Cconditions%3A%7BNEW%7D%2CbuyingOptions%3A%7BAUCTION%7D'), 'https://www.ebay.it/sch/i.html?_nkw=root&_udhi=40&LH_ItemCondition=3&LH_Auction=1&_sop=10');
  });

  it('carte vere: titolo senza «nuova finestra», prezzo attuale e non quello barrato, spedizione, asta, provenienza; la carta finta no', () => {
    const p = leggiPaginaEbay(pagina('Più di 2.000 risultati per eldritch horror',
      carta('860242812619', 'Eldritch Horror gioco da tavolo ITA', '<span class="su-styled-text secondary default">Di seconda mano |</span><span class="su-styled-text secondary default">Venditore privato</span>',
        '<span class="su-styled-text primary bold large-1 s-card__price">EUR 9,12</span><span class="su-styled-text strikethrough secondary large">EUR 17,94</span>',
        ['Compralo Subito', '+EUR 24,40 per la consegna', 'Messo in vendita 16 ore fa'], 'https://i.ebayimg.com/images/g/0BwAAeSw9LxrJIDk/s-l500.jpg')
      + carta('366888001380', 'Eldritch Horror Sign Of Carcosa Expansion', '<span class="su-styled-text secondary default">Nuovo |</span><span class="su-styled-text secondary default">Venditore professionale</span>',
        '<span class="su-styled-text primary bold large-1 s-card__price">EUR 1.181,18</span>',
        ['Sarà applicata l\'IVA di EUR 0,26', '0 offerte', 'Consegna gratuita entro mer 24 dic', 'da Regno Unito'], 'https://secureir.ebaystatic.com/pictures/aw/pics/stockimage1.jpg')));
    assert.equal(p.totale, 2000);
    assert.deepEqual(p.note, []);
    assert.deepEqual(p.annunci, [
      { id: 'v1|860242812619|0', url: 'https://www.ebay.it/itm/860242812619', titolo: 'Eldritch Horror gioco da tavolo ITA', marca: null, taglia: null, condizione: 'Di seconda mano',
        prezzo: 912, valuta: 'EUR', prezzoTotale: 3352, foto: 'https://i.ebayimg.com/images/g/0BwAAeSw9LxrJIDk/s-l500.jpg', promosso: false, pubblicatoIl: null, luogo: null, vendita: 'subito' },
      { id: 'v1|366888001380|0', url: 'https://www.ebay.it/itm/366888001380', titolo: 'Eldritch Horror Sign Of Carcosa Expansion', marca: null, taglia: null, condizione: 'Nuovo',
        prezzo: 118118, valuta: 'EUR', prezzoTotale: null, foto: null, promosso: false, pubblicatoIl: null, luogo: 'Regno Unito', vendita: 'asta' },
    ]);
  });

  it('«0 risultati» è una lista vuota; una pagina cambiata è un errore di contratto; una verifica è un blocco', () => {
    assert.deepEqual(leggiPaginaEbay(pagina('0 risultati per zzqxv', '') + '<div class=srp-save-null-search>Nessuna corrispondenza esatta trovata</div>'), { annunci: [], totale: 0, note: [] });
    assert.throws(() => leggiPaginaEbay('<html><body><div>Tutto nuovo</div></body></html>'), (e: unknown) => e instanceof ErroreFonte && e.classe === 'contratto');
    assert.throws(() => leggiPaginaEbay('<html><head><title>Verifica di sicurezza</title></head><body><div class="h-captcha"></div></body></html>'), (e: unknown) => e instanceof ErroreFonte && e.classe === 'blocco');
    const senzaTitolo = pagina('1 risultati per x', carta('1', ' ', '', '', [], ''));
    assert.deepEqual(leggiPaginaEbay(senzaTitolo).note, ['1 annunci di eBay senza i dati minimi, saltati']);
  });

  it('403, 429 e il rimando alla verifica fermano eBay; 5xx è temporaneo', () => {
    const h = new Headers({ server: 'AkamaiGHost' });
    const classe = (f: () => void): string => { try { f(); return 'nessuna'; } catch (e) { return (e as ErroreFonte).classe; } };
    assert.equal(classe(() => controllaBloccoEbay(403, h, 'Access Denied', 'https://www.ebay.it/sch/i.html?_nkw=x')), 'blocco');
    assert.equal(classe(() => controllaBloccoEbay(429, h, '', 'https://www.ebay.it/sch/i.html?_nkw=x')), 'blocco');
    assert.equal(classe(() => controllaBloccoEbay(200, h, '<html>', 'https://www.ebay.it/splashui/challenge?ap=1')), 'blocco');
    assert.equal(classe(() => controllaBloccoEbay(503, h, '', 'https://www.ebay.it/sch/i.html?_nkw=x')), 'temporaneo');
    assert.equal(classe(() => controllaBloccoEbay(200, h, '<html>', 'https://www.ebay.it/sch/i.html?_nkw=x')), 'nessuna');
  });

  it('pagina dell\'annuncio: disponibilità e prezzo dal JSON-LD, indirizzo della descrizione dall\'iframe', () => {
    const ld = (disp: string): string => `<script type="application/ld+json">{"@context":"https://schema.org","@type":"ItemPage","url":"https://www.ebay.it/itm/960325360618"}</script><script type="application/ld+json">{"@type":"Product","@context":"https://schema.org","name":"RPG Accessories &amp; Ancient Horrors","offers":{"@type":"Offer","url":"https://www.ebay.it/itm/960325360618","itemCondition":"https://schema.org/NewCondition","availability":"https://schema.org/${disp}","priceCurrency":"EUR","price":"9.2"}}</script>`;
    const iframe = '<iframe id=desc_ifr title="Descrizione dell\'oggetto del venditore" sandbox="allow-scripts" height=100px src=https://itm.ebaydesc.com/itmdesc/960325360618?t=1797573924000&amp;category=2544&lang=it></iframe>';
    assert.deepEqual(leggiOggettoEbay(`<html><head>${ld('InStock')}</head><body>${iframe}</body></html>`), {
      disponibilita: 'disponibile', prezzo: 920, valuta: 'EUR', descrizione: null, titolo: 'RPG Accessories & Ancient Horrors', foto: null, indirizzoDescrizione: 'https://itm.ebaydesc.com/itmdesc/960325360618?t=1797573924000&category=2544&lang=it',
    });
    assert.equal(leggiOggettoEbay(`<html>${ld('OutOfStock')}</html>`).disponibilita, 'chiuso');
    assert.equal(leggiOggettoEbay('<html><body><div>Questa inserzione è terminata.</div></body></html>').disponibilita, 'chiuso');
    assert.throws(() => leggiOggettoEbay('<html><body>altro</body></html>'), (e: unknown) => e instanceof ErroreFonte && e.classe === 'contratto');
  });

  it('descrizione: il blocco del venditore, senza i menu prima né gli script', () => {
    assert.equal(descrizioneEbay('<html><body><div class=menu>NEGOZIO ESPANSIONI</div><div data-marko-key="@container s0-2-12" class=x-item-description-child data-testid=x-item-description-child><p>Gioco completo</p><p>Mai giocato</p></div><script>x()</script></body></html>'), 'Gioco completo\nMai giocato');
  });

  it('prezzi scritti come sul sito', () => {
    assert.deepEqual([euroDaTesto('EUR 9,12'), euroDaTesto('EUR 1.234,56'), euroDaTesto('EUR 9,12 a EUR 15,00'), euroDaTesto('$20.00')], [912, 123456, 912, null]);
  });
});
