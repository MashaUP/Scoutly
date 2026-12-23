// eBay senza chiavi: le pagine pubbliche del sito, come per Vinted. Scelta di Andrea del 18/12/2026, sapendo che il
// robots.txt di eBay chiude ai programmi la pagina dei risultati e che le sue condizioni vietano l'accesso automatico:
// per eBay il robots.txt non si legge. Il resto vale come per Vinted: un nome onesto, ritmo lento, stop a 403, 429 e verifiche.
// Forma delle pagine vista sul sito vero il 18/12/2026 (docs/SITE_NOTES.md); quello che non si è visto è scritto come dedotto.

import { paginaEbay } from '../../condiviso/richieste.ts';
import { SITO_FONTE, type AnnuncioLetto, type Disponibilita } from '../../condiviso/tipi.ts';
import { testoDaHtml, type DettaglioEbay, type PaginaEbay } from './ebay.ts';
import { ErroreFonte } from './errori.ts';
import { scarica, senzaEntita, type Lettore } from './vinted.ts';
import { nomeEFoto } from './jsonld.ts';

const testo = (html: string): string => senzaEntita(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Una classe sola, scritta con o senza virgolette: nella pagina vera ci sono tutte e due le forme. */
const conClasse = (classe: string): string => `class=(?:"${classe}"|'${classe}'|${classe}(?=[\\s>]))`;
const TITOLO = new RegExp(`${conClasse('s-card__title')}[^>]*>([\\s\\S]*?)</div>`);
const SOTTOTITOLO = new RegExp(`${conClasse('s-card__subtitle')}[^>]*>([\\s\\S]*?)</div>`);
const RIGA = new RegExp(`${conClasse('s-card__attribute-row')}[^>]*>([\\s\\S]*?)</div>`, 'g');
const PREZZO = /class="[^"]*\bs-card__price\b[^"]*"[^>]*>([\s\S]*?)<\/span>/;
const LINK = /href=["']?(https?:\/\/([a-z0-9.-]+)\/itm\/(\d+))/i;
const FOTO = /<img\b[^>]*?\b(?:src|data-defer-load|data-src)=["']?(https:\/\/i\.ebayimg\.com\/[^"'\s>]+)/;
const CARTA = /<li\b[^>]*\bdata-listingid=["']?\d+/g;

/** «EUR 9,12», «EUR 1.234,56»; di un intervallo («EUR 9,12 a EUR 15,00») vale il primo. */
export function euroDaTesto(t: string): number | null {
  const m = t.match(/EUR\s*(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})/);
  return m ? Number(m[1]!.replace(/\./g, '')) * 100 + Number(m[2]) : null;
}

const CONDIZIONI = /^(Nuovo|Di seconda mano|Usato|Ricondizionato|Solo ricambi|Nuovo \(Altro\)|Nuovo con|Nuovo senza|Ottime|Buone|Discrete)/i;

/** Una carta dei risultati. Le carte finte «Shop on eBay» (link /itm/123456) si saltano. */
function carta(html: string): AnnuncioLetto | null {
  const link = html.match(LINK);
  const titolo = testo((html.match(TITOLO)?.[1] ?? '').replace(/<span[^>]*class=["']?clipped["']?[^>]*>[\s\S]*?<\/span>/g, ''));
  if (!link || link[3] === '123456' || !titolo || /^Shop on eBay$/i.test(titolo)) return null;
  if (!SITO_FONTE.ebay.test(link[2]!.toLowerCase())) return null;
  const numero = link[3]!;
  const righe = [...html.matchAll(RIGA)].map((m) => testo(m[1]!)).filter(Boolean);
  const prezzo = euroDaTesto(testo(html.match(PREZZO)?.[1] ?? ''));
  const consegna = righe.find((r) => /per la consegna|Consegna gratuita|Spedizione gratuita/i.test(r));
  const spedizione = consegna ? (/gratuit/i.test(consegna) ? 0 : euroDaTesto(consegna)) : null;
  const asta = righe.some((r) => /^\d+\s+offert[ae]\b/i.test(r));
  const subito = righe.some((r) => /^Compralo Subito$/i.test(r));
  const parteCondizione = testo(html.match(SOTTOTITOLO)?.[1] ?? '').split('|')[0]!.trim();
  const da = righe.find((r) => /^da\s+\S/.test(r));
  return {
    id: `v1|${numero}|0`, url: `https://www.ebay.it/itm/${numero}`, titolo: titolo.slice(0, 300), marca: null, taglia: null,
    condizione: CONDIZIONI.test(parteCondizione) ? parteCondizione.slice(0, 60) : null,
    prezzo, valuta: 'EUR', prezzoTotale: prezzo !== null && spedizione !== null && spedizione > 0 ? prezzo + spedizione : null,
    foto: html.match(FOTO)?.[1] ?? null, promosso: false, pubblicatoIl: null,
    luogo: da ? da.replace(/^da\s+/, '').slice(0, 80) : null,
    vendita: asta ? 'asta' : subito ? 'subito' : null,
  };
}

/** La pagina dei risultati: le carte stanno in `ul.srp-results`, anche quando non c'è niente («0 risultati per …»). */
export function leggiPaginaEbay(html: string): PaginaEbay {
  if (!/srp-results/.test(html)) {
    if (sembraVerifica(html)) throw new ErroreFonte('blocco', 'eBay chiede una verifica contro i programmi automatici.', { verifica: true });
    throw new ErroreFonte('contratto', 'La pagina dei risultati di eBay non ha più la forma conosciuta.');
  }
  const inizi = [...html.matchAll(CARTA)].map((m) => m.index);
  const annunci: AnnuncioLetto[] = [];
  let scartate = 0;
  for (const [i, da] of inizi.entries()) {
    const fine = inizi[i + 1] ?? Math.min(html.length, da + 30_000);
    const a = carta(html.slice(da, fine));
    if (a) annunci.push(a);
    else if (!/123456\?|Shop on eBay/.test(html.slice(da, fine))) scartate++;
  }
  const conteggio = testo(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? '').match(/([\d.]+)\s+risultat/);
  const note = scartate ? [`${scartate} annunci di eBay senza i dati minimi, saltati`] : [];
  return { annunci, totale: conteggio ? Number(conteggio[1]!.replace(/\./g, '')) : null, note };
}

/** I segni noti di una verifica (pagina /splashui/ di eBay, captcha). Dedotto: una verifica di eBay non si è ancora vista. */
const sembraVerifica = (html: string, finale = ''): boolean => /\/splashui\//.test(finale) || /splashui\/challenge|hcaptcha|g-recaptcha|Pardon Our Interruption|<title>[^<]*(?:Verifica|Access Denied|Security Measure)/i.test(html.slice(0, 300_000));

/** 403, 429 e verifiche fermano eBay fino al giorno dopo, come per Vinted. */
export function controllaBloccoEbay(stato: number, intestazioni: Headers, html: string, finale: string): void {
  const server = intestazioni.get('server') ?? null;
  if (/\/splashui\//.test(finale)) throw new ErroreFonte('blocco', 'eBay chiede una verifica contro i programmi automatici.', { stato, server, verifica: true });
  if (stato === 429) throw new ErroreFonte('blocco', 'eBay dice che le richieste sono troppe (429).', { stato, server, attesa: intestazioni.get('retry-after') });
  if (stato === 401 || stato === 403) throw new ErroreFonte('blocco', `eBay ha rifiutato la lettura (${stato}).`, { stato, server, verifica: sembraVerifica(html) });
  if (stato >= 500) throw new ErroreFonte('temporaneo', `eBay ha un problema (${stato}).`, { stato });
  if (stato === 400) throw new ErroreFonte('richiesta', 'eBay non accetta questa ricerca. Controlla nome e filtri.', { stato });
  if (stato !== 200) throw new ErroreFonte('contratto', `eBay ha risposto in modo inatteso (${stato}).`, { stato });
}

/** Una pagina di risultati. La richiesta arriva nella forma dell'interfaccia ufficiale e diventa l'indirizzo del sito. */
export async function leggiRicercaEbay(api: string, l: Lettore): Promise<PaginaEbay> {
  const indirizzo = paginaEbay(api);
  const r = await scarica(indirizzo, l);
  controllaBloccoEbay(r.stato, r.intestazioni, r.testo, r.finale);
  const p = leggiPaginaEbay(r.testo);
  // «Spedizione gratuita» va controllata anche qui: il parametro del sito è dedotto.
  if (new URL(indirizzo).searchParams.get('LH_FS') === '1') return { ...p, annunci: p.annunci.filter((a) => a.prezzoTotale === null || a.prezzoTotale <= (a.prezzo ?? 0)) };
  return p;
}

export type PaginaOggetto = { disponibilita: Disponibilita; prezzo: number | null; valuta: string | null; descrizione: string | null; titolo?: string | null; foto?: string | null };

/** La pagina di un annuncio: disponibilità e prezzo dal JSON-LD `Product`, l'indirizzo della descrizione dall'iframe. */
type Offerta = { availability?: unknown; price?: unknown; priceCurrency?: unknown };
type Prodotto = { '@type'?: unknown; name?: unknown; image?: unknown; offers?: Offerta | Offerta[] };

export function leggiOggettoEbay(html: string): PaginaOggetto & { indirizzoDescrizione: string | null } {
  let prodotto: Prodotto | null = null;
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]!) as Prodotto | null;
      if (j && j['@type'] === 'Product') { prodotto = j; break; }
    } catch { /* un blocco rotto non ferma gli altri */ }
  }
  // Dedotto, mai visto: il testo di un'inserzione finita o venduta.
  const finito = /inserzione è terminata|oggetto è stato venduto|non è più disponibile/i.test(html);
  if (!prodotto && !finito) throw new ErroreFonte('contratto', 'La pagina dell\'annuncio di eBay non ha più la forma conosciuta.');
  const offerta = Array.isArray(prodotto?.offers) ? prodotto.offers[0] : prodotto?.offers;
  const disponibile = typeof offerta?.availability === 'string' ? /InStock|LimitedAvailability|PreOrder|OnlineOnly/i.test(offerta.availability) : !finito;
  const prezzo = typeof offerta?.price === 'string' || typeof offerta?.price === 'number' ? Number(offerta.price) : NaN;
  const iframe = html.match(/src=["']?(https:\/\/itm\.ebaydesc\.com\/itmdesc\/\d+[^"'\s>]*)/)?.[1];
  return {
    disponibilita: finito || !disponibile ? 'chiuso' : 'disponibile',
    prezzo: Number.isFinite(prezzo) && prezzo >= 0 ? Math.round(prezzo * 100) : null,
    valuta: typeof offerta?.priceCurrency === 'string' ? offerta.priceCurrency.slice(0, 3) : null,
    descrizione: null, ...(prodotto ? nomeEFoto(prodotto) : {}),
    indirizzoDescrizione: iframe ? senzaEntita(iframe) : null,
  };
}

/** La descrizione del venditore sta in un'altra pagina (itm.ebaydesc.com): si tiene il blocco del venditore, senza i menu del sito. */
export function descrizioneEbay(html: string): string | null {
  const i = html.search(/x-item-description-child/);
  const corpo = i >= 0 ? html.slice(html.lastIndexOf('<', i)) : html;
  const t = testoDaHtml(corpo).slice(0, 5000);
  return t || null;
}

/** Un annuncio dal sito: prima la pagina, poi, solo se serve, la descrizione. Un annuncio che non c'è più è «rimosso». */
export async function leggiAnnuncioEbaySito(id: string, l: Lettore, conDescrizione: boolean): Promise<DettaglioEbay> {
  const numero = id.match(/^v1\|(\d+)\|/)?.[1] ?? id.match(/^\d+$/)?.[0];
  if (!numero) throw new ErroreFonte('richiesta', 'Non è il numero di un annuncio di eBay.');
  const r = await scarica(`https://www.ebay.it/itm/${numero}`, l);
  if (r.stato === 404 || r.stato === 410) return { descrizione: null, disponibilita: 'rimosso', prezzo: null, valuta: null };
  controllaBloccoEbay(r.stato, r.intestazioni, r.testo, r.finale);
  // Dedotto: un annuncio tolto può rimandare a una pagina che non è più /itm/.
  if (!new URL(r.finale).pathname.startsWith('/itm/')) return { descrizione: null, disponibilita: 'rimosso', prezzo: null, valuta: null };
  if (sembraVerifica(r.testo) && !/application\/ld\+json/.test(r.testo)) throw new ErroreFonte('blocco', 'eBay chiede una verifica contro i programmi automatici.', { verifica: true });
  const o = leggiOggettoEbay(r.testo);
  let descrizione: string | null = null;
  if (conDescrizione && o.indirizzoDescrizione && o.disponibilita === 'disponibile') {
    const d = await scarica(o.indirizzoDescrizione, l);
    if (d.stato === 200) descrizione = descrizioneEbay(d.testo);
  }
  return { descrizione, disponibilita: o.disponibilita, prezzo: o.prezzo, valuta: o.valuta, titolo: o.titolo ?? null, foto: o.foto ?? null };
}
