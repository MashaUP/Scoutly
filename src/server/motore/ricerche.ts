// Ricerche delle persone e piani di lettura comuni. Qui si decide cosa chiedere a Vinted e quando.

import { nomiDi } from '../../condiviso/confronto.ts';
import { INTERVALLO, intervalloValido, lettureAlGiorno, prossimaFascia } from '../../condiviso/orari.ts';
import { elenco } from '../../condiviso/testo.ts';
import { CONDIZIONI, FONTI, type Modo, type Spec } from '../../condiviso/tipi.ts';
import { richiesteDi, titoloDi } from '../../condiviso/richieste.ts';
import { indirizzoVinted, leggiLinkVinted } from '../../condiviso/vinted-url.ts';
import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import { registraPagina, rigiudica, type PaginaSalvata } from './valuta.ts';

export class ErroreRichiesta extends Error {
  readonly stato: number;
  constructor(messaggio: string, stato = 400) { super(messaggio); this.name = 'ErroreRichiesta'; this.stato = stato; }
}

const intero = (v: unknown, massimo: number): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= massimo ? (v as number) : null);

/** Un limite di prezzo sbagliato non si ignora: la ricerca sembrerebbe a posto e avviserebbe per tutto. */
function prezzo(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = intero(v, 99_999_900);
  if (n === null) throw new ErroreRichiesta('Il prezzo non è valido.');
  return n;
}

/** Controlla e ripulisce quello che arriva dall'interfaccia o dal bot. Le frasi d'errore sono per chi usa Scoutly. */
export function controllaSpec(grezza: unknown): Spec {
  const g = (grezza && typeof grezza === 'object' ? grezza : {}) as Record<string, unknown>;
  const testo = (v: unknown, massimo: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, massimo) : '');
  const voci = (v: unknown, n: number): string[] => elenco(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 80)) : [], n);
  const cat = g.categoria as { id?: unknown; titolo?: unknown } | null | undefined;
  const idCat = intero(cat?.id, 999_999);
  const spec: Spec = {
    schema: 1,
    nome: testo(g.nome, 120),
    altriNomi: voci(g.altriNomi, 8),
    variante: testo(g.variante, 60),
    obbligatorie: voci(g.obbligatorie, 10),
    escluse: voci(g.escluse, 40),
    prezzoDa: prezzo(g.prezzoDa),
    prezzoA: prezzo(g.prezzoA),
    condizioni: Array.isArray(g.condizioni) ? CONDIZIONI.map((c) => c.id).filter((id) => (g.condizioni as unknown[]).includes(id)) : [],
    categoria: idCat ? { id: idCat, titolo: testo(cat?.titolo, 120) || 'Categoria' } : null,
    senzaAccessori: g.senzaAccessori !== false,
    senzaEspansioni: g.senzaEspansioni === true,
    modo: (['stretto', 'equilibrato', 'ampio'] as Modo[]).find((m) => m === g.modo) ?? 'equilibrato',
    fonti: FONTI.filter((f) => (Array.isArray(g.fonti) ? (g.fonti as unknown[]).includes(f) : f === 'vinted')),
    link: null,
  };
  if (typeof g.link === 'string' && g.link.trim()) {
    const l = leggiLinkVinted(g.link);
    if (!l.ok) throw new ErroreRichiesta(l.motivo);
    spec.link = indirizzoVinted(l.richiesta);
  }
  if (spec.condizioni.length === CONDIZIONI.length) spec.condizioni = [];
  if (!spec.fonti.length) throw new ErroreRichiesta('Scegli almeno un marketplace.');
  if (!nomiDi(spec).length && !spec.link && !spec.categoria) throw new ErroreRichiesta('Scrivi cosa cerchi, scegli una categoria o incolla un link di Vinted.');
  if (!nomiDi(spec).length && spec.fonti.includes('subito')) throw new ErroreRichiesta('Per gli avvisi di Subito serve il nome di quello che cerchi: i filtri di Vinted lì non valgono.');
  if (spec.prezzoDa !== null && spec.prezzoA !== null && spec.prezzoDa > spec.prezzoA) throw new ErroreRichiesta('Il prezzo minimo è più alto del massimo.');
  return spec;
}

export function controllaOrari(v: unknown): number[] {
  const ore = Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 23))].sort((a, b) => a - b) : [];
  if (!ore.length) throw new ErroreRichiesta('Scegli almeno un orario.');
  return ore;
}

export function controllaIntervallo(v: unknown): number {
  if (!intervalloValido(v)) throw new ErroreRichiesta(`L'intervallo va da ${INTERVALLO.minimo} a ${INTERVALLO.massimo} minuti, senza decimali.`);
  return v;
}

/** Pagine al giorno lasciate libere per anteprime e prove. */
const RISERVA = 50;

/**
 * Il tetto del server si divide così: chi chiede poco ha tutto, agli altri tocca una parte uguale. Restituisce quante letture
 * al giorno può avere al massimo una ricerca, o `null` se c'è posto per tutte. Non scende mai sotto una.
 */
export function livello(domande: number[], pagine: number): number | null {
  let resta = Math.max(1, pagine - Math.min(RISERVA, pagine * 0.05));
  if (domande.reduce((s, d) => s + d, 0) <= resta) return null;
  const v = [...domande].sort((a, b) => a - b);
  for (const [i, d] of v.entries()) {
    const parte = resta / (v.length - i);
    if (d > parte) return Math.max(1, Math.floor(parte));
    resta -= d;
  }
  return null;
}

/** Distanza minima tra due letture della stessa ricerca, quando gliene spettano poche: serve a saltare qualche fascia. */
export const pausaMinima = (giri: number | null): number => (giri === null || giri >= 24 ? 0 : (86_400_000 / giri) * 0.6);

export type Ritmo = { ricerche: number; previste: number; giri: number | null };

/** Quante letture al giorno chiedono tutte le ricerche attive, di tutti. Chi cerca la stessa cosa alle stesse ore conta una volta. */
export async function ritmo(db: Db, pagine: number): Promise<Ritmo> {
  const r = await db.q<{ piano_id: string; orari: number[]; intervallo: number }>(`select distinct rp.piano_id, coalesce(r.orari, u.orari) as orari, coalesce(r.intervallo, u.intervallo) as intervallo, u.fuso
    from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id join utenti u on u.id = r.utente_id where r.stato = 'attiva' and not ('vinted' = any(u.fonti_spente))`);
  const per = new Map<string, number>();
  for (const x of r) per.set(x.piano_id, (per.get(x.piano_id) ?? 0) + lettureAlGiorno(x.orari, x.intervallo));
  const domande = [...per.values()];
  return { ricerche: domande.length, previste: domande.reduce((s, d) => s + d, 0), giri: livello(domande, pagine) };
}

/** Ricalcola il prossimo giro di un piano dagli orari di chi lo usa. Nessuno lo usa più: nessun giro. */
export async function aggiornaProssimo(ctx: Contesto, t: Db, pianoId: string, opzioni: { subito?: boolean } = {}): Promise<Date | null> {
  const ora = ctx.ora();
  const iscritte = await t.q<{ orari: number[]; intervallo: number; fuso: string; avviata_il: Date | null }>(`select coalesce(r.orari, u.orari) as orari, coalesce(r.intervallo, u.intervallo) as intervallo, u.fuso, rp.avviata_il
    from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id join utenti u on u.id = r.utente_id join piani p on p.id = rp.piano_id
    where rp.piano_id = $1 and r.stato = 'attiva' and (r.scade_il is null or r.scade_il > $2) and not (p.fonte = any(u.fonti_spente))`, [pianoId, ora]);
  let prossimo: Date | null = null;
  if (iscritte.length) {
    if (opzioni.subito || iscritte.some((i) => !i.avviata_il)) prossimo = ora;
    else {
      const ultimo = (await t.uno<{ ultimo_il: Date | null }>('select ultimo_il from piani where id = $1', [pianoId]))?.ultimo_il;
      const { giri } = await ritmo(t, ctx.cfg.vinted.pagineGiorno);
      for (const i of iscritte) {
        // Se non c'è posto per tutte, questa rallenta solo se chiede più della sua parte: prima si allarga l'intervallo, poi si saltano fasce.
        const troppe = giri !== null && lettureAlGiorno(i.orari, i.intervallo) > giri;
        const ogni = troppe ? Math.max(i.intervallo, Math.ceil((i.orari.length * 60) / giri)) : i.intervallo;
        const da = new Date(Math.max(ora.getTime(), (ultimo?.getTime() ?? 0) + (troppe ? pausaMinima(giri) : 0)));
        const f = prossimaFascia(i.orari, i.fuso, da, ogni);
        if (f && (!prossimo || f < prossimo)) prossimo = f;
      }
    }
  }
  await t.q('update piani set prossimo_il = $2, tentativi = 0 where id = $1', [pianoId, prossimo]);
  return prossimo;
}

export type DatiRicerca = { spec: Spec; titolo?: string; orari?: number[] | null; intervallo?: number | null; canali?: string[] | null; scadeIl?: Date | null };

/**
 * Crea o modifica una ricerca. Se l'anteprima è fresca, i suoi risultati diventano il punto di partenza: gli annunci già
 * online non fanno partire avvisi. Senza anteprima il punto di partenza è la prima lettura.
 */
export async function salvaRicerca(ctx: Contesto, utenteId: string, dati: DatiRicerca, id: string | null = null): Promise<string> {
  const ora = ctx.ora();
  const { spec } = dati;
  const richieste = richiesteDi(spec);
  return ctx.db.tx(async (t) => {
    const titolo = (dati.titolo?.trim() || titoloDi(spec)).slice(0, 120);
    let ricercaId: string;
    let cambiata = true;
    if (id) {
      const vecchia = await t.uno<{ spec: unknown }>('select spec from ricerche where id = $1 and utente_id = $2', [id, utenteId]);
      cambiata = !vecchia || JSON.stringify(controllaSpec(vecchia.spec)) !== JSON.stringify(spec);
      const r = await t.uno<{ id: string }>(`update ricerche set titolo = $3, spec = $4, orari = $5, scade_il = $6, modificata_il = $7, intervallo = $8, problema = null where id = $1 and utente_id = $2 returning id`,
        [id, utenteId, titolo, JSON.stringify(spec), dati.orari ?? null, dati.scadeIl ?? null, ora, dati.intervallo ?? null]);
      if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
      ricercaId = r.id;
    } else {
      ricercaId = (await t.uno<{ id: string }>(`insert into ricerche (utente_id, titolo, spec, orari, scade_il, creata_il, modificata_il, intervallo) values ($1, $2, $3, $4, $5, $6, $6, $7) returning id`,
        [utenteId, titolo, JSON.stringify(spec), dati.orari ?? null, dati.scadeIl ?? null, ora, dati.intervallo ?? null]))!.id;
    }

    await t.q('delete from ricerche_canali where ricerca_id = $1', [ricercaId]);
    for (const c of dati.canali ?? []) {
      await t.q('insert into ricerche_canali (ricerca_id, canale_id) select $1, id from canali where id = $2 and utente_id = $3 on conflict do nothing', [ricercaId, c, utenteId]);
    }

    const prima = (await t.q<{ piano_id: string }>('select piano_id from ricerche_piani where ricerca_id = $1', [ricercaId])).map((r) => r.piano_id);
    const adesso: string[] = [];
    for (const r of richieste) {
      const p = (await t.uno<{ id: string }>(`insert into piani (fonte, chiave, indirizzo) values ($1, $2, $3) on conflict (fonte, chiave) do update set indirizzo = excluded.indirizzo returning id`, [r.fonte, r.chiave, r.indirizzo]))!;
      adesso.push(p.id);
      await t.q('insert into ricerche_piani (ricerca_id, piano_id) values ($1, $2) on conflict do nothing', [ricercaId, p.id]);
    }
    const tolti = prima.filter((p) => !adesso.includes(p));
    if (tolti.length) await t.q('delete from ricerche_piani where ricerca_id = $1 and piano_id = any($2::uuid[])', [ricercaId, tolti]);

    // Con regole nuove gli annunci già trovati si giudicano da capo, senza avvisi.
    if (id && cambiata) await rigiudica(t, ricercaId, spec);
    for (const [i, r] of cambiata ? richieste.entries() : []) {
      const fresca = await t.uno<{ risultati: PaginaSalvata; finita_il: Date }>(`select risultati, finita_il from letture where chiave = $1 and fonte = $2 and stato = 'riuscita' and risultati is not null and finita_il > $3 order by finita_il desc limit 1`,
        [r.chiave, r.fonte, new Date(ora.getTime() - 30 * 60_000)]);
      if (fresca) {
        await registraPagina(ctx, t, adesso[i]!, fresca.risultati, { soloRicerca: ricercaId, iniziale: true });
        // La pagina è stata letta davvero: si vede quando, e con quali filtri.
        await t.q('update piani set ultimo_il = greatest(ultimo_il, $2), filtri = $3, totale = $4 where id = $1', [adesso[i], fresca.finita_il, JSON.stringify(fresca.risultati.filtri), fresca.risultati.totale]);
      }
      else if (id) await t.q('update ricerche_piani set avviata_il = null where ricerca_id = $1 and piano_id = $2', [ricercaId, adesso[i]]);
    }
    for (const p of new Set([...adesso, ...tolti])) await aggiornaProssimo(ctx, t, p);
    return ricercaId;
  });
}

export async function cambiaStato(ctx: Contesto, utenteId: string, id: string, stato: 'attiva' | 'pausa'): Promise<void> {
  await ctx.db.tx(async (t) => {
    const r = await t.uno('update ricerche set stato = $3, problema = null where id = $1 and utente_id = $2 returning id', [id, utenteId, stato]);
    if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    // Alla ripresa quello che è uscito nel frattempo si vede, ma non fa partire una raffica di avvisi.
    if (stato === 'attiva') await t.q('update ricerche_piani set avviata_il = null where ricerca_id = $1', [id]);
    for (const p of await t.q<{ piano_id: string }>('select piano_id from ricerche_piani where ricerca_id = $1', [id])) await aggiornaProssimo(ctx, t, p.piano_id);
  });
}

export async function eliminaRicerca(ctx: Contesto, utenteId: string, id: string): Promise<void> {
  await ctx.db.tx(async (t) => {
    const piani = await t.q<{ piano_id: string }>('select rp.piano_id from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id where r.id = $1 and r.utente_id = $2', [id, utenteId]);
    const r = await t.uno('delete from ricerche where id = $1 and utente_id = $2 returning id', [id, utenteId]);
    if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    for (const p of piani) await aggiornaProssimo(ctx, t, p.piano_id);
  });
}

/** Dopo un cambio di orari, intervallo, fuso o fonti spente. */
export async function ripianifica(ctx: Contesto, utenteId: string): Promise<void> {
  await ctx.db.tx(async (t) => {
    const piani = await t.q<{ piano_id: string }>('select distinct rp.piano_id from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1', [utenteId]);
    for (const p of piani) await aggiornaProssimo(ctx, t, p.piano_id);
  });
}

/** Mette in coda le letture per un'anteprima, o riusa quelle di meno di 10 minuti fa. */
export async function chiediAnteprima(ctx: Contesto, utenteId: string, spec: Spec, motivo: 'anteprima' | 'prova' = 'anteprima'): Promise<{ id: string; pronta: boolean }[]> {
  const ora = ctx.ora();
  const letture: { id: string; pronta: boolean }[] = [];
  for (const r of richiesteDi(spec)) {
    const fresca = motivo === 'anteprima' ? await ctx.db.uno<{ id: string; stato: string }>(`select id, stato from letture where chiave = $1 and fonte = $2
      and ((stato = 'riuscita' and risultati is not null and finita_il > $3) or (stato in ('in_coda', 'in_corso') and utente_id = $4)) order by creata_il desc limit 1`,
    [r.chiave, r.fonte, new Date(ora.getTime() - 10 * 60_000), utenteId]) : null;
    if (fresca) letture.push({ id: fresca.id, pronta: fresca.stato === 'riuscita' });
    else {
      const l = await ctx.db.uno<{ id: string }>(`insert into letture (fonte, utente_id, motivo, indirizzo, chiave, creata_il, piano_id) values ($1, $2, $3, $4, $5, $6, (select id from piani where fonte = $1 and chiave = $5)) returning id`,
        [r.fonte, utenteId, motivo, r.indirizzo, r.chiave, ora]);
      letture.push({ id: l!.id, pronta: false });
    }
  }
  return letture;
}
