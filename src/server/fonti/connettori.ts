// I marketplace che Scoutly legge da solo, tutti con la stessa forma. Ognuno ha il suo ciclo, il suo ritmo, il suo tetto e il suo stato:
// se uno si ferma, gli altri continuano. Subito (email inoltrate) e Wallapop (solo link) non leggono niente e non sono qui.
// eBay: senza chiavi legge le pagine pubbliche del sito come Vinted (ebay-pagine.ts); con le chiavi usa l'interfaccia ufficiale (ebay.ts).
// Subito: le pagine pubbliche del sito (subito-pagine.ts), con il suo robots.txt rispettato come quello di Vinted.

import { annota, type Contesto } from '../contesto.ts';
import type { AnnuncioLetto, Disponibilita, Fonte } from '../../condiviso/tipi.ts';
import { annuncioEbayDettaglio, cercaEbay, type Chiamata } from './ebay.ts';
import { leggiAnnuncioEbaySito, leggiRicercaEbay } from './ebay-pagine.ts';
import { controllaBloccoSubito, leggiAnnuncioSubito, leggiRicercaSubito } from './subito-pagine.ts';
import { ErroreFonte } from './errori.ts';
import { robotsPermette } from './robots.ts';
import { controllaBlocco, leggiAnnuncio, leggiRicerca, scarica, type Categoria, type FiltroLetto, type Lettore } from './vinted.ts';

export type PaginaLetta = { annunci: AnnuncioLetto[]; totale: number | null; filtri: FiltroLetto[]; note: string[]; modo?: string; categorie?: Categoria[] | null };
/** `titolo` e `foto` solo se la pagina li dice: servono agli annunci seguiti da un link, che all'inizio hanno solo l'indirizzo. */
export type Dettaglio = { descrizione: string | null; disponibilita: Disponibilita | null; prezzo: number | null; valuta: string | null; titolo?: string | null; foto?: string | null };
export type FonteLetta = Extract<Fonte, 'vinted' | 'ebay' | 'subito'>;
export const FONTI_LETTE: readonly FonteLetta[] = ['vinted', 'ebay', 'subito'];

export type Connettore = {
  fonte: FonteLetta;
  nome: string;
  /** Secondi tra due richieste. */
  intervalloSec: (ctx: Contesto) => number;
  /** Richieste al giorno, pagine dei singoli annunci comprese. */
  pagineGiorno: (ctx: Contesto) => number;
  /** Quante di quelle possono essere pagine di singoli annunci, in tutto il giorno e dopo ogni giro. */
  dettagliGiorno: (ctx: Contesto) => number;
  dettagliGiro: (ctx: Contesto) => number;
  /** Ogni quanto si ricontrolla un preferito. eBay: meno di 6 ore, come chiede la sua licenza. */
  ricontrolloMs: number;
  /** Se non può leggere per come è configurato, il motivo. */
  nonPronto: (ctx: Contesto) => Promise<string | null>;
  cerca: (ctx: Contesto, indirizzo: string, dati: Record<string, unknown>) => Promise<PaginaLetta>;
  /** `preferito`: si ricontrolla solo se è ancora in vendita, la descrizione non serve. */
  dettaglio: (ctx: Contesto, a: { id_esterno: string; url: string; preferito?: boolean }, dati: Record<string, unknown>) => Promise<Dettaglio>;
};

export const AGENTE = 'Scoutly';

export const lettoreDi = (ctx: Contesto): Lettore => ({
  // Si presenta per quello che è: nessun nome di browser.
  agente: `${AGENTE}/${ctx.versione} (${ctx.cfg.modo === 'server' ? `+${ctx.cfg.url}` : 'uso personale'})`,
  attesaMs: ctx.cfg.vinted.attesaMs, base: ctx.cfg.vinted.base,
});

/** robots.txt si rilegge una volta al giorno. Se un giorno dicesse di no, Scoutly non legge. Vale per Vinted e Subito, non per eBay. */
async function permessoRobots(ctx: Contesto, indirizzo: string, dati: Record<string, unknown>, fonte: 'vinted' | 'subito' = 'vinted'): Promise<boolean> {
  const u = new URL(indirizzo);
  const noti = (dati.robots ?? {}) as Record<string, { testo: string; quando: string }>;
  let mio = noti[u.host];
  if (!mio || ctx.ora().getTime() - Date.parse(mio.quando) > 86_400_000) {
    const r = await scarica(`https://${u.host}/robots.txt`, fonte === 'subito' ? lettoreSubito(ctx) : lettoreDi(ctx));
    if (r.stato === 403 || r.stato === 429 || r.stato >= 500) (fonte === 'subito' ? controllaBloccoSubito : controllaBlocco)(r.stato, r.intestazioni, r.testo);
    mio = { testo: r.stato === 200 ? r.testo.slice(0, 100_000) : '', quando: ctx.ora().toISOString() };
    await ctx.db.q(`update fonti set dati = jsonb_set(dati, '{robots}', coalesce(dati->'robots', '{}'::jsonb) || $1::jsonb) where id = $2`, [JSON.stringify({ [u.host]: mio }), fonte]);
    dati.robots = { ...noti, [u.host]: mio };
  }
  return robotsPermette(mio.testo, AGENTE, u.pathname + u.search);
}

export const VINTED: Connettore = {
  fonte: 'vinted', nome: 'Vinted',
  intervalloSec: (ctx) => ctx.cfg.vinted.intervalloSec,
  pagineGiorno: (ctx) => ctx.cfg.vinted.pagineGiorno,
  dettagliGiorno: (ctx) => Math.min(ctx.cfg.vinted.dettagliGiorno, Math.floor(ctx.cfg.vinted.pagineGiorno / 4)),
  dettagliGiro: (ctx) => ctx.cfg.vinted.dettagliGiro,
  ricontrolloMs: 24 * 3600_000,
  nonPronto: async () => null,
  cerca: async (ctx, indirizzo, dati) => {
    if (!(await permessoRobots(ctx, indirizzo, dati))) throw new ErroreFonte('blocco', 'Il file robots.txt di Vinted non permette più di leggere i risultati.');
    const conCategorie = !dati.categorie_il || ctx.ora().getTime() - Date.parse(String(dati.categorie_il)) > 7 * 86_400_000;
    return leggiRicerca(indirizzo, lettoreDi(ctx), conCategorie);
  },
  dettaglio: async (ctx, a, dati) => {
    // Se un giorno robots.txt chiudesse le pagine degli annunci, si smette di leggerle: le ricerche continuano.
    if (!(await permessoRobots(ctx, a.url, dati))) throw new ErroreFonte('richiesta', 'Il file robots.txt di Vinted non permette di leggere le pagine degli annunci.');
    return leggiAnnuncio(a.url, a.id_esterno, lettoreDi(ctx));
  },
};

export async function chiamataEbay(ctx: Contesto): Promise<Chiamata | null> {
  const chiavi = (await ctx.servizi()).ebay;
  return chiavi ? { base: ctx.cfg.ebay.base, chiavi, attesaMs: ctx.cfg.ebay.attesaMs } : null;
}

/** Le pagine del sito di eBay si leggono come quelle di Vinted: stesso nome onesto, stesso scaricatore senza cookie. */
export const lettoreEbay = (ctx: Contesto): Lettore => ({ ...lettoreDi(ctx), nome: 'eBay', attesaMs: ctx.cfg.ebay.attesaMs, base: ctx.cfg.ebay.sito });

export const EBAY: Connettore = {
  fonte: 'ebay', nome: 'eBay',
  intervalloSec: (ctx) => ctx.cfg.ebay.intervalloSec,
  pagineGiorno: (ctx) => ctx.cfg.ebay.chiamateGiorno,
  dettagliGiorno: (ctx) => Math.min(ctx.cfg.ebay.dettagliGiorno, Math.floor(ctx.cfg.ebay.chiamateGiorno / 4)),
  dettagliGiro: (ctx) => ctx.cfg.ebay.dettagliGiro,
  ricontrolloMs: 5 * 3600_000,
  // Senza chiavi non manca niente: si leggono le pagine del sito.
  nonPronto: async () => null,
  cerca: async (ctx, indirizzo) => {
    const c = await chiamataEbay(ctx);
    const p = c ? await cercaEbay(indirizzo, c) : await leggiRicercaEbay(indirizzo, lettoreEbay(ctx));
    return { ...p, filtri: [] };
  },
  dettaglio: async (ctx, a) => {
    const c = await chiamataEbay(ctx);
    return c ? annuncioEbayDettaglio(a.id_esterno, c, ctx.ora()) : leggiAnnuncioEbaySito(a.id_esterno, lettoreEbay(ctx), !a.preferito);
  },
};

/** Subito come Vinted: stesso nome onesto, stesso scaricatore senza cookie. */
export const lettoreSubito = (ctx: Contesto): Lettore => ({ ...lettoreDi(ctx), nome: 'Subito', attesaMs: ctx.cfg.subito.attesaMs, base: ctx.cfg.subito.base });

export const SUBITO: Connettore = {
  fonte: 'subito', nome: 'Subito',
  intervalloSec: (ctx) => ctx.cfg.subito.intervalloSec,
  pagineGiorno: (ctx) => ctx.cfg.subito.pagineGiorno,
  dettagliGiorno: (ctx) => Math.min(ctx.cfg.subito.dettagliGiorno, Math.floor(ctx.cfg.subito.pagineGiorno / 4)),
  dettagliGiro: (ctx) => ctx.cfg.subito.dettagliGiro,
  ricontrolloMs: 24 * 3600_000,
  nonPronto: async () => null,
  cerca: async (ctx, indirizzo, dati) => {
    if (!(await permessoRobots(ctx, indirizzo, dati, 'subito'))) throw new ErroreFonte('blocco', 'Il file robots.txt di Subito non permette più di leggere i risultati.');
    return { ...(await leggiRicercaSubito(indirizzo, lettoreSubito(ctx))), filtri: [] };
  },
  // La descrizione arriva con i risultati: la pagina dell'annuncio serve solo a sapere se un preferito c'è ancora.
  dettaglio: async (ctx, a, dati) => {
    if (!(await permessoRobots(ctx, a.url, dati, 'subito'))) throw new ErroreFonte('richiesta', 'Il file robots.txt di Subito non permette di leggere le pagine degli annunci.');
    return leggiAnnuncioSubito(a.url, lettoreSubito(ctx));
  },
};

export const CONNETTORI: Record<FonteLetta, Connettore> = { vinted: VINTED, ebay: EBAY, subito: SUBITO };
export const connettore = (f: Fonte): Connettore | null => (f === 'vinted' || f === 'ebay' || f === 'subito' ? CONNETTORI[f] : null);

/** Per il report: un connettore che non parte non deve far sparire gli altri. */
export async function prontoSicuro(ctx: Contesto, c: Connettore): Promise<string | null> {
  try { return await c.nonPronto(ctx); } catch (e) { await annota(ctx, c.fonte, e); return 'Configurazione non leggibile.'; }
}
