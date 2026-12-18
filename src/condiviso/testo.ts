// Pulizia e confronto dei testi. Solo funzioni pure: girano uguali sul server e nell'anteprima.

const ORDINALI: Record<string, string> = {
  prima: '1a', primo: '1a', first: '1a', premiere: '1a', premier: '1a', primera: '1a', '1st': '1a', '1ere': '1a', '1er': '1a',
  seconda: '2a', secondo: '2a', second: '2a', deuxieme: '2a', seconde: '2a', segunda: '2a', '2nd': '2a', '2eme': '2a', '2e': '2a',
  terza: '3a', terzo: '3a', third: '3a', troisieme: '3a', tercera: '3a', '3rd': '3a', '3eme': '3a', '3e': '3a',
  quarta: '4a', quarto: '4a', fourth: '4a', quatrieme: '4a', cuarta: '4a', '4th': '4a', '4eme': '4a', '4e': '4a',
};

const SINONIMI: Record<string, string> = {
  edition: 'edizione', edicion: 'edizione', auflage: 'edizione', generation: 'generazione', generacion: 'generazione', gen: 'generazione',
};

/** Le bandierine nei titoli dicono la lingua: «Terrorscape 🇫🇷». */
const BANDIERE: Record<string, string> = { IT: 'italiano', FR: 'francese', ES: 'spagnolo', DE: 'tedesco', GB: 'inglese', US: 'inglese', EN: 'inglese', PT: 'portoghese', NL: 'olandese', PL: 'polacco' };

/** Parole che non distinguono un oggetto da un altro. */
const VUOTE = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'una', 'uno', 'di', 'del', 'della', 'dei', 'delle', 'dell', 'da', 'in', 'con', 'per', 'e', 'ed', 'o',
  'the', 'of', 'a', 'an', 'and', 'for', 'de', 'du', 'des', 'et', 'les', 'el', 'los', 'las', 'y', 'der', 'die', 'das', 'und', 'von']);

const ARTICOLI = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'una', 'uno', 'the', 'a', 'an', 'les', 'el', 'los', 'las', 'der', 'die', 'das', 'den']);

/** La parola prima di quella in posizione `i`, saltando un articolo: in «lacci per le Air Force» davanti ad «air» c'è «per». */
export const parolaPrima = (p: string[], i: number): string | undefined => (ARTICOLI.has(p[i - 1] ?? '') ? p[i - 2] : p[i - 1]);

/** Minuscole, niente accenti né punteggiatura, «seconda», «2ª» e «2nd» nella stessa forma. */
export function parole(testo: string): string[] {
  const pulito = testo
    .replace(/([\u{1F1E6}-\u{1F1FF}])([\u{1F1E6}-\u{1F1FF}])/gu, (_, a: string, b: string) => {
      const sigla = String.fromCharCode(a.codePointAt(0)! - 0x1f1e6 + 65, b.codePointAt(0)! - 0x1f1e6 + 65);
      return ` ${BANDIERE[sigla] ?? ''} `;
    })
    .replace(/(\d)\s*[°º]/g, '$1a ')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!pulito) return [];
  const p = pulito.split(' ').map((x) => ORDINALI[x] ?? SINONIMI[x] ?? x);
  // «2a ed.» è un'edizione, «ed» da solo è una congiunzione.
  return p.map((x, i) => (x === 'ed' && /^\d+a$/.test(p[i - 1] ?? '') ? 'edizione' : x));
}

/** Senza gli articoli in testa: «Le Case della Follia» si trova anche in «Case della Follia». */
export function senzaArticolo(p: string[]): string[] {
  const i = p.findIndex((x) => !VUOTE.has(x));
  return i > 0 ? p.slice(i) : p;
}

export const normalizza = (testo: string): string => parole(testo).join(' ');

export const significative = (p: string[]): string[] => {
  const s = p.filter((x) => !VUOTE.has(x));
  return s.length ? s : p;
};

/** Radice grezza: unisce singolare e plurale («espansione/espansioni», «giochi/gioco», «expansions/expansion»). */
export function radice(parola: string): string {
  if (parola.length < 5 || /\d/.test(parola)) return parola;
  let r = parola;
  if (r.endsWith('s')) r = r.slice(0, -1);
  if (/(ch|gh)[ei]$/.test(r)) return r.slice(0, -2);
  return r.length >= 5 && /[aeio]$/.test(r) ? r.slice(0, -1) : r;
}

/** Distanza di modifica con scambio di lettere vicine, interrotta oltre `massimo`. */
export function distanza(a: string, b: string, massimo: number): number {
  if (Math.abs(a.length - b.length) > massimo) return massimo + 1;
  let prima: number[] = [];
  let riga = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nuova = [i];
    let minimo = i;
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(riga[j]! + 1, nuova[j - 1]! + 1, riga[j - 1]! + costo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prima[j - 2]! + 1);
      nuova.push(v);
      minimo = Math.min(minimo, v);
    }
    if (minimo > massimo) return massimo + 1;
    prima = riga;
    riga = nuova;
  }
  return riga[b.length]!;
}

/** Quanto essere larghi nel confronto. Di serie tutto acceso, come fino alla 0.2.0. */
export type Larghezza = { radici?: boolean; simili?: boolean };

/** Uguali, stessa radice, oppure un errore di battitura (solo su parole lunghe e senza numeri). */
export function confrontaParola(cercata: string, trovata: string, l: Larghezza = {}): 'uguale' | 'simile' | null {
  if (cercata === trovata || (l.radici !== false && radice(cercata) === radice(trovata))) return 'uguale';
  if (l.simili === false || /\d/.test(cercata) || /\d/.test(trovata)) return null;
  const lunga = Math.min(cercata.length, trovata.length);
  if (lunga < 6) return null;
  const massimo = lunga >= 10 ? 2 : 1;
  return distanza(cercata, trovata, massimo) <= massimo ? 'simile' : null;
}

/**
 * Cerca `frase` come parole consecutive del titolo. Confronta le parole unite, così «Terror Scape» e «Terrorscape»,
 * «iPhone14» e «iPhone 14» sono la stessa cosa, ma «scape» dentro «landscape» no.
 */
export function trovaFrase(titolo: string[], frase: string[]): { da: number; a: number } | null {
  const cercata = frase.join('');
  if (!cercata) return null;
  for (let i = 0; i < titolo.length; i++) {
    let unita = '';
    for (let j = i; j < titolo.length && unita.length < cercata.length; j++) {
      unita += titolo[j];
      if (unita === cercata) return { da: i, a: j };
    }
  }
  return null;
}

/** Come `trovaFrase`, ma accetta singolare e plurale parola per parola (se `radici` non è spento). */
export function contieneEspressione(titolo: string[], espressione: string, l: Larghezza = {}): { da: number; a: number } | null {
  return tutteLeVolte(titolo, espressione, l)[0] ?? null;
}

/** Ogni punto in cui compare `espressione`, da sinistra. */
export function tutteLeVolte(testo: string[], espressione: string, l: Larghezza = {}): { da: number; a: number }[] {
  const cercate = parole(espressione);
  if (!cercate.length) return [];
  const fuori: { da: number; a: number }[] = [];
  const unita = cercate.join('');
  const radici = cercate.map(radice);
  for (let i = 0; i < testo.length; i++) {
    let trovata: { da: number; a: number } | null = null;
    let insieme = '';
    for (let j = i; j < testo.length && insieme.length < unita.length; j++) {
      insieme += testo[j];
      if (insieme === unita) { trovata = { da: i, a: j }; break; }
    }
    if (!trovata && l.radici !== false && i + radici.length <= testo.length && radici.every((r, k) => radice(testo[i + k]!) === r)) trovata = { da: i, a: i + radici.length - 1 };
    if (trovata) { fuori.push(trovata); i = trovata.a; }
  }
  return fuori;
}

const NEGAZIONI = new Set(['senza', 'non', 'no', 'niente', 'nessun', 'nessuna', 'manca', 'mancano', 'without', 'sin', 'sans', 'ohne', 'not']);

/** «Senza espansioni», «non include la scatola»: la parola c'è, ma per dire che manca. Guarda fino a due parole prima. */
export function negata(testo: string[], dove: { da: number }): boolean {
  for (let k = 1; k <= 2; k++) {
    const p = testo[dove.da - k];
    if (p === undefined) return false;
    if (NEGAZIONI.has(p)) return true;
    if (!ARTICOLI.has(p) && !VUOTE.has(p)) return false;
  }
  return false;
}

/** Divide un campo «parole separate da virgole» in voci pulite e senza doppioni. */
export function elenco(testo: string | string[], massimo = 40): string[] {
  const voci = (Array.isArray(testo) ? testo : testo.split(/[,;\n]/)).map((v) => v.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const viste = new Set<string>();
  return voci.filter((v) => {
    const k = normalizza(v);
    if (!k || viste.has(k)) return false;
    viste.add(k);
    return true;
  }).slice(0, massimo);
}
