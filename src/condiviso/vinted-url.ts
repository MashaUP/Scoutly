// Indirizzi delle ricerche di Vinted: leggere quello incollato, ricostruirlo pulito, riconoscere due ricerche uguali.
// Parametri misurati su vinted.it il 15/12/2026 (docs/SITE_NOTES.md).

import { euro } from './prezzi.ts';

/** Domini già usati e provati nelle estensioni di Andrea per Vinted. */
export const DOMINI_VINTED = ['it', 'fr', 'de', 'es', 'be', 'nl', 'lu', 'at', 'pt', 'pl', 'cz', 'sk', 'hu', 'ro', 'lt', 'co.uk', 'com'] as const;
const HOST = new RegExp(`^(?:www\\.)?vinted\\.(${DOMINI_VINTED.join('|').replace(/\./g, '\\.')})$`);

/** Non sono filtri: il sito li aggiunge per le sue statistiche, per la pagina o per la ricerca salvata. */
const DA_BUTTARE = new Set(['search_start_type', 'homepage_session_id', 'disabled_personalization', 'catalog_from', 'referrer', 'time', 'new_since', 'search_type',
  'search_id', 'search_by_image_id', 'search_by_image_uuid', 'page', 'per_page', 'order', 'currency']);

export type RichiestaVinted = {
  host: string;
  testo: string;
  categorie: number[];
  /** brand_ids, size_ids, status_ids, color_ids, material_ids… con i numeri del sito. */
  filtri: Record<string, number[]>;
  /** Centesimi. */
  prezzoDa: number | null;
  prezzoA: number | null;
  valuta: string | null;
};

export type LinkLetto =
  | { ok: true; richiesta: RichiestaVinted; ignorati: string[] }
  | { ok: false; motivo: string };

const numeri = (v: string[]): number[] => [...new Set(v.flatMap((x) => x.split(',')).filter((x) => /^\d{1,12}$/.test(x.trim())).map(Number))].sort((a, b) => a - b);

const soldi = (v: string | null): number | null => {
  const m = v?.trim().replace(',', '.').match(/^\d{1,7}(?:\.\d{1,2})?$/);
  return m ? Math.round(Number(m[0]) * 100) : null;
};

/** Trova il primo indirizzo di Vinted dentro un testo, per esempio un messaggio Telegram. */
export function trovaLinkVinted(testo: string): string | null {
  for (const m of testo.matchAll(/(?:https?:\/\/)?(?:www\.)?vinted\.[a-z.]{2,6}\/[^\s<>"']*/gi)) {
    const grezzo = m[0].replace(/[).,;!]+$/, '');
    return /^https?:\/\//i.test(grezzo) ? grezzo : `https://${grezzo}`;
  }
  return null;
}

export function leggiLinkVinted(testo: string): LinkLetto {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(testo.trim()) ? testo.trim() : `https://${testo.trim()}`);
  } catch {
    return { ok: false, motivo: 'Non è un indirizzo valido. Copialo dalla barra del browser.' };
  }
  const host = u.hostname.toLowerCase().match(HOST);
  if (!host || u.username || u.password || (u.port && u.port !== '443')) return { ok: false, motivo: 'Non è un indirizzo di Vinted.' };
  const percorso = u.pathname.replace(/\/+$/, '');
  if (/^\/items\/\d+/.test(percorso)) return { ok: false, motivo: 'È il link di un annuncio. Serve quello della pagina dei risultati: fai la ricerca su Vinted e copia quell\'indirizzo.' };
  if (/^\/member\//.test(percorso)) return { ok: false, motivo: 'È il link di un profilo. Serve quello di una ricerca nel catalogo.' };
  const cat = percorso.match(/^\/catalog(?:\/(\d+)(?:-[^/]*)?)?$/);
  if (!cat) return { ok: false, motivo: 'Non è una pagina di risultati. Fai la ricerca su Vinted, scegli i filtri e copia l\'indirizzo che inizia con vinted.it/catalog.' };

  const p = u.searchParams;
  const ignorati: string[] = [];
  const filtri: Record<string, number[]> = {};
  const categorie = numeri([...(cat[1] ? [cat[1]] : []), ...p.getAll('catalog[]'), ...p.getAll('catalog'), ...p.getAll('catalog_ids[]'), ...p.getAll('catalog_ids')]);
  for (const nome of new Set(p.keys())) {
    if (DA_BUTTARE.has(nome) || ['search_text', 'catalog[]', 'catalog', 'catalog_ids[]', 'catalog_ids', 'price_from', 'price_to'].includes(nome)) continue;
    const f = nome.match(/^([a-z][a-z0-9_]{1,40}_ids?)(?:\[\])?$/);
    const valori = f ? numeri(p.getAll(nome)) : [];
    if (f && valori.length) filtri[f[1]!] = numeri([...(filtri[f[1]!] ?? []), ...valori].map(String));
    else ignorati.push(nome);
  }
  const richiesta: RichiestaVinted = {
    host: `www.vinted.${host[1]}`,
    testo: (p.get('search_text') ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
    categorie, filtri,
    prezzoDa: soldi(p.get('price_from')), prezzoA: soldi(p.get('price_to')),
    valuta: /^[A-Z]{3}$/.test(p.get('currency') ?? '') ? p.get('currency') : null,
  };
  if (!richiesta.testo && !categorie.length && !Object.keys(filtri).length) {
    return { ok: false, motivo: 'Il link non contiene né parole né filtri: così arriverebbe tutto il catalogo.' };
  }
  return { ok: true, richiesta, ignorati };
}

const cifra = (c: number): string => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));

/**
 * Ricostruisce l'indirizzo da zero, sempre ordinato dal più recente. La categoria va in `catalog[]` e mai nel percorso:
 * con `/catalog/5-uomo?brand_ids[]=…` Vinted ignora marca, taglia e condizione (misurato).
 */
export function indirizzoVinted(r: RichiestaVinted): string {
  const p: string[] = [];
  const metti = (nome: string, valore: string): void => void p.push(`${encodeURIComponent(nome).replace(/%5B%5D/g, '[]')}=${encodeURIComponent(valore)}`);
  if (r.testo) metti('search_text', r.testo);
  for (const c of r.categorie) metti('catalog[]', String(c));
  for (const nome of Object.keys(r.filtri).sort()) for (const v of r.filtri[nome]!) metti(`${nome}[]`, String(v));
  if (r.prezzoDa !== null) metti('price_from', cifra(r.prezzoDa));
  if (r.prezzoA !== null) metti('price_to', cifra(r.prezzoA));
  if (r.prezzoDa !== null || r.prezzoA !== null) metti('currency', r.valuta ?? 'EUR');
  metti('order', 'newest_first');
  return `https://${r.host}/catalog?${p.join('&')}`;
}

/** Due ricerche con la stessa chiave si leggono una volta sola. */
export const chiaveVinted = (r: RichiestaVinted): string => indirizzoVinted({ ...r, testo: r.testo.toLowerCase().replace(/\s+/g, ' ').trim() });

const NOMI_FILTRI: Record<string, string> = { brand_ids: 'marca', size_ids: 'taglia', status_ids: 'condizione', color_ids: 'colore', material_ids: 'materiale' };

/** Descrizione breve di un link, quando ancora non si conoscono i nomi dei filtri. */
export function riassumiLink(r: RichiestaVinted): string {
  const voci = [r.testo && `«${r.testo}»`, r.categorie.length && 'una categoria', ...Object.keys(r.filtri).map((f) => NOMI_FILTRI[f] ?? f.replace(/_ids?$/, '').replace(/_/g, ' ')),
    r.prezzoDa !== null && `da ${euro(r.prezzoDa, r.valuta ?? 'EUR')}`, r.prezzoA !== null && `fino a ${euro(r.prezzoA, r.valuta ?? 'EUR')}`].filter(Boolean);
  return voci.join(', ');
}
