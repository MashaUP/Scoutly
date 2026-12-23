// Il tema: chiaro, scuro o come il dispositivo. I colori stanno tutti nel foglio di stile: qui si sceglie solo quale serie usare.

import type { Tema } from './tipi.ts';

const RICORDA = 'scoutly:tema';
const eTema = (v: unknown): v is Tema => v === 'sistema' || v === 'chiaro' || v === 'scuro';
export const temaRicordato = (): Tema => { try { const v = localStorage.getItem(RICORDA); return eTema(v) ? v : 'sistema'; } catch { return 'sistema'; } };

const buio = (): MediaQueryList => window.matchMedia('(prefers-color-scheme: dark)');
export const eScuro = (t: Tema = temaRicordato()): boolean => t === 'scuro' || (t === 'sistema' && buio().matches);

/** Lo applica alla pagina e lo ricorda su questo dispositivo, così alla prossima apertura non lampeggia. */
export function mettiTema(t: Tema): void {
  if (t === 'sistema') delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = t;
  try { localStorage.setItem(RICORDA, t); } catch { /* navigazione privata */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', eScuro(t) ? '#17143a' : '#e6e3fa');
}
buio().addEventListener('change', () => mettiTema(temaRicordato()));
