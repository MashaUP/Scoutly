// Cosa è cambiato in una ricerca, in parole: lo storico che vede chi la usa. Funzione pura, provata a parte.

import { euro } from './prezzi.ts';
import { blocchi, nomeIntervallo } from './orari.ts';
import { pulisciUrgenza } from './spec.ts';
import { descriviUrgenza } from './urgenza.ts';
import { CONDIZIONI, FONTI, NOME_AMBITO, NOME_FONTE, type Fonte, type Mercato, type Spec } from './tipi.ts';

export type Fotografia = { titolo: string; spec: Spec; orari: number[] | null; intervallo: number | null };

const prezzo = (c: number | null | undefined): string => (c === null || c === undefined ? 'nessun limite' : euro(c, 'EUR'));
const lista = (v: string[]): string => v.map((x) => `«${x}»`).join(', ');
const MODO = { stretto: 'solo quelli precisi', equilibrato: 'precisi e quasi', ampio: 'anche i dubbi' } as const;

function differenzaElenco(cosa: string, prima: string[], dopo: string[], fuori: string[]): void {
  const piu = dopo.filter((x) => !prima.includes(x));
  const meno = prima.filter((x) => !dopo.includes(x));
  if (piu.length) fuori.push(`${cosa}: aggiunte ${lista(piu)}`);
  if (meno.length) fuori.push(`${cosa}: tolte ${lista(meno)}`);
}

function differenzaMercato(f: Fonte, a: Mercato, b: Mercato, fuori: string[]): void {
  const n = NOME_FONTE[f];
  if (a.prezzoDa !== b.prezzoDa) fuori.push(b.prezzoDa === undefined ? `Prezzo minimo su ${n}: come gli altri` : `Prezzo minimo su ${n}: ${prezzo(b.prezzoDa)}`);
  if (a.prezzoA !== b.prezzoA) fuori.push(b.prezzoA === undefined ? `Prezzo massimo su ${n}: come gli altri` : `Prezzo massimo su ${n}: ${prezzo(b.prezzoA)}`);
  if (a.ambito !== b.ambito) fuori.push(`Dove cercare su ${n}: ${b.ambito ? NOME_AMBITO[b.ambito].toLowerCase() : 'come gli altri'}`);
  if (a.intervallo !== b.intervallo) fuori.push(b.intervallo ? `Controllo su ${n}: ogni ${b.intervallo} minuti` : `Controllo su ${n}: come gli altri`);
  if ((a.notifiche !== false) !== (b.notifiche !== false)) fuori.push(`Avvisi da ${n}: ${b.notifiche === false ? 'spenti' : 'accesi'}`);
  if ((a.vendita ?? 'tutte') !== (b.vendita ?? 'tutte')) fuori.push(`Tipo di vendita su ${n}: ${{ tutte: 'tutte', asta: 'solo aste', subito: 'solo «Compralo subito»' }[b.vendita ?? 'tutte']}`);
  if ((a.paese ?? null) !== (b.paese ?? null)) fuori.push(`Paese su ${n}: ${b.paese ?? 'ovunque'}`);
  if (Boolean(a.spedizioneGratis) !== Boolean(b.spedizioneGratis)) fuori.push(`Spedizione gratuita su ${n}: ${b.spedizioneGratis ? 'sì' : 'non richiesta'}`);
  if ((a.stato ?? 'tutti') !== (b.stato ?? 'tutti')) fuori.push(`Condizione su ${n}: ${{ tutti: 'tutte', nuovo: 'solo nuovo', usato: 'solo usato' }[b.stato ?? 'tutti']}`);
}

/** Le differenze tra due versioni di una ricerca, una frase per cosa cambiata. Vuoto se è uguale. */
export function cosaCambia(a: Fotografia, b: Fotografia): string[] {
  const fuori: string[] = [];
  const s = a.spec;
  const t = b.spec;
  if (a.titolo !== b.titolo) fuori.push(`Nome: «${a.titolo}» → «${b.titolo}»`);
  if (s.nome !== t.nome) fuori.push(`Cosa cerchi: «${s.nome}» → «${t.nome}»`);
  differenzaElenco('Altri nomi', s.altriNomi, t.altriNomi, fuori);
  if (s.variante !== t.variante) fuori.push(t.variante ? `Variante: «${t.variante}»` : 'Variante: nessuna');
  differenzaElenco('Parole obbligatorie', s.obbligatorie, t.obbligatorie, fuori);
  differenzaElenco('Parole alternative', s.alternative ?? [], t.alternative ?? [], fuori);
  differenzaElenco('Parole escluse', s.escluse, t.escluse, fuori);
  if (Boolean(s.esatta) !== Boolean(t.esatta)) fuori.push(t.esatta ? 'Frase esatta: sì' : 'Frase esatta: no');
  if ((s.tolleranza !== false) !== (t.tolleranza !== false)) fuori.push(t.tolleranza === false ? 'Errori di battitura: non accettati' : 'Errori di battitura: accettati');
  if ((s.varianti !== false) !== (t.varianti !== false)) fuori.push(t.varianti === false ? 'Plurali e traduzioni: spenti' : 'Plurali e traduzioni: accesi');
  if ((s.ambito ?? 'titolo') !== (t.ambito ?? 'titolo')) fuori.push(`Dove cercare: ${NOME_AMBITO[t.ambito ?? 'titolo'].toLowerCase()}`);
  if (s.prezzoDa !== t.prezzoDa) fuori.push(`Prezzo minimo: ${prezzo(s.prezzoDa)} → ${prezzo(t.prezzoDa)}`);
  if (s.prezzoA !== t.prezzoA) fuori.push(`Prezzo massimo: ${prezzo(s.prezzoA)} → ${prezzo(t.prezzoA)}`);
  const condizione = (ids: number[]): string => (ids.length ? CONDIZIONI.filter((c) => ids.includes(c.id)).map((c) => c.nome.toLowerCase()).join(', ') : 'tutte');
  if (condizione(s.condizioni) !== condizione(t.condizioni)) fuori.push(`Condizioni su Vinted: ${condizione(t.condizioni)}`);
  if ((s.categoria?.id ?? null) !== (t.categoria?.id ?? null)) fuori.push(t.categoria ? `Categoria: ${t.categoria.titolo}` : 'Categoria: nessuna');
  if (s.senzaAccessori !== t.senzaAccessori) fuori.push(t.senzaAccessori ? 'Accessori e pezzi: esclusi' : 'Accessori e pezzi: accettati');
  if (s.senzaEspansioni !== t.senzaEspansioni) fuori.push(t.senzaEspansioni ? 'Espansioni: escluse' : 'Espansioni: accettate');
  if (s.modo !== t.modo) fuori.push(`Quali annunci: ${MODO[t.modo]}`);
  if (s.link !== t.link) fuori.push(t.link ? 'Link di Vinted: cambiato' : 'Link di Vinted: tolto');
  for (const f of FONTI) {
    const prima = s.fonti.includes(f);
    const dopo = t.fonti.includes(f);
    if (prima !== dopo) fuori.push(`${NOME_FONTE[f]}: ${dopo ? 'aggiunto' : 'tolto'}`);
    if (dopo) differenzaMercato(f, s.mercati?.[f] ?? {}, t.mercati?.[f] ?? {}, fuori);
  }
  const fasce = (o: number[]): string => blocchi(o).map((x) => (x.ore >= 24 ? 'tutto il giorno' : `${x.da}:00–${(x.da + x.ore) % 24}:00`)).join(', ');
  if (JSON.stringify(a.orari) !== JSON.stringify(b.orari)) fuori.push(b.orari ? `Orari: ${fasce(b.orari)}` : 'Orari: come le altre ricerche');
  if (a.intervallo !== b.intervallo) fuori.push(b.intervallo ? `Controllo: ${nomeIntervallo(b.intervallo)}` : 'Controllo: come le altre ricerche');
  // Le ricerche di prima della 0.6.0 non hanno l'urgenza: vale come spenta.
  const ua = descriviUrgenza(pulisciUrgenza(s.urgenza));
  const ub = descriviUrgenza(pulisciUrgenza(t.urgenza));
  if (ua !== ub) fuori.push(ub ?? 'Urgenza: spenta');
  return fuori;
}
