// Registro tecnico: una riga JSON per evento, senza dati personali né segreti.
// Ogni richiesta ha un numero (x-request-id): lo portano tutte le righe scritte mentre la si serve, e l'errore che vede chi usa Scoutly.

import { AsyncLocalStorage } from 'node:async_hooks';

const richieste = new AsyncLocalStorage<string>();
export const conRichiesta = <T>(id: string, fai: () => T): T => richieste.run(id, fai);
export const richiestaAttuale = (): string | null => richieste.getStore() ?? null;

const SEGRETI: [RegExp, string][] = [
  [/\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/g, '<token telegram>'],
  [/(bearer\s+)[\w.-]+/gi, '$1<token>'],
  [/\b(password|passwd|segreto|cookie|set-cookie|authorization|api[_-]?key|x-api-key)(["']?\s*[:=]\s*["']?)[^"',;\s}]+/gi, '$1$2<nascosto>'],
  [/\b(?:re_[A-Za-z0-9_]{16,}|xkeysib-[a-f0-9-]{20,}|EAA[A-Za-z0-9]{20,}|ya29\.[\w-]+|1\/\/[\w-]{20,})/g, '<chiave>'],
  [/\+?\b\d{2,3}[ .-]?\d{3}[ .-]?\d{6,7}\b/g, '<telefono>'],
  [/([?&](?:code|state|token|key|secret|id_token|access_token)=)[^&\s"']+/gi, '$1<nascosto>'],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>'],
  [/(https:\/\/[^\s/"']+\/(?:fcm\/send|wpush\/v\d)\/)[^\s"']+/g, '$1<iscrizione>'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>'],
];

export function oscura(testo: string): string {
  let t = testo;
  for (const [re, con] of SEGRETI) t = t.replace(re, con);
  return t;
}

export type Livello = 'info' | 'avviso' | 'errore';
let silenzioso = process.env.SCOUTLY_REGISTRO === 'no';
let leggibile = false;
export const perPersone = (): void => { leggibile = true; };
export const zittisci = (si: boolean): void => { silenzioso = si; };

export function scrivi(livello: Livello, dove: string, messaggio: string, dati: Record<string, string | number | boolean | null> = {}): void {
  if (silenzioso) return;
  const pulito = oscura(messaggio);
  // A casa il registro lo legge una persona nella finestra nera; sul server lo leggono i programmi.
  const riga = leggibile
    ? `  ${new Date().toLocaleTimeString('it-IT')}  ${livello === 'info' ? '' : livello === 'avviso' ? 'Attenzione: ' : 'Errore: '}${pulito}${Object.keys(dati).length ? ` (${Object.entries(dati).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}`
    : JSON.stringify({ t: new Date().toISOString(), livello, dove, messaggio: pulito, ...(richiestaAttuale() ? { richiesta: richiestaAttuale() } : {}), ...dati });
  (livello === 'errore' ? console.error : console.log)(riga);
}

export const testoErrore = (e: unknown): string => oscura(e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 500);
