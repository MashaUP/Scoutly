// I pezzi che servono a tutte le rotte: leggere quello che arriva, controllarlo, contare le richieste.

import type { Context } from 'hono';
import type { Contesto } from '../contesto.ts';
import { ErroreRichiesta } from '../motore/errori.ts';
import type { Variabili } from './accesso.ts';

export type C = Context<Variabili>;

export const corpo = async (c: Context): Promise<Record<string, unknown>> => {
  const j: unknown = await c.req.json().catch(() => null);
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new ErroreRichiesta('Richiesta illeggibile.');
  return j as Record<string, unknown>;
};
export const testo = (v: unknown, massimo = 500): string => (typeof v === 'string' ? v.slice(0, massimo) : '');
export const eUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export const uuid = (v: string | undefined): string => {
  if (!eUuid(v)) throw new ErroreRichiesta('Non trovato.', 404);
  return v;
};
export const elencoId = (v: unknown, massimo: number): string[] => (Array.isArray(v) ? v.filter(eUuid).slice(0, massimo) : []);
export const giorni = (c: Context, serie: number): number => Math.min(90, Math.max(7, Number(c.req.query('giorni')) || serie));
export const intero = (v: unknown, minimo: number, massimo: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= minimo && v <= massimo ? v : null);

type Conta = { n: number; fine: number };
/** Un secchiello di richieste per chiave: ferma le raffiche, non l'uso normale. In memoria: un riavvio lo svuota, e va bene così. */
export function secchiello(massimo: number, finestraMs: number): (chiave: string) => boolean {
  const viste = new Map<string, Conta>();
  return (chiave) => {
    const ora = Date.now();
    if (viste.size > 5000) for (const [k, v] of viste) if (v.fine < ora) viste.delete(k);
    const v = viste.get(chiave);
    if (!v || v.fine < ora) { viste.set(chiave, { n: 1, fine: ora + finestraMs }); return true; }
    return ++v.n <= massimo;
  };
}

const limiti = new WeakMap<Contesto, Map<string, Map<string, Conta>>>();
/** Un tetto per persona su un'azione costosa. Usa l'orologio di Scoutly, così i test possono far passare un'ora. */
export function tetto(ctx: Contesto, azione: string, utenteId: string, massimo: number, finestraMs: number, messaggio: string): void {
  const tutti = limiti.get(ctx) ?? new Map<string, Map<string, Conta>>();
  limiti.set(ctx, tutti);
  const m = tutti.get(azione) ?? new Map<string, Conta>();
  tutti.set(azione, m);
  const ora = ctx.ora().getTime();
  if (m.size > 5000) for (const [k, v] of m) if (v.fine < ora) m.delete(k);
  const v = m.get(utenteId);
  if (!v || v.fine < ora) { m.set(utenteId, { n: 1, fine: ora + finestraMs }); return; }
  if (++v.n > massimo) throw new ErroreRichiesta(messaggio, 429);
}
