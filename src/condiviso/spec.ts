// Lo schema di una ricerca: dalla forma salvata (anche quella vecchia) alle regole che valgono per ogni marketplace.
// Funzioni pure: le usano il server, il bot e l'interfaccia.

import { intervalloValido } from './orari.ts';
import { elenco } from './testo.ts';
import { CON_DESCRIZIONE, CONDIZIONI, FONTI, TIPI_ANNUNCIO, type Ambito, type Distanza, type Fonte, type Mercato, type Modo, type Spec, type Urgenza } from './tipi.ts';

const AMBITI: readonly Ambito[] = ['titolo', 'descrizione', 'entrambi'];
export const eAmbito = (v: unknown): v is Ambito => AMBITI.includes(v as Ambito);

const intero = (v: unknown, massimo: number): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= massimo ? (v as number) : null);
/** Centesimi, fino a quasi un milione di euro. */
export const prezzoValido = (v: unknown): number | null => intero(v, 99_999_900);
const testo = (v: unknown, massimo: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, massimo) : '');
const voci = (v: unknown, n: number): string[] => elenco(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 80)) : [], n);

export const LIMITI = { clausole: 5, vociClausola: 10, flessibile: 50, km: [1, 1000] } as const;
/** Una distanza ha senso solo con un luogo vero e un raggio. */
export function pulisciDistanza(v: unknown): Distanza | null {
  const d = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const n = (x: unknown, da: number, a: number): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= da && x <= a ? x : null);
  const lat = n(d.lat, -90, 90); const lon = n(d.lon, -180, 180); const km = n(d.km, ...LIMITI.km);
  const luogo = testo(d.luogo, 80);
  return luogo && lat !== null && lon !== null && km !== null ? { luogo, lat, lon, km: Math.round(km), senza: d.senza !== false } : null;
}

/** Le regole di un marketplace: solo i campi noti, con valori sensati. Un campo che manca resta «come la ricerca». */
export function pulisciMercato(grezzo: unknown, fonte: Fonte): Mercato {
  const m = (grezzo && typeof grezzo === 'object' ? grezzo : {}) as Record<string, unknown>;
  const fuori: Mercato = {};
  for (const k of ['prezzoDa', 'prezzoA'] as const) {
    if (!(k in m) || m[k] === undefined) continue;
    if (m[k] === null) fuori[k] = null;
    else {
      const n = prezzoValido(m[k]);
      if (n !== null) fuori[k] = n;
    }
  }
  if (eAmbito(m.ambito) && CON_DESCRIZIONE.includes(fonte)) fuori.ambito = m.ambito;
  if (intervalloValido(m.intervallo)) fuori.intervallo = m.intervallo;
  if (m.notifiche === false) fuori.notifiche = false;
  if (fonte === 'ebay') {
    if (m.vendita === 'asta' || m.vendita === 'subito') fuori.vendita = m.vendita;
    if (typeof m.paese === 'string' && /^[A-Z]{2}$/.test(m.paese)) fuori.paese = m.paese;
    if (m.spedizioneGratis === true) fuori.spedizioneGratis = true;
  }
  if ((fonte === 'ebay' || fonte === 'wallapop') && (m.stato === 'nuovo' || m.stato === 'usato')) fuori.stato = m.stato;
  return fuori;
}

export const URGENZA_DI_SERIE: Urgenza = { attiva: false, sempre: true, parole: [], prezzoSotto: null, prezzoBasso: false, tutte: true, volte: 3, ogniMin: 5 };
export const LIMITI_URGENZA = { volte: [1, 10], ogniMin: [1, 60] } as const;

const tra = (v: unknown, [da, a]: readonly [number, number], serie: number): number => (Number.isInteger(v) && (v as number) >= da && (v as number) <= a ? (v as number) : serie);

/** L'urgenza di una ricerca, con valori sensati. Le ricerche di prima della 0.6.0 non ne hanno: spenta. */
export function pulisciUrgenza(grezza: unknown): Urgenza {
  const u = (grezza && typeof grezza === 'object' ? grezza : {}) as Record<string, unknown>;
  return {
    attiva: u.attiva === true,
    sempre: u.sempre !== false,
    parole: voci(u.parole, 10),
    prezzoSotto: prezzoValido(u.prezzoSotto),
    prezzoBasso: u.prezzoBasso === true,
    tutte: u.tutte !== false,
    volte: tra(u.volte, LIMITI_URGENZA.volte, URGENZA_DI_SERIE.volte),
    ogniMin: tra(u.ogniMin, LIMITI_URGENZA.ogniMin, URGENZA_DI_SERIE.ogniMin),
  };
}

/**
 * Legge una ricerca salvata, anche dello schema 1, senza fermarsi mai: un campo strano torna al valore di serie.
 * Per quello che arriva dalle persone c'è `controllaSpec` sul server, che invece dice cosa non va.
 */
export function aggiornaSpec(grezza: unknown): Spec {
  const g = (grezza && typeof grezza === 'object' ? grezza : {}) as Record<string, unknown>;
  const cat = g.categoria as { id?: unknown; titolo?: unknown } | null | undefined;
  const idCat = intero(cat?.id, 999_999);
  const mercati: Partial<Record<Fonte, Mercato>> = {};
  const m = g.mercati && typeof g.mercati === 'object' ? (g.mercati as Record<string, unknown>) : {};
  for (const f of FONTI) {
    if (!m[f]) continue;
    const pulito = pulisciMercato(m[f], f);
    if (Object.keys(pulito).length) mercati[f] = pulito;
  }
  return {
    schema: 2,
    nome: testo(g.nome, 120),
    altriNomi: voci(g.altriNomi, 8),
    variante: testo(g.variante, 60),
    obbligatorie: voci(g.obbligatorie, 10),
    alternative: voci(g.alternative, 10),
    clausole: (Array.isArray(g.clausole) ? g.clausole : []).map((c) => voci(c, LIMITI.vociClausola)).filter((c) => c.length).slice(0, LIMITI.clausole),
    escluse: voci(g.escluse, 40),
    marcheEscluse: voci(g.marcheEscluse, 20),
    tipiEsclusi: TIPI_ANNUNCIO.filter((t) => Array.isArray(g.tipiEsclusi) && (g.tipiEsclusi as unknown[]).includes(t)),
    esatta: g.esatta === true,
    tolleranza: g.tolleranza !== false,
    varianti: g.varianti !== false,
    // Una ricerca di prima non cambia da sola: i nomi equivalenti li accende la persona.
    sinonimi: g.sinonimi === true,
    ambito: eAmbito(g.ambito) ? g.ambito : 'titolo',
    prezzoDa: prezzoValido(g.prezzoDa),
    prezzoA: prezzoValido(g.prezzoA),
    prezzoFlessibile: Math.round(Math.min(LIMITI.flessibile, Math.max(0, typeof g.prezzoFlessibile === 'number' && Number.isFinite(g.prezzoFlessibile) ? g.prezzoFlessibile : 0))),
    distanza: pulisciDistanza(g.distanza),
    condizioni: Array.isArray(g.condizioni) ? CONDIZIONI.map((c) => c.id).filter((id) => (g.condizioni as unknown[]).includes(id)) : [],
    categoria: idCat ? { id: idCat, titolo: testo(cat?.titolo, 120) || 'Categoria' } : null,
    senzaAccessori: g.senzaAccessori !== false,
    senzaEspansioni: g.senzaEspansioni === true,
    modo: (['stretto', 'equilibrato', 'ampio'] as Modo[]).find((x) => x === g.modo) ?? 'equilibrato',
    fonti: FONTI.filter((f) => (Array.isArray(g.fonti) ? (g.fonti as unknown[]).includes(f) : f === 'vinted')),
    link: typeof g.link === 'string' && g.link.startsWith('https://') ? g.link : null,
    mercati,
    urgenza: pulisciUrgenza(g.urgenza),
  };
}

export const mercatoDi = (spec: Spec, fonte: Fonte): Mercato => spec.mercati?.[fonte] ?? {};

/** Dove si cercano le parole su questo marketplace. Dove la descrizione non arriva, solo nel titolo. */
export const ambitoPer = (spec: Spec, fonte: Fonte): Ambito => (CON_DESCRIZIONE.includes(fonte) ? (mercatoDi(spec, fonte).ambito ?? spec.ambito ?? 'titolo') : 'titolo');

/**
 * Le regole che valgono davvero per gli annunci di un marketplace: quelle della ricerca, con sopra quelle del marketplace.
 * Le condizioni e la categoria sono quelle di Vinted: altrove il filtro lo fa il marketplace stesso, quando può.
 */
export function specPer(spec: Spec, fonte: Fonte): Spec {
  const m = mercatoDi(spec, fonte);
  return {
    ...spec,
    prezzoDa: m.prezzoDa === undefined ? spec.prezzoDa : m.prezzoDa,
    prezzoA: m.prezzoA === undefined ? spec.prezzoA : m.prezzoA,
    ambito: ambitoPer(spec, fonte),
    condizioni: fonte === 'vinted' ? spec.condizioni : [],
    categoria: fonte === 'vinted' ? spec.categoria : null,
    link: fonte === 'vinted' ? spec.link : null,
  };
}

/** Se per questo marketplace partono gli avvisi. */
export const notificaPer = (spec: Spec, fonte: Fonte): boolean => mercatoDi(spec, fonte).notifiche !== false;

/** Il massimo vero, con la tolleranza scelta: è quello da chiedere ai marketplace e oltre il quale un annuncio è fuori. */
export const prezzoMassimo = (s: Pick<Spec, 'prezzoA' | 'prezzoFlessibile'>): number | null => (s.prezzoA === null ? null : Math.round(s.prezzoA * (1 + (s.prezzoFlessibile ?? 0) / 100)));
