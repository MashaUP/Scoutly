// Un codice QR, senza librerie: serve per collegare l'app dei codici alla verifica in due passaggi. ISO/IEC 18004, modo byte,
// correzione M, versioni 1-10 (fino a 213 caratteri: un indirizzo otpauth ne ha un centinaio).

const EC_PER_BLOCCO = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCCHI = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const moduliDati = (v: number): number => {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n;
};
const parole = (v: number): number => Math.floor(moduliDati(v) / 8) - EC_PER_BLOCCO[v]! * BLOCCHI[v]!;

/** Prodotto nel campo di Galois GF(256) usato dai QR (polinomio 0x11D). */
const per = (x: number, y: number): number => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };

function resto(dati: number[], gradi: number): number[] {
  const g: number[] = [...Array<number>(gradi - 1).fill(0), 1];
  for (let i = 0, r = 1; i < gradi; i++, r = per(r, 2)) for (let j = 0; j < gradi; j++) g[j] = per(g[j]!, r) ^ (g[j + 1] ?? 0);
  const fuori = Array<number>(gradi).fill(0);
  for (const b of dati) { const f = b ^ fuori.shift()!; fuori.push(0); g.forEach((c, i) => { fuori[i]! ^= per(c, f); }); }
  return fuori;
}

const allineamenti = (v: number): number[] => {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2;
  const passo = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
  const fuori = [6];
  for (let p = v * 4 + 10; fuori.length < n; p -= passo) fuori.splice(1, 0, p);
  return fuori;
};

const MASCHERE: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** La matrice del codice: `true` è un quadretto scuro. */
export function qr(testo: string): boolean[][] {
  const byte = [...new TextEncoder().encode(testo)];
  let v = 1;
  const bitLunghezza = (): number => (v < 10 ? 8 : 16);
  while (v <= 10 && 4 + bitLunghezza() + byte.length * 8 > parole(v) * 8) v++;
  if (v > 10) throw new Error('Testo troppo lungo per il codice QR');

  const bit: number[] = [];
  const metti = (valore: number, n: number): void => { for (let i = n - 1; i >= 0; i--) bit.push((valore >>> i) & 1); };
  metti(4, 4); metti(byte.length, bitLunghezza());
  for (const b of byte) metti(b, 8);
  const posto = parole(v) * 8;
  metti(0, Math.min(4, posto - bit.length));
  metti(0, (8 - (bit.length % 8)) % 8);
  for (let p = 0xec; bit.length < posto; p ^= 0xec ^ 0x11) metti(p, 8);
  const dati = Array.from({ length: bit.length / 8 }, (_, i) => bit.slice(i * 8, i * 8 + 8).reduce((a, b) => (a << 1) | b, 0));

  // Blocchi, correzione d'errore e intreccio.
  const nb = BLOCCHI[v]!; const ec = EC_PER_BLOCCO[v]!; const tutte = Math.floor(moduliDati(v) / 8);
  const corti = nb - (tutte % nb); const lungo = Math.floor(tutte / nb) - ec;
  const blocchi: { d: number[]; e: number[] }[] = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = dati.slice(k, k + lungo + (i < corti ? 0 : 1)); k += d.length; blocchi.push({ d, e: resto(d, ec) }); }
  const fila: number[] = [];
  for (let i = 0; i <= lungo; i++) for (const b of blocchi) if (i < b.d.length) fila.push(b.d[i]!);
  for (let i = 0; i < ec; i++) for (const b of blocchi) fila.push(b.e[i]!);

  const lato = v * 4 + 17;
  const m = Array.from({ length: lato }, () => Array<boolean>(lato).fill(false));
  const fisso = Array.from({ length: lato }, () => Array<boolean>(lato).fill(false));
  const segna = (x: number, y: number, si: boolean): void => { if (x >= 0 && y >= 0 && x < lato && y < lato) { m[y]![x] = si; fisso[y]![x] = true; } };
  for (let i = 0; i < lato; i++) { segna(6, i, i % 2 === 0); segna(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [lato - 4, 3], [3, lato - 4]] as const) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); segna(cx + dx, cy + dy, d !== 2 && d !== 4); }
  const al = allineamenti(v);
  al.forEach((cx, i) => al.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) segna(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const formato = (maschera: number): void => {
    let r = maschera; // correzione M = 00
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((maschera << 10) | r) ^ 0x5412;
    const si = (i: number): boolean => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) segna(8, i, si(i));
    segna(8, 7, si(6)); segna(8, 8, si(7)); segna(7, 8, si(8));
    for (let i = 9; i < 15; i++) segna(14 - i, 8, si(i));
    for (let i = 0; i < 8; i++) segna(lato - 1 - i, 8, si(i));
    for (let i = 8; i < 15; i++) segna(8, lato - 15 + i, si(i));
    segna(8, lato - 8, true);
  };
  formato(0);
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const si = ((b >>> i) & 1) === 1; const a = lato - 11 + (i % 3); const c = Math.floor(i / 3); segna(a, c, si); segna(c, a, si); }
  }
  let k = 0;
  for (let destra = lato - 1; destra >= 1; destra -= 2) {
    if (destra === 6) destra = 5;
    for (let vert = 0; vert < lato; vert++) for (let j = 0; j < 2; j++) {
      const x = destra - j; const y = ((destra + 1) & 2) === 0 ? lato - 1 - vert : vert;
      if (!fisso[y]![x] && k < fila.length * 8) { m[y]![x] = ((fila[k >>> 3]! >>> (7 - (k & 7))) & 1) === 1; k++; }
    }
  }
  const applica = (f: (x: number, y: number) => boolean): void => { for (let y = 0; y < lato; y++) for (let x = 0; x < lato; x++) if (!fisso[y]![x] && f(x, y)) m[y]![x] = !m[y]![x]; };
  let migliore = 0; let minimo = Infinity;
  for (let i = 0; i < 8; i++) { applica(MASCHERE[i]!); formato(i); const p = penalita(m); if (p < minimo) { minimo = p; migliore = i; } applica(MASCHERE[i]!); }
  applica(MASCHERE[migliore]!);
  formato(migliore);
  return m;
}

/** Quanto un disegno confonde i lettori: serve solo a scegliere la maschera migliore. */
function penalita(m: boolean[][]): number {
  const lato = m.length;
  let p = 0; let scuri = 0;
  const linea = (l: (i: number) => boolean): void => {
    let colore = false; let n = 0;
    const s = Array.from({ length: lato }, (_, i) => (l(i) ? '1' : '0')).join('');
    for (let i = 0; i < lato; i++) { if (l(i) === colore) { n++; if (n === 5) p += 3; else if (n > 5) p++; } else { colore = l(i); n = 1; } }
    for (let i = s.indexOf('1011101'); i >= 0; i = s.indexOf('1011101', i + 1)) if (`0000${s}0000`.slice(i, i + 4) === '0000' || `${s}0000`.slice(i + 7, i + 11) === '0000') p += 40;
  };
  for (let i = 0; i < lato; i++) { linea((x) => m[i]![x]!); linea((y) => m[y]![i]!); }
  for (let y = 0; y < lato; y++) for (let x = 0; x < lato; x++) {
    if (m[y]![x]) scuri++;
    if (x < lato - 1 && y < lato - 1 && m[y]![x] === m[y]![x + 1] && m[y]![x] === m[y + 1]![x] && m[y]![x] === m[y + 1]![x + 1]) p += 3;
  }
  return p + Math.floor(Math.abs((scuri * 20) / (lato * lato) - 10)) * 10;
}
