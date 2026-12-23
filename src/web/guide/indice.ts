// L'elenco delle guide. I testi stanno un file per lingua e si scaricano solo quando si aprono.

import { conSpaziFissi, type Lingua } from '../../condiviso/lingua.ts';

export const GUIDE = ['introduzione', 'creare', 'multi', 'vinted', 'subito', 'ebay', 'wallapop', 'telegram', 'whatsapp', 'notifiche', 'gestire', 'annunci', 'accesso', 'letture', 'privacy', 'diagnostica', 'watchlist', 'anteprima'] as const;
export type IdGuida = (typeof GUIDE)[number];
export type Guida = {
  titolo: string;
  /** Una frase: a cosa serve. */
  sunto: string;
  passi: string[];
  /** Problema e soluzione. */
  errori: [string, string][];
};
export type Guide = Record<IdGuida, Guida>;

/** Il punto dell'app di cui parla ogni guida. */
export const DOVE: Partial<Record<IdGuida, string>> = {
  introduzione: '/avvio', creare: '/?nuova', multi: '/impostazioni#marketplace', vinted: '/?nuova', subito: '/impostazioni#subito', ebay: '/impostazioni#marketplace', wallapop: '/impostazioni#marketplace', telegram: '/impostazioni#avvisi', whatsapp: '/impostazioni#avvisi',
  notifiche: '/impostazioni#avvisi', gestire: '/ricerche', annunci: '/alert', accesso: '/impostazioni#account', letture: '/diagnostica', privacy: '/impostazioni#account', diagnostica: '/diagnostica', watchlist: '/preferiti', anteprima: '/?nuova',
};
/** Le categorie in cui si leggono. */
export const CAPITOLI: { nome: string; guide: IdGuida[] }[] = [
  { nome: 'Per cominciare', guide: ['introduzione', 'creare', 'anteprima', 'multi'] }, { nome: 'Marketplace', guide: ['vinted', 'subito', 'ebay', 'wallapop'] }, { nome: 'Avvisi', guide: ['telegram', 'whatsapp', 'notifiche'] },
  { nome: 'Ogni giorno', guide: ['gestire', 'annunci', 'watchlist'] }, { nome: 'Quando qualcosa non va', guide: ['accesso', 'letture', 'diagnostica', 'privacy'] },
];

export const caricaGuide: Record<Lingua, () => Promise<{ default: Guide }>> = { it: () => import('./it.ts'), en: () => import('./en.ts'), fr: () => import('./fr.ts').then((m) => ({ default: JSON.parse(conSpaziFissi(JSON.stringify(m.default))) as Guide })), de: () => import('./de.ts') };
