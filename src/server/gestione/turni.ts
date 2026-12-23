// Chi lavora adesso. Durante un deploy il contenitore nuovo parte mentre il vecchio sta finendo: senza un turno leggerebbero e manderebbero avvisi
// in due. Il turno è una riga con una scadenza: chi la tiene la rinnova; se il processo muore, dopo un minuto la prende un altro.
// L'orologio è quello del database, uguale per tutti.

import { randomUUID } from 'node:crypto';
import type { Contesto } from '../contesto.ts';

export const PROCESSO = randomUUID();
export const DURATA_SEC = 60;

/** Prende il turno, o lo rinnova se è già di questo processo. `false`: lo ha un altro che è vivo. */
export async function prendiTurno(ctx: Contesto, nome: string, processo: string = PROCESSO, secondi = DURATA_SEC): Promise<boolean> {
  const r = await ctx.db.uno(`insert into turni (nome, processo, preso_il, fino_a) values ($1, $2, now(), now() + make_interval(secs => $3))
    on conflict (nome) do update set processo = excluded.processo, preso_il = case when turni.processo = excluded.processo then turni.preso_il else now() end, fino_a = excluded.fino_a
    where turni.processo = excluded.processo or turni.fino_a < now() returning nome`, [nome, processo, secondi]);
  return r !== null;
}

/** Lascia il turno subito: chi arriva non aspetta la scadenza. */
export async function lasciaTurno(ctx: Contesto, nome: string, processo: string = PROCESSO): Promise<void> {
  await ctx.db.q('delete from turni where nome = $1 and processo = $2', [nome, processo]);
}

export async function turnoAttuale(ctx: Contesto, nome: string): Promise<{ mio: boolean; vivo: boolean; presoIl: Date } | null> {
  const r = await ctx.db.uno<{ processo: string; preso_il: Date; vivo: boolean }>('select processo, preso_il, fino_a > now() as vivo from turni where nome = $1', [nome]);
  return r ? { mio: r.processo === PROCESSO, vivo: r.vivo, presoIl: r.preso_il } : null;
}
