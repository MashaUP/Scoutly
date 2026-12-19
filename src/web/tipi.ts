import type { Accesso, Corrispondenza, Disponibilita, Esito, Fonte, Motivo, Priorita, Spec, StatoMercato, TipoCanale } from '../condiviso/tipi.ts';

export type Io = {
  nome: string; email: string | null; gestore: boolean; modo: 'casa' | 'server'; versione: string; fuso: string; orari: number[]; intervallo: number; silenzioDa: number | null; silenzioA: number | null; nuovi: number; urgenti: number;
  servizi: { telegram: boolean; email: boolean; ebay: boolean }; push: string;
  notifiche: { fermeFino: string | null; riepilogoOra: number | null; avvisaRibassi: boolean };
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
};
export type Pagina = { voci: Trovato[]; altri: string | null };
export type Ricerca = {
  id: string; titolo: string; spec: Spec; stato: 'attiva' | 'pausa'; problema: string | null; orari: number[] | null; intervallo: number | null; ore: number[]; ogni: number; giri: number | null; canali: string[]; scadeIl: string | null; creataIl: string;
  nuovi: number; trovati: number; controllare: number; ultimo: string | null; prossimo: string | null; pronta: boolean; forsePersi: boolean; filtri: string[]; foto: string | null;
  gruppo: { id: string; nome: string } | null; notifiche: boolean; perFonte: Partial<Record<Fonte, string>>; attese: number;
};
export type Gruppo = { id: string; nome: string; ricerche: number };
export type Marketplace = {
  id: Fonte; nome: string; accesso: Accesso; stato: string; statoMercato: StatoMercato; motivo: string | null; finoA: string | null; accesa: boolean; ultima: string | null; nota: string;
  oggi: number | null; tetto: number | null; dettagliFermi: string | null;
  /** Solo Subito: gli avvisi email inoltrati. */
  email: { ultima: string | null } | null;
  /** Solo Telegram: i gruppi scelti e quanti non si leggono più. */
  gruppi: { scelti: number; guasti: number } | null;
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
    ignorati: number; acquistati: number; erroriOggi: number; mercatiAttivi: number;
  };
  andamento: Giorno[]; giornata: Fascia[]; prossimo: string | null; inCorso: boolean; marketplace: Marketplace[]; ultimi: Trovato[];
  canali: { telegram: boolean; email: number; browser: boolean; guasti: { tipo: string; etichetta: string; motivo: string | null }[] }; avvisiFalliti: number; giri: number | null; lavoroVivo: boolean;
  pausaAvvisi: string | null;
};
