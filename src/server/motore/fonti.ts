// Stato delle fonti: ritmo, quota del giorno, circuito e interruttore di chi gestisce.

import { giornoLocale, istante, oraLocale } from '../../condiviso/orari.ts';
import type { Fonte, StatoFonte } from '../../condiviso/tipi.ts';
import type { Contesto } from '../contesto.ts';
import { scrivi } from '../registro.ts';
import { durataSospensione } from './circuito.ts';

export const FUSO_SERVER = 'Europe/Rome';
/** Dopo un giorno senza rifiuti si riparte da capo: la prossima sospensione sarà di nuovo la più corta. */
const TRANQUILLA_MS = 24 * 3600_000;

export type Circuito = 'chiuso' | 'aperto' | 'semiaperto';
export type RigaFonte = {
  id: Fonte; stato: StatoFonte; motivo: string | null; fino_a: Date | null; errori_di_fila: number;
  ultima_lettura: Date | null; ultimo_successo: Date | null; dati: Record<string, unknown>;
  circuito: Circuito; aperture: number; aperto_il: Date | null; ultimo_errore: string | null; ultimo_errore_il: Date | null; sospesa_il: Date | null; sospesa_motivo: string | null;
};

/**
 * Lo stato di adesso. Una sospensione finita diventa una prova (circuito semiaperto); una pausa finita (le letture del giorno) torna attiva.
 * L'interruttore di chi gestisce vince su tutto e non tocca lo stato di sotto: riacceso, si riprende da dove si era.
 */
export async function statoFonte(ctx: Contesto, fonte: Fonte): Promise<RigaFonte> {
  const f = (await ctx.db.uno<RigaFonte>('select * from fonti where id = $1', [fonte]))!;
  if (f.sospesa_il) return { ...f, stato: 'spenta', motivo: f.sospesa_motivo?.trim() || 'Sospeso da chi gestisce Scoutly', fino_a: null };
  if ((f.stato === 'ferma' || f.stato === 'pausa') && f.fino_a && f.fino_a <= ctx.ora()) {
    const circuito: Circuito = f.circuito === 'aperto' ? 'semiaperto' : f.circuito;
    await ctx.db.q('update fonti set stato = \'attiva\', motivo = null, fino_a = null, circuito = $2 where id = $1', [fonte, circuito]);
    scrivi('info', 'fonti', circuito === 'semiaperto' ? `${fonte}: una prova` : `${fonte} riparte`);
    return { ...f, stato: 'attiva', motivo: null, fino_a: null, circuito };
  }
  return f;
}

/** Il giorno dopo alle 7, con un po' di scarto. */
export function domattina(ora: Date, scartoMinuti = Math.floor(Math.random() * 30)): Date {
  const l = oraLocale(ora, FUSO_SERVER);
  const d = new Date(Date.UTC(l.anno, l.mese - 1, l.giorno + 1, 12));
  return new Date(istante(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 7, FUSO_SERVER).getTime() + scartoMinuti * 60_000);
}

export type Apertura = { finoA: Date; aperture: number };

/**
 * Apre il circuito: nessuna richiesta fino a `finoA`. Un rifiuto (403, 429, verifica, pagina cambiata) parte da SCOUTLY_SOSPENSIONE_ORE,
 * una serie di errori di rete da SCOUTLY_SOSPENSIONE_ERRORI_MIN; ogni apertura di fila raddoppia. Se il sito chiede di aspettare di più, si aspetta di più.
 */
export async function apriCircuito(ctx: Contesto, fonte: Fonte, motivo: string, tipo: 'rifiuto' | 'errori', chiestaMs: number | null = null): Promise<Apertura> {
  const ora = ctx.ora();
  const { oreBase, oreMassime, minutiErrori } = ctx.cfg.circuito;
  return ctx.db.tx(async (t) => {
    const f = (await t.uno<{ aperture: number; aperto_il: Date | null; circuito: Circuito }>('select aperture, aperto_il, circuito from fonti where id = $1 for update', [fonte]))!;
    const diFila = f.circuito !== 'chiuso' || (f.aperto_il !== null && ora.getTime() - f.aperto_il.getTime() < TRANQUILLA_MS);
    const aperture = diFila ? f.aperture + 1 : 1;
    const base = tipo === 'rifiuto' ? oreBase * 3600_000 : minutiErrori * 60_000;
    const finoA = new Date(ora.getTime() + Math.max(durataSospensione(base, oreMassime * 3600_000, aperture), chiestaMs ?? 0));
    await t.q('insert into stop_fonti (fonte, quando, motivo) values ($1, $2, $3)', [fonte, ora, motivo]);
    await t.q(`update fonti set stato = $2, motivo = $3, fino_a = $4, ultima_lettura = $5, errori_di_fila = 0, circuito = 'aperto', aperture = $6, aperto_il = $5, ultimo_errore = $3, ultimo_errore_il = $5 where id = $1`,
      [fonte, tipo === 'rifiuto' ? 'ferma' : 'pausa', motivo, finoA, ora, aperture]);
    // Chi aspetta un'anteprima lo deve sapere subito, non alla fine della sospensione.
    await t.q(`update letture set stato = 'fallita', finita_il = $2, classe = 'blocco', errore = $3 where fonte = $1 and stato = 'in_coda'`, [fonte, ora, motivo]);
    scrivi('avviso', 'fonti', `${fonte}: circuito aperto. ${motivo}`, { aperture, fino_a: finoA.toISOString() });
    return { finoA, aperture };
  });
}

/** Una lettura riuscita richiude il circuito. `true` se era in prova: vale la pena dirlo. */
export async function chiudiCircuito(ctx: Contesto, fonte: Fonte): Promise<boolean> {
  const r = await ctx.db.uno(`update fonti set circuito = 'chiuso' where id = $1 and circuito <> 'chiuso' returning id`, [fonte]);
  if (r) scrivi('info', 'fonti', `${fonte}: circuito richiuso`);
  return r !== null;
}

/** Ripartenza a mano dal pannello: si azzera tutto. */
export async function riprendiFonte(ctx: Contesto, fonte: Fonte): Promise<void> {
  await ctx.db.tx(async (t) => {
    await t.q('update stop_fonti set azzerato = true where fonte = $1', [fonte]);
    await t.q(`update fonti set stato = 'attiva', motivo = null, fino_a = null, errori_di_fila = 0, circuito = 'chiuso', aperture = 0 where id = $1`, [fonte]);
  });
}

/** L'interruttore di chi gestisce: ferma un marketplace per tutti, senza un aggiornamento e anche dopo un riavvio. */
export async function sospendiFonte(ctx: Contesto, fonte: Fonte, motivo: string | null): Promise<void> {
  await ctx.db.tx(async (t) => {
    await t.q('update fonti set sospesa_il = $2, sospesa_motivo = $3 where id = $1', [fonte, ctx.ora(), motivo]);
    await t.q(`update letture set stato = 'fallita', finita_il = $2, classe = 'ferma', errore = 'Sospeso da chi gestisce Scoutly' where fonte = $1 and stato = 'in_coda'`, [fonte, ctx.ora()]);
  });
}
export async function riaccendiFonte(ctx: Contesto, fonte: Fonte): Promise<void> {
  await ctx.db.q('update fonti set sospesa_il = null, sospesa_motivo = null where id = $1', [fonte]);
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
