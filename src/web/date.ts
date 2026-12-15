// Date come le direbbe una persona.

const ORA = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });
const GIORNO = new Intl.DateTimeFormat('it-IT', { weekday: 'long' });
const DATA = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long' });
const CORTA = new Intl.DateTimeFormat('it-IT', { weekday: 'short' });
const GIORNO_MESE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });

const giorni = (a: Date, b: Date): number => Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86_400_000);

export const ora = (d: string | Date): string => ORA.format(new Date(d));

/** «2 minuti fa», «alle 13:04», «ieri alle 22:01», «lunedì alle 8:00», «3 dicembre». */
export function fa(quando: string | Date | null, adesso = new Date()): string {
  if (!quando) return 'mai';
  const d = new Date(quando);
  const min = Math.round((adesso.getTime() - d.getTime()) / 60_000);
  if (min < 1) return 'adesso';
  if (min === 1) return 'un minuto fa';
  if (min < 60) return `${min} minuti fa`;
  const g = giorni(d, adesso);
  if (g === 0) return `oggi alle ${ora(d)}`;
  if (g === 1) return `ieri alle ${ora(d)}`;
  if (g < 7) return `${GIORNO.format(d)} alle ${ora(d)}`;
  return DATA.format(d);
}

/** «tra poco», «alle 18:00», «domani alle 8:00». */
export function tra(quando: string | Date | null, adesso = new Date()): string {
  if (!quando) return '';
  const d = new Date(quando);
  if (d.getTime() - adesso.getTime() < 90_000) return 'tra poco';
  const g = giorni(adesso, d);
  if (g === 0) return `alle ${ora(d)}`;
  if (g === 1) return `domani alle ${ora(d)}`;
  return `${GIORNO.format(d)} alle ${ora(d)}`;
}

const locale = (giorno: string): Date => new Date(`${giorno}T12:00:00`);
export const giornoCorto = (giorno: string): string => CORTA.format(locale(giorno)).replace('.', '');
export const giornoMese = (giorno: string): string => GIORNO_MESE.format(locale(giorno)).replace('.', '');
export const giornoIntero = (giorno: string): string => `${GIORNO.format(locale(giorno))} ${DATA.format(locale(giorno))}`;

export const quanti = (n: number, uno: string, molti: string): string => `${n.toLocaleString('it-IT')} ${n === 1 ? uno : molti}`;
