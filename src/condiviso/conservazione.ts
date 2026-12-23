// Quanto si tengono i dati. Chi gestisce può accorciare o allungare entro questi limiti; preferiti, seguiti e acquistati non scadono mai.

export type Regola = { nome: string; titolo: string; spiega: string; giorni: number; minimo: number; massimo: number };
export const CONSERVAZIONE = [
  { nome: 'annunci', titolo: 'Annunci non salvati', spiega: 'Titolo, prezzo e foto di un annuncio che il marketplace non mostra più.', giorni: 30, minimo: 7, massimo: 180 },
  { nome: 'scartati', titolo: 'Annunci scartati dalle regole', spiega: 'Servono solo a capire perché non sono arrivati.', giorni: 7, minimo: 2, massimo: 30 },
  { nome: 'storico', titolo: 'Storico di prezzi e modifiche', spiega: 'Per gli annunci non salvati.', giorni: 180, minimo: 30, massimo: 730 },
  { nome: 'cestino', titolo: 'Ricerche nel cestino', spiega: 'Poi spariscono; gli annunci salvati restano nella watchlist.', giorni: 30, minimo: 7, massimo: 90 },
  { nome: 'notifiche', titolo: 'Centro notifiche', spiega: 'Le notifiche dentro Scoutly.', giorni: 90, minimo: 14, massimo: 365 },
  { nome: 'avvisi', titolo: 'Avvisi mandati', spiega: 'Cosa è partito, quando e su quale canale.', giorni: 90, minimo: 14, massimo: 365 },
  { nome: 'segnalazioni', titolo: 'Segnalazioni chiuse', spiega: 'Con i messaggi e l\'eventuale immagine.', giorni: 365, minimo: 30, massimo: 730 },
  { nome: 'errori', titolo: 'Errori tecnici', spiega: 'Il registro che si vede nel pannello.', giorni: 30, minimo: 7, massimo: 90 },
  { nome: 'registro', titolo: 'Registro del pannello', spiega: 'Chi ha fatto cosa tra chi gestisce.', giorni: 730, minimo: 180, massimo: 1825 },
] as const satisfies readonly Regola[];

export type NomeRegola = (typeof CONSERVAZIONE)[number]['nome'];
export type Conservazione = Record<NomeRegola, number>;
export const CONSERVAZIONE_DI_SERIE = Object.fromEntries(CONSERVAZIONE.map((r) => [r.nome, r.giorni])) as Conservazione;

/** Valori scritti da chi gestisce: quelli fuori dai limiti tornano al valore di serie. */
export function conservazioneValida(v: unknown): Conservazione {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(CONSERVAZIONE.map((r) => { const n = Number(x[r.nome]); return [r.nome, Number.isInteger(n) && n >= r.minimo && n <= r.massimo ? n : r.giorni]; })) as Conservazione;
}
