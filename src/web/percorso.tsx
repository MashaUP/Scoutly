// Navigazione senza librerie: l'indirizzo del browser è lo stato.

import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const ascolta = (f: () => void): (() => void) => {
  window.addEventListener('popstate', f);
  window.addEventListener('scoutly:vai', f);
  return () => { window.removeEventListener('popstate', f); window.removeEventListener('scoutly:vai', f); };
};
const adesso = (): string => location.pathname + location.search + location.hash;

export function vai(dove: string, sostituisci = false): void {
  if (dove === adesso()) return;
  const prima = location.pathname;
  history[sostituisci ? 'replaceState' : 'pushState'](null, '', dove);
  window.dispatchEvent(new Event('scoutly:vai'));
  // Chi resta sulla stessa pagina (una scheda, un dettaglio) non deve perdere il punto in cui era.
  if (!sostituisci && prima !== location.pathname) window.scrollTo(0, 0);
}

export function usePercorso(): { percorso: string; cerca: URLSearchParams; ancora: string } {
  const u = new URL(useSyncExternalStore(ascolta, adesso), location.origin);
  return { percorso: u.pathname.replace(/\/+$/, '') || '/', cerca: u.searchParams, ancora: u.hash.slice(1) };
}

/** Aggiunge o toglie parametri dall'indirizzo di adesso. */
export function conParametri(cambi: Record<string, string | null>): string {
  const u = new URL(adesso(), location.origin);
  for (const [k, v] of Object.entries(cambi)) if (v === null) u.searchParams.delete(k); else u.searchParams.set(k, v);
  return u.pathname + u.search + u.hash;
}

export function Vai({ a, onClick, ...altro }: { a: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const clic = (e: MouseEvent<HTMLAnchorElement>): void => {
    onClick?.(e);
    if (e.defaultPrevented || altro.target === '_blank' || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    vai(a);
  };
  return <a href={a} onClick={clic} {...altro} />;
}
