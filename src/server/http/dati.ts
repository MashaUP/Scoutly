// Le letture dell'interfaccia. Ogni domanda parte dall'utente: niente arriva da un id senza controllare di chi è.
// eBay resta fuori da prezzi medi, andamenti, occasioni, confronti ed esportazioni: lo chiede la sua licenza (docs/SITE_NOTES.md).

import { fasceDelGiorno, giornoLocale, lettureAlGiorno } from '../../condiviso/orari.ts';
import { ACCESSO, FONTI, NOME_FONTE, SOGLIA, type Accesso, type Connessione, type Corrispondenza, type Disponibilita, type Esito, type Fonte, type Motivo, type Priorita, type Spec, type StatoMercato } from '../../condiviso/tipi.ts';
import { aggiornaSpec } from '../../condiviso/spec.ts';
import { parole } from '../../condiviso/testo.ts';
import { leggiImpostazione, type Contesto } from '../contesto.ts';
import { accesa as bandieraAccesa } from '../gestione/bandiere.ts';
import { chiusaIl } from '../motore/notifiche.ts';
import { connettore, FONTI_LETTE } from '../fonti/connettori.ts';
import { statoFonte, usoOggi } from '../motore/fonti.ts';
import { pagineRicerche, ritmo } from '../motore/ricerche.ts';
import type { Utente } from './accesso.ts';

export type StatoTrovato = 'nuovo' | 'visto' | 'preferito' | 'ignorato' | 'acquistato';

export type Trovato = {
  id: string; ricercaId: string; ricerche: { id: string; titolo: string }[]; fonte: Fonte; titolo: string; url: string; prezzo: number | null; prezzoTotale: number | null; prezzoPrima: number | null; valuta: string;
  marca: string | null; taglia: string | null; condizione: string | null; foto: string | null; esito: Esito; corrispondenza: Corrispondenza; punti: number; motivi: Motivo[]; etichette: string[];
  iniziale: boolean; ribasso: boolean; trovatoIl: string; visto: boolean; salvato: boolean; nonCentra: boolean; parolaEsclusa: string | null;
  ignorato: boolean; acquistato: boolean; tag: string[]; stato: StatoTrovato; priorita: Priorita | null;
  disponibilita: Disponibilita | null; disponibilitaIl: string | null; pubblicatoIl: string | null; luogo: string | null; vendita: 'asta' | 'subito' | null;
  /** Ultima volta che il marketplace l'ha mostrato. Per eBay è l'ora dei dati, da dire accanto all'annuncio. */
  aggiornatoIl: string;
  /** Prezzo molto sotto la mediana di almeno 8 annunci simili della stessa ricerca (mai per eBay). */
  occasione: { mediana: number; n: number } | null;
  /** La mediana della ricerca, anche quando non è un'occasione: serve al voto. */
  riferimento: { mediana: number; n: number } | null;
  nota: string | null; passo: 'da_valutare' | 'contattato' | null; archiviato: boolean; prezzoSalvato: number | null; salvatoIl: string | null;
  /** Seguito da un link, o rimasto da una ricerca eliminata: nessuna ricerca lo ha portato. */
  seguito: boolean;
  /** L'ultima volta che la pagina non ha risposto, se è più recente dell'ultima verifica: non vuol dire venduto. */
  irraggiungibileIl: string | null;
};

const PRIORITA_SQL = (r: string): string => `case when ${r}.esito = 'scartato' then null when ${r}.punti >= ${SOGLIA.stretto} then 'alta' when ${r}.punti >= ${SOGLIA.equilibrato} then 'media' else 'bassa' end`;
const STATO_SQL = (r: string): string => `case when ${r}.acquistato_il is not null then 'acquistato' when ${r}.ignorato_il is not null then 'ignorato' when ${r}.salvato_il is not null then 'preferito' when ${r}.visto_il is null and not ${r}.iniziale then 'nuovo' else 'visto' end`;

const CAMPI = (r = 'r'): string => `${r}.id, ${r}.ricerca_id as "ricercaId", a.fonte, a.titolo, a.url, a.prezzo, a.prezzo_totale as "prezzoTotale", a.prezzo_prima as "prezzoPrima", a.valuta, a.marca, a.taglia, a.condizione, a.foto,
  ${r}.esito, ${r}.corrispondenza, ${r}.punti, ${r}.motivi, ${r}.etichette, ${r}.iniziale, ${r}.ribasso, ${r}.trovato_il as "trovatoIl", ${r}.visto_il is not null as visto, ${r}.salvato_il is not null as salvato,
  ${r}.non_centra_il is not null as "nonCentra", ${r}.parola_esclusa as "parolaEsclusa", ${r}.ignorato_il is not null as ignorato, ${r}.acquistato_il is not null as acquistato, ${r}.tag,
  ${r}.nota, ${r}.passo, ${r}.archiviato_il is not null as archiviato, ${r}.prezzo_salvato as "prezzoSalvato", ${r}.salvato_il as "salvatoIl",
  case when a.irraggiungibile_il > coalesce(a.disponibilita_il, a.ricontrollato_il) then a.irraggiungibile_il end as "irraggiungibileIl",
  ${STATO_SQL(r)} as stato, ${PRIORITA_SQL(r)} as priorita, a.disponibilita, a.disponibilita_il as "disponibilitaIl", a.pubblicato_il as "pubblicatoIl", a.luogo, a.vendita, a.ricontrollato_il as "aggiornatoIl",
  ${r}.urgente`;

export type Vista = 'nuovi' | 'urgenti' | 'avvisi' | 'controllare' | 'scartati' | 'preferiti' | 'tutti' | 'ignorati' | 'acquistati' | 'archiviati' | 'annotati';
/** Quello che sta negli elenchi di tutti i giorni: non scartato, non archiviato. */
const VIVO = 'r.non_centra_il is null and r.ignorato_il is null and r.archiviato_il is null';
const VISTE: Record<Vista, string> = {
  nuovi: `r.esito = 'avviso' and not r.iniziale and r.visto_il is null and ${VIVO}`,
  // Gli urgenti ancora da guardare: quelli che fanno suonare il telefono finché non li vedi.
  urgenti: `r.urgente and r.esito = 'avviso' and r.visto_il is null and r.salvato_il is null and r.acquistato_il is null and ${VIVO}`,
  avvisi: `r.esito = 'avviso' and ${VIVO}`,
  controllare: `r.esito = 'controllare' and ${VIVO}`,
  scartati: `(r.esito = 'scartato' or r.non_centra_il is not null)`,
  // La watchlist: tutto quello che segui, anche se la ricerca non c'è più.
  preferiti: 'r.salvato_il is not null and r.archiviato_il is null',
  tutti: `r.esito <> 'scartato' and ${VIVO}`,
  ignorati: 'r.ignorato_il is not null',
  acquistati: 'r.acquistato_il is not null',
  archiviati: 'r.archiviato_il is not null',
  annotati: 'r.nota is not null',
};
export const eVista = (v: string): v is Vista => Object.hasOwn(VISTE, v);

export type Ordine = 'recenti' | 'prezzo' | '-prezzo' | 'pubblicazione' | 'priorita' | 'convenienza';
export const eOrdine = (v: string): v is Ordine => ['recenti', 'prezzo', '-prezzo', 'pubblicazione', 'priorita', 'convenienza'].includes(v);

export type Filtri = {
  vista: Vista; ricerca?: string | null; fonte?: string | null; prima?: Segno | null; n?: number;
  /** Ricerca globale: parole nel titolo. */
  testo?: string | null; prezzoDa?: number | null; prezzoA?: number | null; tag?: string | null; priorita?: Priorita | null;
  stato?: StatoTrovato | 'non_disponibile' | 'da_valutare' | 'contattato' | 'ribassato' | null; ordine?: Ordine;
  /** Solo questi annunci (il confronto). */
  ids?: string[] | null; soloOccasioni?: boolean; gruppo?: string | null; offset?: number;
  /** Per l'esportazione: la licenza di eBay non la permette. */
  senzaEbay?: boolean;
};

/** Da dove riprendere l'elenco. Gli annunci di una stessa lettura hanno la stessa ora: senza punti e id la pagina dopo ne salterebbe. */
export type Segno = { quando: string; punti: number; id: string };
export const leggiSegno = (v: string | undefined): Segno | null => {
  const [quando, punti, id] = (v ?? '').split('_');
  return quando && !Number.isNaN(Date.parse(quando)) && /^\d{1,3}$/.test(punti ?? '') && /^[0-9a-f-]{36}$/i.test(id ?? '') ? { quando, punti: Number(punti), id: id! } : null;
};

/** Mediana e numero di annunci giusti per ogni ricerca negli ultimi 60 giorni, eBay escluso: la base delle occasioni. */
const MEDIANE = `mediane as (select r.ricerca_id, percentile_cont(0.5) within group (order by a.prezzo) as mediana, count(*)::int as n from riscontri_vivi r join annunci a on a.id = r.annuncio_id
  where r.utente_id = $1 and a.fonte <> 'ebay' and r.esito in ('avviso', 'controllare') and r.non_centra_il is null and a.prezzo is not null and r.trovato_il > $2 group by r.ricerca_id)`;
const OCCASIONE = `case when a.fonte <> 'ebay' and m.n >= 8 and a.prezzo is not null and a.prezzo <= 0.75 * m.mediana then jsonb_build_object('mediana', round(m.mediana)::int, 'n', m.n) end`;
const RIFERIMENTO = `case when a.fonte <> 'ebay' and m.n >= 8 then jsonb_build_object('mediana', round(m.mediana)::int, 'n', m.n) end`;

export async function trovati(ctx: Contesto, u: Utente, f: Filtri): Promise<{ voci: Trovato[]; altri: string | null }> {
  const n = Math.min(f.offset !== undefined ? 200 : 60, Math.max(1, f.n ?? 30));
  const ordine = f.ordine ?? 'recenti';
  const quando = f.vista === 'preferiti' ? 'x.salvato_il' : f.vista === 'ignorati' ? 'x.ignorato_il' : f.vista === 'acquistati' ? 'x.acquistato_il' : f.vista === 'archiviati' ? 'x.archiviato_il' : 'x.trovato_il';
  const v: unknown[] = [u.id, new Date(ctx.ora().getTime() - 60 * 86_400_000)];
  const p = (x: unknown): string => { v.push(x); return `$${v.length}`; };
  // I preferiti di eBay scaduti (più di 6 ore senza aggiornamento) restano visibili, senza dati: solo il link.
  const dove = [VISTE[f.vista], ['preferiti', 'acquistati', 'archiviati', 'annotati'].includes(f.vista) ? `(not a.svuotato or (a.fonte = 'ebay' and a.url <> ''))` : 'not a.svuotato'];
  if (f.senzaEbay) dove.push(`a.fonte <> 'ebay'`);
  if (f.ricerca) dove.push(`r.ricerca_id = ${p(f.ricerca)}`);
  if (f.ids?.length) dove.push(`r.annuncio_id in (select annuncio_id from riscontri_vivi where utente_id = $1 and id = any(${p(f.ids)}::uuid[]))`);
  if (f.gruppo) dove.push(`r.ricerca_id in (select id from ricerche where gruppo_id = ${p(f.gruppo)})`);
  if (f.fonte) dove.push(`a.fonte = ${p(f.fonte)}`);
  if (f.testo?.trim()) for (const parola of f.testo.trim().split(/\s+/).slice(0, 6)) { const k = p(`%${parola.replace(/[%_\\]/g, (c) => `\\${c}`)}%`); dove.push(`(a.titolo ilike ${k} or r.nota ilike ${k})`); }
  if (f.prezzoDa !== null && f.prezzoDa !== undefined) dove.push(`a.prezzo >= ${p(f.prezzoDa)}`);
  if (f.prezzoA !== null && f.prezzoA !== undefined) dove.push(`a.prezzo <= ${p(f.prezzoA)}`);
  if (f.tag) dove.push(`${p(f.tag)} = any(r.tag)`);
  if (f.priorita) dove.push(`(${PRIORITA_SQL('r')}) = ${p(f.priorita)}`);
  if (f.stato === 'non_disponibile') dove.push(`a.disponibilita in ('chiuso', 'rimosso')`);
  else if (f.stato === 'da_valutare' || f.stato === 'contattato') dove.push(`r.passo = ${p(f.stato)}`);
  else if (f.stato === 'ribassato') dove.push(`a.fonte <> 'ebay' and a.prezzo < coalesce(r.prezzo_salvato, a.prezzo_prima)`);
  else if (f.stato) dove.push(`(${STATO_SQL('r')}) = ${p(f.stato)}`);
  const ordina: Record<Ordine, string> = {
    recenti: `${quando} desc, x.punti desc, x.id`, prezzo: 'a.prezzo asc nulls last, x.id', '-prezzo': 'a.prezzo desc nulls last, x.id',
    pubblicazione: 'coalesce(a.pubblicato_il, x.trovato_il) desc, x.id', priorita: `x.punti desc, ${quando} desc, x.id`,
    // Quanto costa meno degli altri della stessa ricerca; chi non ha un confronto va in fondo.
    convenienza: `case when a.fonte <> 'ebay' and m.n >= 8 and a.prezzo is not null then a.prezzo / m.mediana end asc nulls last, x.punti desc, x.id`,
  };
  // Con l'ordine di serie si riprende da un segno (gli annunci nuovi in testa non spostano le pagine); con gli altri, da un numero.
  const conSegno = ordine === 'recenti' && f.offset === undefined;
  const segno = conSegno && f.prima ? `and (${quando} < ${p(f.prima.quando)}::timestamptz or (${quando} = $${v.length}::timestamptz and (x.punti < ${p(f.prima.punti)} or (x.punti = $${v.length} and x.id > ${p(f.prima.id)}::uuid))))` : '';
  const salto = conSegno ? '' : `offset ${Math.max(0, Math.floor(f.offset ?? 0))}`;
  // Lo stesso annuncio può andare bene per due ricerche: si mostra una volta, con tutte e due.
  const righe = await ctx.db.q<Trovato & { ordine: Date }>(`with ${MEDIANE}, x as (
      select r.*, row_number() over (partition by r.annuncio_id order by r.punti desc, r.trovato_il) as posto from riscontri_vivi r join annunci a on a.id = r.annuncio_id
      where r.utente_id = $1 and ${dove.join(' and ')})
    select ${CAMPI('x')}, ${quando} as ordine, ${OCCASIONE} as occasione, ${RIFERIMENTO} as riferimento,
      coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'titolo', s.titolo) order by s.titolo) from x y join ricerche s on s.id = y.ricerca_id where y.annuncio_id = x.annuncio_id and s.speciale is null), '[]') as ricerche,
      exists (select 1 from ricerche s where s.id = x.ricerca_id and s.speciale is not null) as seguito
    from x join annunci a on a.id = x.annuncio_id left join mediane m on m.ricerca_id = x.ricerca_id
    where x.posto = 1 ${f.soloOccasioni ? `and (${OCCASIONE}) is not null` : ''} ${segno} order by ${ordina[ordine]} limit ${n + 1} ${salto}`, v);
  const ultimo = righe.length > n ? righe[n - 1]! : null;
  const altri = ultimo && (conSegno ? `${new Date(ultimo.ordine).toISOString()}_${ultimo.punti}_${ultimo.id}` : `o:${(f.offset ?? 0) + n}`);
  return { voci: righe.slice(0, n).map(({ ordine: _o, ...t }) => t as Trovato), altri };
}

export type Confronto = { fonte: Fonte; n: number; min: number; mediana: number; max: number };
export type Fatto = { quando: string; cosa: 'trovato' | 'prezzo' | 'titolo' | 'descrizione' | 'foto' | 'disponibilita' | 'avviso' | 'irraggiungibile'; prima: string | null; dopo: string | null };
export type Gemello = { id: string; fonte: Fonte; titolo: string; prezzo: number | null; valuta: string; foto: string | null; url: string; somiglianza: number };

/** Le parole di un titolo che dicono cos'è: senza quelle di una lettera. */
const insieme = (t: string): Set<string> => new Set(parole(t).filter((x) => x.length > 1));
/** Quanto si somigliano due titoli, da 0 a 1: parole in comune sul totale. */
export function somiglianza(a: string, b: string): number {
  const x = insieme(a); const y = insieme(b);
  if (!x.size || !y.size) return 0;
  const comuni = [...x].filter((p) => y.has(p)).length;
  return comuni / (x.size + y.size - comuni);
}

export async function unTrovato(ctx: Contesto, u: Utente, id: string): Promise<{
  voce: Trovato; prezzi: { min: number; max: number; n: number } | null; simili: Trovato[];
  storico: { quando: string; prezzo: number }[]; confronto: Confronto[]; ripubblicato: { titolo: string; url: string; vistoIl: string; prezzo: number | null } | null;
  storia: Fatto[]; gemelli: Gemello[];
} | null> {
  const ora = ctx.ora();
  const voce = await ctx.db.uno<Trovato & { annuncio_id: string }>(`with ${MEDIANE} select ${CAMPI()}, r.annuncio_id, ${OCCASIONE} as occasione, ${RIFERIMENTO} as riferimento, s.speciale is not null as seguito,
      coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'titolo', q.titolo) order by q.titolo) from riscontri_vivi y join ricerche q on q.id = y.ricerca_id where y.annuncio_id = r.annuncio_id and y.utente_id = $1 and y.esito <> 'scartato' and q.speciale is null), '[]') as ricerche
    from riscontri_vivi r join annunci a on a.id = r.annuncio_id join ricerche s on s.id = r.ricerca_id left join mediane m on m.ricerca_id = r.ricerca_id where r.id = $3 and r.utente_id = $1`, [u.id, new Date(ora.getTime() - 60 * 86_400_000), id]);
  if (!voce) return null;
  const { annuncio_id: annuncio, ...v } = voce;
  if (!v.ricerche.length && !v.seguito) v.ricerche = await ctx.db.q('select id, titolo from ricerche where id = $1', [v.ricercaId]);
  const ebay = v.fonte === 'ebay';
  // Prezzi chiesti adesso da chi vende, non prezzi di vendita.
  const p = ebay ? null : await ctx.db.uno<{ min: number | null; max: number | null; n: number }>(`select min(a.prezzo) as min, max(a.prezzo) as max, count(*)::int as n from riscontri_vivi r join annunci a on a.id = r.annuncio_id
    where r.ricerca_id = $1 and r.esito = 'avviso' and r.non_centra_il is null and a.prezzo is not null and a.fonte <> 'ebay' and a.ricontrollato_il > $2`, [v.ricercaId, new Date(ora.getTime() - 3 * 86_400_000)]);
  const simili = v.seguito ? [] : await ctx.db.q<Trovato>(`select ${CAMPI()}, '[]'::jsonb as ricerche, null::jsonb as occasione, null::jsonb as riferimento, false as seguito from riscontri_vivi r join annunci a on a.id = r.annuncio_id
    where r.ricerca_id = $1 and r.id <> $2 and r.esito = 'avviso' and r.non_centra_il is null and r.ignorato_il is null and not a.svuotato order by r.trovato_il desc, r.punti desc limit 4`, [v.ricercaId, id]);
  const storico = ebay ? [] : await ctx.db.q<{ quando: string; prezzo: number }>('select quando, prezzo from prezzi_annunci where annuncio_id = $1 order by quando limit 100', [annuncio]);
  // Confronto tra marketplace sulla stessa ricerca, ultimi 30 giorni; eBay escluso.
  const confronto = ebay ? [] : await ctx.db.q<Confronto>(`select a.fonte, count(*)::int as n, min(a.prezzo) as min, round(percentile_cont(0.5) within group (order by a.prezzo))::int as mediana, max(a.prezzo) as max
    from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.ricerca_id = $1 and a.fonte <> 'ebay' and r.esito in ('avviso', 'controllare') and r.non_centra_il is null and a.prezzo is not null and r.trovato_il > $2
    group by a.fonte having count(*) >= 2 order by a.fonte`, [v.ricercaId, new Date(ora.getTime() - 30 * 86_400_000)]);
  // Forse ripubblicato: stesso marketplace, stesso titolo, prezzo vicino, visto prima e poi sparito. È solo un indizio: non si unisce niente.
  const rip = await ctx.db.uno<{ titolo: string; url: string; vistoIl: string; prezzo: number | null }>(`select b.titolo, b.url, b.visto_il as "vistoIl", b.prezzo from annunci a join annunci b on b.fonte = a.fonte and b.id <> a.id
    and lower(b.titolo) = lower(a.titolo) and not b.svuotato and b.visto_il < a.visto_il and b.ricontrollato_il < a.visto_il
    and (a.prezzo is null or b.prezzo is null or abs(b.prezzo - a.prezzo) <= greatest(100, a.prezzo * 0.15)) where a.id = $1 and a.fonte <> 'ebay' order by b.visto_il desc limit 1`, [annuncio]);
  return { voce: v, prezzi: p && p.n > 1 ? { min: p.min!, max: p.max!, n: p.n } : null, simili, storico, confronto, ripubblicato: rip, storia: await storiaDi(ctx, u, annuncio, v), gemelli: ebay ? [] : await gemelliDi(ctx, u, annuncio, v) };
}

/** Cosa è successo a questo annuncio, dal primo giorno: solo fatti registrati, nell'ordine in cui sono avvenuti. */
async function storiaDi(ctx: Contesto, u: Utente, annuncio: string, v: Trovato): Promise<Fatto[]> {
  const prezzi = v.fonte === 'ebay' ? [] : await ctx.db.q<{ quando: Date; prezzo: number; prima: number | null }>('select quando, prezzo, lag(prezzo) over (order by quando) as prima from prezzi_annunci where annuncio_id = $1 order by quando limit 200', [annuncio]);
  const cambi = await ctx.db.q<{ quando: Date; cosa: Fatto['cosa']; prima: string | null; dopo: string | null }>('select quando, cosa, prima, dopo from modifiche_annunci where annuncio_id = $1 order by quando desc limit 100', [annuncio]);
  const avvisi = await ctx.db.q<{ quando: Date; tipo: string }>(`select distinct on (date_trunc('minute', v.inviato_il)) v.inviato_il as quando, c.tipo from avvisi v join canali c on c.id = v.canale_id where v.annuncio_id = $1 and v.utente_id = $2 and v.inviato_il is not null order by date_trunc('minute', v.inviato_il) limit 20`, [annuncio, u.id]);
  const iso = (d: Date): string => d.toISOString();
  const fatti: Fatto[] = [
    { quando: new Date(v.trovatoIl).toISOString(), cosa: 'trovato', prima: null, dopo: v.ricerche.map((r) => r.titolo).join(', ') || null },
    ...prezzi.filter((p) => p.prima !== null).map((p): Fatto => ({ quando: iso(p.quando), cosa: 'prezzo', prima: String(p.prima), dopo: String(p.prezzo) })),
    ...cambi.map((c): Fatto => ({ quando: iso(c.quando), cosa: c.cosa, prima: c.prima, dopo: c.dopo })),
    ...avvisi.map((a): Fatto => ({ quando: iso(a.quando), cosa: 'avviso', prima: null, dopo: a.tipo })),
    ...(v.irraggiungibileIl ? [{ quando: new Date(v.irraggiungibileIl).toISOString(), cosa: 'irraggiungibile' as const, prima: null, dopo: null }] : []),
  ];
  return fatti.sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, 60);
}

/** Forse lo stesso oggetto su un altro marketplace: titoli molto simili e prezzo vicino. Si propone, non si unisce mai niente. */
async function gemelliDi(ctx: Contesto, u: Utente, annuncio: string, v: Trovato): Promise<Gemello[]> {
  if (v.prezzo === null) return [];
  const righe = await ctx.db.q<Omit<Gemello, 'somiglianza'>>(`select distinct on (a.id) r.id, a.fonte, a.titolo, a.prezzo, a.valuta, a.foto, a.url from riscontri_vivi r join annunci a on a.id = r.annuncio_id
    where r.utente_id = $1 and a.id <> $2 and a.fonte <> $3 and a.fonte <> 'ebay' and not a.svuotato and coalesce(a.disponibilita, '') not in ('chiuso', 'rimosso') and a.prezzo between $4 and $5 and r.trovato_il > $6 order by a.id, r.punti desc limit 400`,
  [u.id, annuncio, v.fonte, Math.floor(v.prezzo * 0.75), Math.ceil(v.prezzo * 1.33), new Date(ctx.ora().getTime() - 60 * 86_400_000)]);
  return righe.map((r) => ({ ...r, somiglianza: Math.round(somiglianza(v.titolo, r.titolo) * 100) / 100 })).filter((r) => r.somiglianza >= 0.6).sort((a, b) => b.somiglianza - a.somiglianza).slice(0, 4);
}

export type RigaRicerca = {
  id: string; titolo: string; spec: Spec; stato: 'attiva' | 'pausa'; problema: string | null; orari: number[] | null; intervallo: number | null; ore: number[]; ogni: number; giri: number | null; canali: string[]; scadeIl: string | null; creataIl: string;
  nuovi: number; trovati: number; controllare: number; ultimo: string | null; prossimo: string | null; pronta: boolean; forsePersi: boolean; filtri: string[]; foto: string | null;
  gruppo: { id: string; nome: string } | null; notifiche: boolean; perFonte: Partial<Record<Fonte, string>>; attese: number;
  preferita: boolean; priorita: number; avvisaSe: 'tutti' | 'occasioni' | null; archiviata: boolean; modificataIl: string;
  /** Una ricerca in comune: il proprio ruolo e con quante altre persone. */
  collabora: { ruolo: 'proprietario' | 'editore' | 'lettore'; persone: number } | null;
};

export async function ricerche(ctx: Contesto, u: Utente, id: string | null = null): Promise<RigaRicerca[]> {
  const voci = await ctx.db.q<RigaRicerca>(`select r.id, r.titolo, r.spec, r.stato, r.problema, r.orari, r.intervallo, coalesce(r.orari, $3::smallint[]) as ore, coalesce(r.intervallo, $4::smallint) as ogni, r.scade_il as "scadeIl", r.creata_il as "creataIl",
      r.preferita, r.priorita, r.avvisa_se as "avvisaSe", r.archiviata_il is not null as archiviata, r.modificata_il as "modificataIl",
      case when r.collabora_id is null then null else jsonb_build_object('ruolo', r.collabora_ruolo, 'persone', (select count(*)::int from ricerche_vive k where k.collabora_id = r.collabora_id and k.id <> r.id)) end as collabora,
      r.notifiche, case when g.id is null then null else jsonb_build_object('id', g.id, 'nome', g.nome) end as gruppo,
      coalesce((select array_agg(canale_id::text) from ricerche_canali where ricerca_id = r.id), '{}') as canali,
      (select count(*)::int from riscontri_vivi x where x.ricerca_id = r.id and x.esito = 'avviso' and not x.iniziale and x.non_centra_il is null and x.ignorato_il is null and x.archiviato_il is null and x.visto_il is null) as nuovi,
      (select count(*)::int from riscontri_vivi x where x.ricerca_id = r.id and x.esito = 'avviso' and x.non_centra_il is null and x.ignorato_il is null) as trovati,
      (select count(*)::int from riscontri_vivi x where x.ricerca_id = r.id and x.esito = 'controllare' and x.non_centra_il is null and x.ignorato_il is null) as controllare,
      (select count(*)::int from attese_descrizione d where d.ricerca_id = r.id) as attese,
      coalesce((select jsonb_object_agg(q.fonte, q.ultimo) from (select q.fonte, max(q.ultimo_il) as ultimo from ricerche_piani rp join piani q on q.id = rp.piano_id where rp.ricerca_id = r.id and q.ultimo_il is not null group by q.fonte) q), '{}')
        || coalesce((select jsonb_build_object('telegram', t.letto_il) from telegram_account t where t.utente_id = r.utente_id and t.letto_il is not null), '{}') as "perFonte",
      p.ultimo, p.prossimo, coalesce(p.pronta, true) as pronta, coalesce(p.persi, false) as "forsePersi",
      coalesce((select array_agg(distinct f->>'nome') from ricerche_piani rp join piani q on q.id = rp.piano_id, jsonb_array_elements(q.filtri) f where rp.ricerca_id = r.id and f->>'chiave' not in ('query', 'priceTo', 'priceFrom')), '{}') as filtri,
      (select a.foto from riscontri_vivi x join annunci a on a.id = x.annuncio_id where x.ricerca_id = r.id and x.esito = 'avviso' and a.foto is not null and not a.svuotato order by x.trovato_il desc, x.punti desc limit 1) as foto
    from ricerche_vive r left join gruppi g on g.id = r.gruppo_id
    left join lateral (select max(q.ultimo_il) as ultimo, min(q.prossimo_il) as prossimo, bool_and(rp.avviata_il is not null) as pronta, bool_or(q.forse_persi) as persi
      from ricerche_piani rp join piani q on q.id = rp.piano_id where rp.ricerca_id = r.id) p on true
    where r.utente_id = $1 and ($2::uuid is null or r.id = $2) order by g.ordine nulls last, g.nome nulls last, r.ordine, r.creata_il desc`, [u.id, id, u.orari, u.intervallo]);
  // Se il tetto di un marketplace non basta per tutte, chi chiede di più lo deve sapere.
  const giri = new Map<string, number | null>();
  for (const f of FONTI_LETTE) giri.set(f, (await ritmo(ctx.db, f, pagineRicerche(ctx, f))).giri);
  return voci.map((r) => {
    const spec = aggiornaSpec(r.spec);
    const tetti = spec.fonti.map((f) => giri.get(f) ?? null).filter((g): g is number => g !== null && lettureAlGiorno(r.ore, r.ogni) > g);
    return { ...r, spec, giri: tetti.length ? Math.min(...tetti) : null };
  });
}

export type StatoMarketplace = {
  id: Fonte; nome: string; accesso: Accesso; stato: string; statoMercato: StatoMercato; motivo: string | null; finoA: string | null; accesa: boolean; ultima: string | null; nota: string;
  oggi: number | null; tetto: number | null; dettagliFermi: string | null;
  /** Solo Subito: gli avvisi email inoltrati, che arrivano anche quando le pagine sono rifiutate. */
  email: { ultima: string | null } | null;
  /** Solo Telegram: quanti gruppi sono scelti e quanti non si leggono più. */
  gruppi: { scelti: number; guasti: number } | null;
  connessione: Connessione;
  /** La prossima lettura per le ricerche di questa persona. */
  prossima: string | null;
  /** Ultimi sette giorni: letture riuscite e fallite per le sue ricerche, annunci trovati. */
  settimana: { riuscite: number; fallite: number; trovati: number };
  ultimoErrore: { testo: string; quando: string } | null;
  /** Quante volte di fila il marketplace ha rifiutato, e quando si riprova con una lettura sola. */
  stop: { aperture: number; riprovaIl: string | null } | null;
  /** Secondi tra una pagina e l'altra. */
  intervalloSec: number | null;
};

/** Lo stato di ogni marketplace, come chiesto: attivo, in pausa, sta controllando, non disponibile, errore, accesso da rifare, non configurato. */
export async function marketplace(ctx: Contesto, u: Utente): Promise<StatoMarketplace[]> {
  const servizi = await ctx.servizi();
  const voci: StatoMarketplace[] = [];
  const settimana = new Date(ctx.ora().getTime() - 7 * 86_400_000);
  const letture = new Map((await ctx.db.q<{ fonte: Fonte; riuscite: number; fallite: number }>(`select l.fonte, count(distinct l.id) filter (where l.stato = 'riuscita')::int as riuscite, count(distinct l.id) filter (where l.stato = 'fallita')::int as fallite
    from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and l.finita_il > $2 group by l.fonte`, [u.id, settimana])).map((x) => [x.fonte, x]));
  const trovatiQui = new Map((await ctx.db.q<{ fonte: Fonte; n: number }>(`select a.fonte, count(distinct a.id)::int as n from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and r.esito = 'avviso' and not r.iniziale and r.trovato_il > $2 group by a.fonte`, [u.id, settimana])).map((x) => [x.fonte, x.n]));
  const prossime = new Map((await ctx.db.q<{ fonte: Fonte; quando: Date | null }>(`select p.fonte, min(p.prossimo_il) as quando from piani p join ricerche_piani rp on rp.piano_id = p.id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and r.stato = 'attiva' group by p.fonte`, [u.id])).map((x) => [x.fonte, x.quando]));
  for (const id of FONTI) {
    if (id === 'wallapop' && !(await bandieraAccesa(ctx, 'WALLAPOP_ENABLED'))) continue;
    const f = await statoFonte(ctx, id);
    const c = connettore(id);
    const accesa = !u.fonti_spente.includes(id);
    const inCorso = c ? (await ctx.db.uno<{ n: number }>(`select count(*)::int as n from letture where fonte = $1 and stato = 'in_corso'`, [id]))!.n > 0 : false;
    // Subito ha una seconda strada: le email inoltrate. Se arrivano, Subito funziona anche con le pagine rifiutate.
    const posta = id === 'subito' && servizi.gmail ? await ctx.db.uno<{ ultima: Date | null; qualsiasi: Date | null }>(`select max(ricevuta_il) filter (where tipo = 'annunci') as ultima, max(ricevuta_il) as qualsiasi
      from posta where utente_id = $1 and tipo in ('annunci', 'conferma', 'non_riconosciuta') and ricevuta_il > $2`, [u.id, new Date(ctx.ora().getTime() - 30 * 86_400_000)]) : null;
    const email = posta?.qualsiasi ? { ultima: posta.ultima?.toISOString() ?? null } : null;
    // Telegram non legge pagine: dipende dall'app di chi gestisce, dall'account della persona e dai gruppi scelti.
    const tg = id === 'telegram' ? await ctx.db.uno<{ stato: string; motivo: string | null; letto_il: Date | null; scelti: number; guasti: number }>(`select a.stato, a.motivo, a.letto_il,
        (select count(*)::int from telegram_chat c where c.utente_id = a.utente_id) as scelti, (select count(*)::int from telegram_chat c where c.utente_id = a.utente_id and c.errore is not null) as guasti
      from telegram_account a where a.utente_id = $1`, [u.id]) : null;
    let statoMercato: StatoMercato;
    let motivoTelegram: string | null = null;
    const stato: string = f.stato;
    if (id === 'telegram') {
      if (!servizi.telegramApp) { statoMercato = 'non_configurato'; motivoTelegram = 'Chi gestisce Scoutly deve prima registrare l\'app Telegram.'; }
      else if (!accesa) statoMercato = 'in_pausa';
      else if (!tg) { statoMercato = 'non_configurato'; motivoTelegram = 'Collega il tuo account Telegram e scegli i gruppi.'; }
      else if (tg.stato === 'da_rifare') { statoMercato = 'autenticazione'; motivoTelegram = tg.motivo ?? 'Telegram ha chiuso l\'accesso di Scoutly: collegalo di nuovo.'; }
      else if (!tg.scelti) { statoMercato = 'non_configurato'; motivoTelegram = 'Scegli i gruppi da leggere.'; }
      else if (tg.motivo) { statoMercato = 'errore'; motivoTelegram = tg.motivo; }
      else statoMercato = 'attivo';
      if (f.stato === 'spenta') { statoMercato = 'spento'; motivoTelegram = f.motivo; }
    } else if (f.stato === 'spenta') statoMercato = 'spento';
    else if (id === 'wallapop') statoMercato = 'solo_link';
    else if (!accesa) statoMercato = 'in_pausa';
    else if (f.dati.autenticazione) statoMercato = 'autenticazione';
    else if (f.stato === 'ferma' || f.stato === 'manuale') statoMercato = email ? 'attivo' : 'non_disponibile';
    else if (f.stato === 'pausa') statoMercato = /numero di letture|pagine di oggi/.test(f.motivo ?? '') ? 'in_pausa' : 'errore';
    else if (inCorso) statoMercato = 'in_esecuzione';
    else statoMercato = f.errori_di_fila > 0 ? 'errore' : 'attivo';
    const connessione: Connessione = id === 'telegram' ? (!servizi.telegramApp ? 'da_configurare' : !tg ? 'da_collegare' : tg.stato === 'da_rifare' ? 'da_rifare' : 'collegato')
      : f.dati.autenticazione ? 'da_rifare' : id === 'ebay' && servizi.ebay ? 'collegato' : 'non_serve';
    const mie = letture.get(id);
    const uso = c ? await usoOggi(ctx, id) : null;
    const minuti = Math.round(ctx.cfg.gruppiTelegram.ogniSec / 60);
    voci.push({
      id, nome: NOME_FONTE[id], accesso: id === 'ebay' ? (servizi.ebay ? 'api' : 'pagina') : ACCESSO[id], stato, statoMercato,
      motivo: id === 'telegram' ? motivoTelegram : id === 'subito' && f.errori_di_fila > 0 ? f.motivo : (f.stato === 'attiva' && !f.dati.autenticazione ? null : f.motivo), finoA: id === 'telegram' ? null : f.fino_a?.toISOString() ?? null,
      accesa, ultima: id === 'telegram' ? tg?.letto_il?.toISOString() ?? null : f.ultimo_successo?.toISOString() ?? null,
      nota: {
        vinted: 'Cerca da solo, negli orari scelti', ebay: servizi.ebay ? 'Cerca con l\'interfaccia ufficiale di eBay' : 'Cerca da solo, negli orari scelti', subito: 'Cerca da solo, negli orari scelti',
        telegram: `Legge i gruppi che hai scelto ${minuti <= 1 ? 'ogni minuto' : `ogni ${minuti} minuti`}`, wallapop: 'Prepara la ricerca: la apri tu su Wallapop',
      }[id],
      oggi: uso?.pagine ?? null, tetto: c?.pagineGiorno(ctx) ?? null,
      dettagliFermi: typeof f.dati.dettagli_fermi_fino === 'string' && Date.parse(f.dati.dettagli_fermi_fino) > ctx.ora().getTime() ? String(f.dati.dettagli_motivo ?? 'Pagine degli annunci sospese fino a domani') : null,
      email, gruppi: tg ? { scelti: tg.scelti, guasti: tg.guasti } : null, connessione,
      prossima: accesa && f.stato === 'attiva' ? prossime.get(id)?.toISOString() ?? null : null,
      settimana: { riuscite: mie?.riuscite ?? 0, fallite: mie?.fallite ?? 0, trovati: trovatiQui.get(id) ?? 0 },
      ultimoErrore: f.ultimo_errore && f.ultimo_errore_il ? { testo: f.ultimo_errore, quando: f.ultimo_errore_il.toISOString() } : null,
      stop: f.circuito === 'chiuso' ? null : { aperture: f.aperture, riprovaIl: f.fino_a?.toISOString() ?? null },
      intervalloSec: c?.intervalloSec(ctx) ?? null,
    });
  }
  return voci;
}

export async function dashboard(ctx: Contesto, u: Utente, giorni: number): Promise<object> {
  const ora = ctx.ora();
  const settimana = new Date(ora.getTime() - 7 * 86_400_000);
  const numeri = await ctx.db.uno(`select
      (select count(*)::int from ricerche_vive where utente_id = $1 and stato = 'attiva' and archiviata_il is null) as "ricercheAttive",
      (select count(*)::int from ricerche_vive where utente_id = $1 and stato = 'pausa' and archiviata_il is null) as "ricercheInPausa",
      (select count(distinct annuncio_id)::int from riscontri_vivi r where utente_id = $1 and ${VISTE.nuovi}) as "alertNuovi",
      (select count(distinct annuncio_id)::int from riscontri_vivi where utente_id = $1 and esito = 'avviso' and not iniziale and trovato_il > $2) as "alertSettimana",
      (select count(distinct annuncio_id)::int from riscontri_vivi r where utente_id = $1 and ${VISTE.tutti}) as trovati,
      (select count(distinct annuncio_id)::int from riscontri_vivi r where utente_id = $1 and not iniziale and trovato_il > $2 and ${VISTE.tutti}) as "trovatiSettimana",
      (select count(distinct annuncio_id)::int from riscontri_vivi where utente_id = $1 and salvato_il is not null and archiviato_il is null) as preferiti,
      (select count(distinct annuncio_id)::int from riscontri_vivi where utente_id = $1 and salvato_il > $2) as "preferitiSettimana",
      (select count(distinct annuncio_id)::int from riscontri_vivi where utente_id = $1 and ignorato_il is not null) as ignorati,
      (select count(distinct r.annuncio_id)::int from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and r.salvato_il is not null and r.archiviato_il is null and a.fonte <> 'ebay' and a.prezzo < r.prezzo_salvato) as ribassati,
      (select count(distinct annuncio_id)::int from riscontri_vivi where utente_id = $1 and acquistato_il is not null) as acquistati,
      (select count(distinct l.id)::int from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato = 'fallita' and l.finita_il > $3) as "erroriOggi"`,
  [u.id, settimana, new Date(ora.getTime() - 86_400_000)]);
  const canali = await ctx.db.q<{ tipo: string; stato: string; etichetta: string; motivo: string | null }>('select tipo, stato, etichetta, motivo from canali where utente_id = $1', [u.id]);
  // Il riquadro degli avvisi non partiti si chiude con la X e torna solo per fatti venuti dopo: la chiusura sta nel conto, non nel browser.
  const chiuso = await chiusaIl(ctx.db, u.id, 'avvisi-falliti');
  const dueGiorni = new Date(ora.getTime() - 2 * 86_400_000);
  const falliti = await ctx.db.q<{ n: number; tipo: string; motivo: string | null }>(`select count(*)::int as n, c.tipo, max(a.errore) as motivo from avvisi a join canali c on c.id = a.canale_id
    where a.utente_id = $1 and a.stato = 'fallito' and a.archiviato_il is null and coalesce(a.fallito_il, a.creato_il) > $2 group by c.tipo order by 1 desc`, [u.id, chiuso && chiuso > dueGiorni ? chiuso : dueGiorni]);
  const prossimo = await ctx.db.uno<{ quando: Date | null; incorso: boolean | null }>(`select min(p.prossimo_il) as quando, bool_or(p.in_corso_da is not null) as incorso from piani p join ricerche_piani rp on rp.piano_id = p.id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and r.stato = 'attiva'`, [u.id]);
  const battito = await leggiImpostazione(ctx, 'battito');
  const mercati = await marketplace(ctx, u);
  const giri = (await ritmo(ctx.db, 'vinted', pagineRicerche(ctx, 'vinted'))).giri;
  return {
    numeri: { ...numeri, mercatiAttivi: mercati.filter((m) => m.accesa && ['attivo', 'in_esecuzione', 'solo_link'].includes(m.statoMercato)).length },
    andamento: await andamento(ctx, u, giorni), giornata: await giornata(ctx, u), prossimo: prossimo?.quando ?? null, inCorso: prossimo?.incorso === true,
    marketplace: mercati, ultimi: (await trovati(ctx, u, { vista: 'avvisi', n: 6 })).voci, watchlist: (await trovati(ctx, u, { vista: 'preferiti', n: 4 })).voci,
    preferite: await ctx.db.q(`select r.id, r.titolo, r.stato, (select count(*)::int from riscontri_vivi x where x.ricerca_id = r.id and x.esito = 'avviso' and not x.iniziale and x.visto_il is null and x.non_centra_il is null and x.ignorato_il is null and x.archiviato_il is null) as nuovi
      from ricerche_vive r where r.utente_id = $1 and r.preferita and r.archiviata_il is null order by r.ordine, r.creata_il desc limit 8`, [u.id]),
    canali: { telegram: canali.some((c) => ['telegram', 'gruppo'].includes(c.tipo) && c.stato === 'attivo'), email: canali.filter((c) => c.tipo === 'email' && c.stato === 'attivo').length, browser: canali.some((c) => c.tipo === 'browser' && c.stato === 'attivo'), guasti: canali.filter((c) => c.stato === 'guasto').map((c) => ({ tipo: c.tipo, etichetta: c.etichetta, motivo: c.motivo })) },
    avvisiFalliti: falliti.reduce((n, f) => n + f.n, 0), falliti, giri, lavoroVivo: battito !== null && ora.getTime() - Date.parse(battito) < 120_000,
    pausaAvvisi: u.notifiche_ferme_fino && u.notifiche_ferme_fino > ora ? u.notifiche_ferme_fino.toISOString() : null,
  };
}

/** Annunci giusti trovati e avvisi, giorno per giorno nel fuso della persona. Solo quelli usciti dopo l'attivazione. */
export async function andamento(ctx: Contesto, u: Utente, giorni: number, senzaEbay = false): Promise<{ giorno: string; trovati: number; dubbi: number }[]> {
  const ora = ctx.ora();
  const righe = await ctx.db.q<{ giorno: string; trovati: number; dubbi: number }>(`select to_char(r.trovato_il at time zone $2, 'YYYY-MM-DD') as giorno, count(distinct r.annuncio_id) filter (where r.esito = 'avviso')::int as trovati, count(distinct r.annuncio_id) filter (where r.esito = 'controllare')::int as dubbi
    from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and not r.iniziale and r.esito <> 'scartato' and r.trovato_il > $3 and (not $4 or a.fonte <> 'ebay') group by 1`, [u.id, u.fuso, new Date(ora.getTime() - (giorni + 1) * 86_400_000), senzaEbay]);
  const per = new Map(righe.map((r) => [r.giorno, r]));
  return Array.from({ length: giorni }, (_, i) => {
    const giorno = giornoLocale(new Date(ora.getTime() - (giorni - 1 - i) * 86_400_000), u.fuso);
    return per.get(giorno) ?? { giorno, trovati: 0, dubbi: 0 };
  });
}

/** La giornata di Scoutly: per ogni fascia, se ha già guardato e quanti annunci nuovi ha trovato. */
export async function giornata(ctx: Contesto, u: Utente): Promise<{ ora: number; quando: string; letture: number; nuovi: number; passata: boolean }[]> {
  const adesso = ctx.ora();
  const altri = await ctx.db.q<{ orari: number[] | null }>(`select distinct orari from ricerche_vive where utente_id = $1 and stato = 'attiva'`, [u.id]);
  const ore = [...new Set(altri.length ? altri.flatMap((r) => r.orari ?? u.orari) : u.orari)].sort((a, b) => a - b);
  const fasce = fasceDelGiorno(ore, u.fuso, adesso);
  const letture = await ctx.db.q<{ finita_il: Date }>(`select distinct l.id, l.finita_il from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato = 'riuscita' and l.motivo = 'giro' and l.finita_il >= $2`, [u.id, fasce[0] ?? adesso]);
  const nuovi = await ctx.db.q<{ trovato_il: Date; annuncio_id: string }>(`select distinct on (annuncio_id) annuncio_id, trovato_il from riscontri_vivi where utente_id = $1 and esito = 'avviso' and not iniziale and trovato_il >= $2`, [u.id, fasce[0] ?? adesso]);
  return fasce.map((f, i) => {
    const fine = fasce[i + 1] ?? new Date(f.getTime() + 86_400_000);
    const dentro = (d: Date): boolean => d >= f && d < fine;
    return { ora: ore[i]!, quando: f.toISOString(), passata: f <= adesso, letture: letture.filter((l) => dentro(l.finita_il)).length, nuovi: nuovi.filter((n) => dentro(n.trovato_il)).length };
  });
}

/** Le statistiche. Solo dati veri delle ricerche della persona; eBay non c'è, come chiede la sua licenza. */
export async function analytics(ctx: Contesto, u: Utente, giorni: number): Promise<object> {
  const da = new Date(ctx.ora().getTime() - giorni * 86_400_000);
  const totali = await ctx.db.uno(`with ${MEDIANE.replaceAll('$2', '$3')} select
      (select count(*)::int from (select distinct l.id from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato = 'riuscita' and l.fonte <> 'ebay' and l.finita_il > $2) q) as letture,
      (select count(distinct l.id)::int from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato = 'fallita' and l.finita_il > $2) as fallite,
      (select count(distinct p.annuncio_id)::int from (select annuncio_id, quando, prezzo, lag(prezzo) over (partition by annuncio_id order by quando) as prima from prezzi_annunci where annuncio_id in (select annuncio_id from riscontri_vivi where utente_id = $1)) p
        where p.prezzo < p.prima and p.quando > $2 and exists (select 1 from riscontri_vivi r where r.utente_id = $1 and r.annuncio_id = p.annuncio_id and r.esito = 'avviso' and r.non_centra_il is null and p.quando >= r.trovato_il)) as ribassi,
      (select count(distinct r.annuncio_id)::int from riscontri_vivi r join annunci a on a.id = r.annuncio_id join mediane m on m.ricerca_id = r.ricerca_id
        where r.utente_id = $1 and a.fonte <> 'ebay' and not r.iniziale and r.esito = 'avviso' and r.non_centra_il is null and r.trovato_il > $2 and m.n >= 8 and a.prezzo <= 0.75 * m.mediana) as occasioni,
      (select coalesce(sum(quanti), 0)::int from (select distinct l.id, l.quanti from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato = 'riuscita' and l.fonte <> 'ebay' and l.finita_il > $2) q) as letti,
      (select count(distinct r.annuncio_id)::int from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and a.fonte <> 'ebay' and not r.iniziale and r.esito = 'avviso' and r.trovato_il > $2) as trovati,
      (select count(distinct r.annuncio_id)::int from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and a.fonte <> 'ebay' and not r.iniziale and r.esito = 'avviso' and r.non_centra_il is not null and r.trovato_il > $2) as "nonCentra",
      (select count(distinct r.annuncio_id)::int from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and a.fonte <> 'ebay' and not r.iniziale and r.esito = 'scartato' and r.trovato_il > $2) as scartati`, [u.id, da, new Date(ctx.ora().getTime() - 60 * 86_400_000)]);
  const perRicerca = await ctx.db.q(`select s.id, s.titolo, s.stato, count(r.id) filter (where r.esito = 'avviso' and not r.iniziale)::int as trovati, count(r.id) filter (where r.esito = 'controllare' and not r.iniziale)::int as dubbi,
      count(r.id) filter (where r.non_centra_il is not null)::int as "nonCentra", min(a.prezzo) filter (where r.esito = 'avviso' and r.non_centra_il is null) as "prezzoMin", max(a.prezzo) filter (where r.esito = 'avviso' and r.non_centra_il is null) as "prezzoMax",
      round(avg(a.prezzo) filter (where r.esito = 'avviso' and r.non_centra_il is null))::int as "prezzoMedio", round(percentile_cont(0.5) within group (order by a.prezzo) filter (where r.esito = 'avviso' and r.non_centra_il is null))::int as "prezzoMediano"
    from ricerche_vive s left join riscontri_vivi r on r.ricerca_id = s.id and r.trovato_il > $2 left join annunci a on a.id = r.annuncio_id and a.fonte <> 'ebay' where s.utente_id = $1 and (r.id is null or a.id is not null) group by s.id, s.titolo, s.stato order by trovati desc, s.titolo limit 50`, [u.id, da]);
  const perFonte = await ctx.db.q(`select a.fonte, count(distinct a.id) filter (where r.esito = 'avviso')::int as trovati, count(distinct a.id) filter (where r.esito = 'controllare')::int as dubbi,
      round(avg(a.prezzo) filter (where r.esito = 'avviso'))::int as "prezzoMedio" from riscontri_vivi r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and a.fonte <> 'ebay' and not r.iniziale and r.trovato_il > $2 group by a.fonte order by a.fonte`, [u.id, da]);
  // Andamento dei prezzi: mediana settimanale degli annunci giusti di ogni ricerca.
  const prezzi = await ctx.db.q(`select s.id as ricerca, s.titolo, to_char(date_trunc('week', r.trovato_il at time zone $3), 'YYYY-MM-DD') as settimana,
      round(percentile_cont(0.5) within group (order by a.prezzo))::int as mediana, count(*)::int as n
    from riscontri_vivi r join annunci a on a.id = r.annuncio_id join ricerche s on s.id = r.ricerca_id
    where r.utente_id = $1 and a.fonte <> 'ebay' and r.esito = 'avviso' and r.non_centra_il is null and a.prezzo is not null and r.trovato_il > $2 group by 1, 2, 3 order by 2, 3`, [u.id, da, u.fuso]);
  const perGruppo = await ctx.db.q(`select coalesce(g.nome, 'Senza gruppo') as gruppo, count(distinct r.annuncio_id) filter (where r.esito = 'avviso' and not r.iniziale)::int as trovati, count(distinct s.id)::int as ricerche
    from ricerche_vive s left join gruppi g on g.id = s.gruppo_id left join riscontri_vivi r on r.ricerca_id = s.id and r.trovato_il > $2 and exists (select 1 from annunci a where a.id = r.annuncio_id and a.fonte <> 'ebay')
    where s.utente_id = $1 group by 1 order by trovati desc, 1`, [u.id, da]);
  return { giorni, totali, andamento: await andamento(ctx, u, giorni, true), perRicerca, perFonte, prezzi, perGruppo, senza: ['ebay'] };
}
