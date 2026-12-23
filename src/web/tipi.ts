import type { Aspetto } from '../condiviso/aspetto.ts';
import type { PassoAvvio, StatoAvvio } from '../condiviso/avvio.ts';
import type { Lingua } from '../condiviso/lingua.ts';
import type { Limiti } from '../condiviso/piani.ts';
import type { Accesso, Connessione, Corrispondenza, Disponibilita, Esito, Fonte, Motivo, Priorita, Spec, StatoMercato, TipoCanale } from '../condiviso/tipi.ts';

export type Tema = 'sistema' | 'chiaro' | 'scuro';
export type Banner = { cosa: string; tono: 'info' | 'attenzione' | 'problema'; titolo: string; testo: string; url: string | null; inizio?: string; fine?: string; modo?: string };
export type Io = {
  nome: string; email: string | null; ruolo: 'utente' | 'moderatore' | 'gestore'; gestore: boolean; modo: 'casa' | 'server'; versione: string; fuso: string; lingua: Lingua | null; tema: Tema; aspetto: Aspetto;
  /** Il conto è sospeso o nel cestino: si vede solo questo. */
  fermo: { tipo: 'sospeso' | 'cestinato'; dal: string; motivo?: string | null; sparisceIl?: string } | null;
  servizio: { stato: 'aperto' | 'sola_lettura' | 'chiuso'; messaggio: string; finoA: string | null };
  creatoIl: string; orari: number[]; intervallo: number; silenzioDa: number | null; silenzioA: number | null; nuovi: number; urgenti: number;
  servizi: { telegram: boolean; email: boolean; ebay: boolean; whatsapp: boolean; assistente: boolean }; push: string;
  notifiche: { fermeFino: string | null; riepilogoOra: number | null; avvisaRibassi: boolean; giro: number; ora: number; cadenza: 'subito' | 'ora' | 'tre_ore' | 'giorno'; soloOccasioni: boolean; daLeggere: number };
  avvio: StatoAvvio & { passi: PassoAvvio[]; tutti: number };
  banner: Banner[]; bandiere: { wallapop: boolean; immagini: boolean; condivisioni: boolean; whatsapp: boolean };
  piano: { id: string; nome: string; fino: string | null; limiti: Limiti; ricerche: number } | null; dueFattori: { attiva: boolean; serve: '2fa' | '2fa-attiva' | null };
};
export type Trovato = {
  id: string; ricercaId: string; ricerche: { id: string; titolo: string }[]; fonte: Fonte; titolo: string; url: string; prezzo: number | null; prezzoTotale: number | null; prezzoPrima: number | null; valuta: string;
  marca: string | null; taglia: string | null; condizione: string | null; foto: string | null; esito: Esito; corrispondenza: Corrispondenza; punti: number; motivi: Motivo[]; etichette: string[];
  iniziale: boolean; ribasso: boolean; trovatoIl: string; visto: boolean; salvato: boolean; nonCentra: boolean; parolaEsclusa: string | null;
  ignorato: boolean; acquistato: boolean; tag: string[]; stato: 'nuovo' | 'visto' | 'preferito' | 'ignorato' | 'acquistato'; priorita: Priorita | null;
  disponibilita: Disponibilita | null; disponibilitaIl: string | null; pubblicatoIl: string | null; luogo: string | null; vendita: 'asta' | 'subito' | null; aggiornatoIl: string;
  occasione: { mediana: number; n: number } | null;
  /** Urgente per la sua ricerca (0.6.0). */
  urgente: boolean;
  /** La mediana della ricerca, per dire quanto conviene; note, stato personale, archivio, prezzo di quando è stato salvato (0.7.0). */
  riferimento: { mediana: number; n: number } | null; nota: string | null; passo: 'da_valutare' | 'contattato' | null; archiviato: boolean; prezzoSalvato: number | null; salvatoIl: string | null; seguito: boolean; irraggiungibileIl: string | null;
};
export type Pagina = { voci: Trovato[]; altri: string | null };
export type Ricerca = {
  id: string; titolo: string; spec: Spec; stato: 'attiva' | 'pausa'; problema: string | null; orari: number[] | null; intervallo: number | null; ore: number[]; ogni: number; giri: number | null; canali: string[]; scadeIl: string | null; creataIl: string;
  nuovi: number; trovati: number; controllare: number; ultimo: string | null; prossimo: string | null; pronta: boolean; forsePersi: boolean; filtri: string[]; foto: string | null;
  gruppo: { id: string; nome: string } | null; notifiche: boolean; perFonte: Partial<Record<Fonte, string>>; attese: number;
  preferita: boolean; priorita: number; avvisaSe: 'tutti' | 'occasioni' | null; archiviata: boolean; modificataIl: string;
  collabora: { ruolo: 'proprietario' | 'editore' | 'lettore'; persone: number } | null;
};
export type Gruppo = { id: string; nome: string; ricerche: number };
export type Marketplace = {
  id: Fonte; nome: string; accesso: Accesso; stato: string; statoMercato: StatoMercato; motivo: string | null; finoA: string | null; accesa: boolean; ultima: string | null; nota: string;
  oggi: number | null; tetto: number | null; dettagliFermi: string | null;
  /** Solo Subito: gli avvisi email inoltrati. */
  email: { ultima: string | null } | null;
  /** Solo Telegram: i gruppi scelti e quanti non si leggono più. */
  gruppi: { scelti: number; guasti: number } | null;
  connessione: Connessione; prossima: string | null; settimana: { riuscite: number; fallite: number; trovati: number }; ultimoErrore: { quando: string; testo: string } | null; stop: { aperture: number; riprovaIl: string | null } | null; intervalloSec: number | null;
};
export type TipoChat = 'gruppo' | 'supergruppo' | 'canale';
/** I gruppi Telegram della persona (0.6.0). */
export type StatoGruppi = {
  app: boolean;
  account: { nome: string | null; stato: 'attivo' | 'da_rifare'; motivo: string | null; lettoIl: string | null; collegatoIl: string } | null;
  attesa: { fase: 'codice' | 'password'; telefono: string; suggerimento: string | null } | null;
  chat: { id: string; titolo: string; tipo: TipoChat; errore: string | null }[];
  ricerche: { con: number; senza: number };
  ogniSec: number;
};
export type ChatScelta = { id: string; titolo: string; tipo: TipoChat; pubblico: boolean; scelta: boolean };
export type Canale = { id: string; tipo: TipoCanale; etichetta: string; indirizzo: string; stato: string; motivo: string | null; diSerie: boolean; confermaIl: string | null; ultimo: string | null };
export type Giorno = { giorno: string; trovati: number; dubbi: number };
export type Fascia = { ora: number; quando: string; letture: number; nuovi: number; passata: boolean };
export type Dashboard = {
  numeri: {
    ricercheAttive: number; ricercheInPausa: number; alertNuovi: number; alertSettimana: number; trovati: number; trovatiSettimana: number; preferiti: number; preferitiSettimana: number;
    ignorati: number; acquistati: number; ribassati: number; erroriOggi: number; mercatiAttivi: number;
  };
  andamento: Giorno[]; giornata: Fascia[]; prossimo: string | null; inCorso: boolean; marketplace: Marketplace[]; ultimi: Trovato[]; watchlist: Trovato[];
  preferite: { id: string; titolo: string; stato: string; nuovi: number }[]; falliti: { n: number; tipo: string; motivo: string | null }[];
  canali: { telegram: boolean; email: number; browser: boolean; guasti: { tipo: string; etichetta: string; motivo: string | null }[] }; avvisiFalliti: number; giri: number | null; lavoroVivo: boolean;
  pausaAvvisi: string | null;
};
export type Notifica = { id: string; tipo: string; testo: string; valori: (string | number)[]; url: string | null; creataIl: string; letta: boolean; archiviata: boolean };
export type Fatto = { quando: string; cosa: 'trovato' | 'prezzo' | 'titolo' | 'descrizione' | 'foto' | 'disponibilita' | 'avviso' | 'irraggiungibile'; prima: string | null; dopo: string | null };
export type Gemello = { id: string; fonte: Fonte; titolo: string; prezzo: number | null; valuta: string; foto: string | null; url: string; somiglianza: number };
