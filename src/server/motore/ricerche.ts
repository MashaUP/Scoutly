// Ricerche delle persone e piani di lettura comuni. Qui si decide cosa chiedere a Vinted e quando.

import { nomiDi } from '../../condiviso/confronto.ts';
import { INTERVALLO, intervalloValido, lettureAlGiorno, prossimaFascia } from '../../condiviso/orari.ts';
import { cosaCambia } from '../../condiviso/modifiche.ts';
import { LIMITI, LIMITI_URGENZA, aggiornaSpec, prezzoValido, pulisciDistanza, specPer } from '../../condiviso/spec.ts';
import { CONDIZIONI, FONTI, NOME_FONTE, type Fonte, type Spec } from '../../condiviso/tipi.ts';
import { connettore } from '../fonti/connettori.ts';
import { richiesteDi, titoloDi } from '../../condiviso/richieste.ts';
import { limitiDi } from '../../condiviso/piani.ts';
import { indirizzoVinted, leggiLinkVinted } from '../../condiviso/vinted-url.ts';
import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import { conservazione } from '../gestione/conservazione.ts';
import { ErroreRichiesta } from './errori.ts';
import { statoFonte } from './fonti.ts';
import { tieniSalvati } from './seguiti.ts';
import { registraPagina, rigiudica, type PaginaSalvata } from './valuta.ts';

export { ErroreRichiesta };

/** Un limite di prezzo sbagliato non si ignora: la ricerca sembrerebbe a posto e avviserebbe per tutto. */
function prezzo(v: unknown, dove = ''): void {
  if (v === null || v === undefined) return;
  if (prezzoValido(v) === null) throw new ErroreRichiesta(`Il prezzo${dove} non è valido.`);
}

/** Controlla e ripulisce quello che arriva dall'interfaccia o dal bot. Le frasi d'errore sono per chi usa Scoutly. */
export function controllaSpec(grezza: unknown): Spec {
  const g = (grezza && typeof grezza === 'object' ? grezza : {}) as Record<string, unknown>;
  prezzo(g.prezzoDa);
  prezzo(g.prezzoA);
  const mercati = (g.mercati && typeof g.mercati === 'object' ? g.mercati : {}) as Record<string, Record<string, unknown> | undefined>;
  for (const f of FONTI) {
    const m = mercati[f];
    if (!m || typeof m !== 'object') continue;
    prezzo(m.prezzoDa, ` di ${NOME_FONTE[f]}`);
    prezzo(m.prezzoA, ` di ${NOME_FONTE[f]}`);
    if (m.intervallo !== undefined && m.intervallo !== null && !intervalloValido(m.intervallo)) throw new ErroreRichiesta(`L'intervallo di ${NOME_FONTE[f]} va da ${INTERVALLO.minimo} a ${INTERVALLO.massimo} minuti.`);
  }
  const urg = (g.urgenza && typeof g.urgenza === 'object' ? g.urgenza : {}) as Record<string, unknown>;
  prezzo(urg.prezzoSotto, ' dell\'urgenza');
  for (const [k, [da, a], nome] of [['volte', LIMITI_URGENZA.volte, 'Le volte dell\'avviso urgente'], ['ogniMin', LIMITI_URGENZA.ogniMin, 'I minuti tra un avviso urgente e l\'altro']] as const) {
    if (urg[k] !== undefined && !(Number.isInteger(urg[k]) && (urg[k] as number) >= da && (urg[k] as number) <= a)) throw new ErroreRichiesta(`${nome} vanno da ${da} a ${a}.`);
  }
  if (g.prezzoFlessibile !== undefined && !(typeof g.prezzoFlessibile === 'number' && g.prezzoFlessibile >= 0 && g.prezzoFlessibile <= LIMITI.flessibile)) throw new ErroreRichiesta(`La tolleranza sul prezzo va da 0 a ${LIMITI.flessibile}%.`);
  if (g.distanza && !pulisciDistanza(g.distanza)) throw new ErroreRichiesta('Per la distanza scegli un luogo dall\'elenco e un raggio da 1 a 1000 km.');
  if (Array.isArray(g.clausole) && g.clausole.length > LIMITI.clausole) throw new ErroreRichiesta(`Al massimo ${LIMITI.clausole} gruppi «almeno una tra».`);
  const spec = aggiornaSpec({ ...g, link: null });
  const u = spec.urgenza;
  if (u.attiva && !u.sempre && !u.parole.length && u.prezzoSotto === null && !u.prezzoBasso) throw new ErroreRichiesta('Per gli avvisi urgenti scegli almeno una condizione, oppure «Ogni annuncio».');
  if (typeof g.link === 'string' && g.link.trim()) {
    const l = leggiLinkVinted(g.link);
    if (!l.ok) throw new ErroreRichiesta(l.motivo);
    spec.link = indirizzoVinted(l.richiesta);
    spec.condizioni = [];
    spec.categoria = null;
  }
  if (spec.condizioni.length === CONDIZIONI.length) spec.condizioni = [];
  if (!spec.fonti.length) throw new ErroreRichiesta('Scegli almeno un marketplace.');
  if (!nomiDi(spec).length && !spec.link && !spec.categoria) throw new ErroreRichiesta('Scrivi cosa cerchi, scegli una categoria o incolla un link di Vinted.');
  const senzaNome = spec.fonti.filter((f) => f !== 'vinted');
  if (!nomiDi(spec).length && senzaNome.length) throw new ErroreRichiesta(`Per ${senzaNome.map((f) => NOME_FONTE[f]).join(' e ')} serve il nome di quello che cerchi: i filtri di Vinted lì non valgono.`);
  for (const f of spec.fonti) {
    const e = specPer(spec, f);
    if (e.prezzoDa !== null && e.prezzoA !== null && e.prezzoDa > e.prezzoA) throw new ErroreRichiesta(spec.mercati[f] && (spec.mercati[f]!.prezzoDa !== undefined || spec.mercati[f]!.prezzoA !== undefined) ? `Su ${NOME_FONTE[f]} il prezzo minimo è più alto del massimo.` : 'Il prezzo minimo è più alto del massimo.');
  }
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
export const riserva = (pagine: number): number => Math.min(RISERVA, pagine * 0.05);

/**
 * Il tetto del server si divide così: chi chiede poco ha tutto, agli altri tocca una parte uguale. Restituisce quante letture
 * al giorno può avere al massimo una ricerca, o `null` se c'è posto per tutte. Non scende mai sotto una.
 */
export function livello(domande: number[], pagine: number): number | null {
  let resta = Math.max(1, pagine - riserva(pagine));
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

/** L'intervallo di una ricerca su un marketplace: quello del marketplace, poi quello della ricerca, poi quello della persona. */
export const INTERVALLO_SQL = `coalesce(case when jsonb_typeof(r.spec->'mercati'->p.fonte->'intervallo') = 'number' then (r.spec->'mercati'->p.fonte->>'intervallo')::smallint end, r.intervallo, u.intervallo)`;

/** Letture al giorno per le ricerche di un marketplace: tutto il suo tetto. Le pagine dei singoli annunci usano solo quello che avanza. */
export const pagineRicerche = (ctx: Contesto, fonte: string): number => connettore(fonte as Fonte)?.pagineGiorno(ctx) ?? ctx.cfg.vinted.pagineGiorno;

/** Con tante ricerche il conto costa: si rifà una volta al minuto. Con poche si rifà sempre, così una modifica conta subito. */
const TANTE = 500;
const RITMO_MS = 60_000;
const gia = new WeakMap<object, Map<string, { fino: number; r: Ritmo }>>();

/** Quante letture al giorno chiedono tutte le ricerche attive su un marketplace, di tutti. Chi cerca la stessa cosa alle stesse ore conta una volta. */
export async function ritmo(db: Db, fonte: string, pagine: number, di: object = db): Promise<Ritmo> {
  const nota = gia.get(di)?.get(`${fonte}|${pagine}`);
  if (nota && nota.fino > Date.now()) return nota.r;
  const r = await db.q<{ piano_id: string; orari: number[]; intervallo: number }>(`select distinct rp.piano_id, coalesce(r.orari, u.orari) as orari, ${INTERVALLO_SQL} as intervallo, u.fuso
    from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id join utenti u on u.id = r.utente_id join piani p on p.id = rp.piano_id
    where r.stato = 'attiva' and u.attivo and p.fonte = $1 and not (p.fonte = any(u.fonti_spente))`, [fonte]);
  const per = new Map<string, number>();
  for (const x of r) per.set(x.piano_id, (per.get(x.piano_id) ?? 0) + lettureAlGiorno(x.orari, x.intervallo));
  const domande = [...per.values()];
  const esito: Ritmo = { ricerche: domande.length, previste: domande.reduce((s, d) => s + d, 0), giri: livello(domande, pagine) };
  if (domande.length >= TANTE) { if (!gia.has(di)) gia.set(di, new Map()); gia.get(di)!.set(`${fonte}|${pagine}`, { fino: Date.now() + RITMO_MS, r: esito }); }
  return esito;
}

/** Ricalcola il prossimo giro di un piano dagli orari di chi lo usa. Nessuno lo usa più: nessun giro. */
export async function aggiornaProssimo(ctx: Contesto, t: Db, pianoId: string, opzioni: { subito?: boolean } = {}): Promise<Date | null> {
  const ora = ctx.ora();
  const iscritte = await t.q<{ orari: number[]; intervallo: number; fuso: string; avviata_il: Date | null; fonte: string }>(`select coalesce(r.orari, u.orari) as orari, ${INTERVALLO_SQL} as intervallo, u.fuso, rp.avviata_il, p.fonte
    from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id join utenti u on u.id = r.utente_id join piani p on p.id = rp.piano_id
    where rp.piano_id = $1 and r.stato = 'attiva' and u.attivo and (r.scade_il is null or r.scade_il > $2) and not (p.fonte = any(u.fonti_spente))`, [pianoId, ora]);
  let prossimo: Date | null = null;
  if (iscritte.length) {
    if (opzioni.subito || iscritte.some((i) => !i.avviata_il)) prossimo = ora;
    else {
      const ultimo = (await t.uno<{ ultimo_il: Date | null }>('select ultimo_il from piani where id = $1', [pianoId]))?.ultimo_il;
      const fonte = iscritte[0]!.fonte;
      const { giri } = await ritmo(t, fonte, pagineRicerche(ctx, fonte), ctx.db);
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

export type DatiRicerca = {
  spec: Spec; titolo?: string; orari?: number[] | null; intervallo?: number | null; canali?: string[] | null; scadeIl?: Date | null;
  /** `undefined`: resta com'è. */
  gruppo?: string | null; notifiche?: boolean; priorita?: number; avvisaSe?: 'tutti' | 'occasioni' | null;
  /** Solo alla creazione: una copia nasce in pausa. */
  stato?: 'attiva' | 'pausa';
  /** Prima voce dello storico alla creazione. */
  nota?: string;
  /** La modifica arriva da un'altra persona della ricerca in comune: chi è. */
  daParteDi?: string;
};

/** Scrive una voce dello storico delle modifiche. */
export async function annotaModifica(t: Db, ricercaId: string, cosa: string[], quando: Date, chi: string | null = null): Promise<void> {
  if (cosa.length) await t.q('insert into ricerche_modifiche (ricerca_id, quando, cosa, chi) values ($1, $2, $3, $4)', [ricercaId, quando, cosa.slice(0, 40), chi]);
}

/** Il gruppo deve essere della stessa persona. */
async function gruppoDi(t: Db, utenteId: string, gruppo: string | null): Promise<{ id: string; nome: string } | null> {
  if (gruppo === null) return null;
  const g = await t.uno<{ id: string; nome: string }>('select id, nome from gruppi where id = $1 and utente_id = $2', [gruppo, utenteId]);
  if (!g) throw new ErroreRichiesta('Questo gruppo non esiste più.', 404);
  return g;
}

/**
 * Crea o modifica una ricerca. Se l'anteprima è fresca, i suoi risultati diventano il punto di partenza: gli annunci già
 * online non fanno partire avvisi. Senza anteprima il punto di partenza è la prima lettura.
 */
export async function salvaRicerca(ctx: Contesto, utenteId: string, dati: DatiRicerca, id: string | null = null): Promise<string> {
  const ora = ctx.ora();
  const { spec } = dati;
  const richieste = richiesteDi(spec);
  if (id && !dati.daParteDi) await puoModificare(ctx, utenteId, id);
  if (!id) await postoPerUnaRicerca(ctx, utenteId);
  const salvata = await ctx.db.tx(async (t) => {
    const titolo = (dati.titolo?.trim() || titoloDi(spec)).slice(0, 120);
    let ricercaId: string;
    let cambiata = true;
    const gruppo = dati.gruppo === undefined ? undefined : await gruppoDi(t, utenteId, dati.gruppo);
    if (id) {
      type Vecchia = { titolo: string; spec: unknown; orari: number[] | null; intervallo: number | null; gruppo_id: string | null; notifiche: boolean; priorita: number; avvisa_se: string | null };
      const vecchia = await t.uno<Vecchia>('select titolo, spec, orari, intervallo, gruppo_id, notifiche, priorita, avvisa_se from ricerche_vive where id = $1 and utente_id = $2 for update', [id, utenteId]);
      if (!vecchia) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
      const prima = aggiornaSpec(vecchia.spec);
      cambiata = JSON.stringify(prima) !== JSON.stringify(spec);
      await t.q(`update ricerche set titolo = $3, spec = $4, orari = $5, scade_il = $6, modificata_il = $7, intervallo = $8, problema = null,
        gruppo_id = case when $9 then $10::uuid else gruppo_id end, notifiche = coalesce($11, notifiche), priorita = coalesce($12, priorita), avvisa_se = case when $13 then $14 else avvisa_se end where id = $1 and utente_id = $2`,
        [id, utenteId, titolo, JSON.stringify(spec), dati.orari ?? null, dati.scadeIl ?? null, ora, dati.intervallo ?? null, gruppo !== undefined, gruppo?.id ?? null, dati.notifiche ?? null, dati.priorita ?? null, dati.avvisaSe !== undefined, dati.avvisaSe ?? null]);
      ricercaId = id;
      const cosa = cosaCambia({ titolo: vecchia.titolo, spec: prima, orari: vecchia.orari, intervallo: vecchia.intervallo }, { titolo, spec, orari: dati.orari ?? null, intervallo: dati.intervallo ?? null });
      if (gruppo !== undefined && (gruppo?.id ?? null) !== vecchia.gruppo_id) cosa.push(gruppo ? `Gruppo: ${gruppo.nome}` : 'Gruppo: nessuno');
      if (dati.notifiche !== undefined && dati.notifiche !== vecchia.notifiche) cosa.push(dati.notifiche ? 'Avvisi: accesi' : 'Avvisi: spenti');
      if (dati.priorita !== undefined && dati.priorita !== vecchia.priorita) cosa.push(NOME_PRIORITA_RICERCA[dati.priorita + 1]!);
      if (dati.avvisaSe !== undefined && dati.avvisaSe !== vecchia.avvisa_se) cosa.push(dati.avvisaSe === 'occasioni' ? 'Avvisi: solo per i prezzi bassi' : dati.avvisaSe === 'tutti' ? 'Avvisi: per tutti gli annunci' : 'Avvisi: come le altre ricerche');
      await annotaModifica(t, ricercaId, cosa, ora, dati.daParteDi ?? null);
    } else {
      // Le nuove vanno in cima alla pagina Ricerche; poi l'ordine lo decide la persona.
      ricercaId = (await t.uno<{ id: string }>(`insert into ricerche (utente_id, titolo, spec, orari, scade_il, creata_il, modificata_il, intervallo, gruppo_id, notifiche, stato, priorita, avvisa_se, ordine)
        values ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, $12, (select coalesce(min(ordine), 1) - 1 from ricerche where utente_id = $1)) returning id`,
        [utenteId, titolo, JSON.stringify(spec), dati.orari ?? null, dati.scadeIl ?? null, ora, dati.intervallo ?? null, gruppo?.id ?? null, dati.notifiche ?? true, dati.stato ?? 'attiva', dati.priorita ?? 0, dati.avvisaSe ?? null]))!.id;
      await annotaModifica(t, ricercaId, [dati.nota ?? 'Creata'], ora);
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
  if (id && !dati.daParteDi) await allineaComuni(ctx, utenteId, salvata, spec, (dati.titolo?.trim() || titoloDi(spec)).slice(0, 120));
  return salvata;
}

const NOME_PRIORITA_RICERCA = ['Priorità: bassa', 'Priorità: normale', 'Priorità: alta'];

/** Il tetto di ricerche del piano: ferma gli abusi, non l'uso normale. Quelle nel cestino non contano. */
export async function postoPerUnaRicerca(ctx: Contesto, utenteId: string, quante = 1): Promise<void> {
  const u = (await ctx.db.uno<{ piano: string; piano_fino: Date | null; n: number }>('select u.piano, u.piano_fino, (select count(*)::int from ricerche_vive r where r.utente_id = u.id) as n from utenti u where u.id = $1', [utenteId]))!;
  const tetto = limitiDi(u, ctx.ora()).ricerche;
  if (u.n + quante > tetto) throw new ErroreRichiesta(`Puoi avere al massimo ${tetto} ricerche: ne hai ${u.n}. Elimina o archivia quelle che non servono più.`);
}

/** In una ricerca in comune chi è «lettore» vede le regole ma non le cambia. */
async function puoModificare(ctx: Contesto, utenteId: string, id: string): Promise<void> {
  const r = await ctx.db.uno<{ collabora_ruolo: string | null }>('select collabora_ruolo from ricerche_vive where id = $1 and utente_id = $2', [id, utenteId]);
  if (r?.collabora_ruolo === 'lettore') throw new ErroreRichiesta('In questa ricerca in comune puoi solo leggere: le regole le cambia chi l\'ha condivisa.', 403);
}

/** Le regole di una ricerca in comune valgono per tutti: orari, canali, gruppo e risultati restano di ognuno. */
async function allineaComuni(ctx: Contesto, utenteId: string, id: string, spec: Spec, titolo: string): Promise<void> {
  const mia = await ctx.db.uno<{ collabora_id: string | null }>('select collabora_id from ricerche where id = $1', [id]);
  if (!mia?.collabora_id) return;
  const chi = (await ctx.db.uno<{ nome: string }>('select nome from utenti where id = $1', [utenteId]))!.nome || 'Un\'altra persona';
  type Altra = { id: string; utente_id: string; spec: unknown; titolo: string; orari: number[] | null; intervallo: number | null; scade_il: Date | null; canali: string[] };
  const altre = await ctx.db.q<Altra>(`select r.id, r.utente_id, r.spec, r.titolo, r.orari, r.intervallo, r.scade_il, coalesce((select array_agg(c.canale_id) from ricerche_canali c where c.ricerca_id = r.id), '{}') as canali
    from ricerche_vive r where r.collabora_id = $1 and r.id <> $2`, [mia.collabora_id, id]);
  for (const a of altre) {
    if (JSON.stringify(aggiornaSpec(a.spec)) === JSON.stringify(spec) && a.titolo === titolo) continue;
    await salvaRicerca(ctx, a.utente_id, { spec, titolo, orari: a.orari, intervallo: a.intervallo, scadeIl: a.scade_il, canali: a.canali.length ? a.canali : null, daParteDi: chi }, a.id);
  }
}

export async function cambiaStato(ctx: Contesto, utenteId: string, id: string, stato: 'attiva' | 'pausa'): Promise<void> {
  await ctx.db.tx(async (t) => {
    const prima = await t.uno<{ stato: string }>('select stato from ricerche_vive where id = $1 and utente_id = $2 for update', [id, utenteId]);
    if (!prima) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    await t.q(`update ricerche set stato = $3, problema = null, archiviata_il = case when $3 = 'attiva' then null else archiviata_il end where id = $1 and utente_id = $2`, [id, utenteId, stato]);
    if (prima.stato !== stato) await annotaModifica(t, id, [stato === 'pausa' ? 'Messa in pausa' : 'Riattivata'], ctx.ora());
    // Alla ripresa quello che è uscito nel frattempo si vede, ma non fa partire una raffica di avvisi.
    if (stato === 'attiva') await t.q('update ricerche_piani set avviata_il = null where ricerca_id = $1', [id]);
    for (const p of await t.q<{ piano_id: string }>('select piano_id from ricerche_piani where ricerca_id = $1', [id])) await aggiornaProssimo(ctx, t, p.piano_id);
  });
}

/**
 * Nel cestino per 30 giorni (li sceglie chi gestisce): la ricerca si ferma e i suoi annunci spariscono dagli elenchi, ma si può riprendere com'era.
 * Quello che la persona aveva salvato resta nella watchlist anche dopo.
 */
export async function eliminaRicerca(ctx: Contesto, utenteId: string, id: string): Promise<{ salvati: number }> {
  const ora = ctx.ora();
  return ctx.db.tx(async (t) => {
    const r = await t.uno<{ stato: string }>('select stato from ricerche_vive where id = $1 and utente_id = $2 for update', [id, utenteId]);
    if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    const salvati = await tieniSalvati(ctx, t, utenteId, id);
    await t.q(`update ricerche set cestinata_il = $2, cestinata_da = stato, stato = 'pausa' where id = $1`, [id, ora]);
    await t.q('update riscontri set nascosto_il = $2 where ricerca_id = $1 and nascosto_il is null', [id, ora]);
    await t.q(`update avvisi set stato = 'annullato' where stato = 'in_attesa' and ricerche = array[$1]::uuid[]`, [id]);
    await t.q('delete from attese_descrizione where ricerca_id = $1', [id]);
    await annotaModifica(t, id, ['Messa nel cestino'], ora);
    for (const p of await t.q<{ piano_id: string }>('select piano_id from ricerche_piani where ricerca_id = $1', [id])) await aggiornaProssimo(ctx, t, p.piano_id);
    return { salvati };
  });
}

export const cestino = async (ctx: Contesto, utenteId: string): Promise<object[]> => ctx.db.q(`select r.id, r.titolo, r.spec, r.cestinata_il as "cestinataIl", r.cestinata_il + make_interval(days => $2) as "sparisceIl",
  (select count(*)::int from riscontri x where x.ricerca_id = r.id and x.esito <> 'scartato') as trovati from ricerche r where r.utente_id = $1 and r.cestinata_il is not null order by r.cestinata_il desc`, [utenteId, (await conservazione(ctx)).cestino]);

/** Torna com'era: attiva se lo era, con i suoi annunci, le note e gli stati. */
export async function riprendiRicerca(ctx: Contesto, utenteId: string, id: string): Promise<{ stato: 'attiva' | 'pausa' }> {
  await postoPerUnaRicerca(ctx, utenteId);
  return ctx.db.tx(async (t) => {
    const r = await t.uno<{ cestinata_da: 'attiva' | 'pausa' | null; cestinata_il: Date }>('select cestinata_da, cestinata_il from ricerche where id = $1 and utente_id = $2 and cestinata_il is not null for update', [id, utenteId]);
    if (!r) throw new ErroreRichiesta('Questa ricerca non è più nel cestino.', 404);
    const stato = r.cestinata_da ?? 'pausa';
    await t.q('update ricerche set cestinata_il = null, cestinata_da = null, stato = $2, problema = null where id = $1', [id, stato]);
    // Solo gli annunci nascosti insieme alla ricerca: quelli che la persona aveva tolto prima restano tolti.
    await t.q('update riscontri set nascosto_il = null where ricerca_id = $1 and nascosto_il = $2', [id, r.cestinata_il]);
    // Quello che è uscito mentre era nel cestino si vedrà, senza una raffica di avvisi.
    if (stato === 'attiva') await t.q('update ricerche_piani set avviata_il = null where ricerca_id = $1', [id]);
    await annotaModifica(t, id, ['Ripresa dal cestino'], ctx.ora());
    for (const p of await t.q<{ piano_id: string }>('select piano_id from ricerche_piani where ricerca_id = $1', [id])) await aggiornaProssimo(ctx, t, p.piano_id);
    return { stato };
  });
}

/** Via dal cestino, per sempre. Senza `id`, tutto il cestino. */
export async function svuotaCestino(ctx: Contesto, utenteId: string, id: string | null): Promise<number> {
  return (await ctx.db.q('delete from ricerche where utente_id = $1 and cestinata_il is not null and ($2::uuid is null or id = $2) returning id', [utenteId, id])).length;
}

/** In archivio: ferma e fuori dall'elenco, senza scadenza. Riattivarla la toglie dall'archivio. */
export async function archiviaRicerca(ctx: Contesto, utenteId: string, id: string, si: boolean): Promise<void> {
  if (si) await cambiaStato(ctx, utenteId, id, 'pausa');
  const r = await ctx.db.uno('update ricerche set archiviata_il = $3 where id = $1 and utente_id = $2 and cestinata_il is null and speciale is null returning id', [id, utenteId, si ? ctx.ora() : null]);
  if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
  await annotaModifica(ctx.db, id, [si ? 'Archiviata' : 'Tolta dall\'archivio'], ctx.ora());
}

/** Dopo un cambio di orari, intervallo, fuso o fonti spente. */
export async function ripianifica(ctx: Contesto, utenteId: string): Promise<void> {
  await ctx.db.tx(async (t) => {
    const piani = await t.q<{ piano_id: string }>('select distinct rp.piano_id from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1', [utenteId]);
    for (const p of piani) await aggiornaProssimo(ctx, t, p.piano_id);
  });
}

/** I marketplace che adesso possono leggere per questa ricerca, e perché gli altri no. */
export async function fontiPronte(ctx: Contesto, spec: Spec): Promise<{ pronte: Fonte[]; saltate: { fonte: Fonte; motivo: string }[] }> {
  const pronte: Fonte[] = [];
  const saltate: { fonte: Fonte; motivo: string }[] = [];
  for (const f of new Set(richiesteDi(spec).map((r) => r.fonte))) {
    const c = connettore(f)!;
    const s = await statoFonte(ctx, f);
    const manca = await c.nonPronto(ctx);
    if (manca) saltate.push({ fonte: f, motivo: manca });
    else if (s.stato !== 'attiva') saltate.push({ fonte: f, motivo: `${NOME_FONTE[f]} adesso è fermo: ${s.motivo ?? 'la lettura è sospesa'}.` });
    else pronte.push(f);
  }
  return { pronte, saltate };
}

/** Mette in coda le letture per un'anteprima, o riusa quelle di meno di 10 minuti fa. */
export async function chiediAnteprima(ctx: Contesto, utenteId: string, spec: Spec, motivo: 'anteprima' | 'prova' = 'anteprima', fonti: Fonte[] | null = null): Promise<{ id: string; pronta: boolean }[]> {
  const ora = ctx.ora();
  const letture: { id: string; pronta: boolean }[] = [];
  for (const r of richiesteDi(spec).filter((x) => !fonti || fonti.includes(x.fonte))) {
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

/** Rinomina, sposta in un gruppo, accende o spegne gli avvisi. Ogni cambio finisce nello storico. */
export async function aggiornaRicerca(ctx: Contesto, utenteId: string, id: string, d: { titolo?: string; gruppo?: string | null; notifiche?: boolean; preferita?: boolean; priorita?: number }): Promise<void> {
  await ctx.db.tx(async (t) => {
    const r = await t.uno<{ titolo: string; gruppo_id: string | null; notifiche: boolean; priorita: number }>('select titolo, gruppo_id, notifiche, priorita from ricerche_vive where id = $1 and utente_id = $2 for update', [id, utenteId]);
    if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    const cosa: string[] = [];
    const titolo = d.titolo === undefined ? r.titolo : d.titolo.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!titolo) throw new ErroreRichiesta('Scrivi un nome per la ricerca.');
    if (titolo !== r.titolo) cosa.push(`Nome: «${r.titolo}» → «${titolo}»`);
    const g = d.gruppo === undefined ? undefined : await gruppoDi(t, utenteId, d.gruppo);
    if (g !== undefined && (g?.id ?? null) !== r.gruppo_id) cosa.push(g ? `Gruppo: ${g.nome}` : 'Gruppo: nessuno');
    if (d.notifiche !== undefined && d.notifiche !== r.notifiche) cosa.push(d.notifiche ? 'Avvisi: accesi' : 'Avvisi: spenti');
    if (d.priorita !== undefined && d.priorita !== r.priorita) cosa.push(NOME_PRIORITA_RICERCA[d.priorita + 1]!);
    await t.q('update ricerche set titolo = $3, gruppo_id = case when $4 then $5::uuid else gruppo_id end, notifiche = coalesce($6, notifiche), modificata_il = $7, preferita = coalesce($8, preferita), priorita = coalesce($9, priorita) where id = $1 and utente_id = $2',
      [id, utenteId, titolo, g !== undefined, g?.id ?? null, d.notifiche ?? null, ctx.ora(), d.preferita ?? null, d.priorita ?? null]);
    // Avvisi spenti: quelli ancora in fila per questa sola ricerca non partono più.
    if (d.notifiche === false) await t.q(`update avvisi set stato = 'annullato' where stato = 'in_attesa' and ricerche = array[$1]::uuid[]`, [id]);
    await annotaModifica(t, id, cosa, ctx.ora());
  });
}

/** Una copia con le stesse regole, in pausa: si modifica e poi si attiva. */
export async function duplicaRicerca(ctx: Contesto, utenteId: string, id: string): Promise<string> {
  const r = await ctx.db.uno<{ titolo: string; spec: unknown; orari: number[] | null; intervallo: number | null; gruppo_id: string | null; notifiche: boolean; scade_il: Date | null }>(
    'select titolo, spec, orari, intervallo, gruppo_id, notifiche, scade_il from ricerche_vive where id = $1 and utente_id = $2', [id, utenteId]);
  if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
  const canali = (await ctx.db.q<{ canale_id: string }>('select canale_id from ricerche_canali where ricerca_id = $1', [id])).map((c) => c.canale_id);
  return salvaRicerca(ctx, utenteId, {
    spec: aggiornaSpec(r.spec), titolo: `${r.titolo} (copia)`.slice(0, 120), orari: r.orari, intervallo: r.intervallo, canali: canali.length ? canali : null,
    scadeIl: r.scade_il, gruppo: r.gruppo_id, notifiche: r.notifiche, stato: 'pausa', nota: `Creata come copia di «${r.titolo}»`,
  });
}

/** L'ordine della pagina Ricerche, scelto a mano. Quelle che mancano dall'elenco restano dopo, nel loro ordine. */
export async function ordinaRicerche(ctx: Contesto, utenteId: string, ids: string[]): Promise<void> {
  await ctx.db.tx(async (t) => {
    const tutte = (await t.q<{ id: string }>('select id from ricerche_vive where utente_id = $1 order by ordine, creata_il desc, id for update', [utenteId])).map((r) => r.id);
    const mie = new Set(tutte);
    const scelte = [...new Set(ids)].filter((id) => mie.has(id));
    if (!scelte.length) throw new ErroreRichiesta('Nessuna delle ricerche scelte esiste più.', 404);
    const ordine = [...scelte, ...tutte.filter((id) => !scelte.includes(id))];
    await t.q('update ricerche r set ordine = x.n from unnest($2::uuid[]) with ordinality as x(id, n) where r.id = x.id and r.utente_id = $1', [utenteId, ordine]);
  });
}

const AZIONI = ['pausa', 'riprendi', 'elimina', 'gruppo', 'avvisi_si', 'avvisi_no', 'archivia', 'disarchivia', 'priorita_alta', 'priorita_normale', 'priorita_bassa'] as const;
export type AzioneMultipla = (typeof AZIONI)[number];
export const eAzioneMultipla = (v: unknown): v is AzioneMultipla => typeof v === 'string' && (AZIONI as readonly string[]).includes(v);

/** La stessa azione su più ricerche. Si ferma al primo errore e dice quante ne ha già fatte. */
export async function azioneMultipla(ctx: Contesto, utenteId: string, ids: string[], azione: AzioneMultipla, gruppo: string | null = null): Promise<number> {
  const mie = (await ctx.db.q<{ id: string }>('select id from ricerche_vive where utente_id = $1 and id = any($2::uuid[])', [utenteId, ids])).map((r) => r.id);
  if (!mie.length) throw new ErroreRichiesta('Nessuna delle ricerche scelte esiste più.', 404);
  let fatte = 0;
  for (const id of mie) {
    if (azione === 'pausa' || azione === 'riprendi') await cambiaStato(ctx, utenteId, id, azione === 'pausa' ? 'pausa' : 'attiva');
    else if (azione === 'elimina') await eliminaRicerca(ctx, utenteId, id);
    else if (azione === 'archivia' || azione === 'disarchivia') await archiviaRicerca(ctx, utenteId, id, azione === 'archivia');
    else if (azione === 'gruppo') await aggiornaRicerca(ctx, utenteId, id, { gruppo });
    else if (azione === 'avvisi_si' || azione === 'avvisi_no') await aggiornaRicerca(ctx, utenteId, id, { notifiche: azione === 'avvisi_si' });
    else await aggiornaRicerca(ctx, utenteId, id, { priorita: azione === 'priorita_alta' ? 1 : azione === 'priorita_bassa' ? -1 : 0 });
    fatte++;
  }
  return fatte;
}

const nomeGruppo = (v: unknown): string => {
  const n = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  if (!n) throw new ErroreRichiesta('Scrivi un nome per il gruppo.');
  return n;
};

export async function creaGruppo(ctx: Contesto, utenteId: string, nome: unknown): Promise<string> {
  const n = nomeGruppo(nome);
  const tanti = await ctx.db.uno<{ n: number }>('select count(*)::int as n from gruppi where utente_id = $1', [utenteId]);
  if (tanti!.n >= 50) throw new ErroreRichiesta('Hai già 50 gruppi: unisci quelli simili.');
  const g = await ctx.db.uno<{ id: string }>(`insert into gruppi (utente_id, nome, ordine, creato_il) values ($1, $2, $3, $4) on conflict (utente_id, nome) do nothing returning id`, [utenteId, n, tanti!.n, ctx.ora()]);
  if (!g) throw new ErroreRichiesta(`Hai già un gruppo «${n}».`);
  return g.id;
}

export async function rinominaGruppo(ctx: Contesto, utenteId: string, id: string, nome: unknown): Promise<void> {
  const n = nomeGruppo(nome);
  const doppio = await ctx.db.uno('select 1 from gruppi where utente_id = $1 and nome = $2 and id <> $3', [utenteId, n, id]);
  if (doppio) throw new ErroreRichiesta(`Hai già un gruppo «${n}».`);
  const g = await ctx.db.uno('update gruppi set nome = $3 where id = $1 and utente_id = $2 returning id', [id, utenteId, n]);
  if (!g) throw new ErroreRichiesta('Questo gruppo non esiste più.', 404);
}

/** Le ricerche del gruppo restano, senza gruppo. */
export async function eliminaGruppo(ctx: Contesto, utenteId: string, id: string): Promise<void> {
  await ctx.db.tx(async (t) => {
    const g = await t.uno<{ nome: string }>('delete from gruppi where id = $1 and utente_id = $2 returning nome', [id, utenteId]);
    if (!g) throw new ErroreRichiesta('Questo gruppo non esiste più.', 404);
    // La chiave esterna ha già tolto il gruppo dalle ricerche: resta la traccia nello storico.
    const r = await t.q<{ id: string }>('select id from ricerche where utente_id = $1 and gruppo_id is null and id in (select ricerca_id from ricerche_modifiche where $2 = any(cosa))', [utenteId, `Gruppo: ${g.nome}`]);
    for (const x of r) await annotaModifica(t, x.id, [`Gruppo «${g.nome}» eliminato`], ctx.ora());
  });
}
