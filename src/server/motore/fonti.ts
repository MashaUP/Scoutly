// Stato delle fonti: ritmo, quota del giorno, stop e ripartenze.

import { giornoLocale, istante, oraLocale } from '../../condiviso/orari.ts';
import type { Fonte, StatoFonte } from '../../condiviso/tipi.ts';
import type { Contesto } from '../contesto.ts';
import { scrivi } from '../registro.ts';

export const FUSO_SERVER = 'Europe/Rome';
export const STOP_MASSIMI = 3;
const GIORNI_STOP = 7;

export type RigaFonte = {
  id: Fonte; stato: StatoFonte; motivo: string | null; fino_a: Date | null; errori_di_fila: number;
  ultima_lettura: Date | null; ultimo_successo: Date | null; dati: Record<string, unknown>;
};

/** Lo stato di adesso: uno stop o una pausa scaduti tornano attivi da soli. */
export async function statoFonte(ctx: Contesto, fonte: Fonte): Promise<RigaFonte> {
  const f = (await ctx.db.uno<RigaFonte>('select * from fonti where id = $1', [fonte]))!;
  if ((f.stato === 'ferma' || f.stato === 'pausa') && f.fino_a && f.fino_a <= ctx.ora()) {
    await ctx.db.q('update fonti set stato = \'attiva\', motivo = null, fino_a = null where id = $1', [fonte]);
    scrivi('info', 'fonti', `${fonte} riparte`);
    return { ...f, stato: 'attiva', motivo: null, fino_a: null };
  }
  return f;
}

/** Il giorno dopo alle 7, con un po' di scarto. */
export function domattina(ora: Date, scartoMinuti = Math.floor(Math.random() * 30)): Date {
  const l = oraLocale(ora, FUSO_SERVER);
  const d = new Date(Date.UTC(l.anno, l.mese - 1, l.giorno + 1, 12));
  return new Date(istante(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 7, FUSO_SERVER).getTime() + scartoMinuti * 60_000);
}

/** Primo blocco: si riprende il giorno dopo. Terzo in sette giorni: riparte solo a mano. */
export async function fermaFonte(ctx: Contesto, fonte: Fonte, motivo: string): Promise<{ stato: StatoFonte; finoA: Date | null }> {
  const ora = ctx.ora();
  return ctx.db.tx(async (t) => {
    await t.q('insert into stop_fonti (fonte, quando, motivo) values ($1, $2, $3)', [fonte, ora, motivo]);
    const { n } = (await t.uno<{ n: number }>('select count(*)::int as n from stop_fonti where fonte = $1 and not azzerato and quando > $2', [fonte, new Date(ora.getTime() - GIORNI_STOP * 86_400_000)]))!;
    const manuale = n >= STOP_MASSIMI;
    const finoA = manuale ? null : domattina(ora);
    await t.q('update fonti set stato = $2, motivo = $3, fino_a = $4, ultima_lettura = $5, errori_di_fila = 0 where id = $1', [fonte, manuale ? 'manuale' : 'ferma', motivo, finoA, ora]);
    await t.q(`update letture set stato = 'fallita', finita_il = $2, classe = 'blocco', errore = $3 where fonte = $1 and stato = 'in_coda'`, [fonte, ora, motivo]);
    scrivi('avviso', 'fonti', `${fonte} ${manuale ? 'ferma fino a un riavvio a mano' : 'ferma fino a domani'}: ${motivo}`, { stop: n });
    return { stato: manuale ? 'manuale' as const : 'ferma' as const, finoA };
  });
}

export async function riprendiFonte(ctx: Contesto, fonte: Fonte): Promise<void> {
  await ctx.db.tx(async (t) => {
    await t.q('update stop_fonti set azzerato = true where fonte = $1', [fonte]);
    await t.q('update fonti set stato = \'attiva\', motivo = null, fino_a = null, errori_di_fila = 0 where id = $1', [fonte]);
  });
}

/** Richieste fatte oggi: tutte, e quante di queste erano pagine di singoli annunci. */
export async function usoOggi(ctx: Contesto, fonte: Fonte): Promise<{ pagine: number; dettagli: number }> {
  const r = await ctx.db.uno<{ pagine: number; dettagli: number }>('select pagine, dettagli from uso_fonti where fonte = $1 and giorno = $2', [fonte, giornoLocale(ctx.ora(), FUSO_SERVER)]);
  return { pagine: r?.pagine ?? 0, dettagli: r?.dettagli ?? 0 };
}

export const pagineOggi = async (ctx: Contesto, fonte: Fonte): Promise<number> => (await usoOggi(ctx, fonte)).pagine;

export async function contaPagina(ctx: Contesto, fonte: Fonte, dettaglio = false): Promise<void> {
  const d = dettaglio ? 1 : 0;
  await ctx.db.q(`insert into uso_fonti (fonte, giorno, pagine, dettagli) values ($1, $2, 1, $3) on conflict (fonte, giorno) do update set pagine = uso_fonti.pagine + 1, dettagli = uso_fonti.dettagli + $3`, [fonte, giornoLocale(ctx.ora(), FUSO_SERVER), d]);
}
