// Le funzioni che chi gestisce può accendere o spegnere dal pannello, senza pubblicare una versione nuova.
// Ognuna si controlla sul server (rifiuta la richiesta) e nella pagina (non la mostra). Il valore di serie è quello prudente.

export type Bandiera = {
  nome: string;
  titolo: string;
  spiega: string;
  serie: boolean;
  /** Non si può accendere: il motivo si legge nel pannello. */
  bloccata?: string;
};

export const BANDIERE = [
  { nome: 'REGISTRATION_ENABLED', titolo: 'Nuove iscrizioni', spiega: 'Spenta: chi ha già un conto entra, gli altri no.', serie: true },
  { nome: 'WALLAPOP_ENABLED', titolo: 'Wallapop', spiega: 'Il link pronto della ricerca su Wallapop e il promemoria nel riepilogo.', serie: true },
  { nome: 'IMAGE_SEARCH_ENABLED', titolo: 'Ricerca da una foto', spiega: 'Usa l\'interfaccia ufficiale di eBay: servono le chiavi. La foto si manda solo a eBay e non si conserva.', serie: true },
  { nome: 'SHARING_ENABLED', titolo: 'Condivisioni', spiega: 'Link per dare una ricerca o un annuncio a un altro utente, e ricerche in comune.', serie: true },
  { nome: 'WHATSAPP_ENABLED', titolo: 'Avvisi su WhatsApp', spiega: 'Con la Cloud API ufficiale di Meta, che si paga a messaggio. Servono le chiavi e i modelli approvati.', serie: false },
  { nome: 'AI_ASSISTANT_ENABLED', titolo: 'Assistente esterno', spiega: 'Capisce frasi libere con un servizio scelto da chi gestisce (AI_INDIRIZZO). Spenta: la frase si legge con le regole di Scoutly.', serie: false },
  { nome: 'PLANS_ENABLED', titolo: 'Piani', spiega: 'Mostra a ognuno il suo piano e i limiti. Nessun pagamento.', serie: false },
  { nome: 'READ_ONLY_MODE', titolo: 'Sola lettura', spiega: 'Si entra e si guarda, ma non si modifica niente. Chi gestisce può ancora modificare.', serie: false },
  { nome: 'MAINTENANCE_MODE', titolo: 'Manutenzione', spiega: 'Al posto di Scoutly si vede la pagina di manutenzione, e il lavoro in sottofondo si ferma. Nessun dato si perde.', serie: false },
  { nome: 'COMMUNITY_ENABLED', titolo: 'Bacheca pubblica', spiega: 'Occasioni pubblicate da tutti.', serie: false, bloccata: 'Non è realizzata: pubblicherebbe titoli e foto di altri siti senza averne il diritto.' },
] as const satisfies readonly Bandiera[];

export type NomeBandiera = (typeof BANDIERE)[number]['nome'];
export type StatoBandiere = Record<NomeBandiera, boolean>;
export const eBandiera = (v: unknown): v is NomeBandiera => BANDIERE.some((b) => b.nome === v);
export const DI_SERIE = Object.fromEntries(BANDIERE.map((b) => [b.nome, b.serie])) as StatoBandiere;
