// Il registro di quello che si fa dal pannello: chi, cosa, su cosa. Si scrive nella stessa transazione dell'azione; nessuna rotta lo modifica.

import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import { richiestaAttuale, scrivi } from '../registro.ts';

export type Autore = { id: string; ruolo: string };

export async function annotaGestione(ctx: Contesto, t: Db, chi: Autore | null, azione: string, oggetto: string | null, dettagli: Record<string, unknown> = {}): Promise<void> {
  await t.q('insert into registro_gestione (quando, chi, ruolo, azione, oggetto, dettagli, richiesta) values ($1, $2, $3, $4, $5, $6, $7)',
    [ctx.ora(), chi?.id ?? null, chi?.ruolo ?? 'sistema', azione, oggetto, JSON.stringify(dettagli), richiestaAttuale()]);
  scrivi('info', 'gestione', azione, { oggetto: oggetto ?? '' });
}
