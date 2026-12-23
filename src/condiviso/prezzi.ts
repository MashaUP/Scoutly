// Prezzi in centesimi interi: niente virgola mobile nei confronti.

/** «2.90», «2,90 €», «1.049,65 €», «1049.65» → centesimi. */
export function centesimi(testo: string | number | null | undefined): number | null {
  if (testo === null || testo === undefined) return null;
  if (typeof testo === 'number') return Number.isFinite(testo) && testo >= 0 ? Math.round(testo * 100) : null;
  const t = testo.replace(/[^\d.,]/g, '');
  if (!/\d/.test(t)) return null;
  const ultimo = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  // L'ultimo separatore è quello dei decimali solo se dopo ci sono una o due cifre.
  const decimali = ultimo >= 0 && t.length - ultimo - 1 <= 2 && t.length - ultimo - 1 > 0 ? t.slice(ultimo + 1) : '';
  const interi = (decimali ? t.slice(0, ultimo) : t).replace(/\D/g, '');
  const v = Number(interi || '0') * 100 + Number(decimali.padEnd(2, '0') || '0');
  return Number.isSafeInteger(v) ? v : null;
}

const FORMATI = new Map<string, Intl.NumberFormat>();

/** 290 → «2,90 €»; 4500 → «45 €». */
export function euro(c: number | null | undefined, valuta = 'EUR'): string {
  if (c === null || c === undefined) return 'prezzo non indicato';
  const interi = c % 100 === 0;
  const k = `${valuta}${interi}`;
  let f = FORMATI.get(k);
  if (!f) {
    try {
      f = new Intl.NumberFormat('it-IT', { style: 'currency', currency: valuta, minimumFractionDigits: interi ? 0 : 2, maximumFractionDigits: interi ? 0 : 2, useGrouping: true });
    } catch {
      f = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2 });
    }
    FORMATI.set(k, f);
  }
  return f.format(c / 100);
}
