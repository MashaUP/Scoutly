// I limiti di ogni piano. Oggi tutti usano «free», che ha i limiti generosi di sempre: servono solo a fermare gli abusi.
// Pro e Premium esistono come struttura: li assegna chi gestisce dal pannello, nessuno paga niente.

export const PIANI = {
  free: { nome: 'Free', ricerche: 100, anteprimeOra: 40, seguiti: 500, canali: 20 },
  pro: { nome: 'Pro', ricerche: 300, anteprimeOra: 80, seguiti: 2000, canali: 40 },
  premium: { nome: 'Premium', ricerche: 1000, anteprimeOra: 160, seguiti: 5000, canali: 60 },
} as const;
export type Piano = keyof typeof PIANI;
export type Limiti = { ricerche: number; anteprimeOra: number; seguiti: number; canali: number };
export const ePiano = (v: unknown): v is Piano => typeof v === 'string' && v in PIANI;

/** Il piano di adesso: uno dato per un periodo, finito quello, torna «free». */
export const pianoDi = (u: { piano: string; piano_fino: Date | null }, ora: Date): Piano => (ePiano(u.piano) && (!u.piano_fino || u.piano_fino > ora) ? u.piano : 'free');
export const limitiDi = (u: { piano: string; piano_fino: Date | null }, ora: Date): Limiti => PIANI[pianoDi(u, ora)];
