// Parlare con il server: richieste con un tempo massimo, dati tenuti in memoria, aggiornamento quando qualcosa cambia.
// Se il server non risponde la pagina lo dice, riprova da sola e quando torna rilegge tutto: niente rotelle infinite.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { tx } from './lingua.ts';

export class Errore extends Error {
  readonly stato: number;
  /** Il resto della risposta: il numero della richiesta, cosa serve per continuare. */
  readonly dati: Record<string, unknown>;
  constructor(messaggio: string, stato: number, dati: Record<string, unknown> = {}) { super(messaggio); this.stato = stato; this.dati = dati; }
}

// ── Com'è il collegamento ───────────────────────────────────────────────────────────────────────────────────
export type Collegamento = 'bene' | 'senza_rete' | 'riavvio' | 'muto';
let collegamento: Collegamento = 'bene';
const guardano = new Set<() => void>();
let prova: ReturnType<typeof setTimeout> | undefined;
const attese = [3000, 5000, 10_000, 20_000, 30_000];

function metti(c: Collegamento): void {
  if (c === collegamento) return;
  const prima = collegamento;
  collegamento = c;
  for (const f of guardano) f();
  clearTimeout(prova);
  if (c !== 'bene') riprova(0);
  else if (prima !== 'bene') aggiorna();
}
/** Bussa finché il server non risponde, sempre più di rado. */
function riprova(n: number): void {
  clearTimeout(prova);
  prova = setTimeout(() => {
    fetch('/api/pubblico/info', { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then((r) => { if (r.ok) metti('bene'); else throw new Error(String(r.status)); }).catch(() => { if (!navigator.onLine) metti('senza_rete'); riprova(n + 1); });
  }, attese[Math.min(n, attese.length - 1)]);
}
export const riprovaAdesso = (): void => { clearTimeout(prova); fetch('/api/pubblico/info', { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then((r) => { if (r.ok) metti('bene'); else riprova(0); }, () => riprova(0)); };
export const useCollegamento = (): Collegamento => useSyncExternalStore((f) => { guardano.add(f); return () => { guardano.delete(f); }; }, () => collegamento);
window.addEventListener('offline', () => metti('senza_rete'));
window.addEventListener('online', () => { if (collegamento !== 'bene') riprovaAdesso(); });

/** Alcune cose durano: una copia di sicurezza, le prove della diagnostica, un file da importare. */
const LUNGHE = /^\/(?:gestione\/(?:copie|ebay|gmail|telegram|email)|diagnostica|io\/importa|ricerca-immagine|telegram-gruppi|interpreta)/;
const tempoMassimo = (percorso: string): number => (LUNGHE.test(percorso) ? 90_000 : 20_000);

export type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export async function apiGrezza(percorso: string, metodo: Metodo = 'GET', corpo?: unknown, segnale?: AbortSignal): Promise<Response> {
  let r: Response;
  const tempo = AbortSignal.timeout(tempoMassimo(percorso));
  try {
    r = await fetch(`/api${percorso}`, { method: metodo, credentials: 'same-origin', ...(corpo === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }), signal: segnale ? AbortSignal.any([segnale, tempo]) : tempo });
  } catch (e) {
    if ((e as Error).name === 'AbortError' && segnale?.aborted) throw e;
    if (!navigator.onLine) { metti('senza_rete'); throw new Errore(tx('Sei senza rete. Quando torna, questa pagina si aggiorna da sola.'), 0); }
    metti('muto');
    throw new Errore(tempo.aborted ? tx('Il server ci mette troppo a rispondere. Riprovo da solo.') : tx('Scoutly non risponde. Controlla la connessione e riprova.'), 0);
  }
  // 502, 503 e 504 senza una risposta di Scoutly: il server si sta riavviando, per esempio durante un aggiornamento.
  if ([502, 503, 504].includes(r.status) && !r.headers.get('content-type')?.includes('json')) { metti('riavvio'); throw new Errore(tx('Scoutly si sta riavviando: di solito bastano pochi secondi.'), 0); }
  metti('bene');
  if (r.ok) return r;
  const j = (await r.json().catch(() => ({}))) as { errore?: string; manutenzione?: unknown; fermo?: unknown; serve?: unknown };
  if (r.status === 401) window.dispatchEvent(new Event('scoutly:fuori'));
  if (r.status === 503 && j.manutenzione) window.dispatchEvent(new CustomEvent('scoutly:manutenzione', { detail: j.manutenzione }));
  if (r.status === 403 && j.serve) window.dispatchEvent(new CustomEvent('scoutly:verifica', { detail: j.serve }));
  if (r.status === 403 && j.fermo) aggiorna('/io');
  throw new Errore(j.errore ?? tx('Qualcosa non ha funzionato. Riprova.'), r.status, j);
}
export const api = async <T>(percorso: string, metodo: Metodo = 'GET', corpo?: unknown, segnale?: AbortSignal): Promise<T> => (await apiGrezza(percorso, metodo, corpo, segnale)).json().catch(() => ({})) as Promise<T>;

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
      (e: Errore) => { if (mio === c.giro) imposta((s) => ({ p: percorso, dati: s.p === percorso ? s.dati : (memoria.get(percorso) as T | undefined), errore: e, carica: false })); },
    );
  }, [percorso]);

  useEffect(() => {
    if (!percorso) return undefined;
    const a = { percorso, ricarica: leggi };
    const c = conto.current;
    ascoltatori.add(a);
    leggi();
    const torna = (): void => { if (document.visibilityState === 'visible' && collegamento === 'bene') leggi(); };
    document.addEventListener('visibilitychange', torna);
    const t = ogniMs ? setInterval(torna, ogniMs) : undefined;
    return () => { ascoltatori.delete(a); c.giro++; document.removeEventListener('visibilitychange', torna); clearInterval(t); };
  }, [percorso, leggi, ogniMs]);

  // Cambiato percorso: si mostrano subito i dati già visti, se ci sono, mai quelli della pagina di prima.
  if (stato.p !== percorso) return { dati: percorso ? (memoria.get(percorso) as T | undefined) : undefined, errore: null, carica: percorso !== null, ricarica: leggi };
  return { dati: stato.dati, errore: stato.errore, carica: stato.carica, ricarica: leggi };
}
