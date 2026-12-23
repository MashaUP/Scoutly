// Il registro delle versioni installate: quale, da quando, quante volte è ripartita. Alla prima partenza di una versione nuova lo dice a tutti,
// una volta sola, nel centro notifiche.

import type { Contesto } from '../contesto.ts';
import { scrivi } from '../registro.ts';

export async function segnaVersione(ctx: Contesto): Promise<{ nuova: boolean }> {
  const ora = ctx.ora();
  return ctx.db.tx(async (t) => {
    const prima = await t.uno<{ versione: string }>('select versione from versioni order by installata_il desc limit 1');
    const r = (await t.uno<{ nuova: boolean }>(`insert into versioni (versione, installata_il, avviata_il) values ($1, $2, $2)
      on conflict (versione) do update set avviata_il = excluded.avviata_il, avvii = versioni.avvii + 1 returning (xmax = 0) as nuova`, [ctx.versione, ora]))!;
    // Chi arriva dalla 0.6.0 non ha ancora un registro: se ci sono già persone è un aggiornamento, non una prima installazione.
    if (r.nuova && (prima || (await t.uno(`select 1 as c from utenti where creato_il < $1 limit 1`, [new Date(ora.getTime() - 60_000)])))) {
      await t.q(`insert into notifiche (utente_id, tipo, chiave, testo, valori, url, creata_il) select id, 'aggiornamento', $1, 'Scoutly è aggiornato alla versione {0}: guarda le novità.', $2::jsonb, '/novita', $3::timestamptz from utenti where attivo
        on conflict (utente_id, chiave) do nothing`, [`versione:${ctx.versione}`, JSON.stringify([ctx.versione]), ora]);
      scrivi('info', 'versioni', `Aggiornato alla ${ctx.versione}`, { prima: prima?.versione ?? 'senza registro' });
    }
    return { nuova: r.nuova };
  });
}
