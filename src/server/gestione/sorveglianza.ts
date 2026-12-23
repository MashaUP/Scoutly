// Chi guarda che tutto giri: ogni due minuti controlla compiti, code, consegne, spazio e copie, e avvisa chi gestisce.
// Lo stesso problema si dice una volta ogni sei ore (avvisaGestori). Le soglie sono larghe: un avviso vuol dire che serve guardare.

import { NOME_FONTE, type Fonte } from '../../condiviso/tipi.ts';
import { avvisaGestori } from '../avvisi/gestori.ts';
import { leggiImpostazione, scriviImpostazione, type Contesto } from '../contesto.ts';
import { depositoDi } from './copie.ts';

export type StatoCompito = { nome: string; ogniMs: number; inizio: number | null; ultimoBene: number | null; errori: number; ultimoErrore: string | null };
export type Problema = { chiave: string; testo: string };

/** Un compito è fermo se lavora da troppo senza finire: ognuno ha dieci minuti, o dieci volte il suo passo. */
export const compitoFermo = (c: StatoCompito, ora: number): boolean => c.inizio !== null && ora - c.inizio > Math.max(10 * 60_000, c.ogniMs * 10);

export type Numeri = {
  avvisiInCoda: number; avvisoPiuVecchioMin: number; falliti24: number; invii1h: number; inviiMale1h: number;
  lettureInCoda: number; lettureInCorso: number; ricercheInRitardo: number; dbByte: number; dbMs: number; memoriaMb: number;
};
/** I numeri del momento: li usano la sorveglianza, il pannello e /api/gestione/panoramica. */
export async function numeri(ctx: Contesto): Promise<Numeri> {
  const ora = ctx.ora();
  const fa = (min: number): Date => new Date(ora.getTime() - min * 60_000);
  const t0 = performance.now();
  await ctx.db.uno('select 1 as c');
  const dbMs = Math.round(performance.now() - t0);
  const r = (await ctx.db.uno<Omit<Numeri, 'dbMs' | 'memoriaMb'>>(`select
    (select count(*)::int from avvisi where stato = 'in_attesa' and prossimo_il <= $1) as "avvisiInCoda",
    (select coalesce(extract(epoch from $1::timestamptz - min(prossimo_il)) / 60, 0)::int from avvisi where stato = 'in_attesa' and prossimo_il <= $1) as "avvisoPiuVecchioMin",
    (select count(*)::int from avvisi where stato = 'fallito' and archiviato_il is null and coalesce(fallito_il, creato_il) > $2) as "falliti24",
    (select count(*)::int from invii where quando > $3) as "invii1h",
    (select count(*)::int from invii where quando > $3 and not bene) as "inviiMale1h",
    (select count(*)::int from letture where stato = 'in_coda') as "lettureInCoda",
    (select count(*)::int from letture where stato = 'in_corso') as "lettureInCorso",
    (select count(*)::int from piani where prossimo_il < $4) as "ricercheInRitardo",
    pg_database_size(current_database())::bigint as "dbByte"`, [ora, fa(1440), fa(60), fa(180)]))!;
  return { ...r, dbByte: Number(r.dbByte), dbMs, memoriaMb: Math.round(process.memoryUsage.rss() / 1048576) };
}

/** Il limite di spazio del database, in MB: quello del piano dove gira Scoutly. Si scrive nel pannello. */
export const LIMITE_DB_MB = 5000;

export async function controlla(ctx: Contesto, compiti: readonly StatoCompito[]): Promise<Problema[]> {
  const ora = ctx.ora();
  const problemi: Problema[] = [];
  const n = await numeri(ctx);
  for (const c of compiti.filter((x) => compitoFermo(x, Date.now()))) problemi.push({ chiave: `compito:${c.nome}`, testo: `Il compito «${c.nome}» è fermo da più di dieci minuti: se non riparte, riavvia Scoutly.` });
  for (const c of compiti.filter((x) => x.errori >= 5)) problemi.push({ chiave: `errori:${c.nome}`, testo: `Il compito «${c.nome}» non riesce da ${c.errori} volte di fila: ${c.ultimoErrore ?? 'errore sconosciuto'}` });
  if (n.avvisoPiuVecchioMin > 30 && n.avvisiInCoda > 20) problemi.push({ chiave: 'coda', testo: `La coda degli avvisi cresce: ${n.avvisiInCoda} in attesa, il più vecchio da ${n.avvisoPiuVecchioMin} minuti.` });
  if (n.inviiMale1h >= 10 && n.inviiMale1h * 2 > n.invii1h) problemi.push({ chiave: 'consegne', testo: `Nell'ultima ora ${n.inviiMale1h} messaggi su ${n.invii1h} non sono partiti.` });
  if (n.dbMs > 2000) problemi.push({ chiave: 'database', testo: `Il database risponde piano: ${n.dbMs} millisecondi.` });
  const limiteMb = Number(await leggiImpostazione(ctx, 'limite_db_mb')) || LIMITE_DB_MB;
  if (n.dbByte > limiteMb * 1048576 * 0.8) problemi.push({ chiave: 'spazio', testo: `Il database occupa ${Math.round(n.dbByte / 1048576)} MB, più dell'80% del limite di ${limiteMb} MB: accorcia la conservazione o aumenta lo spazio.` });
  if (n.memoriaMb > 900) problemi.push({ chiave: 'memoria', testo: `Scoutly usa ${n.memoriaMb} MB di memoria.` });
  // Un marketplace che continua a fallire: il circuito l'ha già fermato, ma chi gestisce deve saperlo anche se era già fermo ieri.
  const ferme = await ctx.db.q<{ id: Fonte; aperture: number; ultimo_errore: string | null }>(`select id, aperture, ultimo_errore from fonti where circuito = 'aperto' and aperture >= 3 and sospesa_il is null`);
  for (const f of ferme) problemi.push({ chiave: `fonte:${f.id}`, testo: `${NOME_FONTE[f.id]} non si legge da ${f.aperture} tentativi di fila: ${f.ultimo_errore ?? 'motivo sconosciuto'}` });
  const { ogniOre } = ctx.cfg.copie;
  if (ogniOre && depositoDi(ctx.cfg)) {
    const c = await ctx.db.uno<{ bene: Date | null; prima: Date | null; male: string | null }>(`select max(creata_il) filter (where errore is null and dove <> 'scarico') as bene, min(creata_il) as prima,
      (select verifica_errore from copie where verifica_errore is not null and creata_il > $1 order by creata_il desc limit 1) as male from copie`, [new Date(ora.getTime() - 7 * 86_400_000)]);
    if (c?.prima && ora.getTime() - (c.bene ?? c.prima).getTime() > ogniOre * 2 * 3600_000) problemi.push({ chiave: 'copie', testo: 'Le copie di sicurezza non riescono da due giri: guarda il pannello, sezione Copie.' });
    if (c?.male) problemi.push({ chiave: 'copie-prova', testo: `L'ultima prova di ripristino non è riuscita: ${c.male}` });
  }
  return problemi;
}

export async function sorveglia(ctx: Contesto, compiti: readonly StatoCompito[]): Promise<Problema[]> {
  const problemi = await controlla(ctx, compiti);
  for (const p of problemi) await avvisaGestori(ctx, p.testo, p.chiave);
  await scriviImpostazione(ctx, 'sorveglianza', JSON.stringify({ quando: ctx.ora().toISOString(), problemi }));
  return problemi;
}
