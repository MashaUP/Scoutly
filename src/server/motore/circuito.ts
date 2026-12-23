// Il circuito di un marketplace, come un salvavita: CHIUSO (si legge), APERTO (sospeso, nessuna richiesta), SEMIAPERTO (una prova sola).
// La prova riesce: si richiude. Fallisce: si riapre, per il doppio del tempo. Nessuno insiste e nessuno aggira: si aspetta.

/** Quanto dura una sospensione: raddoppia a ogni apertura di fila, fino al massimo, con un decimo di caso per non ripartire tutti insieme. */
export function durataSospensione(baseMs: number, massimaMs: number, aperture: number, caso = Math.random()): number {
  const piena = Math.min(massimaMs, baseMs * 2 ** Math.max(0, Math.min(aperture, 20) - 1));
  return Math.round(piena * (0.95 + caso * 0.1));
}

/** Retry-After in secondi o come data. `null` se manca o non si capisce; mai più di sette giorni. */
export function attesaChiesta(valore: unknown, ora: Date): number | null {
  if (typeof valore !== 'string' || !valore.trim()) return null;
  const v = valore.trim();
  const ms = /^\d{1,7}$/.test(v) ? Number(v) * 1000 : Date.parse(v) - ora.getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, 7 * 86_400_000) : null;
}

/** Minuti prima di riprovare la stessa lettura: 1, 5, 25, con fino al 20% in più. Oltre, si aspetta la fascia successiva. */
export const TENTATIVI_LETTURA = 3;
export const minutiTentativo = (n: number, caso = Math.random()): number => 5 ** (n - 1) * (1 + caso * 0.2);
