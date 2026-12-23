// I numeri del pannello: quante persone, quanto lavoro, cosa non va. Contano le righe, non leggono contenuti.

import { giornoLocale, istante } from '../../condiviso/orari.ts';
import { FONTI, NOME_FONTE, type Fonte } from '../../condiviso/tipi.ts';
import { leggiImpostazione, type Contesto } from '../contesto.ts';
import { connettore } from '../fonti/connettori.ts';
import { FUSO_SERVER, statoFonte, usoOggi } from '../motore/fonti.ts';
import { depositoDi } from './copie.ts';
import { compitoFermo, numeri, type StatoCompito } from './sorveglianza.ts';
import { lavorato } from './traffico.ts';
import { turnoAttuale } from './turni.ts';

/** Mezzanotte nel fuso del server: il giorno dei numeri è lo stesso dei contatori delle pagine. */
const oggi = (ctx: Contesto): Date => {
  const [a, m, g] = giornoLocale(ctx.ora(), FUSO_SERVER).split('-').map(Number) as [number, number, number];
  return istante(a, m, g, 0, FUSO_SERVER);
};

export async function panoramica(ctx: Contesto): Promise<object> {
  const ora = ctx.ora();
  const settimana = new Date(ora.getTime() - 7 * 86_400_000);
  const g = oggi(ctx);
  const n = await ctx.db.uno(`select
      (select count(*)::int from utenti where cestinato_il is null) as utenti, (select count(*)::int from utenti where ultimo_accesso > $1) as "attivi7", (select count(*)::int from utenti where creato_il > $1) as "nuovi7",
      (select count(*)::int from utenti where sospeso_il is not null) as sospesi, (select count(*)::int from utenti where cestinato_il is not null) as "inUscita",
      (select count(*)::int from ricerche_vive where stato = 'attiva') as "ricercheAttive", (select count(*)::int from ricerche_vive) as ricerche, (select count(*)::int from piani p where exists (select 1 from ricerche_piani rp where rp.piano_id = p.id)) as piani,
      (select count(*)::int from annunci where visto_il >= $2) as "annunciOggi", (select count(*)::int from riscontri_vivi where trovato_il >= $2 and esito = 'avviso' and not iniziale) as "alertOggi",
      (select count(*)::int from letture where finita_il >= $2 and stato = 'riuscita') as "scansioniOggi", (select count(*)::int from letture where finita_il >= $2 and stato = 'fallita') as "scansioniFallite",
      (select count(*)::int from errori where quando >= $2) as "erroriOggi", (select coalesce(sum(quanti), 0)::int from invii where quando >= $2 and bene) as "avvisiInviati", (select count(*)::int from invii where quando >= $2 and bene) as "messaggiInviati",
      (select count(*)::int from invii where quando >= $2 and not bene) as "messaggiFalliti", (select count(*)::int from avvisi where stato = 'fallito' and archiviato_il is null) as "daRecuperare",
      (select count(*)::int from segnalazioni where stato not in ('risolta', 'chiusa')) as "segnalazioniAperte"`, [settimana, g]);
  const battito = await leggiImpostazione(ctx, 'battito');
  const compiti = JSON.parse((await leggiImpostazione(ctx, 'compiti')) ?? '[]') as StatoCompito[];
  const turno = await turnoAttuale(ctx, 'lavoro');
  const sorveglianza = JSON.parse((await leggiImpostazione(ctx, 'sorveglianza')) ?? 'null') as { quando: string; problemi: { chiave: string; testo: string }[] } | null;
  return {
    numeri: n, macchina: await numeri(ctx), versione: ctx.versione, avviatoDaMin: Math.round(process.uptime() / 60), node: process.version, fuso: FUSO_SERVER,
    lavoro: { vivo: battito !== null && ora.getTime() - Date.parse(battito) < 120_000, battito, turno: turno ? { vivo: turno.vivo, dal: turno.presoIl.toISOString() } : null, compiti: compiti.map((c) => ({ ...c, fermo: compitoFermo(c, Date.now()) })) },
    problemi: sorveglianza?.problemi ?? [], controllatoIl: sorveglianza?.quando ?? null,
    copie: { attive: depositoDi(ctx.cfg) !== null && ctx.cfg.copie.ogniOre > 0, ultima: (await ctx.db.uno<{ q: Date | null }>(`select max(creata_il) as q from copie where errore is null`))!.q?.toISOString() ?? null },
    andamento: await ctx.db.q(`select to_char(d, 'YYYY-MM-DD') as giorno,
        (select count(*)::int from letture l where l.stato = 'riuscita' and (l.finita_il at time zone $2)::date = d::date) as riuscite, (select count(*)::int from letture l where l.stato = 'fallita' and (l.finita_il at time zone $2)::date = d::date) as fallite,
        (select count(*)::int from invii i where i.bene and (i.quando at time zone $2)::date = d::date) as inviati, (select count(*)::int from invii i where not i.bene and (i.quando at time zone $2)::date = d::date) as "nonInviati"
      from generate_series(($1::timestamptz at time zone $2)::date - 13, ($1::timestamptz at time zone $2)::date, interval '1 day') d order by 1`, [ora, FUSO_SERVER]),
  };
}

export async function statoMercati(ctx: Contesto): Promise<object[]> {
  const settimana = new Date(ctx.ora().getTime() - 7 * 86_400_000);
  const letture = new Map((await ctx.db.q<{ fonte: Fonte; riuscite: number; fallite: number; ultima: Date | null; durata: number | null; nuovi: number }>(`select fonte, count(*) filter (where stato = 'riuscita')::int as riuscite, count(*) filter (where stato = 'fallita')::int as fallite, max(finita_il) as ultima,
    round(avg(durata_ms) filter (where stato = 'riuscita'))::int as durata, coalesce(sum(nuovi), 0)::int as nuovi from letture where finita_il > $1 group by fonte`, [settimana])).map((x) => [x.fonte, x]));
  const ricerche = new Map((await ctx.db.q<{ fonte: Fonte; n: number }>(`select f.fonte, count(*)::int as n from ricerche_vive r, jsonb_array_elements_text(r.spec->'fonti') as f(fonte) where r.stato = 'attiva' group by 1`)).map((x) => [x.fonte, x.n]));
  const voci: object[] = [];
  for (const id of FONTI) {
    const f = await statoFonte(ctx, id);
    const c = connettore(id);
    const l = letture.get(id);
    const tot = (l?.riuscite ?? 0) + (l?.fallite ?? 0);
    voci.push({
      id, nome: NOME_FONTE[id], legge: c !== null || id === 'telegram', stato: f.stato, motivo: f.motivo, circuito: f.circuito, aperture: f.aperture, finoA: f.fino_a?.toISOString() ?? null,
      sospesaIl: f.sospesa_il?.toISOString() ?? null, sospesaMotivo: f.sospesa_motivo, ultimoSuccesso: f.ultimo_successo?.toISOString() ?? null, ultimaLettura: f.ultima_lettura?.toISOString() ?? null,
      ultimoErrore: f.ultimo_errore, ultimoErroreIl: f.ultimo_errore_il?.toISOString() ?? null, erroriDiFila: f.errori_di_fila, fallite: tot ? Math.round(((l?.fallite ?? 0) / tot) * 1000) / 10 : null, letture7: tot, durataMedia: l?.durata ?? null, nuovi7: l?.nuovi ?? 0,
      ricerche: ricerche.get(id) ?? 0, uso: c ? await usoOggi(ctx, id) : null, tetto: c?.pagineGiorno(ctx) ?? null, intervalloSec: c?.intervalloSec(ctx) ?? null, dettagliTetto: c?.dettagliGiorno(ctx) ?? null,
      stop: await ctx.db.q('select quando, motivo from stop_fonti where fonte = $1 order by quando desc limit 8', [id]),
    });
  }
  return voci;
}

export type Consumi = { limiteDbMb: number | null; costoWhatsApp: number | null; costoMese: number | null };
/** Quanto si consuma, contato. Gli importi compaiono solo se chi gestisce ha scritto i prezzi: qui non si inventano. */
export async function consumi(ctx: Contesto): Promise<object> {
  const mese = new Date(ctx.ora().getTime() - 30 * 86_400_000);
  const prezzi = await prezziDi(ctx);
  const messaggi = await ctx.db.q<{ tipo: string; bene: number; male: number }>('select tipo, count(*) filter (where bene)::int as bene, count(*) filter (where not bene)::int as male from invii where quando > $1 group by tipo order by 2 desc', [mese]);
  const wa = messaggi.find((m) => m.tipo === 'whatsapp')?.bene ?? 0;
  return {
    giorni: 30, prezzi, messaggi, stimaWhatsApp: prezzi.costoWhatsApp === null ? null : Math.round(wa * prezzi.costoWhatsApp * 100) / 100,
    pagine: await ctx.db.q(`select fonte, sum(pagine)::int as pagine, sum(dettagli)::int as dettagli, max(pagine)::int as massimo from uso_fonti where giorno > ($1::timestamptz)::date group by fonte order by 2 desc`, [mese]),
    tabelle: await ctx.db.q(`select c.relname as nome, pg_total_relation_size(c.oid)::bigint as byte, greatest(c.reltuples, 0)::bigint as righe from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = current_schema() and c.relkind = 'r' order by 2 desc limit 12`),
    db: (await numeri(ctx)).dbByte, processo: { ...lavorato(), memoriaMb: Math.round(process.memoryUsage.rss() / 1048576), accesoDaMin: Math.round(process.uptime() / 60) },
  };
}
export async function prezziDi(ctx: Contesto): Promise<Consumi> {
  let x: Record<string, unknown> = {};
  try { x = JSON.parse((await leggiImpostazione(ctx, 'consumi')) ?? '{}') as Record<string, unknown>; } catch { /* scritti male: come se non ci fossero */ }
  const n = (v: unknown, massimo: number): number | null => (typeof v === 'number' && v >= 0 && v <= massimo ? v : null);
  return { limiteDbMb: Number(await leggiImpostazione(ctx, 'limite_db_mb')) || null, costoWhatsApp: n(x.costoWhatsApp, 10), costoMese: n(x.costoMese, 100_000) };
}
