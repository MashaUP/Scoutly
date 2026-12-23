// Il database che non risponde è l'unico guasto che Scoutly non può dire nel modo solito: a chi scrivere, e con quale bot, sta nel database.
// Finché va tutto bene si tengono a mente; se tace da due minuti parte un messaggio solo su Telegram, e un altro quando torna.
// Se è caduto tutto il server non può accorgersene nessuno da qui dentro: per quello serve un controllo esterno su /ready (docs/RELEASE.md).

import { setTimeout as aspetta } from 'node:timers/promises';
import type { Contesto } from '../contesto.ts';
import { parla } from '../lingua.ts';
import { scrivi, testoErrore } from '../registro.ts';
import { telegram } from '../avvisi/telegram.ts';

type Recapiti = { token: string; gestori: { chat: string; lingua: string | null }[] };
const ATTESA_MS = 10_000;

/** Una domanda al database con un limite: una connessione appesa conta come un database che non risponde. */
async function leggi(ctx: Contesto): Promise<Recapiti | null> {
  const letti = (async (): Promise<Recapiti | null> => {
    const gestori = await ctx.db.q<{ chat: string; lingua: string | null }>(`select distinct on (u.id) c.indirizzo as chat, u.lingua from utenti u join canali c on c.utente_id = u.id
      where u.ruolo = 'gestore' and u.attivo and c.tipo = 'telegram' and c.stato = 'attivo' order by u.id, c.creato_il`);
    const { telegram: token } = await ctx.servizi();
    return token ? { token, gestori } : null;
  })();
  letti.catch(() => {});
  return Promise.race([letti, aspetta(ATTESA_MS, undefined, { ref: false }).then(() => { throw new Error('Il database non ha risposto in tempo'); })]);
}

/** Restituisce come fermarla. */
export function avviaSentinella(ctx: Contesto, { ogniMs = 30_000, dopoMs = 120_000 }: { ogniMs?: number; dopoMs?: number } = {}): () => void {
  const stop = new AbortController();
  let recapiti: Recapiti | null = null;
  let giuDa: number | null = null;
  let detto = false;
  const di = async (frase: (t: ReturnType<typeof parla>, minuti: number) => string): Promise<void> => {
    const minuti = Math.max(1, Math.round((Date.now() - giuDa!) / 60_000));
    for (const g of recapiti?.gestori ?? []) await telegram(ctx, 'sendMessage', { chat_id: g.chat, text: `⚙️ ${frase(parla(g.lingua), minuti)}` }, { token: recapiti!.token }).catch((e: unknown) => scrivi('avviso', 'sentinella', testoErrore(e)));
  };
  void (async () => {
    while (!stop.signal.aborted) {
      try {
        const nuovi = await leggi(ctx);
        recapiti = nuovi;
        if (detto) await di((T, n) => T.t('Il database risponde di nuovo, dopo {0} minuti. Scoutly ha ripreso da solo.', n));
        giuDa = null;
        detto = false;
      } catch (e) {
        if (giuDa === null) scrivi('errore', 'sentinella', `Il database non risponde: ${testoErrore(e)}`);
        giuDa ??= Date.now();
        if (!detto && Date.now() - giuDa >= dopoMs) { detto = true; await di((T, n) => T.t('Il database non risponde da {0} minuti: ricerche e avvisi sono fermi. Scoutly riprova da solo; se non torna, guarda il servizio del database.', n)); }
      }
      await aspetta(ogniMs, undefined, { signal: stop.signal }).catch(() => {});
    }
  })();
  return () => stop.abort();
}
