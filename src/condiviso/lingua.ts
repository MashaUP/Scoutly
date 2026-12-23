// Le lingue. La chiave di ogni testo è la frase in italiano: se manca una traduzione si vede l'italiano, mai un codice.
// Le tabelle stanno in lingue/ (una riga per frase: italiano, inglese, francese, tedesco); `npm run check` controlla che non manchi niente.

export const LINGUE = ['it', 'en', 'fr', 'de'] as const;
export type Lingua = (typeof LINGUE)[number];
export const NOME_LINGUA: Record<Lingua, string> = { it: 'Italiano', en: 'English', fr: 'Français', de: 'Deutsch' };
/** La regione serve a numeri, prezzi e date: «1.200,50 €» in italiano, «€1,200.50» in inglese. */
export const LOCALE: Record<Lingua, string> = { it: 'it-IT', en: 'en-GB', fr: 'fr-FR', de: 'de-DE' };

/** italiano, inglese, francese, tedesco */
export type Riga = readonly [string, string, string, string];
export type Dizionario = Readonly<Record<string, string>>;
export type Valore = string | number;

export const eLingua = (v: unknown): v is Lingua => typeof v === 'string' && (LINGUE as readonly string[]).includes(v);

/** La prima lingua conosciuta tra quelle del browser («de-CH, fr;q=0.8»), altrimenti inglese per chi non parla italiano. */
export function linguaDa(preferite: string | readonly string[] | null | undefined): Lingua {
  const voci = typeof preferite === 'string' ? preferite.split(',').map((v) => v.split(';')[0]!.trim()) : (preferite ?? []);
  for (const v of voci) {
    const l = v.slice(0, 2).toLowerCase();
    if (eLingua(l)) return l;
  }
  return voci.length ? 'en' : 'it';
}

/** {0}, {1}… nel testo diventano i valori, nell'ordine. Le traduzioni possono metterli dove serve. */
export const riempi = (testo: string, valori: readonly Valore[]): string => (valori.length ? testo.replace(/\{(\d+)\}/g, (tutto, n: string) => { const v = valori[Number(n)]; return v === undefined ? tutto : String(v); }) : testo);

export type Traduttore = {
  lingua: Lingua;
  locale: string;
  /** Una frase scritta nel codice, con i suoi valori. */
  t: (chiave: string, ...valori: Valore[]) => string;
  /** Singolare o plurale: `n(3, 'annuncio', 'annunci')` cerca «{0} annunci». Gli altri valori sono {1}, {2}… */
  n: (quanti: number, uno: string, molti: string, ...altri: Valore[]) => string;
  /** Una frase già composta (arriva dal server o dal database): si riconosce anche con i valori dentro. */
  tr: (testo: string | null | undefined) => string;
  /** Un importo in centesimi, nella valuta dell'annuncio. */
  euro: (centesimi: number | null, valuta?: string) => string;
  numero: (n: number) => string;
};

const conSegnaposto = (uno: string): string => (uno.includes('{0}') ? uno : `{0} ${uno}`);
const speciali = /[.*+?^${}()|[\]\\]/g;

/** Tra virgolette ci sono quasi sempre parole di chi cerca (il nome di una ricerca): non si traducono, anche se per caso sono nelle tabelle. */
const PAROLE_NOSTRE = /^(?:Condizione|Vinted non ha applicato)/;
type Modello = { re: RegExp; ordine: { n: number; suo: boolean }[]; chiave: string; peso: number };
/** Le chiavi con i segnaposto, come espressioni che riconoscono la frase già riempita. Prima le più precise. */
function modelliDi(diz: Dizionario): Modello[] {
  const fuori: Modello[] = [];
  for (const chiave of Object.keys(diz)) {
    if (!chiave.includes('{')) continue;
    const ordine: Modello['ordine'] = [];
    const parti = chiave.split(/\{(\d+)\}/);
    let re = '';
    let peso = 0;
    for (const [i, p] of parti.entries()) {
      if (i % 2) { ordine.push({ n: Number(p), suo: parti[i - 1]!.endsWith('«') && !PAROLE_NOSTRE.test(chiave) }); re += '([\\s\\S]+?)'; } else { re += p.replace(speciali, '\\$&'); peso += p.replace(/[^\p{L}]/gu, '').length; }
    }
    // Una frase fatta quasi solo di segnaposto riconoscerebbe qualsiasi cosa.
    if (peso >= 4) fuori.push({ re: new RegExp(`^${re}$`, 'u'), ordine, chiave, peso });
  }
  return fuori.sort((a, b) => b.peso - a.peso);
}

const SIMBOLI: Record<string, string> = { '€': 'EUR', '£': 'GBP', $: 'USD', US$: 'USD' };
/** «1.200,50 €» scritto all'italiana dentro una frase: si riscrive come vuole la lingua. */
/** «Chrome su Windows»: il nome di un canale o di un accesso. */
const DISPOSITIVO = /^(Brave|Edge|Opera|Firefox|Chrome|Safari|Browser) su (iPhone|iPad|Android|Windows|Mac|Linux)$/;
const EURO_IT = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?\s?(€|£|US\$|\$)$/;

const formati = new Map<string, Intl.NumberFormat>();
export function denaro(locale: string, centesimi: number, valuta: string): string {
  const tondo = centesimi % 100 === 0;
  const k = `${locale}|${valuta}|${tondo}`;
  let f = formati.get(k);
  if (!f) {
    try { f = new Intl.NumberFormat(locale, { style: 'currency', currency: valuta, minimumFractionDigits: tondo ? 0 : 2, maximumFractionDigits: 2, useGrouping: true }); }
    // Una valuta che Intl non conosce: il numero resta giusto e la sigla si vede.
    catch { return `${new Intl.NumberFormat(locale, { minimumFractionDigits: tondo ? 0 : 2 }).format(centesimi / 100)} ${valuta}`; }
    formati.set(k, f);
  }
  // Lo spazio che non va a capo tra numero e simbolo resta: «60 €» non si spezza.
  return f.format(centesimi / 100);
}

export function traduttore(lingua: Lingua, diz: Dizionario | null): Traduttore {
  const locale = LOCALE[lingua];
  const interi = new Intl.NumberFormat(locale);
  const t: Traduttore['t'] = (chiave, ...valori) => riempi(diz?.[chiave] ?? chiave, valori);
  const singolare = (n: number): boolean => (lingua === 'fr' ? Math.abs(n) < 2 : n === 1);
  let modelli: Modello[] | null = null;
  const gia = new Map<string, string>();

  const valore = (v: string): string => {
    const e = EURO_IT.exec(v);
    if (e) return denaro(locale, Number(e[1]!.replace(/\./g, '')) * 100 + Number(e[2] ?? 0), SIMBOLI[e[3]!] ?? 'EUR');
    return riconosci(v) ?? v;
  };
  /** `null` se la frase non è nelle tabelle. */
  const riconosci = (testo: string): string | null => {
    const esatta = diz![testo];
    if (esatta !== undefined) return esatta;
    const d = DISPOSITIVO.exec(testo);
    if (d) return t('{0} su {1}', d[1]!, d[2]!);
    // «prima edizione» o «ita»: parole di chi cerca, cambia solo la congiunzione.
    if (/^«[^»]*»(?: o «[^»]*»)+$/.test(testo)) return new Intl.ListFormat(locale, { type: 'disjunction' }).format(testo.slice(1, -1).split('» o «').map((x) => `«${x}»`));
    modelli ??= modelliDi(diz!);
    for (const m of modelli) {
      const r = m.re.exec(testo);
      if (!r) continue;
      const valori: string[] = [];
      m.ordine.forEach(({ n, suo }, i) => { valori[n] = suo ? r[i + 1]! : valore(r[i + 1]!); });
      return riempi(diz![m.chiave]!, valori);
    }
    return null;
  };
  const tr: Traduttore['tr'] = (testo) => {
    if (!testo) return '';
    if (!diz) return testo;
    const nota = gia.get(testo);
    if (nota !== undefined) return nota;
    let fuori = riconosci(testo);
    if (fuori === null) {
      // Più frasi attaccate: ognuna per conto suo. Quello che non si riconosce resta com'è.
      const frasi = testo.split(/(?<=[.!?])\s+/);
      fuori = frasi.length > 1 ? frasi.map((f) => riconosci(f) ?? riconosci(f.replace(/\.$/, ''))?.replace(/\.?$/, '.') ?? f).join(' ') : testo;
    }
    if (gia.size > 2000) gia.clear();
    gia.set(testo, fuori);
    return fuori;
  };
  return {
    lingua, locale, t, tr,
    n: (quanti, uno, molti, ...altri) => t(conSegnaposto(singolare(quanti) ? uno : molti), interi.format(quanti), ...altri),
    euro: (centesimi, valuta = 'EUR') => (centesimi === null ? t('prezzo non indicato') : denaro(locale, centesimi, valuta)),
    numero: (n) => interi.format(n),
  };
}

/** Dalle tabelle al dizionario di una lingua. */
/** In francese « : ; ? ! % » non si staccano mai dalla parola: nelle tabelle c'è uno spazio normale, qui diventa uno che non va a capo. */
export const conSpaziFissi = (s: string): string => s.replace(/« /g, '«\u00a0').replace(/ (?=[»:%€])/g, '\u00a0').replace(/ (?=[;?!])/g, '\u202f');

export function dizionario(righe: readonly Riga[], lingua: Lingua): Dizionario | null {
  if (lingua === 'it') return null;
  const i = LINGUE.indexOf(lingua) as 1 | 2 | 3;
  return Object.fromEntries(righe.map((r) => [r[0], lingua === 'fr' ? conSpaziFissi(r[i]) : r[i]]));
}
