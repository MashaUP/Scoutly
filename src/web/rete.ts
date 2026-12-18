// Parlare con il server: richieste, dati tenuti in memoria, aggiornamento quando qualcosa cambia.

import { useCallback, useEffect, useRef, useState } from 'react';

export class Errore extends Error {
  readonly stato: number;
  constructor(messaggio: string, stato: number) { super(messaggio); this.stato = stato; }
}

export async function api<T>(percorso: string, metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET', corpo?: unknown, segnale?: AbortSignal): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${percorso}`, { method: metodo, credentials: 'same-origin', ...(corpo === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }), ...(segnale ? { signal: segnale } : {}) });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Errore('Scoutly non risponde. Controlla la connessione e riprova.', 0);
  }
  const j = (await r.json().catch(() => ({}))) as { errore?: string };
  if (!r.ok) {
    if (r.status === 401) window.dispatchEvent(new Event('scoutly:fuori'));
    throw new Errore(j.errore ?? 'Qualcosa non ha funzionato. Riprova.', r.status);
  }
  return j as T;
}

const memoria = new Map<string, unknown>();
const ascoltatori = new Set<{ percorso: string; ricarica: () => void }>();

/** Dopo una modifica: chi mostra quei dati li rilegge. Senza argomenti, tutti. */
export function aggiorna(...inizi: string[]): void {
  for (const a of ascoltatori) if (!inizi.length || inizi.some((i) => a.percorso.startsWith(i))) a.ricarica();
  for (const k of memoria.keys()) if ((!inizi.length || inizi.some((i) => k.startsWith(i))) && ![...ascoltatori].some((a) => a.percorso === k)) memoria.delete(k);
}
export const svuota = (): void => memoria.clear();

export type Dati<T> = { dati: T | undefined; errore: Errore | null; carica: boolean; ricarica: () => void };

/** Legge un percorso, lo tiene aggiornato al ritorno sulla pagina e, se serve, ogni `ogniMs`. */
export function useDati<T>(percorso: string | null, ogniMs = 0): Dati<T> {
  const [stato, imposta] = useState<{ p: string | null; dati: T | undefined; errore: Errore | null; carica: boolean }>(() => ({ p: percorso, dati: percorso ? (memoria.get(percorso) as T | undefined) : undefined, errore: null, carica: percorso !== null }));
  const conto = useRef({ giro: 0 });

  const leggi = useCallback(() => {
    if (!percorso) return;
    const c = conto.current;
    const mio = ++c.giro;
    api<T>(percorso).then(
      (dati) => { if (mio !== c.giro) return; memoria.set(percorso, dati); imposta({ p: percorso, dati, errore: null, carica: false }); },
      (e: Errore) => { if (mio === c.giro) imposta((s) => ({ ...s, p: percorso, errore: e, carica: false })); },
    );
  }, [percorso]);

  useEffect(() => {
    if (!percorso) return undefined;
    const a = { percorso, ricarica: leggi };
    const c = conto.current;
    ascoltatori.add(a);
    leggi();
    const torna = (): void => { if (document.visibilityState === 'visible') leggi(); };
    document.addEventListener('visibilitychange', torna);
    const t = ogniMs ? setInterval(() => { if (document.visibilityState === 'visible') leggi(); }, ogniMs) : undefined;
    return () => { ascoltatori.delete(a); c.giro++; document.removeEventListener('visibilitychange', torna); clearInterval(t); };
  }, [percorso, leggi, ogniMs]);

  // Cambiato percorso: si mostrano subito i dati già visti, se ci sono, mai quelli della pagina di prima.
  if (stato.p !== percorso) return { dati: percorso ? (memoria.get(percorso) as T | undefined) : undefined, errore: null, carica: percorso !== null, ricarica: leggi };
  return { dati: stato.dati, errore: stato.errore, carica: stato.carica, ricarica: leggi };
}
