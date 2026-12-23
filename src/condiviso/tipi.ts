// Forme dei dati condivise tra server e interfaccia.

export type Fonte = 'vinted' | 'ebay' | 'subito' | 'telegram' | 'wallapop';
export const FONTI: readonly Fonte[] = ['vinted', 'ebay', 'subito', 'telegram', 'wallapop'];
export const NOME_FONTE: Record<Fonte, string> = { vinted: 'Vinted', ebay: 'eBay', subito: 'Subito', telegram: 'Telegram', wallapop: 'Wallapop' };
/** I nomi di dominio di ogni marketplace: «vinted.it.altro.com» non passa. */
export const SITO_FONTE: Record<Fonte, RegExp> = {
  vinted: /^(?:[a-z0-9-]+\.)*vinted\.(?:[a-z]{2,3}|co\.uk)$/,
  ebay: /^(?:[a-z0-9-]+\.)*ebay\.(?:it|com|de|fr|es|at|be|ch|ie|nl|pl|ca|co\.uk|com\.au)$/,
  subito: /^(?:[a-z0-9-]+\.)*subito\.it$/,
  // I gruppi Telegram (0.6.0): il link al messaggio, o alla chat per i gruppi piccoli che non hanno link ai messaggi.
  telegram: /^(?:t\.me|telegram\.me|web\.telegram\.org)$/,
  wallapop: /^(?:[a-z0-9-]+\.)*wallapop\.com$/,
};
/**
 * Come Scoutly arriva agli annunci di ogni marketplace.
 * pagina: legge la pagina pubblica dei risultati. api: interfaccia ufficiale. posta: email che la persona inoltra. link: non legge niente, prepara la ricerca.
 * account: legge con l'account della persona (i gruppi Telegram, dalla 0.6.0).
 */
export type Accesso = 'pagina' | 'api' | 'posta' | 'link' | 'account';
// eBay legge le pagine del sito; con le chiavi facoltative passa all'interfaccia ufficiale ('api', lo dice /api/marketplace).
// Subito legge le pagine del sito dalla 0.5.0; gli avvisi email inoltrati restano come aggiunta facoltativa.
export const ACCESSO: Record<Fonte, Accesso> = { vinted: 'pagina', ebay: 'pagina', subito: 'pagina', telegram: 'account', wallapop: 'link' };
/** Dove la descrizione si può leggere. Su Telegram è il testo intero del messaggio. */
export const CON_DESCRIZIONE: readonly Fonte[] = ['vinted', 'ebay', 'subito', 'telegram'];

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

/** Dove cercare le parole. */
export type Ambito = 'titolo' | 'descrizione' | 'entrambi';
export const NOME_AMBITO: Record<Ambito, string> = { titolo: 'Solo nel titolo', descrizione: 'Solo nella descrizione', entrambi: 'Nel titolo e nella descrizione' };

/**
 * Le regole di un marketplace che valgono più di quelle della ricerca. Un campo che manca vuol dire «come la ricerca».
 * Per i prezzi `null` vuol dire «nessun limite» anche se la ricerca ne ha uno.
 */
export type Mercato = {
  prezzoDa?: number | null;
  prezzoA?: number | null;
  ambito?: Ambito;
  /** Minuti tra un controllo e l'altro, solo per questo marketplace. */
  intervallo?: number | null;
  /** Se falso gli annunci si registrano ma non partono avvisi. */
  notifiche?: boolean;
  /** eBay: aste, «Compralo subito» o tutti. */
  vendita?: 'tutte' | 'asta' | 'subito';
  /** eBay: paese in cui si trova l'oggetto (ISO 3166, due lettere); null = ovunque. */
  paese?: string | null;
  /** eBay: solo con spedizione gratuita. */
  spedizioneGratis?: boolean;
  /** eBay e Wallapop: nuovo, usato o tutti. */
  stato?: 'tutti' | 'nuovo' | 'usato';
};

/**
 * Quando un annuncio di una ricerca è urgente, e come insistere (dalla 0.6.0).
 * Un avviso urgente passa le ore di silenzio e la pausa, va prima degli altri e si ripete finché non lo vedi.
 */
export type Urgenza = {
  attiva: boolean;
  /** Ogni annuncio della ricerca; se no, solo quando valgono le condizioni qui sotto. */
  sempre: boolean;
  /** Una di queste espressioni nel titolo o nella descrizione (non negata). Vuoto: condizione non usata. */
  parole: string[];
  /** Centesimi: urgente a questo prezzo o meno. */
  prezzoSotto: number | null;
  /** Il «prezzo basso» che Scoutly calcola sulla ricerca. Mai per eBay: la sua licenza non lo permette. */
  prezzoBasso: boolean;
  /** Con più condizioni: tutte insieme, oppure ne basta una. */
  tutte: boolean;
  /** Invii in tutto su Telegram e browser, il primo compreso. */
  volte: number;
  /** Minuti tra un invio e l'altro. */
  ogniMin: number;
};

export type Distanza = { luogo: string; lat: number; lon: number; km: number; senza: boolean };
/** Tipi di annuncio che si possono lasciare fuori con un tocco. */
export type TipoAnnuncio = 'lotti' | 'copie' | 'rotti' | 'modelli';
export const TIPI_ANNUNCIO: readonly TipoAnnuncio[] = ['lotti', 'copie', 'rotti', 'modelli'];
export const NOME_TIPO: Record<TipoAnnuncio, string> = { lotti: 'Lotti e blocchi', copie: 'Copie e stampe 3D', rotti: 'Rotti o da riparare', modelli: 'Altri modelli (Pro, Max, Mini…)' };

/** Cosa cerca una persona. È il contenuto di `ricerche.spec`. Lo schema 1 (fino alla 0.2.0) si legge con `aggiornaSpec`. */
export type Spec = {
  schema: 2;
  /** Nome dell'oggetto. Può mancare solo se c'è un link con i filtri o una categoria. */
  nome: string;
  altriNomi: string[];
  /** Edizione, capacità, colore…: se c'è dà più punti, se è diversa ne toglie. */
  variante: string;
  /** AND: devono esserci tutte. */
  obbligatorie: string[];
  /** OR: basta una. */
  alternative: string[];
  /** AND di OR: di ogni riga deve esserci almeno una voce. «… AND (OLED OR versione bianca)» → [['OLED', 'versione bianca']]. Dalla 0.7.0. */
  clausole: string[][];
  /** NOT: nessuna. */
  escluse: string[];
  /** Marche che non interessano: si guarda il campo marca, se il marketplace lo dà, e il titolo. */
  marcheEscluse: string[];
  /** Tipi di annuncio da lasciare fuori, riconosciuti dalle parole del titolo. */
  tipiEsclusi: TipoAnnuncio[];
  /** Il nome solo come frase esatta, parola per parola. */
  esatta: boolean;
  /** Accetta piccoli errori di battitura nel nome. */
  tolleranza: boolean;
  /** Singolare e plurale, e le traduzioni note delle parole obbligatorie, alternative ed escluse. */
  varianti: boolean;
  /** Anche gli altri nomi dello stesso oggetto: «PS5» per «PlayStation 5». Spento nelle ricerche di prima della 0.7.0. */
  sinonimi: boolean;
  ambito: Ambito;
  /** Centesimi. */
  prezzoDa: number | null;
  prezzoA: number | null;
  /** Quanto si può sforare il massimo, in percentuale: gli annunci poco sopra arrivano lo stesso, e lo dicono. */
  prezzoFlessibile: number;
  /** Solo entro tanti chilometri da un luogo. `senza`: tieni anche gli annunci che non dicono dove sono. */
  distanza: Distanza | null;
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
  /** Regole per marketplace, anche di quelli spenti: se li riaccendi ritrovi le scelte. */
  mercati: Partial<Record<Fonte, Mercato>>;
  urgenza: Urgenza;
};

export const SPEC_VUOTA: Spec = {
  schema: 2, nome: '', altriNomi: [], variante: '', obbligatorie: [], alternative: [], clausole: [], escluse: [], marcheEscluse: [], tipiEsclusi: [], esatta: false, tolleranza: true, varianti: true, sinonimi: true, ambito: 'titolo',
  prezzoDa: null, prezzoA: null, prezzoFlessibile: 0, distanza: null, condizioni: [], categoria: null,
  senzaAccessori: true, senzaEspansioni: false, modo: 'equilibrato', fonti: ['vinted'], link: null, mercati: {},
  urgenza: { attiva: false, sempre: true, parole: [], prezzoSotto: null, prezzoBasso: false, tutte: true, volte: 3, ogniMin: 5 },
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
  /** `undefined` o `null`: non letta. Il testo serve solo per il confronto e non si conserva. */
  descrizione?: string | null;
  pubblicatoIl?: string | null;
  luogo?: string | null;
  /** Latitudine e longitudine del luogo, aggiunte dal server quando una ricerca ha una distanza. */
  coord?: [number, number] | null;
  /** eBay: asta o prezzo fisso. */
  vendita?: 'asta' | 'subito' | null;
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
  /** Il titolo non basta e la descrizione non è stata letta: leggendola si potrebbe decidere. */
  serveDescrizione?: boolean;
};

/** Quanto conta un annuncio. Alta: corrisponde in pieno. Media: in parte. Bassa: da controllare. */
export type Priorita = 'alta' | 'media' | 'bassa';
export const NOME_PRIORITA: Record<Priorita, string> = { alta: 'Corrisponde in pieno', media: 'Corrisponde in parte', bassa: 'Da controllare' };
/** Dai punti, con le stesse soglie dei modi: stretto avvisa per l'alta, equilibrato anche per la media, ampio anche per la bassa. */
export function priorita(g: { esito: Esito; punti: number }): Priorita | null {
  if (g.esito === 'scartato') return null;
  if (g.punti >= SOGLIA.stretto) return 'alta';
  return g.punti >= SOGLIA.equilibrato ? 'media' : 'bassa';
}

export type TipoCanale = 'email' | 'telegram' | 'gruppo' | 'browser' | 'whatsapp';
export type StatoCanale = 'da_confermare' | 'attivo' | 'rifiutato' | 'guasto';
export type StatoFonte = 'attiva' | 'pausa' | 'ferma' | 'manuale' | 'spenta';

/** Lo stato di un marketplace come lo vede chi usa Scoutly. */
export type StatoMercato = 'attivo' | 'in_pausa' | 'in_esecuzione' | 'non_disponibile' | 'errore' | 'autenticazione' | 'non_configurato' | 'solo_link' | 'spento';
export const NOME_STATO_MERCATO: Record<StatoMercato, string> = {
  attivo: 'Attivo', in_pausa: 'In pausa', in_esecuzione: 'Sta controllando', non_disponibile: 'Temporaneamente non disponibile',
  errore: 'Errore di connessione', autenticazione: 'Accesso da rifare', non_configurato: 'Non configurato', solo_link: 'Solo link', spento: 'Spento da chi gestisce',
};
/** Il collegamento, a parte lo stato: serve un account? È collegato? */
export type Connessione = 'non_serve' | 'collegato' | 'da_collegare' | 'da_rifare' | 'da_configurare';
export const NOME_CONNESSIONE: Record<Connessione, string> = { non_serve: 'Non serve un account', collegato: 'Collegato', da_collegare: 'Da collegare', da_rifare: 'Accesso scaduto', da_configurare: 'Da configurare' };

/** Stato di un annuncio per chi l'ha trovato. */
export type StatoAnnuncio = 'nuovo' | 'visto' | 'preferito' | 'ignorato' | 'acquistato';
/** Disponibilità verificata sul marketplace. «non_vista» non è una verifica: dice solo da quando non compare più. */
export type Disponibilita = 'disponibile' | 'riservato' | 'chiuso' | 'rimosso';
export const NOME_DISPONIBILITA: Record<Disponibilita, string> = { disponibile: 'Ancora disponibile', riservato: 'Riservato', chiuso: 'Venduto o chiuso', rimosso: 'Rimosso' };

/** Etichette che chi usa Scoutly mette agli annunci: queste sono proposte, se ne possono scrivere altre. */
export const TAG_PROPOSTI = ['Interessante', 'Da valutare', 'Da acquistare', 'Da confrontare'] as const;

/** Primo livello delle categorie di Vinted (misurato il 15/12/2026): basta finché la prima lettura non porta l'elenco completo. */
export const CATEGORIE_BASE = [
  { id: 1904, titolo: 'Donna' }, { id: 5, titolo: 'Uomo' }, { id: 2993, titolo: 'Articoli griffati' }, { id: 1193, titolo: 'Bambini' }, { id: 1918, titolo: 'Casa' },
  { id: 2994, titolo: 'Elettronica' }, { id: 2309, titolo: 'Libri e media' }, { id: 4824, titolo: 'Hobby e collezionismo' }, { id: 4332, titolo: 'Sport' },
] as const;
