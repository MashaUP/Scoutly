/** Una richiesta che non si può fare, con la frase per chi usa Scoutly. Sta da sola: la usano tutti i moduli. */
export class ErroreRichiesta extends Error {
  readonly stato: number;
  constructor(messaggio: string, stato = 400) { super(messaggio); this.name = 'ErroreRichiesta'; this.stato = stato; }
}
