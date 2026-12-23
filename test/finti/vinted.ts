// Vinted finto. Le pagine hanno la forma misurata su vinted.it il 15/12/2026 (docs/SITE_NOTES.md):
// 96 carte nell'HTML e gli stessi dati in un solo `self.__next_f.push([1,"…"])`. I titoli sono inventati.
// DEDOTTO, non visto sul vero: la pagina di verifica (CAPTCHA) e le risposte 403 e 429.
// Pagina di un annuncio: forma misurata il 18/12/2026 (JSON-LD «Product» e `is_closed`, `is_reserved`, `is_hidden` nel flusso).
// DEDOTTO, non visto: annuncio venduto (`is_closed` vero, availability «SoldOut») e cancellato (404).

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type AnnuncioFinto = { id: number; titolo: string; prezzo: number; marca?: string; taglia?: string; condizione?: string; categoria?: number; promosso?: boolean; foto?: string;
  /** Vinted lo mostra anche se il titolo non contiene le parole cercate: errori di scrittura, annunci «simili». */
  simile?: boolean;
  /** Per la pagina dell'annuncio. */
  descrizione?: string; venduto?: boolean; riservato?: boolean; cancellato?: boolean };

/** La pagina di un annuncio: il blocco JSON-LD e, nel flusso, gli stati dell'annuncio seguiti da quelli di un annuncio simile (che non devono contare). */
export function paginaAnnuncioFinta(a: AnnuncioFinto): string {
  const prodotto = {
    '@context': 'https://schema.org', '@type': 'Product', name: a.titolo, description: a.descrizione ?? '', image: FOTO, brand: { '@type': 'Brand', name: a.marca ?? 'Senza marca' },
    offers: { '@type': 'Offer', availability: a.venduto ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock', itemCondition: 'https://schema.org/UsedCondition', price: a.prezzo, priceCurrency: 'EUR', url: `https://www.vinted.it/items/${a.id}-${fetta(a.titolo)}` },
    category: 'Giochi da tavolo', color: 'Nero',
  };
  const flusso = JSON.stringify(`5:["$","x",null,{"item":{"id":${a.id},"title":${JSON.stringify(a.titolo)},"is_closed":${a.venduto === true},"can_buy":${!a.venduto},"is_reserved":${a.riservato === true},"is_hidden":false,"seller_id":999},`
    + `"similar":[{"id":${a.id + 1},"is_closed":true,"is_reserved":true,"is_hidden":true}]}]`);
  return `<!DOCTYPE html><html lang="it"><head><title>${html(a.titolo)} | Vinted</title><meta name="description" content="${html(`${a.titolo} - ${a.descrizione ?? ''}`)}">`
    + `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [] })}</script>`
    + `<script type="application/ld+json">${JSON.stringify(prodotto)}</script></head><body><main>${html(a.titolo)}</main>`
    + `<script>self.__next_f.push([1,${flusso}])</script></body></html>`;
}

const html = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const virgola = (p: number): string => `${p.toFixed(2).replace('.', ',')} €`;
const totale = (p: number): number => Math.round((p * 1.05 + 0.7) * 100) / 100;
const fetta = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const FOTO = 'https://images1.vinted.net/t/05_014de_finta/310x430/abc.webp?s=0000';

export const CATEGORIE_FINTE = [
  [1904, 'Donna', -1], [5, 'Uomo', -1], [2993, 'Articoli griffati', -1], [1193, 'Bambini', -1], [1918, 'Casa', -1], [2994, 'Elettronica', -1], [2309, 'Libri e media', -1],
  [4824, 'Hobby e collezionismo', -1], [4332, 'Sport', -1], [4881, 'Giochi da tavolo', 4824], [4883, 'Giochi da tavolo con miniature', 4824], [4882, 'Puzzle', 4824], [3565, 'Telefoni cellulari e comunicazione', 2994],
] as const;

const NOMI: Record<string, Record<string, string>> = {
  brand_ids: { 53: 'Nike', 77: 'Hasbro' }, size_ids: { 208: 'M', 209: 'L' },
  status_ids: { 6: 'Nuovo con cartellino', 1: 'Nuovo senza cartellino', 2: 'Ottime', 3: 'Buone', 4: 'Discrete' },
};

function carta(a: AnnuncioFinto): string {
  const b = `product-item-id-${a.id}`;
  const cond = a.condizione ?? 'Ottime';
  const alt = `${a.titolo}${a.marca ? `, brand: ${a.marca}` : ''}, condizioni: ${cond}${a.taglia ? `, taglia: ${a.taglia}` : ''}, ${a.prezzo.toFixed(2)} €, ${totale(a.prezzo).toFixed(2)} €`;
  return `<div class="feed-grid__item" data-testid="grid-item"><div><div><div class="x_container" data-testid="${b}"><div><div data-testid="${b}--image"><img src="${a.foto ?? FOTO}" alt="${html(alt)}" class="web_ui__Image__content" data-testid="${b}--image--img"></div>`
    + `<a href="/items/${a.id}-${fetta(a.titolo)}?referrer=catalog" class="x__overlay" data-testid="${b}--overlay-link" aria-labelledby="_R_1_" target="_self" rel="noreferrer"><span>,</span><span>,</span></a>`
    + `<div><button type="button" aria-label="Aggiungi ai preferiti" data-testid="${b}--favourite"><span data-testid="favourite-icon"></span><span data-testid="favourite-count-text">3</span></button></div></div>`
    + `<div data-testid="${b}--summary"><div data-testid="${b}--spacing"></div><div data-testid="${b}--description"><div data-testid="${b}--description--content"><p class="web_ui__Text" data-testid="${b}--description-title">${html(a.marca ?? a.titolo)}</p></div><p class="web_ui__Text" data-testid="${b}--description-subtitle">${html(a.taglia ? `${a.taglia} · ${cond}` : cond)}</p></div>`
    + `<div data-testid="${b}--title-container--parent"><span class="web_ui__Text" data-testid="${b}--price-text">${virgola(a.prezzo)}</span></div><div data-testid="${b}--breakdown"><span data-testid="total-combined-price">${virgola(totale(a.prezzo))}</span><span data-testid="service-fee-included-title">incl.</span></div></div></div></div></div></div>`;
}

function dato(a: AnnuncioFinto): object {
  const cond = a.condizione ?? 'Ottime';
  const foto = a.foto ?? FOTO;
  return {
    id: a.id,
    productItem: {
      id: a.id, title: a.titolo, url: `/items/${a.id}-${fetta(a.titolo)}`, favouriteCount: 3,
      price: { amount: a.prezzo.toFixed(2), currencyCode: 'EUR' }, serviceFee: { amount: (totale(a.prezzo) - a.prezzo).toFixed(2), currencyCode: 'EUR' },
      totalItemPrice: { amount: totale(a.prezzo).toFixed(2), currencyCode: 'EUR' }, isPromoted: a.promosso ?? false, isFavourite: false,
      thumbnailUrl: foto, thumbnailUrls: [foto], dominantColor: '#aabbcc', user: { id: 999, photo: null, thumbnailUrl: null, isBusiness: false },
      photos: [{ url: foto, thumbnails: [{ height: 70, original_size: null, type: 'thumb70x100', url: foto, width: 70 }], isMain: true, imageNo: 1 }],
      itemBox: { firstLine: a.marca ?? a.titolo, secondLine: a.taglia ? `${a.taglia} · ${cond}` : cond, exposure: '$undefined', exposures: [], ffExposures: [], accessibilityLabel: 'x', badge: '$undefined', actions: '$undefined', itemId: String(a.id) },
    },
    pricingDto: '$undefined',
    catalogTracking: { contentSource: a.promosso ? 'search_promoted_items' : 'search', ownerId: 999, searchScore: 1.5, searchSignals: '$undefined' },
  };
}

export type OpzioniPagina = { senzaDati?: boolean; senzaCarte?: boolean; senzaEco?: boolean; totale?: number };

export function paginaFinta(annunci: AnnuncioFinto[], p: URLSearchParams, o: OpzioniPagina = {}): string {
  const scelti = Object.keys(NOMI).filter((k) => p.has(`${k}[]`)).map((k) => ({ type: k.replace('_ids', ''), ids: p.getAll(`${k}[]`) }));
  const cat = [...p.getAll('catalog[]')].map(Number);
  const eco = {
    filters: { catalogIds: cat, priceFrom: p.get('price_from') ?? '$undefined', priceTo: p.get('price_to') ?? '$undefined', currency: p.get('currency') ?? 'EUR', sortBy: p.get('order') ?? 'relevance', query: p.get('search_text') ?? '$undefined', page: 1, perPage: 96, time: '$undefined', selectedDynamicFilters: o.senzaEco ? [] : scelti, searchByImageId: '$undefined' },
    dynamicFilters: { dynamicFilters: [{ id: 7, title: 'Taglia', type: 'size' }] },
  };
  const cats = CATEGORIE_FINTE.map(([id, title, parentId], i) => ({ id, title, code: `C${id}`, url: `/catalog/${id}-x`, order: i, photo: { url: 'https://static-assets.vinted.com/x.png' }, customUrl: '$undefined', depth: parentId === -1 ? 0 : 1, parentId, catalogIds: [] }));
  // Nella pagina vera l'albero del menu viene prima dell'elenco piatto, con un «catalogs» dentro ogni voce.
  const albero = Array.from({ length: 5 }, (_, i) => ({ id: i, title: `Ramo ${i}`, catalogs: Array.from({ length: 4 }, (_x, j) => ({ id: i * 10 + j, title: `Foglia ${j}`, catalogs: [] })) }));
  const dati = `1:"$Sreact.fragment"\n2:["$","x",null,{"tree":{"catalogs":${JSON.stringify(albero)}},"catalogs":${JSON.stringify(cats)},"uiState":"SUCCESS","errors":[]}]\n`
    + `3:["$","y",null,{"initialCatalogState":${JSON.stringify(eco)},"general":{"title":"$undefined"},"items":{"items":${JSON.stringify(annunci.map(dato))},"pagination":{"current_page":1,"per_page":96,"time":1797355820,"total_entries":${o.totale ?? annunci.length},"total_pages":1}}}]\n`;
  const chip = (chiave: string, valore: string, nome: string): string => `<button data-testid="catalog--selected-filter-${chiave}-${html(valore)}"><span data-testid="catalog--selected-filter-${chiave}-${html(valore)}--text">${html(nome)}</span></button>`;
  const filtri = [...cat.map((c) => chip('catalogIds', String(c), CATEGORIE_FINTE.find((x) => x[0] === c)?.[1] ?? 'Categoria')),
    ...(p.get('search_text') ? [chip('query', p.get('search_text')!, p.get('search_text')!)] : []),
    ...(p.get('price_to') ? [chip('priceTo', p.get('price_to')!, `Massimo ${virgola(Number(p.get('price_to')))}`)] : []),
    ...scelti.flatMap((s) => s.ids.map((i) => chip(`${s.type}Ids`, i, NOMI[`${s.type}_ids`]?.[i] ?? i)))].join('');
  return `<!DOCTYPE html><html lang="it-IT"><head><title>Articoli | Vinted</title></head><body><header><a data-testid="header--login-button">Iscriviti | Accedi</a></header><div>${filtri}</div><h3>${annunci.length} risultati</h3>`
    + `<div class="feed-grid">${o.senzaCarte ? '' : annunci.map(carta).join('')}</div>`
    + `${o.senzaDati ? '' : `<script>self.__next_f.push([1,${JSON.stringify(dati).replace(/</g, '\\u003c')}])</script>`}</body></html>`;
}

export const ROBOTS_VERO = `User-agent: *
Disallow: /checkout
Disallow: /util
Disallow: /apipie/
Disallow: /admin_alert/new
Disallow: /member/
Disallow: /inbox
Allow: /member/1
Allow: /
Content-Signal: ai-train=no, search=yes, ai-input=yes

User-agent: grapeshot
Disallow: /items

User-agent: GPTBot
User-agent: ClaudeBot
Disallow: /
`;

export type Comportamento = 'normale' | '403' | '429' | 'verifica' | 'cambiata' | 'errore500' | 'muto' | 'accesso';

export class VintedFinto {
  annunci: AnnuncioFinto[] = [];
  comportamento: Comportamento = 'normale';
  /** Il Retry-After della risposta 429, in secondi. */
  riprovaDopo = '3600';
  robots = ROBOTS_VERO;
  /** Una riga per pagina chiesta: serve a contare le letture e a controllare il ritmo. */
  richieste: { quando: number; metodo: string; percorso: string; parametri: URLSearchParams; agente: string; biscotti: string | undefined }[] = [];
  readonly #server = createServer((q, s) => this.#rispondi(q, s));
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
  get letture(): typeof this.richieste { return this.richieste.filter((r) => r.percorso === '/catalog'); }
  get pagineAnnunci(): typeof this.richieste { return this.richieste.filter((r) => r.percorso.startsWith('/items/')); }

  cerca(p: URLSearchParams): AnnuncioFinto[] {
    const testo = (p.get('search_text') ?? '').toLowerCase();
    const da = Number(p.get('price_from') ?? 0);
    const a = Number(p.get('price_to') ?? Infinity);
    const stati = p.getAll('status_ids[]').map((i) => NOMI.status_ids![i]);
    const marche = p.getAll('brand_ids[]').map((i) => NOMI.brand_ids![i]);
    const cat = p.getAll('catalog[]').map(Number);
    // Una categoria comprende quelle che ha sotto.
    const ramo = (c: number): number[] => [c, ...CATEGORIE_FINTE.filter((x) => x[0] === c && x[2] > 0).map((x) => x[2])];
    // Come il vero Vinted, la ricerca aggiunge annunci «simili» che non contengono la parola: quelli con «~» nel titolo valgono per tutte.
    return this.annunci.filter((x) => (!testo || x.simile || x.titolo.includes('~') || testo.split(' ').some((w) => x.titolo.toLowerCase().replace(/\s/g, '').includes(w)))
      && x.prezzo >= da && x.prezzo <= a && (!stati.length || stati.includes(x.condizione ?? 'Ottime')) && (!marche.length || marche.includes(x.marca ?? '')) && (!cat.length || x.categoria === undefined || ramo(x.categoria).some((c) => cat.includes(c)))).slice(0, 96);
  }

  #rispondi(q: IncomingMessage, s: ServerResponse): void {
    const u = new URL(q.url!, 'http://x');
    this.richieste.push({ quando: Date.now(), metodo: q.method!, percorso: u.pathname, parametri: u.searchParams, agente: q.headers['user-agent'] ?? '', biscotti: q.headers.cookie });
    const manda = (stato: number, corpo: string, altre: Record<string, string> = {}): void => void s.writeHead(stato, { 'content-type': 'text/html; charset=utf-8', server: 'cloudflare', ...altre }).end(corpo);
    if (u.pathname === '/robots.txt') return manda(200, this.robots, { 'content-type': 'text/plain' });
    const annuncio = u.pathname.match(/^\/items\/(\d+)/);
    if (annuncio && this.comportamento === 'normale') {
      const a = this.annunci.find((x) => x.id === Number(annuncio[1]));
      return !a || a.cancellato ? manda(404, '<html><title>Pagina non trovata</title></html>') : manda(200, paginaAnnuncioFinta(a));
    }
    if (u.pathname !== '/catalog' && !annuncio) return manda(404, 'no');
    switch (this.comportamento) {
      case '403': return manda(403, '<html><title>Forbidden</title></html>');
      case '429': return manda(429, 'Too many requests', { 'retry-after': this.riprovaDopo });
      case 'verifica': return manda(403, '<html><title>Just a moment...</title><script src="https://challenges.cloudflare.com/x.js"></script></html>', { 'cf-mitigated': 'challenge' });
      case 'cambiata': return manda(200, '<!DOCTYPE html><html><head><title>Vinted</title></head><body><main>Una pagina tutta nuova</main></body></html>');
      case 'errore500': return manda(502, 'bad gateway');
      case 'accesso': return manda(302, '', { location: '/member/signup/select_type' });
      case 'muto': return;
      default: return manda(200, paginaFinta(this.cerca(u.searchParams), u.searchParams));
    }
  }
}
