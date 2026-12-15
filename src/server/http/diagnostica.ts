// Il report da copiare quando qualcosa non va: stato e numeri. Mai indirizzi, nomi, titoli, parole cercate o chiavi.

import { oscura } from '../registro.ts';
import { leggiImpostazione, type Contesto } from '../contesto.ts';
import { pagineOggi, statoFonte } from '../motore/fonti.ts';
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
    vinted: { stato: vinted.stato, motivo: vinted.motivo, finoA: vinted.fino_a, ultimaLettura: vinted.ultima_lettura, ultimoSuccesso: vinted.ultimo_successo, erroriDiFila: vinted.errori_di_fila, pagineOggi: await pagineOggi(ctx, 'vinted') },
    miei: n,
    canali: await ctx.db.q('select tipo, stato, count(*)::int as quanti from canali where utente_id = $1 group by 1, 2', [u.id]),
    letture: await ctx.db.q(`select motivo, stato, classe, count(*)::int as quante, round(avg(durata_ms))::int as "msMedi", round(avg(quanti))::int as "annunciMedi" from letture where creata_il > $1 group by 1, 2, 3 order by 4 desc`, [new Date(ora.getTime() - 7 * 86_400_000)]),
    posta: await ctx.db.q('select tipo, count(*)::int as quante from posta where utente_id = $1 group by 1', [u.id]),
    errori: gestore ? (await ctx.db.q<{ quando: Date; dove: string; messaggio: string }>('select quando, dove, messaggio from errori order by id desc limit 50')).map((e) => ({ ...e, messaggio: oscura(e.messaggio) })) : undefined,
  };
}
