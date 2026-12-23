// Il lettore di Vinted: una pagina di risultati per volta, senza account, in sola lettura.
// Ogni forma letta qui è stata vista sul sito il 15/12/2026 (docs/SITE_NOTES.md). Quello che non lo è, è scritto.
//
// Cosa non fa, e non deve fare: proxy, CAPTCHA risolti in automatico, browser mascherato. Si presenta come Scoutly.

import { centesimi } from '../../condiviso/prezzi.ts';
import { leggiLinkVinted, type RichiestaVinted } from '../../condiviso/vinted-url.ts';
import { SITO_FONTE, type AnnuncioLetto, type Disponibilita } from '../../condiviso/tipi.ts';
import { ErroreFonte } from './errori.ts';
import { nomeEFoto } from './jsonld.ts';

const PAGINA_MASSIMA = 16 * 1024 * 1024;

export type FiltroLetto = { chiave: string; valore: string; nome: string };
export type Categoria = { id: number; titolo: string; percorso: string; livello: number; ordine: number };
export type PaginaVinted = {
  annunci: AnnuncioLetto[];
  totale: number | null;
  filtri: FiltroLetto[];
  /** Filtri chiesti e non applicati dal sito. */
  note: string[];
  /** Da dove vengono i dati: utile quando il sito cambia. */
  modo: 'dati' | 'carte';
  categorie: Categoria[] | null;
};

// ── Lettura ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Chi legge e come si presenta. `nome` serve ai messaggi: lo stesso scaricatore legge Vinted e le pagine di eBay. */
export type Lettore = { agente: string; attesaMs: number; base: string | null; fetch?: typeof fetch; nome?: string };

/** Una sola GET, senza cookie. I rinvii si seguono solo restando sullo stesso sito; `finale` è l'indirizzo dell'ultima risposta. */
export async function scarica(indirizzo: string, l: Lettore): Promise<{ stato: number; testo: string; intestazioni: Headers; finale: string }> {
  const chiedi = l.fetch ?? fetch;
  const sito = l.nome ?? 'Vinted';
  let u = new URL(indirizzo);
  const host = u.host;
  const stop = AbortSignal.timeout(l.attesaMs);
  try {
    for (let salti = 0; salti < 4; salti++) {
      const vero = l.base ? new URL(u.pathname + u.search, l.base) : u;
      const r = await chiedi(vero, {
        method: 'GET', redirect: 'manual', signal: stop,
        headers: { 'user-agent': l.agente, accept: 'text/html,application/xhtml+xml', 'accept-language': 'it-IT,it;q=0.9' },
      });
      const verso = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && verso) {
        await r.body?.cancel();
        const dopo = new URL(verso, u);
        if (dopo.host !== host || dopo.protocol !== u.protocol) throw new ErroreFonte('contratto', `${sito} rimanda a un altro sito.`, { stato: r.status });
        if (/^\/(?:member|signup|login|session|signin)/.test(dopo.pathname)) throw new ErroreFonte('blocco', `${sito} chiede di accedere per vedere i risultati.`, { stato: r.status });
        u = dopo;
        continue;
      }
      return { stato: r.status, testo: await leggiCorpo(r, sito), intestazioni: r.headers, finale: u.href };
    }
    throw new ErroreFonte('contratto', `Troppi rinvii da ${sito}.`);
  } catch (e) {
    if (e instanceof ErroreFonte) throw e;
    if (stop.aborted) throw new ErroreFonte('temporaneo', `${sito} non ha risposto entro ${Math.round(l.attesaMs / 1000)} secondi.`);
    throw new ErroreFonte('temporaneo', `${sito} non è raggiungibile in questo momento.`, { causa: String((e as Error & { cause?: { code?: string } }).cause?.code ?? (e as Error).name) });
  }
}

async function leggiCorpo(r: Response, sito: string): Promise<string> {
  if (!r.body) return '';
  const pezzi: Uint8Array[] = [];
  let n = 0;
  for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) {
    n += p.length;
    if (n > PAGINA_MASSIMA) throw new ErroreFonte('contratto', `La pagina di ${sito} è molto più grande del solito.`, { byte: n });
    pezzi.push(p);
  }
  return Buffer.concat(pezzi).toString('utf8');
}

/**
 * 403, 429 e pagine di verifica fermano la fonte. I segni di una verifica sono quelli noti di Cloudflare e DataDome:
 * su Vinted non se n'è ancora vista una, quindi sono dedotti.
 */
export function controllaBlocco(stato: number, intestazioni: Headers, testo: string): void {
  const server = intestazioni.get('server') ?? null;
  const verifica = intestazioni.has('cf-mitigated') || (testo.length < 200_000 && /challenges\.cloudflare\.com|cf-chl-|captcha-delivery\.com|<title>\s*Just a moment/i.test(testo));
  if (verifica) throw new ErroreFonte('blocco', 'Vinted chiede una verifica contro i programmi automatici.', { stato, server, verifica: true });
  if (stato === 429) throw new ErroreFonte('blocco', 'Vinted dice che le richieste sono troppe (429).', { stato, server, attesa: intestazioni.get('retry-after') });
  if (stato === 401 || stato === 403) throw new ErroreFonte('blocco', `Vinted ha rifiutato la lettura (${stato}).`, { stato, server });
  if (stato >= 500) throw new ErroreFonte('temporaneo', `Vinted ha un problema (${stato}).`, { stato });
  if (stato === 404 || stato === 410) throw new ErroreFonte('contratto', `La pagina dei risultati non c'è più (${stato}).`, { stato });
  if (stato === 400 || stato === 422) throw new ErroreFonte('richiesta', 'Vinted non accetta questa ricerca. Controlla il link o i filtri.', { stato });
  if (stato !== 200) throw new ErroreFonte('contratto', `Vinted ha risposto in modo inatteso (${stato}).`, { stato });
}

// ── Riconoscimento ───────────────────────────────────────────────────────────────────────────────────────────

/** I dati che la pagina passa al proprio programma: `self.__next_f.push([1,"…"])`, un testo JSON dentro un testo. */
export function datiDellaPagina(html: string): string {
  const inizio = 'self.__next_f.push([1,"';
  let tutto = '';
  let i = html.indexOf(inizio);
  while (i >= 0) {
    const da = i + inizio.length;
    let a = da;
    while (a < html.length && html[a] !== '"') a += html[a] === '\\' ? 2 : 1;
    try {
      tutto += JSON.parse(`"${html.slice(da, a)}"`) as string;
    } catch { /* pezzo illeggibile: si prova con gli altri */ }
    i = html.indexOf(inizio, a);
  }
  return tutto;
}

/** Il valore JSON che comincia in `da` (un `[` o un `{`), contando le parentesi fuori dai testi. */
export function valoreJson(testo: string, da: number): unknown {
  let livello = 0;
  let inTesto = false;
  for (let i = da; i < testo.length; i++) {
    const c = testo[i];
    if (inTesto) {
      if (c === '\\') i++;
      else if (c === '"') inTesto = false;
    } else if (c === '"') inTesto = true;
    else if (c === '[' || c === '{') livello++;
    else if (c === ']' || c === '}') {
      livello--;
      if (livello === 0) {
        try { return JSON.parse(testo.slice(da, i + 1)); } catch { return undefined; }
      }
    }
  }
  return undefined;
}

const dopo = (testo: string, chiave: string): unknown => {
  const i = testo.indexOf(chiave);
  return i < 0 ? undefined : valoreJson(testo, i + chiave.length - 1);
};

type Oggetto = Record<string, unknown>;
const oggetto = (v: unknown): Oggetto => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Oggetto) : {});
/** Nei dati di Next.js un valore assente è il testo "$undefined". */
const stringa = (v: unknown): string | null => (typeof v === 'string' && v && v !== '$undefined' ? v : null);

const CONDIZIONI_NOTE = new Set(['nuovo con cartellino', 'nuovo senza cartellino', 'ottime', 'buone', 'discrete']);

/** «M · Ottime» → taglia e condizione; «Ottime» → solo la condizione. */
export function dividiSeconda(riga: string | null): { taglia: string | null; condizione: string | null } {
  const p = (riga ?? '').split(' · ').map((x) => x.trim()).filter(Boolean);
  if (!p.length) return { taglia: null, condizione: null };
  if (p.length === 1) {
    // Sugli altri Vinted le condizioni hanno altri nomi: una voce sola e sconosciuta si tiene come condizione.
    return /^\d|^(?:X{0,3}[SML]|\d*XL|XXS|unica|taglia unica)$/i.test(p[0]!) && !CONDIZIONI_NOTE.has(p[0]!.toLowerCase()) ? { taglia: p[0]!, condizione: null } : { taglia: null, condizione: p[0]! };
  }
  return { taglia: p.slice(0, -1).join(' · '), condizione: p[p.length - 1]! };
}

const fotoValida = (u: string | null): string | null => {
  if (!u) return null;
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && /(?:^|\.)vinted\.net$/.test(x.hostname) ? x.href : null;
  } catch { return null; }
};

function daDati(grezzi: unknown[], host: string): AnnuncioLetto[] {
  const annunci: AnnuncioLetto[] = [];
  for (const g of grezzi) {
    const p = oggetto(oggetto(g).productItem);
    const id = String(p.id ?? oggetto(g).id ?? '');
    const titolo = stringa(p.title)?.trim();
    const percorso = stringa(p.url);
    if (!/^\d+$/.test(id) || !titolo || !percorso) continue;
    const scatola = oggetto(p.itemBox);
    const prima = stringa(scatola.firstLine);
    const prezzo = oggetto(p.price);
    annunci.push({
      id, titolo,
      url: `https://${host}${percorso.startsWith('/') ? percorso.split('?')[0] : `/items/${id}`}`,
      // Quando la marca manca, nella prima riga Vinted ripete il titolo.
      marca: prima && prima !== titolo ? prima : null,
      ...dividiSeconda(stringa(scatola.secondLine)),
      prezzo: centesimi(stringa(prezzo.amount)),
      prezzoTotale: centesimi(stringa(oggetto(p.totalItemPrice).amount)),
      valuta: stringa(prezzo.currencyCode) ?? 'EUR',
      foto: fotoValida(stringa(p.thumbnailUrl)),
      promosso: p.isPromoted === true,
    });
  }
  return annunci;
}

const ENTITA: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };
export const senzaEntita = (t: string): string => t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (tutto, hex: string, dec: string, nome: string) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITA[nome.toLowerCase()] ?? tutto);

const attributo = (tag: string, nome: string): string | null => {
  const m = tag.match(new RegExp(`\\s${nome}="([^"]*)"`));
  return m ? senzaEntita(m[1]!) : null;
};
const testoDi = (html: string, prova: string): string | null => {
  const i = html.indexOf(`data-testid="${prova}"`);
  if (i < 0) return null;
  const da = html.indexOf('>', i);
  const m = html.slice(da + 1, da + 1500).match(/^(?:\s|<(?!\/)[^>]*>|<!--.*?-->)*([^<]+)/);
  return m ? senzaEntita(m[1]!).trim() || null : null;
};

/** Seconda strada: le carte disegnate nell'HTML, se i dati cambiano forma. */
function daCarte(html: string, host: string): AnnuncioLetto[] {
  const annunci: AnnuncioLetto[] = [];
  const pezzi = html.split('data-testid="grid-item"').slice(1);
  for (const pezzo of pezzi) {
    const id = pezzo.match(/data-testid="product-item-id-(\d+)(?:--[\w-]+)?"/)?.[1];
    if (!id) continue;
    const carta = pezzo.slice(0, 20_000);
    const base = `product-item-id-${id}`;
    const img = carta.match(new RegExp(`<img[^>]*data-testid="${base}--image--img"[^>]*>`))?.[0] ?? '';
    const a = carta.match(new RegExp(`<a[^>]*data-testid="${base}--overlay-link"[^>]*>`))?.[0] ?? '';
    const alt = attributo(img, 'alt') ?? '';
    // L'ultima etichetta nota segna la fine del titolo: il titolo può contenere virgole.
    const fine = alt.search(/, (?:brand|condizioni|taglia): [^,]*(?:, (?:brand|condizioni|taglia): [^,]*)*, [\d.,]+\s?\S{1,4}, [\d.,]+\s?\S{1,4}$/);
    const prima = testoDi(carta, `${base}--description-title`);
    const corto = (fine >= 0 ? alt.slice(0, fine) : alt).trim();
    // Senza marca, la prima riga è il titolo intero: vince se nel titolo c'era qualcosa che sembrava un'etichetta.
    const titolo = prima && alt.startsWith(prima) && prima.length > corto.length ? prima : corto;
    if (!titolo) continue;
    annunci.push({
      id, titolo,
      url: `https://${host}${(attributo(a, 'href') ?? `/items/${id}`).split('?')[0]!.replace(/^https?:\/\/[^/]+/, '')}`,
      marca: prima && prima !== titolo ? prima : null,
      ...dividiSeconda(testoDi(carta, `${base}--description-subtitle`)),
      prezzo: centesimi(testoDi(carta, `${base}--price-text`)),
      prezzoTotale: centesimi(testoDi(carta, 'total-combined-price')),
      valuta: 'EUR',
      foto: fotoValida(attributo(img, 'src')),
      promosso: false,
    });
  }
  return annunci;
}

/** I nomi dei filtri applicati, come li scrive il sito: «Nike», «M», «Massimo 40,00 €». */
function filtriDellaPagina(html: string): FiltroLetto[] {
  const voci: FiltroLetto[] = [];
  for (const m of html.matchAll(/data-testid="catalog--selected-filter-([A-Za-z]+)-([^"]*?)--text"/g)) {
    const nome = testoDi(html.slice(m.index), m[0].slice('data-testid="'.length, -1));
    if (nome) voci.push({ chiave: m[1]!, valore: senzaEntita(m[2]!), nome });
  }
  return voci;
}

const TIPO_FILTRO: Record<string, { tipo: string; nome: string }> = {
  brand_ids: { tipo: 'brand', nome: 'marca' }, size_ids: { tipo: 'size', nome: 'taglia' }, status_ids: { tipo: 'status', nome: 'condizione' },
  color_ids: { tipo: 'color', nome: 'colore' }, material_ids: { tipo: 'material', nome: 'materiale' },
};

/** Confronta quello che abbiamo chiesto con quello che il sito dice di aver applicato. */
function filtriPersi(dati: string, r: RichiestaVinted): string[] {
  const eco = oggetto(dopo(dati, '"initialCatalogState":{"filters":{'));
  if (!Object.keys(eco).length) return [];
  const persi: string[] = [];
  const numeri = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number) : []);
  const scelti = Array.isArray(eco.selectedDynamicFilters) ? eco.selectedDynamicFilters.map(oggetto) : [];
  const manca = (chiesti: number[], avuti: number[]): boolean => chiesti.some((x) => !avuti.includes(x));
  if (manca(r.categorie, numeri(eco.catalogIds))) persi.push('categoria');
  for (const [f, valori] of Object.entries(r.filtri)) {
    const noto = TIPO_FILTRO[f];
    const tipo = noto?.tipo ?? f.replace(/_ids?$/, '');
    const avuti = scelti.filter((s) => s.type === tipo || s.type === f.replace(/_ids?$/, '')).flatMap((s) => numeri(s.ids));
    if (manca(valori, avuti)) persi.push(noto?.nome ?? tipo.replace(/_/g, ' '));
  }
  if (r.prezzoA !== null && centesimi(stringa(eco.priceTo)) !== r.prezzoA) persi.push('prezzo massimo');
  if (r.prezzoDa !== null && centesimi(stringa(eco.priceFrom)) !== r.prezzoDa) persi.push('prezzo minimo');
  return persi.map((p) => `Vinted non ha applicato il filtro «${p}»`);
}

/** L'elenco completo delle categorie sta in ogni pagina: si legge da lì, senza altre richieste. */
export function categorieDellaPagina(dati: string): Categoria[] | null {
  // La stessa chiave compare migliaia di volte nell'albero del menu: l'elenco piatto è quello in cui ogni voce ha livello e madre.
  const voce = dati.indexOf('"depth":0,"parentId":');
  const inizio = voce < 0 ? -1 : dati.lastIndexOf('"catalogs":[', voce);
  const grezze = inizio < 0 ? undefined : valoreJson(dati, inizio + '"catalogs":'.length);
  if (!Array.isArray(grezze) || grezze.length < 9) return null;
  const per = new Map<number, Oggetto>();
  for (const g of grezze) { const o = oggetto(g); if (Number.isInteger(o.id)) per.set(o.id as number, o); }
  const voci: Categoria[] = [];
  let ordine = 0;
  for (const [id, o] of per) {
    const titolo = stringa(o.title);
    if (!titolo) continue;
    const percorso: string[] = [];
    for (let x: Oggetto | undefined = o, giri = 0; x && giri < 8; x = per.get(Number(x.parentId)), giri++) percorso.unshift(String(x.title));
    voci.push({ id, titolo, percorso: percorso.join(' › '), livello: percorso.length - 1, ordine: ordine++ });
  }
  return voci;
}

/** Solo forma, mai contenuto: serve a capire cosa è cambiato quando la pagina non si riconosce più. */
export function diagnosi(html: string, dati: string): Record<string, string | number | boolean | null> {
  return {
    byte: html.length, titolo: (html.match(/<title[^>]*>([^<]{0,80})/)?.[1] ?? '').trim() || null, dati: dati.length,
    carte: html.split('data-testid="grid-item"').length - 1, elenco: dati.includes('"items":{"items":['), stato: dati.includes('"initialCatalogState"'),
    esito: dati.match(/"uiState":"([A-Z_]{1,30})"/)?.[1] ?? null,
  };
}

export function leggiPagina(html: string, richiesta: RichiestaVinted, conCategorie = false): PaginaVinted {
  const dati = datiDellaPagina(html);
  const grezzi = dopo(dati, '"items":{"items":[');
  const pagine = oggetto(dopo(dati, '"pagination":{'));
  const totale = typeof pagine.total_entries === 'number' ? pagine.total_entries : null;
  const comune = { totale, filtri: filtriDellaPagina(html), note: filtriPersi(dati, richiesta), categorie: conCategorie ? categorieDellaPagina(dati) : null };

  if (Array.isArray(grezzi)) {
    const annunci = daDati(grezzi, richiesta.host);
    // Se più di metà degli annunci non si legge, la forma è cambiata: meglio fermarsi che perdere annunci in silenzio.
    if (annunci.length >= grezzi.length / 2) return { annunci, modo: 'dati', ...comune };
  }
  const annunci = daCarte(html, richiesta.host);
  if (annunci.length) return { annunci, modo: 'carte', ...comune };
  throw new ErroreFonte('contratto', 'La pagina dei risultati di Vinted ha una forma che Scoutly non riconosce.', diagnosi(html, dati));
}

export async function leggiRicerca(indirizzo: string, l: Lettore, conCategorie = false): Promise<PaginaVinted> {
  const letto = leggiLinkVinted(indirizzo);
  if (!letto.ok) throw new ErroreFonte('richiesta', letto.motivo);
  const r = await scarica(indirizzo, l);
  controllaBlocco(r.stato, r.intestazioni, r.testo);
  return leggiPagina(r.testo, letto.richiesta, conCategorie);
}

// ── Pagina di un singolo annuncio ───────────────────────────────────────────────────────────────────────────

export type DettaglioVinted = { descrizione: string | null; disponibilita: Disponibilita | null; prezzo: number | null; valuta: string | null; titolo?: string | null; foto?: string | null };

/**
 * La pagina di un annuncio, misurata il 18/12/2026: un blocco JSON-LD «Product» con descrizione e offerta
 * (`availability` «InStock», prezzo, valuta) e, nel flusso della pagina, `is_closed`, `is_reserved`, `is_hidden` dell'annuncio.
 * DEDOTTO, non visto: come appare un annuncio venduto (availability diversa o `is_closed` vero) o cancellato (404).
 */
export function leggiPaginaAnnuncio(html: string, id: string): DettaglioVinted {
  const prodotti: Record<string, unknown>[] = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let j: unknown;
    try { j = JSON.parse(m[1]!); } catch { continue; }
    const voci = (Array.isArray(j) ? j : ((j as { '@graph'?: unknown[] })?.['@graph'] ?? [j])) as Record<string, unknown>[];
    for (const v of voci) {
      const tipo = v?.['@type'];
      if (tipo === 'Product' || (Array.isArray(tipo) && tipo.includes('Product'))) prodotti.push(v);
    }
  }
  const p = prodotti[0];
  if (!p) throw new ErroreFonte('contratto', 'La pagina dell\'annuncio di Vinted non ha più i dati attesi.', { jsonld: false, byte: html.length });
  const offerta = (Array.isArray(p.offers) ? p.offers[0] : p.offers) as { availability?: unknown; price?: unknown; priceCurrency?: unknown } | undefined;
  const disp = typeof offerta?.availability === 'string' ? offerta.availability.replace(/^https?:\/\/schema\.org\//, '') : null;
  let disponibilita: Disponibilita | null = disp === null ? null : disp === 'InStock' || disp === 'LimitedAvailability' ? 'disponibile' : 'chiuso';
  // Gli stati si cercano solo dentro i dati di questo annuncio: nella pagina ci sono anche quelli degli annunci simili.
  const inizio = html.search(new RegExp(`\\\\?"id\\\\?":${id.replace(/\D/g, '')}[,}]`));
  if (inizio >= 0) {
    const pezzo = html.slice(inizio, inizio + 30_000);
    const stato = (nome: string): boolean | null => {
      const m = pezzo.match(new RegExp(`\\\\?"${nome}\\\\?":(true|false)`));
      return m ? m[1] === 'true' : null;
    };
    if (stato('is_closed')) disponibilita = 'chiuso';
    else if (stato('is_hidden')) disponibilita = 'rimosso';
    else if (stato('is_reserved')) disponibilita = 'riservato';
  }
  const prezzo = typeof offerta?.price === 'number' || typeof offerta?.price === 'string' ? Number(offerta.price) : NaN;
  const descrizione = typeof p.description === 'string' ? senzaEntita(p.description).replace(/\s+/g, ' ').trim().slice(0, 5000) : null;
  return {
    descrizione: descrizione || null, disponibilita,
    prezzo: Number.isFinite(prezzo) && prezzo >= 0 ? Math.round(prezzo * 100) : null,
    valuta: typeof offerta?.priceCurrency === 'string' ? offerta.priceCurrency.slice(0, 3) : null,
    ...nomeEFoto(p),
  };
}

/** Legge la pagina di un annuncio. Un annuncio che non c'è più è «rimosso»; 403, 429 e verifiche fermano Vinted come per le ricerche. */
export async function leggiAnnuncio(url: string, id: string, l: Lettore): Promise<DettaglioVinted> {
  let u: URL;
  try { u = new URL(url); } catch { throw new ErroreFonte('richiesta', 'L\'indirizzo dell\'annuncio non è valido.'); }
  if (u.protocol !== 'https:' || !SITO_FONTE.vinted.test(u.hostname) || !/^\/items\/\d+/.test(u.pathname)) throw new ErroreFonte('richiesta', 'Non è l\'indirizzo di un annuncio di Vinted.');
  const r = await scarica(u.href, l);
  if (r.stato === 404 || r.stato === 410) return { descrizione: null, disponibilita: 'rimosso', prezzo: null, valuta: null };
  controllaBlocco(r.stato, r.intestazioni, r.testo);
  return leggiPaginaAnnuncio(r.testo, id);
}
