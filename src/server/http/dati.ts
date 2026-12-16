// Le letture dell'interfaccia. Ogni domanda parte dall'utente: niente arriva da un id senza controllare di chi è.

import { fasceDelGiorno, giornoLocale, lettureAlGiorno } from '../../condiviso/orari.ts';
import { FONTI, NOME_FONTE, type Esito, type Corrispondenza, type Fonte, type Motivo, type Spec } from '../../condiviso/tipi.ts';
import { leggiImpostazione, type Contesto } from '../contesto.ts';
import { statoFonte } from '../motore/fonti.ts';
import { ritmo } from '../motore/ricerche.ts';
import type { Utente } from './accesso.ts';

export type Trovato = {
  id: string; ricercaId: string; ricerche: { id: string; titolo: string }[]; fonte: Fonte; titolo: string; url: string; prezzo: number | null; prezzoTotale: number | null; prezzoPrima: number | null; valuta: string;
  marca: string | null; taglia: string | null; condizione: string | null; foto: string | null; esito: Esito; corrispondenza: Corrispondenza; punti: number; motivi: Motivo[]; etichette: string[];
  iniziale: boolean; ribasso: boolean; trovatoIl: string; visto: boolean; salvato: boolean; nonCentra: boolean; parolaEsclusa: string | null;
};

const CAMPI = `r.id, r.ricerca_id as "ricercaId", a.fonte, a.titolo, a.url, a.prezzo, a.prezzo_totale as "prezzoTotale", a.prezzo_prima as "prezzoPrima", a.valuta, a.marca, a.taglia, a.condizione, a.foto,
  r.esito, r.corrispondenza, r.punti, r.motivi, r.etichette, r.iniziale, r.ribasso, r.trovato_il as "trovatoIl", r.visto_il is not null as visto, r.salvato_il is not null as salvato, r.non_centra_il is not null as "nonCentra", r.parola_esclusa as "parolaEsclusa"`;

export type Vista = 'nuovi' | 'avvisi' | 'controllare' | 'scartati' | 'preferiti' | 'tutti';
const VISTE: Record<Vista, string> = {
  nuovi: `r.esito = 'avviso' and not r.iniziale and r.visto_il is null and r.non_centra_il is null`,
  avvisi: `r.esito = 'avviso' and r.non_centra_il is null`,
  controllare: `r.esito = 'controllare' and r.non_centra_il is null`,
  scartati: `(r.esito = 'scartato' or r.non_centra_il is not null)`,
  preferiti: 'r.salvato_il is not null',
  tutti: `r.esito <> 'scartato' and r.non_centra_il is null`,
};
export const eVista = (v: string): v is Vista => Object.hasOwn(VISTE, v);

/** Da dove riprendere l'elenco. Gli annunci di una stessa lettura hanno la stessa ora: senza punti e id la pagina dopo ne salterebbe. */
export type Segno = { quando: string; punti: number; id: string };
export const leggiSegno = (v: string | undefined): Segno | null => {
  const [quando, punti, id] = (v ?? '').split('_');
  return quando && !Number.isNaN(Date.parse(quando)) && /^\d{1,3}$/.test(punti ?? '') && /^[0-9a-f-]{36}$/i.test(id ?? '') ? { quando, punti: Number(punti), id: id! } : null;
};

export async function trovati(ctx: Contesto, u: Utente, f: { vista: Vista; ricerca?: string | null; fonte?: string | null; prima?: Segno | null; n?: number }): Promise<{ voci: Trovato[]; altri: string | null }> {
  const n = Math.min(60, Math.max(1, f.n ?? 30));
  const ordine = f.vista === 'preferiti' ? 'x.salvato_il' : 'x.trovato_il';
  // Lo stesso annuncio può andare bene per due ricerche: si mostra una volta, con tutte e due.
  const righe = await ctx.db.q<Trovato & { ordine: Date }>(`with x as (
      select r.*, row_number() over (partition by r.annuncio_id order by r.punti desc, r.trovato_il) as posto from riscontri r join annunci a on a.id = r.annuncio_id
      where r.utente_id = $1 and not a.svuotato and ${VISTE[f.vista]} and ($2::uuid is null or r.ricerca_id = $2) and ($3::text is null or a.fonte = $3))
    select ${CAMPI.replace(/\br\./g, 'x.')}, ${ordine} as ordine,
      (select jsonb_agg(jsonb_build_object('id', s.id, 'titolo', s.titolo) order by s.titolo) from x y join ricerche s on s.id = y.ricerca_id where y.annuncio_id = x.annuncio_id) as ricerche
    from x join annunci a on a.id = x.annuncio_id
    where x.posto = 1 and ($4::timestamptz is null or ${ordine} < $4 or (${ordine} = $4 and (x.punti < $5 or (x.punti = $5 and x.id > $6::uuid)))) order by ${ordine} desc, x.punti desc, x.id limit $7`,
  [u.id, f.ricerca ?? null, f.fonte ?? null, f.prima?.quando ?? null, f.prima?.punti ?? null, f.prima?.id ?? null, n + 1]);
  const ultimo = righe.length > n ? righe[n - 1]! : null;
  return { voci: righe.slice(0, n), altri: ultimo && `${new Date(ultimo.ordine).toISOString()}_${ultimo.punti}_${ultimo.id}` };
}

export async function unTrovato(ctx: Contesto, u: Utente, id: string): Promise<{ voce: Trovato; prezzi: { min: number; max: number; n: number } | null; simili: Trovato[] } | null> {
  const voce = await ctx.db.uno<Trovato>(`select ${CAMPI}, jsonb_build_array(jsonb_build_object('id', s.id, 'titolo', s.titolo)) as ricerche from riscontri r join annunci a on a.id = r.annuncio_id join ricerche s on s.id = r.ricerca_id where r.id = $1 and r.utente_id = $2`, [id, u.id]);
  if (!voce) return null;
  // Prezzi chiesti adesso da chi vende, non prezzi di vendita.
  const p = await ctx.db.uno<{ min: number | null; max: number | null; n: number }>(`select min(a.prezzo) as min, max(a.prezzo) as max, count(*)::int as n from riscontri r join annunci a on a.id = r.annuncio_id
    where r.ricerca_id = $1 and r.esito = 'avviso' and r.non_centra_il is null and a.prezzo is not null and a.ricontrollato_il > $2`, [voce.ricercaId, new Date(ctx.ora().getTime() - 3 * 86_400_000)]);
  const simili = await ctx.db.q<Trovato>(`select ${CAMPI}, '[]'::jsonb as ricerche from riscontri r join annunci a on a.id = r.annuncio_id where r.ricerca_id = $1 and r.id <> $2 and r.esito = 'avviso' and r.non_centra_il is null and not a.svuotato order by r.trovato_il desc, r.punti desc limit 4`, [voce.ricercaId, id]);
  return { voce, prezzi: p && p.n > 1 ? { min: p.min!, max: p.max!, n: p.n } : null, simili };
}

export type RigaRicerca = {
  id: string; titolo: string; spec: Spec; stato: 'attiva' | 'pausa'; problema: string | null; orari: number[] | null; intervallo: number | null; ore: number[]; ogni: number; giri: number | null; canali: string[]; scadeIl: string | null; creataIl: string;
  nuovi: number; trovati: number; controllare: number; ultimo: string | null; prossimo: string | null; pronta: boolean; forsePersi: boolean; filtri: string[]; foto: string | null;
};

export async function ricerche(ctx: Contesto, u: Utente, id: string | null = null): Promise<RigaRicerca[]> {
  const voci = await ctx.db.q<RigaRicerca>(`select r.id, r.titolo, r.spec, r.stato, r.problema, r.orari, r.intervallo, coalesce(r.orari, $3::smallint[]) as ore, coalesce(r.intervallo, $4::smallint) as ogni, r.scade_il as "scadeIl", r.creata_il as "creataIl",
      coalesce((select array_agg(canale_id::text) from ricerche_canali where ricerca_id = r.id), '{}') as canali,
      (select count(*)::int from riscontri x where x.ricerca_id = r.id and x.esito = 'avviso' and not x.iniziale and x.non_centra_il is null and x.visto_il is null) as nuovi,
      (select count(*)::int from riscontri x where x.ricerca_id = r.id and x.esito = 'avviso' and x.non_centra_il is null) as trovati,
      (select count(*)::int from riscontri x where x.ricerca_id = r.id and x.esito = 'controllare' and x.non_centra_il is null) as controllare,
      p.ultimo, p.prossimo, coalesce(p.pronta, true) as pronta, coalesce(p.persi, false) as "forsePersi",
      coalesce((select array_agg(distinct f->>'nome') from ricerche_piani rp join piani q on q.id = rp.piano_id, jsonb_array_elements(q.filtri) f where rp.ricerca_id = r.id and f->>'chiave' not in ('query', 'priceTo', 'priceFrom')), '{}') as filtri,
      (select a.foto from riscontri x join annunci a on a.id = x.annuncio_id where x.ricerca_id = r.id and x.esito = 'avviso' and a.foto is not null order by x.trovato_il desc, x.punti desc limit 1) as foto
    from ricerche r left join lateral (select max(q.ultimo_il) as ultimo, min(q.prossimo_il) as prossimo, bool_and(rp.avviata_il is not null) as pronta, bool_or(q.forse_persi) as persi
      from ricerche_piani rp join piani q on q.id = rp.piano_id where rp.ricerca_id = r.id) p on true
    where r.utente_id = $1 and ($2::uuid is null or r.id = $2) order by (r.stato = 'attiva') desc, r.creata_il desc`, [u.id, id, u.orari, u.intervallo]);
  // Se il tetto non basta per tutte, chi chiede di più lo deve sapere.
  const { giri } = await ritmo(ctx.db, ctx.cfg.vinted.pagineGiorno);
  return voci.map((r) => ({ ...r, giri: giri !== null && lettureAlGiorno(r.ore, r.ogni) > giri ? giri : null }));
}

export type StatoMarketplace = { id: Fonte; nome: string; stato: string; motivo: string | null; finoA: string | null; accesa: boolean; ultima: string | null; nota: string };

export async function marketplace(ctx: Contesto, u: Utente): Promise<StatoMarketplace[]> {
  const servizi = await ctx.servizi();
  const voci: StatoMarketplace[] = [];
  for (const id of FONTI) {
    const f = await statoFonte(ctx, id);
    const posta = id === 'subito' ? await ctx.db.uno<{ quando: Date | null }>(`select max(ricevuta_il) as quando from posta where utente_id = $1 and tipo = 'annunci'`, [u.id]) : null;
    const daCollegare = id === 'subito' && !posta?.quando;
    voci.push({
      id, nome: NOME_FONTE[id], stato: daCollegare ? (servizi.gmail ? 'da_collegare' : 'non_pronta') : f.stato, motivo: f.motivo, finoA: f.fino_a?.toISOString() ?? null,
      accesa: !u.fonti_spente.includes(id), ultima: (id === 'subito' ? posta?.quando : f.ultimo_successo)?.toISOString() ?? null,
      nota: id === 'vinted' ? 'Cerca da solo, negli orari scelti' : 'Legge gli avvisi email che gli inoltri',
    });
  }
  return voci;
}

export async function dashboard(ctx: Contesto, u: Utente, giorni: number): Promise<object> {
  const ora = ctx.ora();
  const settimana = new Date(ora.getTime() - 7 * 86_400_000);
  const numeri = await ctx.db.uno(`select
      (select count(*)::int from ricerche where utente_id = $1 and stato = 'attiva') as "ricercheAttive",
      (select count(*)::int from ricerche where utente_id = $1 and stato = 'pausa') as "ricercheInPausa",
      (select count(distinct annuncio_id)::int from riscontri r where utente_id = $1 and ${VISTE.nuovi}) as "alertNuovi",
      (select count(distinct annuncio_id)::int from riscontri where utente_id = $1 and esito = 'avviso' and not iniziale and trovato_il > $2) as "alertSettimana",
      (select count(distinct annuncio_id)::int from riscontri r where utente_id = $1 and ${VISTE.tutti}) as trovati,
      (select count(distinct annuncio_id)::int from riscontri r where utente_id = $1 and not iniziale and trovato_il > $2 and ${VISTE.tutti}) as "trovatiSettimana",
      (select count(distinct annuncio_id)::int from riscontri where utente_id = $1 and salvato_il is not null) as preferiti,
      (select count(distinct annuncio_id)::int from riscontri where utente_id = $1 and salvato_il > $2) as "preferitiSettimana"`, [u.id, settimana]);
  const canali = await ctx.db.q<{ tipo: string; stato: string; etichetta: string; motivo: string | null }>('select tipo, stato, etichetta, motivo from canali where utente_id = $1', [u.id]);
  const falliti = await ctx.db.uno<{ n: number }>(`select count(*)::int as n from avvisi where utente_id = $1 and stato = 'fallito' and creato_il > $2`, [u.id, new Date(ora.getTime() - 2 * 86_400_000)]);
  const prossimo = await ctx.db.uno<{ quando: Date | null; incorso: boolean | null }>(`select min(p.prossimo_il) as quando, bool_or(p.in_corso_da is not null) as incorso from piani p join ricerche_piani rp on rp.piano_id = p.id join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1 and r.stato = 'attiva'`, [u.id]);
  const battito = await leggiImpostazione(ctx, 'battito');
  return {
    numeri, andamento: await andamento(ctx, u, giorni), giornata: await giornata(ctx, u), prossimo: prossimo?.quando ?? null, inCorso: prossimo?.incorso === true,
    marketplace: await marketplace(ctx, u), ultimi: (await trovati(ctx, u, { vista: 'avvisi', n: 4 })).voci,
    canali: { telegram: canali.some((c) => ['telegram', 'gruppo'].includes(c.tipo) && c.stato === 'attivo'), email: canali.filter((c) => c.tipo === 'email' && c.stato === 'attivo').length, browser: canali.some((c) => c.tipo === 'browser' && c.stato === 'attivo'), guasti: canali.filter((c) => c.stato === 'guasto').map((c) => ({ tipo: c.tipo, etichetta: c.etichetta, motivo: c.motivo })) },
    avvisiFalliti: falliti?.n ?? 0, giri: (await ritmo(ctx.db, ctx.cfg.vinted.pagineGiorno)).giri, lavoroVivo: battito !== null && ora.getTime() - Date.parse(battito) < 120_000,
  };
}

/** Annunci giusti trovati e avvisi, giorno per giorno nel fuso della persona. Solo quelli usciti dopo l'attivazione. */
export async function andamento(ctx: Contesto, u: Utente, giorni: number): Promise<{ giorno: string; trovati: number; dubbi: number }[]> {
  const ora = ctx.ora();
  const righe = await ctx.db.q<{ giorno: string; trovati: number; dubbi: number }>(`select to_char(trovato_il at time zone $2, 'YYYY-MM-DD') as giorno, count(distinct annuncio_id) filter (where esito = 'avviso')::int as trovati, count(distinct annuncio_id) filter (where esito = 'controllare')::int as dubbi
    from riscontri where utente_id = $1 and not iniziale and esito <> 'scartato' and trovato_il > $3 group by 1`, [u.id, u.fuso, new Date(ora.getTime() - (giorni + 1) * 86_400_000)]);
  const per = new Map(righe.map((r) => [r.giorno, r]));
  return Array.from({ length: giorni }, (_, i) => {
    const giorno = giornoLocale(new Date(ora.getTime() - (giorni - 1 - i) * 86_400_000), u.fuso);
    return per.get(giorno) ?? { giorno, trovati: 0, dubbi: 0 };
  });
}

/** La giornata di Scoutly: per ogni fascia, se ha già guardato e quanti annunci nuovi ha trovato. */
export async function giornata(ctx: Contesto, u: Utente): Promise<{ ora: number; quando: string; letture: number; nuovi: number; passata: boolean }[]> {
  const adesso = ctx.ora();
  const altri = await ctx.db.q<{ orari: number[] | null }>(`select distinct orari from ricerche where utente_id = $1 and stato = 'attiva'`, [u.id]);
  const ore = [...new Set(altri.length ? altri.flatMap((r) => r.orari ?? u.orari) : u.orari)].sort((a, b) => a - b);
  const fasce = fasceDelGiorno(ore, u.fuso, adesso);
  const letture = await ctx.db.q<{ finita_il: Date }>(`select distinct l.id, l.finita_il from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato = 'riuscita' and l.motivo = 'giro' and l.finita_il >= $2`, [u.id, fasce[0] ?? adesso]);
  const nuovi = await ctx.db.q<{ trovato_il: Date; annuncio_id: string }>(`select distinct on (annuncio_id) annuncio_id, trovato_il from riscontri where utente_id = $1 and esito = 'avviso' and not iniziale and trovato_il >= $2`, [u.id, fasce[0] ?? adesso]);
  return fasce.map((f, i) => {
    const fine = fasce[i + 1] ?? new Date(f.getTime() + 86_400_000);
    const dentro = (d: Date): boolean => d >= f && d < fine;
    return { ora: ore[i]!, quando: f.toISOString(), passata: f <= adesso, letture: letture.filter((l) => dentro(l.finita_il)).length, nuovi: nuovi.filter((n) => dentro(n.trovato_il)).length };
  });
}

export async function analytics(ctx: Contesto, u: Utente, giorni: number): Promise<object> {
  const da = new Date(ctx.ora().getTime() - giorni * 86_400_000);
  const totali = await ctx.db.uno(`select
      (select count(*)::int from (select distinct l.id from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato = 'riuscita' and l.finita_il > $2) q) as letture,
      (select coalesce(sum(quanti), 0)::int from (select distinct l.id, l.quanti from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1 and l.stato = 'riuscita' and l.finita_il > $2) q) as letti,
      (select count(distinct annuncio_id)::int from riscontri where utente_id = $1 and not iniziale and esito = 'avviso' and trovato_il > $2) as trovati,
      (select count(distinct annuncio_id)::int from riscontri where utente_id = $1 and not iniziale and esito = 'avviso' and non_centra_il is not null and trovato_il > $2) as "nonCentra",
      (select count(distinct annuncio_id)::int from riscontri where utente_id = $1 and not iniziale and esito = 'scartato' and trovato_il > $2) as scartati`, [u.id, da]);
  const perRicerca = await ctx.db.q(`select s.id, s.titolo, s.stato, count(r.id) filter (where r.esito = 'avviso' and not r.iniziale)::int as trovati, count(r.id) filter (where r.esito = 'controllare' and not r.iniziale)::int as dubbi,
      count(r.id) filter (where r.non_centra_il is not null)::int as "nonCentra", min(a.prezzo) filter (where r.esito = 'avviso' and r.non_centra_il is null) as "prezzoMin", max(a.prezzo) filter (where r.esito = 'avviso' and r.non_centra_il is null) as "prezzoMax"
    from ricerche s left join riscontri r on r.ricerca_id = s.id and r.trovato_il > $2 left join annunci a on a.id = r.annuncio_id where s.utente_id = $1 group by s.id order by trovati desc, s.titolo limit 50`, [u.id, da]);
  const perFonte = await ctx.db.q(`select a.fonte, count(distinct a.id) filter (where r.esito = 'avviso')::int as trovati, count(distinct a.id) filter (where r.esito = 'controllare')::int as dubbi from riscontri r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and not r.iniziale and r.trovato_il > $2 group by a.fonte`, [u.id, da]);
  return { giorni, totali, andamento: await andamento(ctx, u, giorni), perRicerca, perFonte };
}
