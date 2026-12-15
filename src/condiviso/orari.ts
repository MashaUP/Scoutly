// Fasce orarie nel fuso di ognuno, anche nei giorni in cui cambia l'ora.

const FORMATI = new Map<string, Intl.DateTimeFormat>();
function formato(fuso: string): Intl.DateTimeFormat {
  let f = FORMATI.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    FORMATI.set(fuso, f);
  }
  return f;
}

export function fusoValido(fuso: string): boolean {
  try { formato(fuso); return true; } catch { return false; }
}

export type OraLocale = { anno: number; mese: number; giorno: number; ora: number; minuto: number };

export function oraLocale(quando: Date, fuso: string): OraLocale {
  const p = Object.fromEntries(formato(fuso).formatToParts(quando).map((x) => [x.type, Number(x.value)]));
  return { anno: p.year!, mese: p.month!, giorno: p.day!, ora: p.hour!, minuto: p.minute! };
}

/** L'istante in cui nel fuso sono le `ora`:00 di quel giorno. Se quell'ora non esiste (ora legale) vale la prima dopo. */
export function istante(anno: number, mese: number, giorno: number, ora: number, fuso: string): Date {
  const voluto = Date.UTC(anno, mese - 1, giorno, ora);
  let t = voluto;
  for (let i = 0; i < 3; i++) {
    const l = oraLocale(new Date(t), fuso);
    const scarto = voluto - Date.UTC(l.anno, l.mese - 1, l.giorno, l.ora, l.minuto);
    if (scarto === 0) return new Date(t);
    t += scarto;
  }
  // L'ora cade nel salto in avanti: il passo fisso non converge, si prende l'istante successivo.
  const l = oraLocale(new Date(t), fuso);
  return Date.UTC(l.anno, l.mese - 1, l.giorno, l.ora) < voluto ? new Date(t + 3_600_000) : new Date(t);
}

/** Il giorno locale, «2026-12-15». */
export function giornoLocale(quando: Date, fuso: string): string {
  const l = oraLocale(quando, fuso);
  return `${l.anno}-${String(l.mese).padStart(2, '0')}-${String(l.giorno).padStart(2, '0')}`;
}

/** Gli istanti delle fasce orarie di un giorno locale, in ordine. */
export function fasceDelGiorno(orari: number[], fuso: string, giorno: Date): Date[] {
  const l = oraLocale(giorno, fuso);
  return [...new Set(orari)].sort((a, b) => a - b).map((h) => istante(l.anno, l.mese, l.giorno, h, fuso));
}

/** La prima fascia oraria dopo `dopo`. Senza orari non c'è un prossimo giro. */
export function prossimaFascia(orari: number[], fuso: string, dopo: Date): Date | null {
  if (!orari.length) return null;
  for (let g = 0; g <= 2; g++) {
    const l = oraLocale(dopo, fuso);
    const base = new Date(Date.UTC(l.anno, l.mese - 1, l.giorno + g, 12));
    for (const h of [...new Set(orari)].sort((a, b) => a - b)) {
      const t = istante(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), h, fuso);
      if (t > dopo) return t;
    }
  }
  return null;
}

/** Siamo nelle ore di silenzio? `da` e `a` sono ore intere; 22→8 passa la mezzanotte. */
export function inSilenzio(da: number | null, a: number | null, fuso: string, quando: Date): boolean {
  if (da === null || a === null || da === a) return false;
  const { ora } = oraLocale(quando, fuso);
  return da < a ? ora >= da && ora < a : ora >= da || ora < a;
}

export function fineSilenzio(a: number, fuso: string, quando: Date): Date {
  return prossimaFascia([a], fuso, quando)!;
}
