// Il report da copiare quando qualcosa non va: stato e numeri. Mai indirizzi, nomi, titoli, parole cercate o chiavi.

import { oscura } from '../registro.ts';
import { leggiImpostazione, type Contesto } from '../contesto.ts';
import { statoFonte, usoOggi } from '../motore/fonti.ts';
import { FONTI } from '../../condiviso/tipi.ts';
import type { Utente } from './accesso.ts';

export async function diagnostica(ctx: Contesto, u: Utente): Promise<object> {
  const ora = ctx.ora();
  const s = await ctx.servizi();
  const vinted = await statoFonte(ctx, 'vinted');
  const n = await ctx.db.uno(`select (select count(*)::int from ricerche where utente_id = $1) as ricerche, (select count(*)::int from ricerche where utente_id = $1 and stato = 'attiva') as attive, (select count(*)::int from riscontri where utente_id = $1) as riscontri,
    (select count(*)::int from avvisi where utente_id = $1 and stato = 'in_attesa') as "avvisiInCoda", (select count(*)::int from avvisi where utente_id = $1 and stato = 'fallito') as "avvisiFalliti", (select count(*)::int from piani) as piani`, [u.id]);
  const gestore = u.ruolo === 'gestore';
  return {
    app: 'Scoutly', versione: ctx.versione, quando: ora.toISOString(), modo: ctx.cfg.modo, ruolo: u.ruolo, node: process.version, sistema: `${process.platform} ${process.arch}`, fuso: u.fuso,
    memoriaMB: Math.round(process.memoryUsage().rss / 1e6), accesoDaMin: Math.round(process.uptime() / 60), battito: await leggiImpostazione(ctx, 'battito'),
    servizi: { telegram: s.telegram !== null, gmail: s.gmail !== null, google: ctx.cfg.google !== null },
    // Ogni fonte con il suo stato; per eBay solo se ci sono chiavi e codice, mai quali.
    fonti: Object.fromEntries(await Promise.all(FONTI.filter((f) => f !== 'wallapop').map(async (f) => {
      const st = f === 'vinted' ? vinted : await statoFonte(ctx, f);
      const uso = await usoOggi(ctx, f);
      const base = { stato: st.stato, motivo: st.motivo ? oscura(st.motivo) : null, finoA: st.fino_a, ultimaLettura: st.ultima_lettura, ultimoSuccesso: st.ultimo_successo, erroriDiFila: st.errori_di_fila, pagineOggi: uso.pagine, dettagliOggi: uso.dettagli };
      if (f === 'ebay') return [f, { ...base, accesso: s.ebay ? 'api' : 'pagina', chiavi: s.ebay !== null, codiceVerifica: s.ebayVerifica !== null }];
      // Telegram: solo se c'è l'app e com'è il tuo accesso, con il numero di gruppi. Mai nomi, numeri di telefono o sessioni.
      if (f === 'telegram') {
        const a = await ctx.db.uno<{ stato: string; motivo: string | null; letto_il: Date | null; prossimo_il: Date; gruppi: number; guasti: number }>(`select a.stato, a.motivo, a.letto_il, a.prossimo_il,
            (select count(*)::int from telegram_chat c where c.utente_id = a.utente_id) as gruppi, (select count(*)::int from telegram_chat c where c.utente_id = a.utente_id and c.errore is not null) as guasti
          from telegram_account a where a.utente_id = $1`, [u.id]);
        return [f, {
          stato: st.stato, ultimaLettura: st.ultima_lettura, app: s.telegramApp !== null, appDaAmbiente: ctx.cfg.gruppiTelegram.id !== null, ogniSec: ctx.cfg.gruppiTelegram.ogniSec,
          account: a ? { stato: a.stato, motivo: a.motivo ? oscura(a.motivo) : null, lettoIl: a.letto_il, prossimoIl: a.prossimo_il, gruppi: a.gruppi, guasti: a.guasti } : null,
        }];
      }
      if (f === 'subito') return [f, { ...base, posta: { collegata: s.gmail !== null, soloLettura: s.gmailSoloLettura, okIl: typeof st.dati.posta_ok_il === 'string' ? st.dati.posta_ok_il : null, errore: typeof st.dati.posta_errore === 'string' ? oscura(st.dati.posta_errore) : null } }];
      return [f, base];
    }))),
    miei: n,
    canali: await ctx.db.q('select tipo, stato, count(*)::int as quanti from canali where utente_id = $1 group by 1, 2', [u.id]),
    letture: await ctx.db.q(`select fonte, motivo, stato, classe, count(*)::int as quante, round(avg(durata_ms))::int as "msMedi", round(avg(quanti))::int as "annunciMedi" from letture where creata_il > $1 group by 1, 2, 3, 4 order by 1, 5 desc`, [new Date(ora.getTime() - 7 * 86_400_000)]),
    posta: await ctx.db.q('select tipo, count(*)::int as quante from posta where utente_id = $1 group by 1', [u.id]),
    errori: gestore ? (await ctx.db.q<{ quando: Date; dove: string; messaggio: string }>('select quando, dove, messaggio from errori order by id desc limit 50')).map((e) => ({ ...e, messaggio: oscura(e.messaggio) })) : undefined,
  };
}
