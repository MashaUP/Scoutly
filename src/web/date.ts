// Date come le direbbe una persona, nella lingua scelta e nel fuso orario del profilo (non in quello del computer da cui si guarda).

import { locale, nx, tx } from './lingua.ts';

let fuso: string | undefined;
/** Il fuso del profilo: arriva con «/io». Prima di allora si usa quello del browser. */
export const mettiFuso = (f: string | undefined): void => { fuso = f; };
export const fusoAttuale = (): string => fuso ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

const formati = new Map<string, Intl.DateTimeFormat>();
function formato(nome: string, o: Intl.DateTimeFormatOptions, conFuso = true): Intl.DateTimeFormat {
  const c = `${locale()}|${conFuso ? fuso ?? '' : 'UTC'}|${nome}`;
  let f = formati.get(c);
  if (!f) formati.set(c, f = new Intl.DateTimeFormat(locale(), { ...o, ...(conFuso ? (fuso ? { timeZone: fuso } : {}) : { timeZone: 'UTC' }) }));
  return f;
}
const ORA = { hour: '2-digit', minute: '2-digit' } as const;
const GIORNO = { weekday: 'long' } as const;
const DATA = { day: 'numeric', month: 'long' } as const;

/** Il giorno (AAAA-MM-GG) nel fuso del profilo: due istanti sono «oggi» se cadono nello stesso giorno lì. */
const giornoDi = (d: Date): string => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', ...(fuso ? { timeZone: fuso } : {}) }).formatToParts(d).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const giorni = (a: Date, b: Date): number => Math.round((Date.parse(giornoDi(b)) - Date.parse(giornoDi(a))) / 86_400_000);

export const ora = (d: string | Date): string => formato('ora', ORA).format(new Date(d));

/** «2 minuti fa», «oggi alle 13:04», «ieri alle 22:01», «lunedì alle 8:00», «3 dicembre». */
export function fa(quando: string | Date | null, adesso = new Date()): string {
  if (!quando) return tx('mai');
  const d = new Date(quando);
  const min = Math.round((adesso.getTime() - d.getTime()) / 60_000);
  if (min < 1) return tx('adesso');
  if (min === 1) return tx('un minuto fa');
  if (min < 60) return tx('{0} minuti fa', min);
  const g = giorni(d, adesso);
  if (g <= 0) return tx('oggi alle {0}', ora(d));
  if (g === 1) return tx('ieri alle {0}', ora(d));
  if (g < 7) return tx('{0} alle {1}', formato('giorno', GIORNO).format(d), ora(d));
  return formato('data', DATA).format(d);
}

/** «tra poco», «alle 18:00», «domani alle 8:00», «lunedì alle 8:00», «24 dicembre alle 10:00». */
export function tra(quando: string | Date | null, adesso = new Date()): string {
  if (!quando) return '';
  const d = new Date(quando);
  if (d.getTime() - adesso.getTime() < 90_000) return tx('tra poco');
  const g = giorni(adesso, d);
  if (g === 0) return tx('alle {0}', ora(d));
  if (g === 1) return tx('domani alle {0}', ora(d));
  return tx('{0} alle {1}', formato(g < 7 ? 'giorno' : 'data', g < 7 ? GIORNO : DATA).format(d), ora(d));
}

/** Data e ora complete, per storico e registri: «23 dic 2026, 10:15». */
export const quandoIntero = (d: string | Date): string => formato('intero', { day: 'numeric', month: 'short', year: 'numeric', ...ORA }).format(new Date(d));
export const dataIntera = (d: string | Date): string => formato('data-anno', { ...DATA, year: 'numeric' }).format(new Date(d));

// I giorni dei grafici arrivano già come AAAA-MM-GG nel fuso della persona: si formattano senza spostarli.
const locali = (giorno: string): Date => new Date(`${giorno}T12:00:00Z`);
export const giornoCorto = (giorno: string): string => formato('corta', { weekday: 'short' }, false).format(locali(giorno)).replace('.', '');
export const giornoMese = (giorno: string): string => formato('giorno-mese', { day: 'numeric', month: 'short' }, false).format(locali(giorno)).replace('.', '');
export const giornoIntero = (giorno: string): string => formato('giorno-intero', { weekday: 'long', ...DATA }, false).format(locali(giorno));

export const quanti = (n: number, uno: string, molti: string): string => nx(n, uno, molti);
