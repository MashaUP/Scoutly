// Tutte le tabelle insieme. Le frasi usate solo dal server (bot, email) stanno a parte: il browser non le scarica.

import type { Riga } from '../lingua.ts';
import { COMPONENTI } from './componenti.ts';
import { COMUNI } from './comuni.ts';
import { GESTIONE } from './gestione.ts';
import { MOTORE } from './motore.ts';
import { PAGINE } from './pagine.ts';
import { SERVER } from './server.ts';

export const DELLA_PAGINA: readonly Riga[] = [...COMUNI, ...MOTORE, ...COMPONENTI, ...PAGINE, ...GESTIONE];
export const DEL_SERVER: readonly Riga[] = SERVER;
export const TUTTE: readonly Riga[] = [...DELLA_PAGINA, ...DEL_SERVER];
