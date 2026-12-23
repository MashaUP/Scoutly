/** Chilometri in linea d'aria tra due punti [latitudine, longitudine]. */
export function chilometri(a: readonly [number, number], b: readonly [number, number]): number {
  const rad = (g: number): number => (g * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
