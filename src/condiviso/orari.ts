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

// ── Ogni quanto ──────────────────────────────────────────────────────────────────────────────────────────────
// Le ore scelte dicono quando si può guardare, l'intervallo ogni quanti minuti. Si conta dall'inizio di ogni gruppo di ore
// vicine: «dalle 7 all'1, ogni 45 minuti» fa 7:00, 7:45, 8:30… Un'ora da sola con un intervallo di 60 è uno sguardo solo.

export const INTERVALLO = { serie: 60, minimo: 5, massimo: 240 } as const;
export const INTERVALLI = [5, 15, 30, 60] as const;
export const intervalloValido = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= INTERVALLO.minimo && (n as number) <= INTERVALLO.massimo;

type Blocco = { da: number; ore: number };

/** Le ore vicine insieme, anche a cavallo della mezzanotte. Giorno e notte: un blocco solo che parte da mezzanotte. */
export function blocchi(orari: number[]): Blocco[] {
  const si = new Set(orari);
  if (si.size >= 24) return [{ da: 0, ore: 24 }];
  const fuori: Blocco[] = [];
  for (const da of [...si].sort((a, b) => a - b)) {
    if (si.has((da + 23) % 24)) continue;
    let ore = 1;
    while (si.has((da + ore) % 24)) ore++;
    fuori.push({ da, ore });
  }
  return fuori;
}

/** Quante volte si guarda in un giorno normale. */
export const lettureAlGiorno = (orari: number[], intervallo: number): number => blocchi(orari).reduce((n, b) => n + Math.ceil((b.ore * 60) / intervallo), 0);

/** Il primo momento in cui guardare dopo `dopo`. Senza orari non c'è un prossimo giro. */
export function prossimaFascia(orari: number[], fuso: string, dopo: Date, intervallo: number = INTERVALLO.serie): Date | null {
  const passo = intervallo * 60_000;
  const l = oraLocale(dopo, fuso);
  let primo: number | null = null;
  // Da ieri, perché un blocco può passare la mezzanotte.
  for (const b of blocchi(orari)) for (let g = -1; g <= 2; g++) {
    const inizio = istante(l.anno, l.mese, l.giorno + g, b.da, fuso).getTime();
    const fine = istante(l.anno, l.mese, l.giorno + g, b.da + b.ore, fuso).getTime();
    let t = inizio;
    if (dopo.getTime() >= inizio) {
      t = inizio + (Math.floor((dopo.getTime() - inizio) / passo) + 1) * passo;
      if (t >= fine) continue;
    }
    if (primo === null || t < primo) primo = t;
  }
  return primo === null ? null : new Date(primo);
}

/** «ogni ora», «ogni 5 minuti», «ogni 2 ore». */
export const nomeIntervallo = (n: number): string => (n === 60 ? 'ogni ora' : n % 60 === 0 ? `ogni ${n / 60} ore` : `ogni ${n} minuti`);

const orologio = (minuti: number): string => `${Math.floor(minuti / 60) % 24}:${String(minuti % 60).padStart(2, '0')}`;
const a = (t: string, con: 'da' | 'a'): string => (t.startsWith('1:') ? `${con}ll'${t}` : `${con}lle ${t}`);
const eLista = (v: string[]): string => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} e ${v.at(-1)}`);

/** «Ogni 15 minuti, dalle 7:00 all'1:45», «Alle 8:00, 13:00, 18:00 e 22:00», «Ogni ora, giorno e notte». */
export function descriviQuando(orari: number[], intervallo: number): string {
  const gruppi = blocchi(orari).map((b) => ({ ...b, n: Math.ceil((b.ore * 60) / intervallo) }));
  const ogni = nomeIntervallo(intervallo).replace(/^o/, 'O');
  if (gruppi.length === 1 && gruppi[0]!.ore === 24) return `${ogni}, giorno e notte`;
  if (gruppi.every((g) => g.n === 1)) return eLista(gruppi.map((g) => g.da).map((h, i) => (i ? `${h}:00` : a(`${h}:00`, 'a').replace(/^a/, 'A'))));
  return `${ogni}, ${eLista(gruppi.map((g) => (g.n === 1 ? a(`${g.da}:00`, 'a') : `${a(`${g.da}:00`, 'da')} ${a(orologio(g.da * 60 + (g.n - 1) * intervallo), 'a')}`)))}`;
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
