// Subito finto: la pagina dei risultati con i dati in __NEXT_DATA__, la pagina di un annuncio con il JSON-LD e il robots.txt,
// con la forma vista sul sito vero il 18/12/2026 (docs/SITE_NOTES.md). DEDOTTO, mai visto: la pagina di una verifica e la forma
// delle voci in `boostedItems` (sul vero la lista c'era, ma vuota: qui hanno la stessa forma delle altre).

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type AnnuncioSubitoFinto = {
  id: number; titolo: string; prezzo: number; descrizione?: string; condizione?: string; citta?: string; sigla?: string; categoria?: string;
  data?: string; cancellato?: boolean; evidenza?: boolean;
};
export type ComportamentoSubito = 'normale' | '403' | '429' | '500' | 'rotto';

/** Il robots.txt vero del 18/12/2026, accorciato alle righe che contano. */
export const ROBOTS_SUBITO = `# It is expressively forbidden to use search robots or other automatic methods
# to access Subito.it. Only if Subito.it has given such permission can be accepted.
User-agent: *
Allow: /
Disallow: /ai?preselect
Disallow: /vi/
#Pagination
Disallow: */?o=*
Disallow: *&o=*
#User profile
Disallow: /utente/
`;

export class SubitoFinto {
  annunci: AnnuncioSubitoFinto[] = [];
  comportamento: ComportamentoSubito = 'normale';
  robots = ROBOTS_SUBITO;
  richieste: { percorso: string; parametri: URLSearchParams; intestazioni: IncomingMessage['headers'] }[] = [];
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
  get pagine(): typeof this.richieste { return this.richieste.filter((r) => r.percorso === '/annunci-italia/vendita/usato/'); }
  get pagineAnnunci(): typeof this.richieste { return this.richieste.filter((r) => r.percorso.endsWith('.htm')); }

  #slug = (a: AnnuncioSubitoFinto): string => `${a.titolo.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${(a.citta ?? 'roma').toLowerCase()}-${a.id}`;
  url = (a: AnnuncioSubitoFinto): string => `https://www.subito.it/${a.categoria ?? 'hobby-collezionismo'}/${this.#slug(a)}.htm`;

  /** Una voce come in `initialState.items.originalList`: i campi visti sul sito vero. */
  #voce(a: AnnuncioSubitoFinto): object {
    const euro = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','));
    return {
      kind: 'AdItem', urn: `id:ad:00000000-0000-4000-8000-${String(a.id).padStart(12, '0')}:list:${a.id}`,
      type: { key: 's', value: 'In vendita', weight: 0 },
      category: { id: '21', label: 'Collezionismo', parentId: '18', friendlyName: a.categoria ?? 'hobby-collezionismo', weight: 42 },
      subject: a.titolo, body: a.descrizione ?? '', date: a.data ?? '2026-12-15 08:15:00',
      images: [{ cdnBaseUrl: `https://images.sbito.it/api/v1/sbt-ads-images-pro/images/f4/finta-${a.id}` }],
      features: {
        '/item_condition': { type: 'list', uri: '/item_condition', label: 'Condizione', values: [{ key: '20', value: a.condizione ?? 'Come nuovo - perfetto o ricondizionato', weight: 2 }] },
        '/item_shippable': { type: 'list', uri: '/item_shippable', label: 'Spedizione disponibile', values: [{ key: '1', value: 'Sì' }] },
        '/price': { type: 'list', uri: '/price', label: 'Prezzo', values: [{ key: euro(a.prezzo), value: `${euro(a.prezzo)} €` }] },
      },
      // Il venditore c'è, nella pagina vera: Scoutly non lo legge.
      advertiser: { name: '', type: 0, userId: '126107328', company: false },
      geo: { uri: '/geo', type: 'geo', label: 'Comune', region: { value: 'Lazio' }, city: { value: a.citta ?? 'Roma', shortName: a.sigla ?? 'RM' }, town: { value: a.citta ?? 'Roma' } },
      urls: { default: this.url(a), mobile: this.url(a).replace('www.', 'm.') },
    };
  }

  /** La ricerca del sito: `q`, `qso=true` solo nel titolo, i più recenti prima. */
  cerca(p: URLSearchParams): AnnuncioSubitoFinto[] {
    const parole = (p.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const soloTitolo = p.get('qso') === 'true';
    return this.annunci.filter((a) => !a.cancellato && !a.evidenza && parole.every((w) => `${a.titolo} ${soloTitolo ? '' : a.descrizione ?? ''}`.toLowerCase().includes(w)));
  }

  paginaRisultati(p: URLSearchParams): string {
    const trovati = this.cerca(p);
    const evidenza = this.annunci.filter((a) => a.evidenza);
    const dati = {
      props: { pageProps: { statusCode: 200, pageName: 'listing', initialState: {
        search: { query: p.get('q') ?? '', qso: p.get('qso') === 'true', filtersLabels: { q: p.get('q') ?? '', qso: p.get('qso') === 'true' ? 'Sì' : 'No', sort: '' } },
        items: { total: trovati.length, totalPages: 1, hasError: false, originalList: trovati.map((a) => this.#voce(a)), galleryList: [], boostedItems: evidenza.map((a) => this.#voce(a)) },
      } } },
      page: '/listing', buildId: 'finto',
    };
    return `<!DOCTYPE html><html lang="it"><head><title>${p.get('q')} - Vendita in tutta Italia - Subito.it</title></head><body><div id="__next"></div>`
      + `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(dati)}</script></body></html>`;
  }

  #rispondi(q: IncomingMessage, s: ServerResponse): void {
    const u = new URL(q.url!, 'http://x');
    this.richieste.push({ percorso: u.pathname, parametri: u.searchParams, intestazioni: q.headers });
    const html = (stato: number, t: string, altre: Record<string, string> = {}): void => void s.writeHead(stato, { 'content-type': 'text/html; charset=utf-8', ...altre }).end(t);
    if (u.pathname === '/robots.txt') return void s.writeHead(200, { 'content-type': 'text/plain' }).end(this.robots);
    switch (this.comportamento) {
      case '403': return html(403, '<html><head><title>Access Denied</title></head><body>Access Denied</body></html>');
      case '429': return html(429, '<html><body>Too Many Requests</body></html>', { 'retry-after': '60' });
      case '500': return html(500, '<html><body>Errore</body></html>');
      case 'rotto': return html(200, '<!DOCTYPE html><html><head><title>Subito</title></head><body><main>Tutto nuovo</main></body></html>');
      default: break;
    }
    if (u.pathname === '/annunci-italia/vendita/usato/') return html(200, this.paginaRisultati(u.searchParams));
    const numero = u.pathname.match(/-(\d+)\.htm$/)?.[1];
    const a = numero ? this.annunci.find((x) => String(x.id) === numero) : undefined;
    if (!a || a.cancellato) return html(410, '<html><body>Annuncio non più disponibile</body></html>');
    const ld = { '@context': 'https://schema.org', '@type': 'Product', name: a.titolo, image: [`https://images.sbito.it/api/v1/sbt-ads-images-pro/images/f4/finta-${a.id}?rule=fullscreen-1x-auto`], offers: { '@type': 'Offer', price: a.prezzo, priceCurrency: 'EUR', availability: 'https://schema.org/InStock' } };
    return html(200, `<!DOCTYPE html><html lang="it"><head><title>${a.titolo} - In vendita a ${a.citta ?? 'Roma'}</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>${a.titolo}</h1></body></html>`);
  }
}
