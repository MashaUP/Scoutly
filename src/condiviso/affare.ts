// Quanto conviene un annuncio: il suo prezzo rispetto agli altri annunci giusti della stessa ricerca, pesato per quanto corrisponde.
// Sono prezzi chiesti, non di vendita, e con meno di otto annunci simili non si dà nessun voto. Mai per eBay: la sua licenza non lo permette.

import type { Fonte } from './tipi.ts';

export type Riferimento = { mediana: number; n: number };
export type Affare = {
  /** Da 0 a 100; 50 è il prezzo di mezzo. */
  voto: number;
  /** Quanto costa meno (positivo) o più (negativo) della mediana, in percentuale. */
  sconto: number;
  fiducia: 'discreta' | 'buona';
  /** Così basso che conviene guardare bene: un pezzo solo, un errore, una truffa. */
  sospetto: boolean;
};
export const MINIMO_SIMILI = 8;

export function affare(a: { fonte: Fonte; prezzo: number | null; punti: number; riferimento: Riferimento | null }): Affare | null {
  if (a.fonte === 'ebay' || a.prezzo === null || !a.riferimento || a.riferimento.n < MINIMO_SIMILI || a.riferimento.mediana <= 0) return null;
  const sconto = (a.riferimento.mediana - a.prezzo) / a.riferimento.mediana;
  // La mediana vale 50; la metà del prezzo vale 100; il doppio vale 0. Un annuncio che corrisponde solo in parte pesa meno.
  const grezzo = sconto >= 0 ? 50 + Math.min(1, sconto / 0.5) * 50 : 50 - Math.min(1, -sconto) * 50;
  const voto = Math.round(50 + (grezzo - 50) * (grezzo > 50 ? 0.5 + 0.5 * Math.min(1, Math.max(0, a.punti) / 100) : 1));
  return { voto, sconto: Math.round(sconto * 100), fiducia: a.riferimento.n >= 20 ? 'buona' : 'discreta', sospetto: a.prezzo <= a.riferimento.mediana * 0.35 };
}
export const nomeAffare = (v: number): string => (v >= 80 ? 'Ottimo prezzo' : v >= 62 ? 'Buon prezzo' : v >= 42 ? 'Prezzo nella media' : 'Sopra la media');
