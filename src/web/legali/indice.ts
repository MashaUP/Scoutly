// Privacy, cookie e condizioni: un file per lingua. Tempi e servizi esterni arrivano dal server, così la pagina dice quello che questo Scoutly fa davvero.
// Sono testi di lavoro scritti da chi sviluppa: prima di aprire il servizio al pubblico li deve rivedere un professionista (docs/PRIVACY.md).

import type { Conservazione } from '../../condiviso/conservazione.ts';
import type { Lingua } from '../../condiviso/lingua.ts';

export type Info = {
  modo: string; contatto: string | null; versione: string; conservazione: Conservazione;
  esterni: { google: boolean; telegram: boolean; gruppi: boolean; posta: boolean; email: 'gmail' | 'resend' | 'brevo' | null; whatsapp: boolean; ebay: boolean; copie: string | null; assistente: string | null };
};
/** Un titolo e i suoi pezzi: una stringa è un paragrafo, un elenco è un elenco. I vuoti si saltano. */
export type Sezione = { titolo: string; testo: (string | string[] | null | false)[] };
export type Pagine = { privacy: (i: Info) => Sezione[]; cookie: (i: Info) => Sezione[]; termini: (i: Info) => Sezione[] };
export const AGGIORNATE = '2026-12-23';
export const caricaLegali: Record<Lingua, () => Promise<{ default: Pagine }>> = { it: () => import('./it.ts'), en: () => import('./en.ts'), fr: () => import('./fr.ts'), de: () => import('./de.ts') };
/** Toglie le voci che non riguardano questo Scoutly. */
export const voci = (...x: (string | false | null)[]): string[] => x.filter((v): v is string => Boolean(v));
