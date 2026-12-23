// Le condizioni scritte per esteso: «Nintendo Switch AND (OLED OR versione bianca) NOT rotto». Diventano le regole di sempre, che si vedono e
// si correggono: nome, altri nomi, parole obbligatorie, gruppi «almeno una tra», parole escluse. Gli operatori valgono solo in MAIUSCOLO:
// «Dungeons and Dragons» e «Lupo e cucciolo» restano nomi.

import { parole } from './testo.ts';
import { LIMITI } from './spec.ts';
import type { Spec } from './tipi.ts';

type Pezzo = { t: 'voce' | 'e' | 'o' | 'non' | '(' | ')'; v: string };
type Nodo = { n: 'voce'; v: string } | { n: 'e' | 'o'; f: Nodo[] } | { n: 'non'; f: Nodo };
type Clausola = { si: string[]; no: string[] };
export type Parti = Pick<Spec, 'nome' | 'altriNomi' | 'obbligatorie' | 'clausole' | 'escluse'>;
export type Letta = { ok: true; parti: Parti } | { ok: false; motivo: string };

class Sbaglio extends Error {}
const E = new Set(['AND', 'E', 'ET', 'UND', '&', '+', '&&']);
const O = new Set(['OR', 'O', 'OPPURE', 'OU', 'ODER', '|', '||', '/']);
const NON = new Set(['NOT', 'NON', 'SAUF', 'NICHT', 'OHNE']);

/** C'è almeno un operatore? Se no è una frase normale. */
export const haOperatori = (testo: string): boolean => /(?:^|[\s(])(?:AND|OR|NOT|OPPURE|NON|ODER|UND|OU)(?=[\s(])|\s\|\|?\s/.test(testo);

function pezzi(testo: string): Pezzo[] {
  const fuori: Pezzo[] = [];
  const re = /["«“]([^"»”]*)["»”]|([()])|([^\s()"«“]+)/g;
  let frase: string[] = [];
  const chiudi = (): void => { if (frase.length) fuori.push({ t: 'voce', v: frase.join(' ') }); frase = []; };
  for (const m of testo.matchAll(re)) {
    const [tutto, tra, parentesi, parola] = m;
    if (tra !== undefined) { chiudi(); if (parole(tra).length) fuori.push({ t: 'voce', v: tra.trim() }); continue; }
    if (parentesi) { chiudi(); fuori.push({ t: parentesi as '(' | ')', v: parentesi }); continue; }
    if (E.has(parola!)) { chiudi(); fuori.push({ t: 'e', v: tutto }); continue; }
    if (O.has(parola!)) { chiudi(); fuori.push({ t: 'o', v: tutto }); continue; }
    if (NON.has(parola!)) { chiudi(); fuori.push({ t: 'non', v: tutto }); continue; }
    if (/^-\p{L}/u.test(parola!)) { chiudi(); fuori.push({ t: 'non', v: '-' }, { t: 'voce', v: parola!.slice(1) }); continue; }
    frase.push(parola!);
  }
  chiudi();
  return fuori;
}

function leggi(p: Pezzo[]): Nodo {
  let i = 0;
  let fondo = 0;
  const ora = (): Pezzo | undefined => p[i];
  const fattore = (): Nodo => {
    const x = ora();
    if (!x) throw new Sbaglio('Dopo un operatore manca qualcosa da cercare.');
    if (x.t === 'non') { i++; return { n: 'non', f: fattore() }; }
    if (x.t === '(') {
      if (++fondo > 6) throw new Sbaglio('Ci sono troppe parentesi una dentro l\'altra.');
      i++;
      const dentro = espressione();
      if (ora()?.t !== ')') throw new Sbaglio('Manca una parentesi chiusa.');
      i++; fondo--;
      return dentro;
    }
    if (x.t === 'voce') { i++; return { n: 'voce', v: x.v }; }
    throw new Sbaglio(x.t === ')' ? 'C\'è una parentesi chiusa di troppo.' : `Prima di «${x.v}» manca qualcosa da cercare.`);
  };
  const termine = (): Nodo => {
    const f = [fattore()];
    // Due voci vicine senza operatore (una frase e una parentesi) si leggono come «e».
    for (let x = ora(); x && x.t !== 'o' && x.t !== ')'; x = ora()) { if (x.t === 'e') i++; f.push(fattore()); }
    return f.length === 1 ? f[0]! : { n: 'e', f };
  };
  const espressione = (): Nodo => {
    const f = [termine()];
    while (ora()?.t === 'o') { i++; f.push(termine()); }
    return f.length === 1 ? f[0]! : { n: 'o', f };
  };
  const n = espressione();
  if (i < p.length) throw new Sbaglio('C\'è una parentesi chiusa di troppo.');
  return n;
}

/** Un «e» di «oppure»: l'unica forma che le regole di una ricerca sanno tenere. */
function normale(n: Nodo, nega = false): Clausola[] {
  if (n.n === 'non') return normale(n.f, !nega);
  if (n.n === 'voce') return [nega ? { si: [], no: [n.v] } : { si: [n.v], no: [] }];
  if ((n.n === 'e') !== nega) return n.f.flatMap((f) => normale(f, nega));
  let fuori: Clausola[] = [{ si: [], no: [] }];
  for (const f of n.f) {
    const altre = normale(f, nega);
    fuori = fuori.flatMap((a) => altre.map((b) => ({ si: [...a.si, ...b.si], no: [...a.no, ...b.no] })));
    if (fuori.length > 40) throw new Sbaglio('Queste condizioni sono troppo intrecciate: dividile in più ricerche.');
  }
  return fuori;
}

const uniche = (v: string[]): string[] => v.filter((x, i) => v.findIndex((y) => parole(y).join(' ') === parole(x).join(' ')) === i);

export function leggiFormula(testo: string): Letta {
  try {
    const p = pezzi(testo.slice(0, 1000));
    if (!p.length) throw new Sbaglio('Scrivi cosa cerchi, per esempio: Nintendo Switch AND (OLED OR versione bianca) NOT rotto');
    const clausole = normale(leggi(p)).map((c) => ({ si: uniche(c.si), no: uniche(c.no) }));
    if (clausole.some((c) => c.no.length && c.si.length) || clausole.some((c) => c.no.length > 1)) throw new Sbaglio('Una parola esclusa non può stare dentro un «oppure»: scrivila fuori dalle parentesi.');
    const si = clausole.filter((c) => c.si.length).map((c) => c.si);
    if (!si.length) throw new Sbaglio('Scrivi almeno una cosa da cercare, non solo quelle da escludere.');
    const [nomi, ...resto] = si as [string[], ...string[][]];
    const gruppi = resto.filter((c) => c.length > 1);
    if (nomi.length > 9) throw new Sbaglio('Al massimo nove nomi per lo stesso oggetto.');
    if (gruppi.length > LIMITI.clausole) throw new Sbaglio(`Al massimo ${LIMITI.clausole} gruppi «almeno una tra».`);
    if (gruppi.some((g) => g.length > LIMITI.vociClausola)) throw new Sbaglio(`Al massimo ${LIMITI.vociClausola} parole in ogni gruppo.`);
    return { ok: true, parti: { nome: nomi[0]!.slice(0, 120), altriNomi: nomi.slice(1), obbligatorie: uniche(resto.filter((c) => c.length === 1).map((c) => c[0]!)).slice(0, 10), clausole: gruppi, escluse: uniche(clausole.flatMap((c) => c.no)) } };
  } catch (e) {
    if (e instanceof Sbaglio) return { ok: false, motivo: e.message };
    throw e;
  }
}

const tra = (v: string[]): string => (v.length > 1 ? `(${v.join(' OR ')})` : v[0]!);
/** Le stesse regole, scritte per esteso: per vedere e copiare la ricerca in una riga. */
export function formulaDi(s: Parti & Partial<Pick<Spec, 'alternative'>>): string {
  const nomi = [s.nome, ...s.altriNomi].filter(Boolean);
  const si = [...(nomi.length ? [tra(nomi)] : []), ...s.obbligatorie, ...(s.alternative?.length ? [tra(s.alternative)] : []), ...s.clausole.map(tra)];
  return [si.join(' AND '), ...s.escluse.map((e) => `NOT ${/\s/.test(e) ? `"${e}"` : e}`)].filter(Boolean).join(' ');
}
