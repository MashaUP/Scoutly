// Subito: la pagina pubblica dei risultati, come per Vinted ed eBay (richiesta di Andrea, 18/12/2026).
// Il robots.txt di Subito permette la pagina dei risultati e si rispetta; il commento in testa al file vieta i programmi
// automatici senza permesso: rischio scelto da Andrea, come per Vinted. Nome onesto, ritmo lento, stop a 403, 429 e verifiche.
// Forma delle pagine vista sul sito vero il 18/12/2026 (docs/SITE_NOTES.md): i dati stanno in __NEXT_DATA__.

import { SITO_FONTE, type AnnuncioLetto, type Disponibilita } from '../../condiviso/tipi.ts';
import { ErroreFonte } from './errori.ts';
import { scarica, type Lettore } from './vinted.ts';
import { nomeEFoto } from './jsonld.ts';

export type PaginaSubito = { annunci: AnnuncioLetto[]; totale: number | null; note: string[] };
export type DettaglioSubito = { descrizione: string | null; disponibilita: Disponibilita; prezzo: number | null; valuta: string | null; titolo?: string | null; foto?: string | null };

type Valori = { values?: { key?: unknown; value?: unknown }[] };
type VoceSubito = {
  kind?: unknown; urn?: unknown; subject?: unknown; body?: unknown; date?: unknown; type?: { key?: unknown };
  images?: { cdnBaseUrl?: unknown }[]; features?: Record<string, Valori>; urls?: { default?: unknown };
  geo?: { city?: { shortName?: unknown; value?: unknown }; town?: { value?: unknown } };
};

/** I dati che la pagina passa al proprio programma: `<script id="__NEXT_DATA__" type="application/json">`. */
export function datiSubito(html: string): unknown {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]!); } catch { return null; }
}

/** «30», «12,50» o «1.200» euro in centesimi. */
export function centesimiSubito(v: unknown): number | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const t = String(v).trim().replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && t !== '' ? Math.round(n * 100) : null;
}

/** «2026-11-16 16:19:43», ora di Roma, in ISO. Si guarda l'ora legale con Intl, senza librerie. */
export function dataSubito(v: unknown): string | null {
  const m = typeof v === 'string' ? v.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/) : null;
  if (!m) return null;
  const comeUtc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!);
  const scarto = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', timeZoneName: 'shortOffset' }).formatToParts(new Date(comeUtc)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+1';
  const ore = Number(scarto.match(/GMT([+-]\d+)/)?.[1] ?? 1);
  return new Date(comeUtc - ore * 3600_000).toISOString();
}

const primo = (f: Valori | undefined): { key?: unknown; value?: unknown } | undefined => f?.values?.[0];
const testo = (v: unknown, n: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

/** Un annuncio in vendita della lista. Gli annunci in evidenza stanno in altre liste e non si guardano. */
export function annuncioSubito(x: VoceSubito): AnnuncioLetto | null {
  if (x.kind !== undefined && x.kind !== 'AdItem') return null;
  if (x.type?.key !== undefined && x.type.key !== 's') return null;
  const url = testo(x.urls?.default, 500);
  const titolo = testo(x.subject, 300);
  let indirizzo: URL;
  try { indirizzo = new URL(url ?? ''); } catch { return null; }
  if (!titolo || indirizzo.protocol !== 'https:' || !SITO_FONTE.subito.test(indirizzo.hostname)) return null;
  const id = String(x.urn ?? '').match(/:list:(\d+)$/)?.[1] ?? indirizzo.pathname.match(/-(\d{6,12})\.htm$/)?.[1];
  if (!id) return null;
  const foto = testo(x.images?.[0]?.cdnBaseUrl, 400);
  const condizione = testo(primo(x.features?.['/item_condition'])?.value, 120);
  const citta = testo(x.geo?.town?.value, 60) ?? testo(x.geo?.city?.value, 60);
  const sigla = testo(x.geo?.city?.shortName, 4);
  return {
    // Lo stesso numero degli avvisi email di Subito: un annuncio non si sdoppia se arriva da tutte e due le strade.
    id, url: `${indirizzo.origin}${indirizzo.pathname}`, titolo, marca: null, taglia: null,
    condizione: condizione ? condizione.split(' - ')[0]!.trim() : null,
    prezzo: centesimiSubito(primo(x.features?.['/price'])?.key), valuta: 'EUR', prezzoTotale: null,
    // Le foto solo dal server di immagini di Subito, nella misura che usa la pagina dei risultati.
    foto: foto && /^https:\/\/images\.sbito\.it\//.test(foto) ? `${foto.split('?')[0]}?rule=vertical-mini-card-1x-auto` : null,
    promosso: false, descrizione: testo(x.body, 5000), pubblicatoIl: dataSubito(x.date),
    luogo: citta ? `${citta}${sigla ? ` (${sigla})` : ''}` : null, vendita: null,
  };
}

/** I segni di una verifica contro i programmi. Dedotto: una verifica di Subito non si è vista. */
const sembraVerifica = (html: string): boolean => /captcha|Access Denied|Request unsuccessful|<title>[^<]*(?:Verifica|Attention Required)/i.test(html.slice(0, 200_000));

/** La pagina dei risultati: `props.pageProps.initialState.items.originalList`. */
export function leggiPaginaSubito(html: string): PaginaSubito {
  const d = datiSubito(html) as { props?: { pageProps?: { initialState?: { items?: { originalList?: unknown; total?: unknown } } } } } | null;
  const items = d?.props?.pageProps?.initialState?.items;
  if (!items || !Array.isArray(items.originalList)) {
    if (sembraVerifica(html)) throw new ErroreFonte('blocco', 'Subito chiede una verifica contro i programmi automatici.', { verifica: true });
    throw new ErroreFonte('contratto', 'La pagina dei risultati di Subito non ha più la forma conosciuta.');
  }
  const annunci: AnnuncioLetto[] = [];
  let saltati = 0;
  for (const x of items.originalList as VoceSubito[]) {
    const a = annuncioSubito(x);
    if (a) annunci.push(a);
    else if (x?.kind === 'AdItem' && (x.type?.key ?? 's') === 's') saltati++;
  }
  return { annunci, totale: typeof items.total === 'number' ? items.total : null, note: saltati ? [`${saltati} annunci di Subito senza i dati minimi, saltati`] : [] };
}

/** 403, 429 e verifiche fermano Subito fino al giorno dopo, come per Vinted. */
export function controllaBloccoSubito(stato: number, intestazioni: Headers, html: string): void {
  const server = intestazioni.get('server') ?? null;
  if (stato === 429) throw new ErroreFonte('blocco', 'Subito dice che le richieste sono troppe (429).', { stato, server, attesa: intestazioni.get('retry-after') });
  if (stato === 401 || stato === 403) throw new ErroreFonte('blocco', `Subito ha rifiutato la lettura (${stato}).`, { stato, server, verifica: sembraVerifica(html) });
  if (stato >= 500) throw new ErroreFonte('temporaneo', `Subito ha un problema (${stato}).`, { stato });
  if (stato === 400) throw new ErroreFonte('richiesta', 'Subito non accetta questa ricerca. Controlla il nome.', { stato });
  if (stato !== 200) throw new ErroreFonte('contratto', `Subito ha risposto in modo inatteso (${stato}).`, { stato });
}

export async function leggiRicercaSubito(indirizzo: string, l: Lettore): Promise<PaginaSubito> {
  const r = await scarica(indirizzo, l);
  controllaBloccoSubito(r.stato, r.intestazioni, r.testo);
  return leggiPaginaSubito(r.testo);
}

/**
 * La pagina di un annuncio, solo per sapere se c'è ancora: 410 o 404 = tolto (410 visto per un numero inesistente),
 * altrimenti il JSON-LD `Product` (visto) dice prezzo e, se c'è, disponibilità.
 */
export async function leggiAnnuncioSubito(url: string, l: Lettore): Promise<DettaglioSubito> {
  const r = await scarica(url, l);
  if (r.stato === 404 || r.stato === 410) return { descrizione: null, disponibilita: 'rimosso', prezzo: null, valuta: null };
  controllaBloccoSubito(r.stato, r.intestazioni, r.testo);
  for (const m of r.testo.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]!) as { '@type'?: unknown; name?: unknown; image?: unknown; offers?: { availability?: unknown; price?: unknown; priceCurrency?: unknown } };
      if (j['@type'] !== 'Product') continue;
      const disp = typeof j.offers?.availability === 'string' && /OutOfStock|SoldOut|Discontinued/i.test(j.offers.availability) ? 'chiuso' : 'disponibile';
      // Nel JSON-LD il prezzo è un numero all'inglese («30» o «30.5»), non la cifra della pagina.
      const euro = Number(j.offers?.price);
      return { descrizione: null, disponibilita: disp, prezzo: Number.isFinite(euro) && euro >= 0 ? Math.round(euro * 100) : null, valuta: typeof j.offers?.priceCurrency === 'string' ? j.offers.priceCurrency : null, ...nomeEFoto(j) };
    } catch { /* un blocco rotto non ferma gli altri */ }
  }
  if (sembraVerifica(r.testo)) throw new ErroreFonte('blocco', 'Subito chiede una verifica contro i programmi automatici.', { verifica: true });
  throw new ErroreFonte('contratto', 'La pagina dell\'annuncio di Subito non ha più la forma conosciuta.');
}
