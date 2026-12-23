// La lingua dell'interfaccia. Ogni testo passa da qui: tx (frase), nx (singolare o plurale), ric (frase con pezzi di pagina dentro),
// tr (frase che arriva dal server), k (segna una chiave scritta fuori da un componente, da tradurre quando si mostra).

import { cloneElement, createElement, Fragment, isValidElement, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { eLingua, linguaDa, traduttore, type Dizionario, type Lingua, type Traduttore } from '../condiviso/lingua.ts';

const RICORDA = 'scoutly:lingua';
const ricordata = (): Lingua | null => { try { const v = localStorage.getItem(RICORDA); return eLingua(v) ? v : null; } catch { return null; } };

let attuale: Traduttore = traduttore('it', null);
const ascoltatori = new Set<() => void>();

/** Le tre lingue si scaricano solo quando servono; l'italiano è già nelle frasi. */
const CARICA: Record<Exclude<Lingua, 'it'>, () => Promise<{ default: Dizionario }>> = {
  en: () => import('virtual:lingua-en'), fr: () => import('virtual:lingua-fr'), de: () => import('virtual:lingua-de'),
};

/** Cambia lingua. Se il file non arriva (rete assente) resta quella di prima. */
export async function mettiLingua(l: Lingua): Promise<void> {
  if (l === attuale.lingua) return;
  attuale = traduttore(l, l === 'it' ? null : (await CARICA[l]()).default);
  document.documentElement.lang = l;
  try { localStorage.setItem(RICORDA, l); } catch { /* navigazione privata */ }
  for (const f of ascoltatori) f();
}

/** All'apertura: quella scelta su questo dispositivo, poi quella del browser. Quella del conto arriva con «/io». */
export const linguaIniziale = (): Lingua => ricordata() ?? linguaDa(navigator.languages);

export const useLingua = (): Lingua => useSyncExternalStore((f) => { ascoltatori.add(f); return () => { ascoltatori.delete(f); }; }, () => attuale.lingua);
export const lingua = (): Lingua => attuale.lingua;
export const locale = (): string => attuale.locale;

export const tx: Traduttore['t'] = (chiave, ...valori) => attuale.t(chiave, ...valori);
export const nx: Traduttore['n'] = (quanti, uno, molti, ...altri) => attuale.n(quanti, uno, molti, ...altri);
export const tr: Traduttore['tr'] = (testo) => attuale.tr(testo);
export const euro: Traduttore['euro'] = (centesimi, valuta) => attuale.euro(centesimi, valuta);
export const numero = (x: number): string => attuale.numero(x);
export const k = (chiave: string): string => chiave;

/** Un elenco detto come vuole la lingua: «Vinted, eBay e Subito», «ottime o buone». */
export function insieme(voci: readonly string[], tipo: 'e' | 'o' = 'e'): string {
  const s = new Intl.ListFormat(attuale.locale, { type: tipo === 'e' ? 'conjunction' : 'disjunction' }).format(voci);
  return attuale.lingua === 'it' ? s.replace(/ e (?=e)/gi, ' ed ') : s;
}
/** Un nome dentro una frase comincia in minuscolo, tranne in tedesco, dove i nomi vogliono la maiuscola. */
export const inFrase = (s: string): string => (attuale.lingua === 'de' ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** Una frase con elementi dentro: «Apri <0>@BotFather</0> e scrivi <1/>». Le traduzioni possono spostarli. */
export function ric(chiave: string, ...parti: ReactNode[]): ReactElement {
  const testo = attuale.t(chiave);
  const leggi = (s: string): ReactNode[] => {
    const fuori: ReactNode[] = [];
    let resto = s;
    while (resto) {
      const m = /<(\d+)\/>|<(\d+)>|\{(\d+)\}/.exec(resto);
      if (!m) { fuori.push(resto); break; }
      if (m.index) fuori.push(resto.slice(0, m.index));
      resto = resto.slice(m.index + m[0].length);
      if (m[2] === undefined) { fuori.push(parti[Number(m[1] ?? m[3])]); continue; }
      const fine = `</${m[2]}>`;
      const i = resto.indexOf(fine);
      const dentro = i < 0 ? resto : resto.slice(0, i);
      resto = i < 0 ? '' : resto.slice(i + fine.length);
      const e = parti[Number(m[2])];
      fuori.push(isValidElement(e) ? cloneElement(e, undefined, ...leggi(dentro)) : createElement(Fragment, null, ...leggi(dentro)));
    }
    return fuori;
  };
  return createElement(Fragment, null, ...leggi(testo));
}
