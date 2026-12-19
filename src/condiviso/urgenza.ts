// Quando un annuncio è urgente per una ricerca. Funzione pura: la usano il server e l'interfaccia (per spiegarla).

import { euro } from './prezzi.ts';
import { negata, parole, tutteLeVolte } from './testo.ts';
import type { Fonte, Urgenza } from './tipi.ts';

export type DaValutare = { fonte: Fonte; titolo: string; descrizione?: string | null; prezzo: number | null };

/** Le condizioni scelte, una per una, con l'esito. Vuoto se l'urgenza vale per ogni annuncio o è spenta. */
export function condizioniUrgenza(u: Urgenza, a: DaValutare, prezzoBasso: boolean): boolean[] {
  if (!u.attiva || u.sempre) return [];
  const prove: boolean[] = [];
  if (u.parole.length) {
    const testo = parole(`${a.titolo} ${a.descrizione ?? ''}`);
    // «Senza Jaws of the Lion» non conta: la parola c'è, ma per dire che manca.
    prove.push(u.parole.some((p) => tutteLeVolte(testo, p).some((d) => !negata(testo, d))));
  }
  if (u.prezzoSotto !== null) prove.push(a.prezzo !== null && a.prezzo <= u.prezzoSotto);
  if (u.prezzoBasso) prove.push(a.fonte !== 'ebay' && prezzoBasso);
  return prove;
}

/** Se l'annuncio è urgente. `prezzoBasso`: se Scoutly lo considera un prezzo basso per questa ricerca. */
export function eUrgente(u: Urgenza, a: DaValutare, prezzoBasso: boolean): boolean {
  if (!u.attiva) return false;
  if (u.sempre) return true;
  const prove = condizioniUrgenza(u, a, prezzoBasso);
  if (!prove.length) return false;
  return u.tutte ? prove.every(Boolean) : prove.some(Boolean);
}

/** Le condizioni scelte, a parole: per il riepilogo, la pagina della ricerca e lo storico. */
export function descriviUrgenza(u: Urgenza): string | null {
  if (!u.attiva) return null;
  const ripete = u.volte > 1 ? `, ${u.volte} volte ogni ${u.ogniMin} min` : '';
  if (u.sempre) return `Urgente: ogni annuncio${ripete}`;
  const quali = [
    ...(u.parole.length ? [`con ${u.parole.map((p) => `«${p}»`).join(' o ')}`] : []),
    ...(u.prezzoSotto !== null ? [`fino a ${euro(u.prezzoSotto, 'EUR')}`] : []),
    ...(u.prezzoBasso ? ['a prezzo basso'] : []),
  ];
  if (!quali.length) return null;
  return `Urgente ${quali.join(u.tutte ? ' e ' : ' oppure ')}${ripete}`;
}
