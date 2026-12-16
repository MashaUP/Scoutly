import type { Corrispondenza, Esito, Fonte, Motivo, Spec, TipoCanale } from '../condiviso/tipi.ts';

export type Io = {
  nome: string; email: string | null; gestore: boolean; modo: 'casa' | 'server'; versione: string; fuso: string; orari: number[]; intervallo: number; silenzioDa: number | null; silenzioA: number | null; nuovi: number;
  servizi: { telegram: boolean; email: boolean }; push: string;
};
export type Trovato = {
  id: string; ricercaId: string; ricerche: { id: string; titolo: string }[]; fonte: Fonte; titolo: string; url: string; prezzo: number | null; prezzoTotale: number | null; prezzoPrima: number | null; valuta: string;
  marca: string | null; taglia: string | null; condizione: string | null; foto: string | null; esito: Esito; corrispondenza: Corrispondenza; punti: number; motivi: Motivo[]; etichette: string[];
  iniziale: boolean; ribasso: boolean; trovatoIl: string; visto: boolean; salvato: boolean; nonCentra: boolean; parolaEsclusa: string | null;
};
export type Pagina = { voci: Trovato[]; altri: string | null };
export type Ricerca = {
  id: string; titolo: string; spec: Spec; stato: 'attiva' | 'pausa'; problema: string | null; orari: number[] | null; intervallo: number | null; ore: number[]; ogni: number; giri: number | null; canali: string[]; scadeIl: string | null; creataIl: string;
  nuovi: number; trovati: number; controllare: number; ultimo: string | null; prossimo: string | null; pronta: boolean; forsePersi: boolean; filtri: string[]; foto: string | null;
};
export type Marketplace = { id: Fonte; nome: string; stato: string; motivo: string | null; finoA: string | null; accesa: boolean; ultima: string | null; nota: string };
export type Canale = { id: string; tipo: TipoCanale; etichetta: string; indirizzo: string; stato: string; motivo: string | null; diSerie: boolean; confermaIl: string | null; ultimo: string | null };
export type Giorno = { giorno: string; trovati: number; dubbi: number };
export type Fascia = { ora: number; quando: string; letture: number; nuovi: number; passata: boolean };
export type Dashboard = {
  numeri: { ricercheAttive: number; ricercheInPausa: number; alertNuovi: number; alertSettimana: number; trovati: number; trovatiSettimana: number; preferiti: number; preferitiSettimana: number };
  andamento: Giorno[]; giornata: Fascia[]; prossimo: string | null; inCorso: boolean; marketplace: Marketplace[]; ultimi: Trovato[];
  canali: { telegram: boolean; email: number; browser: boolean; guasti: { tipo: string; etichetta: string; motivo: string | null }[] }; avvisiFalliti: number; giri: number | null; lavoroVivo: boolean;
};
