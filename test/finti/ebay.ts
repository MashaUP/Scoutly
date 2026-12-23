// eBay finto: l'interfaccia Browse e il token «client credentials», con la forma della documentazione di eBay
// (item_summary/search, item/{item_id}, identity/v1/oauth2/token). Non è stata vista con chiavi vere: i campi sono quelli documentati.
// DEDOTTO dalla documentazione, non visto: codici e testi degli errori (401, 404 con errorId 11001, 429).
// Più le pagine del sito, lette senza chiavi: risultati (/sch/i.html), annuncio (/itm/…) e descrizione (itm.ebaydesc.com/itmdesc/…),
// con la forma vista sul sito vero il 18/12/2026: attributi spesso senza virgolette, carta finta «Shop on eBay» in testa, prezzi «EUR 9,12».
// DEDOTTO, mai visto: la pagina di verifica (/splashui/challenge) e il testo di un'inserzione finita.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type OggettoFinto = {
  id: string; titolo: string; prezzo: number; descrizione?: string; asta?: boolean; offerta?: number; spedizione?: number; citta?: string; condizione?: string;
  creato?: string; finito?: boolean; esaurito?: boolean; cancellato?: boolean; estero?: string;
};

export const CHIAVI_FINTE = { id: 'ScoutlyP-prova-PRD-0123456789-abcdef', segreto: 'PRD-0123456789ab-cdef-0123-4567-89ab' };
export type ComportamentoEbay = 'normale' | '401' | '403' | '429' | '500' | 'rotto';
export type ComportamentoSito = 'normale' | '403' | '429' | '500' | 'rotto' | 'sfida';

export class EbayFinto {
  oggetti: OggettoFinto[] = [];
  comportamento: ComportamentoEbay = 'normale';
  sito: ComportamentoSito = 'normale';
  chiavi = { ...CHIAVI_FINTE };
  richieste: { percorso: string; parametri: URLSearchParams; intestazioni: IncomingMessage['headers'] }[] = [];
  tokenDati = 0;
  readonly #server = createServer((q, s) => void this.#rispondi(q, s));
  base = '';

  async apri(): Promise<this> {
    await new Promise<void>((r) => this.#server.listen(0, '127.0.0.1', r));
    this.base = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return this;
  }
  chiudi(): Promise<void> {
    this.#server.closeAllConnections();
    return new Promise((r) => void this.#server.close(() => r()));
  }
  get ricerche(): typeof this.richieste { return this.richieste.filter((r) => r.percorso.endsWith('/item_summary/search')); }
  get pagineOggetti(): typeof this.richieste { return this.richieste.filter((r) => r.percorso.startsWith('/buy/browse/v1/item/')); }
  get pagineSito(): typeof this.richieste { return this.richieste.filter((r) => r.percorso === '/sch/i.html'); }
  get pagineAnnunci(): typeof this.richieste { return this.richieste.filter((r) => r.percorso.startsWith('/itm/')); }
  get pagineDescrizioni(): typeof this.richieste { return this.richieste.filter((r) => r.percorso.startsWith('/itmdesc/')); }

  /** La ricerca del sito, con i parametri visti sul sito vero. */
  cercaSito(p: URLSearchParams): OggettoFinto[] {
    const parole = (p.get('_nkw') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const nella = p.get('LH_TitleDesc') === '1';
    const da = Number(p.get('_udlo') ?? 0);
    const a = p.get('_udhi') ? Number(p.get('_udhi')) : Infinity;
    return this.oggetti.filter((o) => {
      const testo = `${o.titolo} ${nella ? o.descrizione ?? '' : ''}`.toLowerCase();
      const prezzo = o.asta ? o.offerta ?? o.prezzo : o.prezzo;
      const nuovo = (o.condizione ?? 'Di seconda mano') === 'Nuovo';
      return parole.every((w) => testo.includes(w)) && prezzo >= da && prezzo <= a && !o.cancellato
        && (p.get('LH_Auction') !== '1' || Boolean(o.asta)) && (p.get('LH_BIN') !== '1' || !o.asta)
        && (p.get('LH_ItemCondition') !== '3' || nuovo) && (p.get('LH_ItemCondition') !== '4' || !nuovo)
        && (p.get('LH_PrefLoc') !== '1' || !o.estero) && (p.get('LH_FS') !== '1' || !o.spedizione);
    });
  }

  #numero = (o: OggettoFinto): string => o.id.split('|')[1] ?? o.id;
  #euro = (n: number): string => n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /** Una carta come nella pagina vera: classi senza virgolette dove eBay non le mette. */
  #carta(o: OggettoFinto, i: number): string {
    const n = this.#numero(o);
    const riga = (t: string): string => `<div class=s-card__attribute-row><span class="su-styled-text secondary large">${t}</span></div>`;
    return `<li class="s-card s-card--vertical s-card--pagination-below" data-viewport='{"trackableId":"01FINTO${i}"}' data-view=mi:1686|iid:${i} id=item${n.slice(-6)} data-listingid=${n} data-item-pos=${i}>`
      + `<div class="su-card-container su-card-container--vertical"><div class=su-card-container__media><div class="su-media-container s-card__media-wrapper"><div class=su-image>`
      + `<a class="s-card__link image-treatment" href=https://www.ebay.it/itm/${n}?_skw=x&amp;itmmeta=01FINTO&amp;hash=item${n.slice(-6)} target=_blank><img class=s-card__image loading=lazy src=https://i.ebayimg.com/images/g/finta${n}/s-l500.jpg alt="${o.titolo}"></a></div></div></div>`
      + `<div class=su-card-container__content><div class=su-card-container__header><a class=s-card__link href=https://www.ebay.it/itm/${n}?_skw=x target=_blank>`
      + `<div role=heading aria-level=3 class=s-card__title><span class="su-styled-text primary default">${o.titolo}</span><span class=clipped>viene aperta una nuova finestra o scheda</span></div></a>`
      + `<div class=s-card__subtitle-row><div class=s-card__subtitle><span class="su-styled-text secondary default">${o.condizione ?? 'Di seconda mano'} |</span><span class="su-styled-text secondary default">Venditore privato</span></div></div></div>`
      + `<div class=su-card-container__attributes><div class=su-card-container__attributes__primary>`
      + `<div class=s-card__attribute-row><span class="su-styled-text primary bold large-1 s-card__price">EUR ${this.#euro(o.asta ? o.offerta ?? o.prezzo : o.prezzo)}</span></div>`
      + riga(o.asta ? '3 offerte' : 'Compralo Subito') + riga(o.spedizione ? `+EUR ${this.#euro(o.spedizione)} per la consegna` : 'Consegna gratuita')
      + (o.estero ? riga(`da ${o.estero}`) : '') + riga('Messo in vendita 2 ore fa')
      + `</div></div><div class=su-card-container__footer><div class=s-card__footer><div class=s-card__footer--row><div class=s-card__sep>otazzirosnopS</div></div></div></div></div></div></li>`;
  }

  /** La pagina dei risultati, con in testa la carta finta che c'è anche sul sito vero. */
  paginaRisultati(p: URLSearchParams): string {
    const trovati = this.cercaSito(p).slice(0, 60);
    const finta = `<li class="s-card s-card--vertical" data-view=mi:1686|iid:1 id="" data-listingid=2500219655424533><div class="su-card-container su-card-container--vertical"><div class=su-card-container__media><a class="s-card__link image-treatment" href=https://ebay.com/itm/123456?itmmeta=012DEW30YG0MEEKND7NH><img class=s-card__image src=https://ir.ebaystatic.com/rs/v/fxxj3ttftm5ltcqnto1o4baovyl.png alt="Shop on eBay"></a></div><a class=s-card__link href=https://ebay.com/itm/123456?itmmeta=012DEW30YG0MEEKND7NH><div role=heading aria-level=3 class=s-card__title><span class="su-styled-text primary default">Shop on eBay</span></div></a><div class=s-card__subtitle-row><div class=s-card__subtitle><span class="su-styled-text secondary default">Brand New</span></div></div><div class=s-card__attribute-row><span class="su-styled-text primary bold large-1 s-card__price">$20.00</span></div></div></li>`;
    const q = p.get('_nkw') ?? '';
    return `<!DOCTYPE html><html lang=it><head><title>${q} in vendita -  | eBay</title><meta name="robots" content="noindex" /></head><body>`
      + `<div class=srp-controls><h1 class=srp-controls__count-heading><span class=BOLD>${trovati.length}</span> risultati per <span class=BOLD>${q}</span></h1></div>`
      + `<div wire-region=results><ul class="srp-results srp-grid clearfix">${finta}${trovati.map((o, i) => this.#carta(o, i + 1)).join('')}</ul></div>`
      + (trovati.length ? '' : '<div class=srp-save-null-search><h3 class=srp-save-null-search__heading>Nessuna corrispondenza esatta trovata</h3></div>')
      + '</body></html>';
  }

  /** Le pagine del sito: niente chiavi, si risponde a chiunque, come il sito vero a un visitatore. */
  #sito(u: URL, s: ServerResponse): boolean {
    const html = (stato: number, t: string, altre: Record<string, string> = {}): void => void s.writeHead(stato, { 'content-type': 'text/html; charset=utf-8', ...altre }).end(t);
    if (u.pathname === '/splashui/challenge') { html(200, '<!DOCTYPE html><html><head><title>Verifica di sicurezza</title></head><body><div class="h-captcha" data-sitekey="finta"></div><script src="https://hcaptcha.com/1/api.js"></script></body></html>'); return true; }
    const annuncio = u.pathname.match(/^\/itm\/(\d+)$/);
    const descrizione = u.pathname.match(/^\/itmdesc\/(\d+)$/);
    if (u.pathname !== '/sch/i.html' && !annuncio && !descrizione) return false;
    switch (this.sito) {
      case '403': html(403, '<html><head><title>Access Denied</title></head><body>Access Denied. Reference #18.finto</body></html>'); return true;
      case '429': html(429, '<html><body>Too Many Requests</body></html>', { 'retry-after': '120' }); return true;
      case '500': html(500, '<html><body>Errore</body></html>'); return true;
      case 'sfida': html(302, '', { location: `/splashui/challenge?ap=1&appName=orch&ru=${encodeURIComponent(u.pathname)}` }); return true;
      case 'rotto': html(200, '<!DOCTYPE html><html><head><title>eBay</title></head><body><div class=nuova-pagina>Tutto è cambiato</div></body></html>'); return true;
      default: break;
    }
    if (u.pathname === '/sch/i.html') { html(200, this.paginaRisultati(u.searchParams)); return true; }
    const numero = (annuncio ?? descrizione)![1]!;
    const o = this.oggetti.find((x) => this.#numero(x) === numero);
    if (!o || o.cancellato) { html(404, '<html><body>Non trovato</body></html>'); return true; }
    if (descrizione) { html(200, `<!DOCTYPE html><html><body><div class=menu-venditore>NEGOZIO ESPANSIONI ACCESSORI</div><div data-marko-key="@container s0-2-12" class=x-item-description-child data-testid=x-item-description-child><p>${o.descrizione ?? ''}</p></div><script>non leggere</script></body></html>`); return true; }
    const fuori = o.finito || o.esaurito;
    const prodotto = { '@type': 'Product', '@context': 'https://schema.org', name: o.titolo, offers: { '@type': 'Offer', url: `https://www.ebay.it/itm/${numero}`, availability: `https://schema.org/${fuori ? 'OutOfStock' : 'InStock'}`, priceCurrency: 'EUR', price: String(o.asta ? o.offerta ?? o.prezzo : o.prezzo) } };
    html(200, `<!DOCTYPE html><html><head><title>${o.titolo} | eBay</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"ItemPage","url":"https://www.ebay.it/itm/${numero}"}</script>`
      + `<script type="application/ld+json">${JSON.stringify(prodotto)}</script></head><body>${o.finito ? '<div class=ux-message>Questa inserzione è terminata.</div>' : ''}`
      + `<iframe id=desc_ifr title="Descrizione dell'oggetto del venditore" sandbox="allow-scripts" src=https://itm.ebaydesc.com/itmdesc/${numero}?t=1797573924000&category=2544&lang=it></iframe></body></html>`);
    return true;
  }

  #sommario(o: OggettoFinto): object {
    const prezzo = { value: o.prezzo.toFixed(2), currency: 'EUR' };
    return {
      itemId: o.id, title: o.titolo, leafCategoryIds: ['180349'], categories: [{ categoryId: '180349', categoryName: 'Giochi da tavolo' }],
      image: { imageUrl: `https://i.ebayimg.com/images/g/finta/s-l225.jpg?${o.id}` }, price: prezzo,
      ...(o.asta ? { currentBidPrice: { value: (o.offerta ?? o.prezzo).toFixed(2), currency: 'EUR' }, bidCount: 3 } : {}),
      itemHref: `https://api.ebay.com/buy/browse/v1/item/${encodeURIComponent(o.id)}`, seller: { username: 'venditore_finto', feedbackPercentage: '100.0', feedbackScore: 42 },
      condition: o.condizione ?? 'Usato', conditionId: '3000', thumbnailImages: [{ imageUrl: `https://i.ebayimg.com/images/g/finta/s-l140.jpg?${o.id}` }],
      shippingOptions: [{ shippingCostType: 'FIXED', shippingCost: { value: (o.spedizione ?? 0).toFixed(2), currency: 'EUR' } }],
      buyingOptions: o.asta ? ['AUCTION'] : ['FIXED_PRICE'], itemWebUrl: `https://www.ebay.it/itm/${o.id.split('|')[1] ?? o.id}`,
      itemLocation: { city: o.citta ?? 'Roma', postalCode: '001**', country: 'IT' }, adultOnly: false, legacyItemId: o.id.split('|')[1] ?? o.id,
      itemCreationDate: o.creato ?? '2026-12-15T06:00:00.000Z', shortDescription: (o.descrizione ?? '').slice(0, 80),
    };
  }

  cerca(p: URLSearchParams): OggettoFinto[] {
    const parole = (p.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const filtro = p.get('filter') ?? '';
    const nella = filtro.includes('searchInDescription:true');
    const prezzo = filtro.match(/price:\[([\d.]*)\.\.([\d.]*)\]/);
    const da = prezzo?.[1] ? Number(prezzo[1]) : 0;
    const a = prezzo?.[2] ? Number(prezzo[2]) : Infinity;
    const opzione = filtro.match(/buyingOptions:\{(\w+)\}/)?.[1];
    return this.oggetti.filter((o) => {
      const testo = `${o.titolo} ${nella ? o.descrizione ?? '' : ''}`.toLowerCase();
      const p = o.asta ? o.offerta ?? o.prezzo : o.prezzo;
      return parole.every((w) => testo.includes(w)) && p >= da && p <= a && (!opzione || (opzione === 'AUCTION') === Boolean(o.asta)) && !o.cancellato;
    });
  }

  async #rispondi(q: IncomingMessage, s: ServerResponse): Promise<void> {
    const u = new URL(q.url!, 'http://x');
    let corpo = '';
    for await (const c of q) corpo += String(c);
    this.richieste.push({ percorso: u.pathname, parametri: u.searchParams, intestazioni: q.headers });
    if (this.#sito(u, s)) return;
    const json = (stato: number, j: unknown): void => void s.writeHead(stato, { 'content-type': 'application/json' }).end(JSON.stringify(j));
    const errore = (stato: number, id: number, messaggio: string): void => json(stato, { errors: [{ errorId: id, domain: 'API_BROWSE', category: 'REQUEST', message: messaggio }] });
    if (u.pathname === '/identity/v1/oauth2/token') {
      const atteso = `Basic ${Buffer.from(`${this.chiavi.id}:${this.chiavi.segreto}`).toString('base64')}`;
      const p = new URLSearchParams(corpo);
      if (q.method !== 'POST' || q.headers.authorization !== atteso || p.get('grant_type') !== 'client_credentials') return json(401, { error: 'invalid_client', error_description: 'client authentication failed' });
      if (p.get('scope') !== 'https://api.ebay.com/oauth/api_scope') return json(400, { error: 'invalid_scope', error_description: 'The requested scope is invalid' });
      this.tokenDati++;
      return json(200, { access_token: `v^1.1#i^1#finto-${this.tokenDati}`, expires_in: 7200, token_type: 'Application Access Token' });
    }
    if (!/^Bearer v\^1\.1#i\^1#finto-\d+$/.test(q.headers.authorization ?? '') || this.comportamento === '401') return errore(401, 1001, 'Invalid access token');
    // La ricerca per immagine: solo dove eBay dice che c'è, con la foto in base64 nel corpo.
    if (u.pathname === '/buy/browse/v1/item_summary/search_by_image' && this.comportamento === 'normale') {
      if (!['EBAY_US', 'EBAY_DE', 'EBAY_GB', 'EBAY_AU'].includes(String(q.headers['x-ebay-c-marketplace-id']))) return errore(400, 12001, 'The marketplace value is invalid');
      const foto = (JSON.parse(corpo || '{}') as { image?: string }).image ?? '';
      if (q.method !== 'POST' || Buffer.from(foto, 'base64').length < 60) return errore(400, 12002, 'The image is invalid');
      const trovati = this.oggetti.slice(0, Number(u.searchParams.get('limit') ?? 50));
      return json(200, { total: trovati.length, itemSummaries: trovati.map((o) => this.#sommario(o)) });
    }
    if (q.headers['x-ebay-c-marketplace-id'] !== 'EBAY_IT') return errore(400, 12001, 'The marketplace value is invalid');
    switch (this.comportamento) {
      case '403': return errore(403, 1100, 'Access denied');
      case '429': return errore(429, 2001, 'The request limit has been reached for the resource.');
      case '500': return errore(500, 10001, 'There was a problem with an eBay internal system or process.');
      case 'rotto': return void s.writeHead(200, { 'content-type': 'application/json' }).end('{"itemSummaries":"non una lista"}');
      default: break;
    }
    if (u.pathname === '/buy/browse/v1/item_summary/search') {
      const trovati = this.cerca(u.searchParams);
      const limite = Number(u.searchParams.get('limit') ?? 50);
      return json(200, { href: `https://api.ebay.com${u.pathname}${u.search}`, total: trovati.length, limit: limite, offset: 0, itemSummaries: trovati.slice(0, limite).map((o) => this.#sommario(o)) });
    }
    const oggetto = u.pathname.match(/^\/buy\/browse\/v1\/item\/(.+)$/);
    if (oggetto) {
      const o = this.oggetti.find((x) => x.id === decodeURIComponent(oggetto[1]!));
      if (!o || o.cancellato) return errore(404, 11001, 'The specified item Id was not found.');
      return json(200, {
        ...this.#sommario(o), description: `<div><p>${o.descrizione ?? ''}</p><script>non leggere</script></div>`,
        estimatedAvailabilities: [{ deliveryOptions: ['SHIP_TO_HOME'], estimatedAvailabilityStatus: o.esaurito ? 'OUT_OF_STOCK' : 'IN_STOCK', estimatedAvailableQuantity: o.esaurito ? 0 : 1 }],
        ...(o.finito ? { itemEndDate: '2026-12-01T00:00:00.000Z' } : { itemEndDate: '2027-01-15T00:00:00.000Z' }),
      });
    }
    return errore(404, 2002, 'Resource not found');
  }
}
