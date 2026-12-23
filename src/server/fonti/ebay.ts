// eBay: l'interfaccia ufficiale Browse, con le chiavi gratuite del programma per sviluppatori.
// Forma delle risposte dalla documentazione di eBay (item_summary/search, item/{id}, token client credentials), non da pagine del sito.
// La licenza chiede: dati non più vecchi di 6 ore, nessun id dei venditori, niente statistiche sui prezzi (docs/SITE_NOTES.md).

import { SITO_FONTE, type AnnuncioLetto, type Disponibilita } from '../../condiviso/tipi.ts';
import { senzaEntita } from './vinted.ts';
import { ErroreFonte } from './errori.ts';

export type ChiaviEbay = { id: string; segreto: string };
export type Chiamata = { base: string; chiavi: ChiaviEbay; attesaMs: number; fetch?: typeof fetch };
export type PaginaEbay = { annunci: AnnuncioLetto[]; totale: number | null; note: string[] };
export type DettaglioEbay = { descrizione: string | null; disponibilita: Disponibilita; prezzo: number | null; valuta: string | null; titolo?: string | null; foto?: string | null };

const AMBITO = 'https://api.ebay.com/oauth/api_scope';
const MERCATO = 'EBAY_IT';
const RISPOSTA_MASSIMA = 8 * 1024 * 1024;

/** Il token vale due ore: si tiene in memoria e si rinnova cinque minuti prima. Mai su disco. */
const tokens = new Map<string, { valore: string; scade: number }>();
export const scordaToken = (): void => tokens.clear();

/** Porta l'indirizzo di produzione sull'origine scelta (in prova, il server finto). */
const sullaBase = (indirizzo: string, base: string): URL => {
  const u = new URL(indirizzo);
  return new URL(u.pathname + u.search, base);
};

async function corpo(r: Response): Promise<string> {
  const t = await r.text();
  if (t.length > RISPOSTA_MASSIMA) throw new ErroreFonte('contratto', 'eBay ha mandato una risposta molto più grande del solito.', { byte: t.length });
  return t;
}

async function chiedi(c: Chiamata, url: URL, init: RequestInit): Promise<{ stato: number; testo: string; intestazioni: Headers }> {
  const stop = AbortSignal.timeout(c.attesaMs);
  try {
    const r = await (c.fetch ?? fetch)(url, { ...init, redirect: 'error', signal: stop });
    return { stato: r.status, testo: await corpo(r), intestazioni: r.headers };
  } catch (e) {
    if (e instanceof ErroreFonte) throw e;
    if (stop.aborted) throw new ErroreFonte('temporaneo', `eBay non ha risposto entro ${Math.round(c.attesaMs / 1000)} secondi.`);
    throw new ErroreFonte('temporaneo', 'eBay non è raggiungibile in questo momento.', { causa: String((e as Error & { cause?: { code?: string } }).cause?.code ?? (e as Error).name) });
  }
}

const idErrore = (testo: string): number | null => {
  try { return (JSON.parse(testo) as { errors?: { errorId?: number }[] }).errors?.[0]?.errorId ?? null; } catch { return null; }
};

export async function tokenEbay(c: Chiamata, ora = Date.now()): Promise<string> {
  const chiave = `${c.base}|${c.chiavi.id}|${c.chiavi.segreto}`;
  const noto = tokens.get(chiave);
  if (noto && noto.scade - 5 * 60_000 > ora) return noto.valore;
  const r = await chiedi(c, new URL('/identity/v1/oauth2/token', c.base), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${c.chiavi.id}:${c.chiavi.segreto}`).toString('base64')}` },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: AMBITO }).toString(),
  });
  if (r.stato === 400 || r.stato === 401) throw new ErroreFonte('autenticazione', 'eBay non accetta le chiavi: controlla Client ID e Client Secret di produzione.', { stato: r.stato });
  if (r.stato === 429) throw new ErroreFonte('limite', 'eBay dice che oggi le richieste di accesso sono troppe.', { stato: r.stato });
  if (r.stato >= 500) throw new ErroreFonte('temporaneo', `eBay ha un problema (${r.stato}).`, { stato: r.stato });
  if (r.stato !== 200) throw new ErroreFonte('contratto', `eBay ha risposto in modo inatteso all'accesso (${r.stato}).`, { stato: r.stato });
  let j: { access_token?: unknown; expires_in?: unknown };
  try { j = JSON.parse(r.testo) as typeof j; } catch { throw new ErroreFonte('contratto', 'La risposta di eBay all\'accesso non è leggibile.'); }
  if (typeof j.access_token !== 'string' || !j.access_token) throw new ErroreFonte('contratto', 'eBay non ha dato il permesso di lettura.');
  const durata = typeof j.expires_in === 'number' && j.expires_in > 0 ? j.expires_in : 7200;
  tokens.set(chiave, { valore: j.access_token, scade: ora + durata * 1000 });
  return j.access_token;
}

/** Errori comuni alle letture: chi ferma la fonte e chi no. */
function controlla(stato: number, testo: string, intestazioni: Headers): void {
  if (stato === 401) throw new ErroreFonte('autenticazione', 'eBay non riconosce più l\'accesso di Scoutly: controlla le chiavi.', { stato });
  if (stato === 403) throw new ErroreFonte('autenticazione', 'eBay non permette a queste chiavi di usare la ricerca (403).', { stato, errore: idErrore(testo) });
  if (stato === 429) throw new ErroreFonte('limite', 'Finite le chiamate a eBay concesse per oggi.', { stato, attesa: intestazioni.get('retry-after') });
  if (stato >= 500) throw new ErroreFonte('temporaneo', `eBay ha un problema (${stato}).`, { stato });
  if (stato === 400) throw new ErroreFonte('richiesta', 'eBay non accetta questa ricerca: controlla nome e filtri.', { stato, errore: idErrore(testo) });
}

const intestazioni = (token: string): Record<string, string> => ({
  authorization: `Bearer ${token}`, 'x-ebay-c-marketplace-id': MERCATO, accept: 'application/json', 'accept-language': 'it-IT',
});

type Prezzo = { value?: unknown; currency?: unknown };
type Sommario = {
  itemId?: unknown; title?: unknown; itemWebUrl?: unknown; price?: Prezzo; currentBidPrice?: Prezzo; image?: { imageUrl?: unknown }; thumbnailImages?: { imageUrl?: unknown }[];
  condition?: unknown; itemCreationDate?: unknown; itemLocation?: { city?: unknown; country?: unknown }; buyingOptions?: unknown; shippingOptions?: { shippingCost?: Prezzo }[];
};

const centesimi = (p: Prezzo | undefined): number | null => {
  const n = typeof p?.value === 'string' || typeof p?.value === 'number' ? Number(p.value) : NaN;
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Math.round(n * 100) : null;
};
const stringa = (v: unknown, n = 300): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const sicuro = (v: unknown): string | null => {
  const s = stringa(v, 2000);
  if (!s) return null;
  try { const u = new URL(s); return u.protocol === 'https:' ? u.href : null; } catch { return null; }
};

/** Le foto solo dal server di immagini di eBay, come per Vinted: il browser le carica solo da lì (CSP). */
const fotoEbay = (v: unknown): string | null => {
  const s = sicuro(v);
  return s && /(?:^|\.)ebayimg\.com$/.test(new URL(s).hostname) ? s : null;
};

/** Un annuncio della ricerca. Il venditore non si legge: la licenza vieta di conservarne l'id. */
export function annuncioEbay(x: Sommario): AnnuncioLetto | null {
  const id = stringa(x.itemId, 100);
  const titolo = stringa(x.title, 300);
  const url = sicuro(x.itemWebUrl);
  if (!id || !titolo || !url || !SITO_FONTE.ebay.test(new URL(url).hostname)) return null;
  const opzioni = Array.isArray(x.buyingOptions) ? x.buyingOptions.filter((o): o is string => typeof o === 'string') : [];
  const asta = opzioni.includes('AUCTION');
  const prezzo = centesimi(asta && x.currentBidPrice ? x.currentBidPrice : x.price) ?? centesimi(x.price);
  const sped = centesimi(x.shippingOptions?.[0]?.shippingCost);
  const valuta = stringa((asta && x.currentBidPrice ? x.currentBidPrice : x.price)?.currency, 3) ?? 'EUR';
  const quando = stringa(x.itemCreationDate, 40);
  return {
    id, url, titolo, marca: null, taglia: null, condizione: stringa(x.condition, 60), prezzo, valuta,
    prezzoTotale: prezzo !== null && sped !== null && sped > 0 ? prezzo + sped : null,
    foto: fotoEbay(x.image?.imageUrl) ?? fotoEbay(x.thumbnailImages?.[0]?.imageUrl),
    promosso: false,
    pubblicatoIl: quando && !Number.isNaN(Date.parse(quando)) ? new Date(quando).toISOString() : null,
    luogo: [stringa(x.itemLocation?.city, 80), stringa(x.itemLocation?.country, 4)].filter(Boolean).join(', ') || null,
    vendita: opzioni.length ? (asta ? 'asta' : 'subito') : null,
  };
}

export function leggiRisultatiEbay(testo: string): PaginaEbay {
  let j: { total?: unknown; itemSummaries?: unknown; warnings?: { message?: unknown }[] };
  try { j = JSON.parse(testo) as typeof j; } catch { throw new ErroreFonte('contratto', 'La risposta di eBay non è leggibile.'); }
  if (!j || typeof j !== 'object' || (j.itemSummaries !== undefined && !Array.isArray(j.itemSummaries))) throw new ErroreFonte('contratto', 'La risposta di eBay non ha la forma attesa.');
  const grezzi = (j.itemSummaries ?? []) as Sommario[];
  const annunci = grezzi.map(annuncioEbay).filter((a): a is AnnuncioLetto => a !== null);
  const note = [...(j.warnings ?? []).map((w) => stringa(w.message, 200)).filter((m): m is string => m !== null)];
  if (annunci.length < grezzi.length) note.push(`${grezzi.length - annunci.length} annunci senza i dati minimi, saltati`);
  return { annunci, totale: typeof j.total === 'number' ? j.total : null, note };
}

export async function cercaEbay(indirizzo: string, c: Chiamata): Promise<PaginaEbay> {
  const token = await tokenEbay(c);
  const r = await chiedi(c, sullaBase(indirizzo, c.base), { method: 'GET', headers: intestazioni(token) });
  if (r.stato === 401) scordaToken();
  controlla(r.stato, r.testo, r.intestazioni);
  if (r.stato !== 200) throw new ErroreFonte('contratto', `eBay ha risposto in modo inatteso (${r.stato}).`, { stato: r.stato });
  return leggiRisultatiEbay(r.testo);
}

/** Dall'HTML della descrizione al testo: tag via, entità sciolte, spazi in fila. */
export const testoDaHtml = (html: string): string => senzaEntita(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(?:p|div|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' '))
  .replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*/g, '\n').trim();

/** Un singolo annuncio: descrizione completa e disponibilità. Un annuncio che eBay non trova più è «rimosso». */
export async function annuncioEbayDettaglio(id: string, c: Chiamata, ora = new Date()): Promise<DettaglioEbay> {
  const token = await tokenEbay(c);
  const r = await chiedi(c, new URL(`/buy/browse/v1/item/${encodeURIComponent(id)}`, c.base), { method: 'GET', headers: intestazioni(token) });
  if (r.stato === 404 || r.stato === 410) return { descrizione: null, disponibilita: 'rimosso', prezzo: null, valuta: null };
  if (r.stato === 401) scordaToken();
  controlla(r.stato, r.testo, r.intestazioni);
  if (r.stato !== 200) throw new ErroreFonte('contratto', `eBay ha risposto in modo inatteso (${r.stato}).`, { stato: r.stato });
  let j: { title?: unknown; image?: { imageUrl?: unknown }; description?: unknown; shortDescription?: unknown; estimatedAvailabilities?: { estimatedAvailabilityStatus?: unknown }[]; itemEndDate?: unknown; price?: Prezzo; currentBidPrice?: Prezzo; buyingOptions?: unknown };
  try { j = JSON.parse(r.testo) as typeof j; } catch { throw new ErroreFonte('contratto', 'La risposta di eBay non è leggibile.'); }
  const html = stringa(j.description, 200_000) ?? stringa(j.shortDescription, 5000);
  const fine = stringa(j.itemEndDate, 40);
  const finito = fine !== null && Date.parse(fine) <= ora.getTime();
  const esaurito = j.estimatedAvailabilities?.some((e) => e.estimatedAvailabilityStatus === 'OUT_OF_STOCK') === true;
  const asta = Array.isArray(j.buyingOptions) && j.buyingOptions.includes('AUCTION');
  const p = asta && j.currentBidPrice ? j.currentBidPrice : j.price;
  return { descrizione: html ? testoDaHtml(html).slice(0, 5000) : null, disponibilita: finito || esaurito ? 'chiuso' : 'disponibile', prezzo: centesimi(p), valuta: stringa(p?.currency, 3), titolo: stringa(j.title, 300), foto: stringa(j.image?.imageUrl, 900) };
}

/** La ricerca per immagine esiste solo su alcuni eBay (Stati Uniti, Germania, Regno Unito, Australia): si chiede a quello tedesco, che spedisce anche qui. */
const MERCATO_IMMAGINI = 'EBAY_DE';
export async function cercaPerImmagine(immagine: Buffer, c: Chiamata): Promise<PaginaEbay> {
  const token = await tokenEbay(c);
  const r = await chiedi(c, new URL('/buy/browse/v1/item_summary/search_by_image?limit=30', c.base), {
    method: 'POST', headers: { ...intestazioni(token), 'x-ebay-c-marketplace-id': MERCATO_IMMAGINI, 'content-type': 'application/json' }, body: JSON.stringify({ image: immagine.toString('base64') }),
  });
  if (r.stato === 401) scordaToken();
  if (r.stato === 400) throw new ErroreFonte('richiesta', 'eBay non riesce a usare questa immagine: provane un\'altra, con l\'oggetto al centro.', { stato: r.stato, errore: idErrore(r.testo) });
  controlla(r.stato, r.testo, r.intestazioni);
  if (r.stato !== 200) throw new ErroreFonte('contratto', `eBay ha risposto in modo inatteso (${r.stato}).`, { stato: r.stato });
  return leggiRisultatiEbay(r.testo);
}
