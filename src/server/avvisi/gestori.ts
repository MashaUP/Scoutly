// Quando una fonte si ferma, chi gestisce Scoutly lo deve sapere senza aprire l'app.

import { annota, type Contesto } from '../contesto.ts';
import { spedisci } from './email.ts';
import { h } from './modelli.ts';
import { manda } from './telegram.ts';

export async function avvisaGestori(ctx: Contesto, testo: string): Promise<void> {
  const canali = await ctx.db.q<{ utente_id: string; tipo: string; indirizzo: string }>(`select distinct on (c.utente_id) c.utente_id, c.tipo, c.indirizzo from canali c join utenti u on u.id = c.utente_id
    where u.ruolo = 'gestore' and c.stato = 'attivo' and c.tipo in ('telegram', 'email') order by c.utente_id, (c.tipo = 'telegram') desc, c.creato_il`);
  for (const c of canali) {
    try {
      if (c.tipo === 'telegram') await manda(ctx, c.indirizzo, h(testo));
      else await spedisci(ctx, { a: c.indirizzo, oggetto: 'Scoutly: una fonte si è fermata', testo, html: `<p>${h(testo)}</p>` });
    } catch (e) { await annota(ctx, 'gestori', e); }
  }
}
