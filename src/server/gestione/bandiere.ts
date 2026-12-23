// Lo stato delle bandierine e del servizio: aperto, in sola lettura, chiuso per manutenzione.
// Si rilegge ogni pochi secondi: un cambio dal pannello vale subito qui, e in un attimo negli altri processi.

import { BANDIERE, DI_SERIE, type NomeBandiera, type StatoBandiere } from '../../condiviso/bandiere.ts';
import { leggiImpostazione, type Contesto } from '../contesto.ts';

const DURATA_MS = 5000;
type Memoria = { quando: number; bandiere: StatoBandiere; servizio: Servizio };
const memorie = new WeakMap<Contesto, Memoria>();
export const scordaBandiere = (ctx: Contesto): void => { memorie.delete(ctx); };

export type Servizio = {
  stato: 'aperto' | 'sola_lettura' | 'chiuso';
  /** Il messaggio di chi gestisce, se c'è. */
  messaggio: string | null;
  finoA: string | null;
};
export type MessaggioManutenzione = { messaggio: string; finoA: string | null };

async function leggi(ctx: Contesto): Promise<Memoria> {
  const m = memorie.get(ctx);
  if (m && Date.now() - m.quando < DURATA_MS) return m;
  const righe = await ctx.db.q<{ nome: NomeBandiera; accesa: boolean }>('select nome, accesa from bandierine');
  const bandiere = { ...DI_SERIE };
  for (const r of righe) {
    const b = BANDIERE.find((x) => x.nome === r.nome);
    // Una bandierina tolta o bloccata nel codice non si riaccende da una riga vecchia.
    if (b && !('bloccata' in b)) bandiere[r.nome] = r.accesa;
  }
  const nuova: Memoria = { quando: Date.now(), bandiere, servizio: await servizioDi(ctx, bandiere) };
  memorie.set(ctx, nuova);
  return nuova;
}

/** Vince lo stato più chiuso tra le bandierine e una manutenzione programmata in corso. */
async function servizioDi(ctx: Contesto, b: StatoBandiere): Promise<Servizio> {
  const ora = ctx.ora();
  const m = await ctx.db.uno<{ testo: string; titolo: string; modo: string; fine: Date }>(`select titolo, testo, modo, inizio + make_interval(mins => durata_min) as fine from manutenzioni
    where stato = 'pubblicata' and conclusa_il is null and inizio <= $1 and inizio + make_interval(mins => durata_min) > $1 and modo <> 'avviso' order by (modo = 'chiuso') desc, inizio limit 1`, [ora]);
  const aMano = b.MAINTENANCE_MODE ? 'chiuso' : b.READ_ONLY_MODE ? 'sola_lettura' : 'aperto';
  if (m && (aMano === 'aperto' || (m.modo === 'chiuso' && aMano !== 'chiuso'))) return { stato: m.modo as 'chiuso' | 'sola_lettura', messaggio: [m.titolo, m.testo].filter(Boolean).join('. '), finoA: m.fine.toISOString() };
  if (aMano === 'aperto') return { stato: 'aperto', messaggio: null, finoA: null };
  const scritto = await leggiImpostazione(ctx, 'manutenzione');
  let x: Partial<MessaggioManutenzione> = {};
  try { x = scritto ? (JSON.parse(scritto) as MessaggioManutenzione) : {}; } catch { /* messaggio illeggibile: si mostra quello di serie */ }
  return { stato: aMano, messaggio: x.messaggio?.trim() || null, finoA: x.finoA ?? null };
}

export const bandiere = async (ctx: Contesto): Promise<StatoBandiere> => (await leggi(ctx)).bandiere;
export const accesa = async (ctx: Contesto, nome: NomeBandiera): Promise<boolean> => (await leggi(ctx)).bandiere[nome];
export const servizio = async (ctx: Contesto): Promise<Servizio> => (await leggi(ctx)).servizio;
