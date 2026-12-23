// Da una ricerca alle letture da fare su ogni marketplace, e ai link per chi guarda a mano.
// Lo usano il server per leggere e l'interfaccia per sapere se l'anteprima è ancora buona.
// Parametri misurati il 18/12/2026 (docs/SITE_NOTES.md); quelli dell'interfaccia di eBay vengono dalla sua documentazione.

import { nomiDi } from './confronto.ts';
import { daCercareAnche } from './sinonimi.ts';
import { parole } from './testo.ts';
import { ambitoPer, mercatoDi, prezzoMassimo, specPer } from './spec.ts';
import { SITO_FONTE, type Fonte, type Spec } from './tipi.ts';
import { chiaveVinted, indirizzoVinted, leggiLinkVinted, type RichiestaVinted } from './vinted-url.ts';

export type RichiestaPiano =
  | { fonte: 'vinted'; chiave: string; indirizzo: string; richiesta: RichiestaVinted }
  | { fonte: 'ebay'; chiave: string; indirizzo: string }
  | { fonte: 'subito'; chiave: string; indirizzo: string };

/** Al massimo tre nomi equivalenti in più: ogni nome è una pagina da leggere a ogni giro. */
const ALTRI_NOMI = 3;
/** I nomi con cui si cerca sui marketplace: quelli scritti dalla persona e, se vuole, quelli equivalenti. */
export function nomiDaCercare(spec: Spec): string[] {
  const nomi = nomiDi(spec);
  if (!spec.sinonimi || spec.esatta) return nomi;
  const uguale = (a: string, b: string): boolean => parole(a).join('') === parole(b).join('');
  const altri: string[] = [];
  for (const n of nomi) { const a = daCercareAnche(n); if (a && ![...nomi, ...altri].some((x) => uguale(x, a)) && altri.length < ALTRI_NOMI) altri.push(a); }
  return [...nomi, ...altri];
}

/** L'interfaccia Browse di eBay. In prova l'origine cambia, il percorso no. */
export const EBAY_API = 'https://api.ebay.com';
/** Quanti annunci per lettura. Con i più recenti in testa, cento bastano anche con giri radi. */
export const EBAY_PER_PAGINA = 100;

/** Cosa chiedere a Vinted: una pagina per ogni nome. */
export function richiesteVinted(spec: Spec): RichiestaPiano[] {
  if (!spec.fonti.includes('vinted')) return [];
  const e = specPer(spec, 'vinted');
  const daLink = e.link ? leggiLinkVinted(e.link) : null;
  const base: RichiestaVinted = daLink?.ok ? daLink.richiesta : {
    host: 'www.vinted.it', testo: '', categorie: e.categoria ? [e.categoria.id] : [],
    filtri: e.condizioni.length ? { status_ids: [...e.condizioni].sort((a, b) => a - b) } : {}, prezzoDa: null, prezzoA: null, valuta: 'EUR',
  };
  const prezzi = { prezzoDa: e.prezzoDa ?? base.prezzoDa, prezzoA: prezzoMassimo(e) ?? base.prezzoA };
  const testi = base.testo ? [base.testo] : nomiDaCercare(spec);
  const uniche = new Map<string, RichiestaPiano>();
  for (const testo of testi.length ? testi : ['']) {
    const richiesta = { ...base, ...prezzi, testo };
    const chiave = chiaveVinted(richiesta);
    if (!uniche.has(chiave)) uniche.set(chiave, { fonte: 'vinted', chiave, indirizzo: indirizzoVinted(richiesta), richiesta });
  }
  return [...uniche.values()];
}

const euroApi = (centesimi: number): string => (centesimi / 100).toFixed(2);

/** I filtri di eBay per questa ricerca, in un ordine fisso: due ricerche uguali danno lo stesso indirizzo. */
export function filtriEbay(spec: Spec): string[] {
  const e = specPer(spec, 'ebay');
  const m = mercatoDi(spec, 'ebay');
  const f: string[] = [];
  // Solo intervalli chiusi, come negli esempi della documentazione. Un minimo da solo lo controlla Scoutly.
  const massimo = prezzoMassimo(e);
  if (massimo !== null) f.push(`price:[${euroApi(e.prezzoDa ?? 0)}..${euroApi(massimo)}]`, 'priceCurrency:EUR');
  if (m.stato === 'nuovo') f.push('conditions:{NEW}');
  if (m.stato === 'usato') f.push('conditions:{USED}');
  if (m.vendita === 'asta') f.push('buyingOptions:{AUCTION}');
  if (m.vendita === 'subito') f.push('buyingOptions:{FIXED_PRICE}');
  if (m.paese) f.push(`itemLocationCountry:${m.paese}`);
  if (m.spedizioneGratis) f.push('maxDeliveryCost:0');
  if (ambitoPer(spec, 'ebay') !== 'titolo') f.push('searchInDescription:true');
  return f;
}

/** Cosa chiedere a eBay: una lettura per ogni nome, i più recenti prima. */
export function richiesteEbay(spec: Spec): RichiestaPiano[] {
  if (!spec.fonti.includes('ebay')) return [];
  const filtri = filtriEbay(spec);
  const uniche = new Map<string, RichiestaPiano>();
  for (const nome of nomiDaCercare(spec)) {
    const q = parole(nome).join(' ');
    if (!q) continue;
    const p = new URLSearchParams({ q });
    if (filtri.length) p.set('filter', filtri.join(','));
    p.set('sort', 'newlyListed');
    p.set('limit', String(EBAY_PER_PAGINA));
    p.set('fieldgroups', 'EXTENDED');
    const chiave = `ebay|${q}|${filtri.join(',')}`;
    if (!uniche.has(chiave)) uniche.set(chiave, { fonte: 'ebay', chiave, indirizzo: `${EBAY_API}/buy/browse/v1/item_summary/search?${p}` });
  }
  return [...uniche.values()];
}

/**
 * La stessa richiesta come pagina del sito di eBay, per quando Scoutly legge senza chiavi (come per Vinted).
 * Parametri visti sul sito vero il 18/12/2026 (docs/SITE_NOTES.md): _nkw, _udlo, _udhi, _sop=10 («appena messi in vendita»),
 * LH_ItemCondition 3 nuovo e 4 usato, LH_Auction, LH_BIN, LH_PrefLoc=1 (Italia), LH_TitleDesc. LH_FS=1 (spedizione gratuita) è dedotto.
 */
export function paginaEbay(api: string): string {
  const u = new URL(api);
  const filtro = u.searchParams.get('filter') ?? '';
  const p = new URLSearchParams({ _nkw: u.searchParams.get('q') ?? '' });
  const prezzo = filtro.match(/price:\[([\d.]*)\.\.([\d.]*)\]/);
  if (prezzo?.[1] && Number(prezzo[1]) > 0) p.set('_udlo', String(Math.floor(Number(prezzo[1]))));
  if (prezzo?.[2]) p.set('_udhi', String(Math.ceil(Number(prezzo[2]))));
  if (filtro.includes('conditions:{NEW}')) p.set('LH_ItemCondition', '3');
  if (filtro.includes('conditions:{USED}')) p.set('LH_ItemCondition', '4');
  if (filtro.includes('buyingOptions:{AUCTION}')) p.set('LH_Auction', '1');
  if (filtro.includes('buyingOptions:{FIXED_PRICE}')) p.set('LH_BIN', '1');
  if (filtro.includes('itemLocationCountry:IT')) p.set('LH_PrefLoc', '1');
  if (filtro.includes('maxDeliveryCost:0')) p.set('LH_FS', '1');
  if (filtro.includes('searchInDescription:true')) p.set('LH_TitleDesc', '1');
  p.set('_sop', '10');
  return `https://www.ebay.it/sch/i.html?${p}`;
}

/**
 * Subito: la pagina dei risultati in tutta Italia, tra gli annunci in vendita. Parametri visti sul sito vero il 18/12/2026:
 * `q`, `qso=true` (solo nel titolo), `order=datedesc` (più recenti, anche di serie). I prezzi (`ps`, `pe`) lì non filtrano: li controlla Scoutly.
 */
export function richiesteSubito(spec: Spec): RichiestaPiano[] {
  if (!spec.fonti.includes('subito')) return [];
  const soloTitolo = ambitoPer(spec, 'subito') === 'titolo';
  const uniche = new Map<string, RichiestaPiano>();
  for (const nome of nomiDaCercare(spec)) {
    const q = parole(nome).join(' ');
    if (!q) continue;
    const p = new URLSearchParams({ q });
    if (soloTitolo) p.set('qso', 'true');
    p.set('order', 'datedesc');
    const chiave = `subito|${q}|${soloTitolo ? 'titolo' : 'tutto'}`;
    if (!uniche.has(chiave)) uniche.set(chiave, { fonte: 'subito', chiave, indirizzo: `https://www.subito.it/annunci-italia/vendita/usato/?${p}` });
  }
  return [...uniche.values()];
}

/** Tutte le letture di una ricerca. Wallapop si guarda a mano: niente letture. */
export const richiesteDi = (spec: Spec): RichiestaPiano[] => [...richiesteVinted(spec), ...richiesteEbay(spec), ...richiesteSubito(spec)];

/** Euro interi, larghi: il minimo per difetto e il massimo per eccesso, così nessun annuncio giusto resta fuori. */
const euroIntero = (c: number, su: boolean): string => String(su ? Math.ceil(c / 100) : Math.floor(c / 100));

/**
 * Il link per guardare a mano la ricerca sul sito. Per Wallapop è l'unico modo; per Subito serve a creare la ricerca salvata.
 * Solo parametri visti funzionare sul sito vero (prezzi di Subito no: lì non hanno effetto).
 */
export function linkMercato(spec: Spec, fonte: Fonte, nome = nomiDi(spec)[0] ?? ''): string | null {
  const e = specPer(spec, fonte);
  if (fonte === 'vinted') return richiesteVinted(spec)[0]?.indirizzo ?? null;
  // I gruppi Telegram non hanno una pagina di ricerca: gli annunci portano al loro messaggio.
  if (!nome.trim() || fonte === 'telegram') return null;
  if (fonte === 'subito') return `https://www.subito.it/annunci-italia/vendita/usato/?${new URLSearchParams({ q: nome.trim() })}`;
  if (fonte === 'wallapop') {
    const p = new URLSearchParams({ keywords: nome.trim() });
    if (e.prezzoDa !== null) p.set('min_sale_price', euroIntero(e.prezzoDa, false));
    if (e.prezzoA !== null) p.set('max_sale_price', euroIntero(e.prezzoA, true));
    p.set('order_by', 'newest');
    return `https://it.wallapop.com/search?${p}`;
  }
  const p = new URLSearchParams({ _nkw: nome.trim() });
  if (e.prezzoDa !== null) p.set('_udlo', euroIntero(e.prezzoDa, false));
  if (e.prezzoA !== null) p.set('_udhi', euroIntero(e.prezzoA, true));
  p.set('_sop', '10');
  if (e.ambito !== 'titolo') p.set('LH_TitleDesc', '1');
  return `https://www.ebay.it/sch/i.html?${p}`;
}

export const titoloDi = (spec: Spec): string => {
  if (spec.nome) return spec.nome;
  if (spec.altriNomi[0]) return spec.altriNomi[0];
  const l = spec.link ? leggiLinkVinted(spec.link) : null;
  return (l?.ok && l.richiesta.testo) || spec.categoria?.titolo || 'Ricerca da link';
};

/**
 * Le pagine lette per `prima` bastano anche per giudicare `dopo`? Sì se si cerca la stessa cosa con regole uguali o più strette:
 * così l'anteprima si aggiorna da sola senza tornare sui marketplace.
 */
export function coperta(prima: Spec, dopo: Spec): boolean {
  const largo = (s: Spec): Spec => ({ ...s, prezzoDa: null, prezzoA: null, prezzoFlessibile: 0, condizioni: [], mercati: Object.fromEntries(Object.entries(s.mercati ?? {}).map(([f, m]) => [f, { ...m, prezzoDa: undefined, prezzoA: undefined }])) });
  const chiavi = (s: Spec): string => richiesteDi(largo(s)).map((r) => r.chiave).sort().join('|');
  if (chiavi(prima) !== chiavi(dopo)) return false;
  for (const f of ['vinted', 'ebay'] as const) {
    if (!dopo.fonti.includes(f)) continue;
    const a = specPer(prima, f);
    const b = specPer(dopo, f);
    const [ma, mb] = [prezzoMassimo(a), prezzoMassimo(b)];
    if (ma !== null && (mb === null || mb > ma)) return false;
    if (a.prezzoDa !== null && (b.prezzoDa === null || b.prezzoDa < a.prezzoDa)) return false;
  }
  if (!prima.link && prima.condizioni.length && (!dopo.condizioni.length || dopo.condizioni.some((c) => !prima.condizioni.includes(c)))) return false;
  return true;
}

/**
 * Il nome di un oggetto dal link di un suo annuncio, senza aprirlo: Vinted, Subito e Wallapop lo scrivono nell'indirizzo.
 * eBay di solito no: allora `null`, e il nome lo scrive la persona.
 */
export function nomeDaLink(testo: string): { fonte: Fonte; nome: string | null } | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(testo.trim()) ? testo.trim() : `https://${testo.trim()}`); } catch { return null; }
  const host = u.hostname.toLowerCase();
  const pulisci = (s: string): string | null => {
    const n = decodeURIComponent(s).replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
    return n.length >= 2 && /\p{L}/u.test(n) ? n.slice(0, 120) : null;
  };
  if (SITO_FONTE.vinted.test(host)) {
    const m = u.pathname.match(/^\/items\/\d+-([^/?#]+)/);
    return { fonte: 'vinted', nome: m ? pulisci(m[1]!) : null };
  }
  if (SITO_FONTE.subito.test(host)) {
    const m = u.pathname.match(/\/([^/]+)-\d+\.htm$/);
    return { fonte: 'subito', nome: m ? pulisci(m[1]!) : null };
  }
  if (SITO_FONTE.wallapop.test(host)) {
    const m = u.pathname.match(/^\/item\/(.+)-\d+\/?$/);
    return { fonte: 'wallapop', nome: m ? pulisci(m[1]!) : null };
  }
  if (SITO_FONTE.ebay.test(host)) {
    const m = u.pathname.match(/^\/itm\/([^/]*\p{L}[^/]*)\/\d+/u);
    return { fonte: 'ebay', nome: m ? pulisci(m[1]!) : null };
  }
  return null;
}
