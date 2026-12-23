// Le preferenze dell'interfaccia, sincronizzate con il conto: elenco compatto, riquadri della dashboard e il loro ordine.

export const RIQUADRI = ['numeri', 'preferite', 'giornata', 'alert', 'andamento', 'watchlist', 'marketplace'] as const;
export type Riquadro = (typeof RIQUADRI)[number];
export const NOME_RIQUADRO: Record<Riquadro, string> = {
  numeri: 'I numeri', preferite: 'Ricerche preferite', andamento: 'Annunci trovati', giornata: 'La giornata di Scoutly', alert: 'Ultimi alert', watchlist: 'Dalla watchlist', marketplace: 'Marketplace',
};
export type Aspetto = {
  compatto: boolean;
  /** I riquadri, nell'ordine scelto. */
  ordine: Riquadro[];
  nascosti: Riquadro[];
  annunci: 'griglia' | 'elenco';
};
export const ASPETTO_DI_SERIE: Aspetto = { compatto: false, ordine: [...RIQUADRI], nascosti: [], annunci: 'griglia' };

const eRiquadro = (v: unknown): v is Riquadro => (RIQUADRI as readonly unknown[]).includes(v);
/** Quello che c'è scritto nel conto, ripulito: un riquadro nuovo compare in fondo anche a chi aveva già scelto un ordine. */
export function aspettoValido(v: unknown): Aspetto {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const ordine = [...new Set((Array.isArray(x.ordine) ? x.ordine : []).filter(eRiquadro))];
  return {
    compatto: x.compatto === true, ordine: [...ordine, ...RIQUADRI.filter((r) => !ordine.includes(r))],
    nascosti: [...new Set((Array.isArray(x.nascosti) ? x.nascosti : []).filter(eRiquadro))], annunci: x.annunci === 'elenco' ? 'elenco' : 'griglia',
  };
}
