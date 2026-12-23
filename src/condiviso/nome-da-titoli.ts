// Da una pila di titoli trovati con una foto al nome da cercare: le parole che tornano in quasi tutti, nell'ordine in cui le scrivono.

import { parole, significative } from './testo.ts';

/** Parole di contorno, soprattutto tedesche: la ricerca per immagine passa da eBay Germania. */
const CONTORNO = new Set(['neu', 'ovp', 'gebraucht', 'top', 'zustand', 'inkl', 'mit', 'ohne', 'sehr', 'gut', 'neuwertig', 'original', 'selten', 'rar', 'new', 'used', 'nuovo', 'usato', 'set', 'xxl', 'versand', 'kostenlos', 'sammler', 'vintage', 'stk', 'stuck', 'x', 'fur', 'farbe']);

export function nomeDaTitoli(titoli: string[], massimo = 5): string | null {
  const liste = titoli.map((t) => significative(parole(t)).filter((p) => !CONTORNO.has(p) && p.length > 1 || /^\d$/.test(p))).filter((l) => l.length);
  if (liste.length < 2) return null;
  const quante = new Map<string, number>();
  for (const l of liste) for (const p of new Set(l)) quante.set(p, (quante.get(p) ?? 0) + 1);
  const frequenti = new Set([...quante].filter(([, n]) => n >= Math.max(2, liste.length * 0.4)).sort((a, b) => b[1] - a[1]).slice(0, massimo).map(([p]) => p));
  if (!frequenti.size) return null;
  // Il titolo che ne contiene di più dà l'ordine.
  const guida = [...liste].sort((a, b) => b.filter((p) => frequenti.has(p)).length - a.filter((p) => frequenti.has(p)).length || a.length - b.length)[0]!;
  const nome = [...new Set(guida.filter((p) => frequenti.has(p)))].join(' ');
  return nome.length >= 3 ? nome : null;
}
