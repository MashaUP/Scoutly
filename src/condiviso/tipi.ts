// Forme dei dati condivise tra server e interfaccia.

export type Fonte = 'vinted' | 'subito';
export const FONTI: readonly Fonte[] = ['vinted', 'subito'];
export const NOME_FONTE: Record<Fonte, string> = { vinted: 'Vinted', subito: 'Subito' };

/** Le cinque condizioni di Vinted, con il numero che il sito usa negli indirizzi (misurati il 15/12/2026). */
export const CONDIZIONI = [
  { id: 6, nome: 'Nuovo con cartellino' },
  { id: 1, nome: 'Nuovo senza cartellino' },
  { id: 2, nome: 'Ottime' },
  { id: 3, nome: 'Buone' },
  { id: 4, nome: 'Discrete' },
] as const;

/** Da quanto serve essere sicuri prima di avvisare. */
export type Modo = 'stretto' | 'equilibrato' | 'ampio';
export const SOGLIA: Record<Modo, number> = { stretto: 90, equilibrato: 70, ampio: 50 };

/** Cosa cerca una persona. È il contenuto di `ricerche.spec`. */
export type Spec = {
  schema: 1;
  /** Nome dell'oggetto. Può mancare solo se c'è un link con i filtri o una categoria. */
  nome: string;
  altriNomi: string[];
  /** Edizione, capacità, colore…: se c'è dà più punti, se è diversa ne toglie. */
  variante: string;
  obbligatorie: string[];
  escluse: string[];
  /** Centesimi. */
  prezzoDa: number | null;
  prezzoA: number | null;
  /** Numeri delle condizioni accettate; vuoto = tutte. */
  condizioni: number[];
  /** Categoria di Vinted. */
  categoria: { id: number; titolo: string } | null;
  senzaAccessori: boolean;
  senzaEspansioni: boolean;
  modo: Modo;
  fonti: Fonte[];
  /** Indirizzo di una ricerca Vinted, già ripulito. */
  link: string | null;
};

export const SPEC_VUOTA: Spec = {
  schema: 1, nome: '', altriNomi: [], variante: '', obbligatorie: [], escluse: [],
  prezzoDa: null, prezzoA: null, condizioni: [], categoria: null,
  senzaAccessori: true, senzaEspansioni: false, modo: 'equilibrato', fonti: ['vinted'], link: null,
};

/** Un annuncio come lo legge un connettore: niente dati di chi vende. */
export type AnnuncioLetto = {
  id: string;
  url: string;
  titolo: string;
  marca: string | null;
  taglia: string | null;
  condizione: string | null;
  prezzo: number | null;
  prezzoTotale: number | null;
  valuta: string;
  foto: string | null;
  promosso: boolean;
};

export type Motivo = { tipo: 'ok' | 'dubbio' | 'no'; testo: string };

/** precisa, parziale, esclusa: riguardano l'oggetto cercato. estranea: il nome non c'è proprio. */
export type Corrispondenza = 'precisa' | 'parziale' | 'esclusa' | 'estranea';
export type Esito = 'avviso' | 'controllare' | 'scartato';

export type Giudizio = {
  corrispondenza: Corrispondenza;
  esito: Esito;
  punti: number;
  motivi: Motivo[];
  etichette: string[];
};

export type TipoCanale = 'email' | 'telegram' | 'gruppo' | 'browser';
export type StatoCanale = 'da_confermare' | 'attivo' | 'rifiutato' | 'guasto';
export type StatoFonte = 'attiva' | 'pausa' | 'ferma' | 'manuale' | 'spenta';

/** Primo livello delle categorie di Vinted (misurato il 15/12/2026): basta finché la prima lettura non porta l'elenco completo. */
export const CATEGORIE_BASE = [
  { id: 1904, titolo: 'Donna' }, { id: 5, titolo: 'Uomo' }, { id: 2993, titolo: 'Articoli griffati' }, { id: 1193, titolo: 'Bambini' }, { id: 1918, titolo: 'Casa' },
  { id: 2994, titolo: 'Elettronica' }, { id: 2309, titolo: 'Libri e media' }, { id: 4824, titolo: 'Hobby e collezionismo' }, { id: 4332, titolo: 'Sport' },
] as const;
