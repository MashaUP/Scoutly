// Come può andare male una lettura, e cosa deve fare il motore.

/**
 * temporaneo: rete, tempo scaduto, 5xx → si riprova più tardi.
 * blocco: 401, 403, 429, CAPTCHA, robots.txt che dice no → la fonte si ferma, nessun nuovo tentativo.
 * contratto: la pagina è cambiata → la fonte si ferma, meglio niente che annunci letti a metà.
 * richiesta: l'indirizzo non va bene → si ferma solo quella ricerca.
 */
export type Classe = 'temporaneo' | 'blocco' | 'contratto' | 'richiesta';

export class ErroreFonte extends Error {
  readonly classe: Classe;
  readonly diagnosi: Record<string, string | number | boolean | null>;
  constructor(classe: Classe, messaggio: string, diagnosi: Record<string, string | number | boolean | null> = {}) {
    super(messaggio);
    this.name = 'ErroreFonte';
    this.classe = classe;
    this.diagnosi = diagnosi;
  }
}
