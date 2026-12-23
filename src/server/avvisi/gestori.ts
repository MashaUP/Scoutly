// Quello che chi gestisce deve sapere senza aprire l'app: una fonte ferma, un servizio senza chiavi, un processo bloccato.
// Lo stesso problema non si ripete: una volta per chiave ogni sei ore. Va anche nel centro notifiche di chi gestisce.

import { annota, type Contesto } from '../contesto.ts';
import { parla } from '../lingua.ts';
import { notificaPersona } from '../motore/notifiche.ts';
import { spedisci } from './email.ts';
import { emailServizio, h } from './modelli.ts';
import { manda } from './telegram.ts';

const TREGUA_MS = 6 * 3600_000;
const detti = new WeakMap<Contesto, Map<string, number>>();

/** `chiave`: per i problemi che si ripresentano a ogni giro. Senza chiave si dice sempre. `senza`: il canale che non funziona, da non usare. */
export async function avvisaGestori(ctx: Contesto, testo: string, chiave: string | null = null): Promise<void> {
  if (chiave) {
    const m = detti.get(ctx) ?? new Map<string, number>();
    detti.set(ctx, m);
    if (ctx.ora().getTime() - (m.get(chiave) ?? 0) < TREGUA_MS) return;
    m.set(chiave, ctx.ora().getTime());
  }
  const gestori = await ctx.db.q<{ id: string; lingua: string | null; tipo: string | null; indirizzo: string | null }>(`select distinct on (u.id) u.id, u.lingua, c.tipo, c.indirizzo from utenti u
    left join canali c on c.utente_id = u.id and c.stato = 'attivo' and c.tipo in ('telegram', 'email') and c.tipo is distinct from $1 where u.ruolo = 'gestore' and u.attivo order by u.id, (c.tipo = 'telegram') desc nulls last, c.creato_il`, [chiave === 'email' ? 'email' : null]);
  for (const g of gestori) {
    try {
      await notificaPersona(ctx, ctx.db, g.id, { tipo: 'errore', chiave: `gestione:${ctx.ora().toISOString().slice(0, 16)}:${testo.slice(0, 60)}`, testo, url: '/gestione' });
      if (g.tipo === 'telegram') await manda(ctx, g.indirizzo!, `⚙️ ${h(testo)}`);
      else if (g.tipo === 'email') await spedisci(ctx, { a: g.indirizzo!, ...emailServizio(parla(g.lingua).t('Un avviso per chi gestisce'), [testo], { testo: parla(g.lingua).t('Apri il pannello'), url: `${ctx.cfg.url}/gestione` }, parla(g.lingua)) });
    } catch (e) { await annota(ctx, 'gestori', e); }
  }
}
