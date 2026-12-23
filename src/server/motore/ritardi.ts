// Un avviso che parte tardi (silenzio notturno, riepiloghi, un canale che non rispondeva) può parlare di un annuncio già venduto.
// Prima di mandarlo il lettore riapre la pagina: chi consegna aspetta qualche minuto, poi manda comunque dicendo quando l'ha visto l'ultima volta.

/** Un avviso più vecchio di così è «in ritardo». */
export const RITARDO_MS = 30 * 60_000;
/** Quanto si aspetta la verifica. */
export const ATTESA_VERIFICA_MS = 6 * 60_000;
/** Con più annunci in fila non si verifica uno per uno: sarebbero troppe pagine, e il riepilogo dice l'ora. */
export const MASSIMO_VERIFICHE = 4;
/** L'ultima volta che qualcuno ha guardato davvero questo annuncio, anche se la pagina non ha risposto. */
export const CONTROLLATO = (a: string): string => `greatest(${a}.ricontrollato_il, coalesce(${a}.disponibilita_il, 'epoch'), coalesce(${a}.irraggiungibile_il, 'epoch'))`;
