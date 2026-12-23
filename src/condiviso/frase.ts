// Una ricerca scritta come un messaggio: «Le Case della Follia / Mansions of Madness max 70 -espansione», oppure come si parla:
// «Cerca una Nintendo Switch OLED sotto i 150 euro, in buone condizioni e preferibilmente vicino a Roma». Regole scritte a mano, in quattro lingue:
// niente viene mandato fuori, e quello che si è capito si vede prima di salvare. (L'assistente con un modello, se c'è, passa da server/assistente.ts.)

import { haOperatori, leggiFormula } from './formula.ts';
import { centesimi } from './prezzi.ts';
import { elenco } from './testo.ts';
import { SPEC_VUOTA, type Fonte, type Spec } from './tipi.ts';
import { leggiLinkVinted, trovaLinkVinted } from './vinted-url.ts';

/** `luogo`: solo il nome, perché le coordinate le conosce il server. */
export type Frase = { ok: true; spec: Spec; luogo: { nome: string; km: number } | null } | { ok: false; motivo: string };

const CIFRA = '(\\d{1,3}(?:[. ]\\d{3})+(?:,\\d{1,2})?|\\d{1,6}(?:[.,]\\d{1,2})?)';
const EURO = '\\s*(?:€|euros?|eur)?';
const FINE = '(?=[\\s,;.!?]|$)';
const INIZIO = new RegExp(`^\\s*(?:(?:ciao|salve|hi|hello|bonjour|hallo)[,!.]?\\s+)?(?:(?:per favore|please|bitte)[,]?\\s+)?(?:${[
  '(?:mi\\s+)?(?:cercami|cerca|trovami|trova|cerco|voglio|vorrei|serve|servirebbe)', 'sto cercando', 'avvisami (?:quando|se|appena) (?:esce|c\'è|trovi|compare)', 'fammi sapere (?:quando|se|appena) (?:esce|c\'è|trovi)',
  'find me', 'find', 'look for', 'search for', 'i\'?m looking for', 'looking for', 'i want', 'i need', 'tell me when you find',
  'cherche[- ]moi', 'cherche', 'trouve[- ]moi', 'trouve', 'je cherche', 'je veux', 'je voudrais',
  'suche mir', 'suche', 'finde', 'ich suche', 'ich möchte', 'ich will', 'ich hätte gern',
].join('|')})\\s+`, 'i');
const ARTICOLO = /^\s*(?:un'|(?:un|una|uno|dei|degli|delle|del|della|an?|some|une|des|eine[nmrs]?|ein)\s+)/i;

const MASSIMO = 'max(?:imum|imo)?|al massimo|massimo|non più di|fino ai?|(?:a |per )?meno di|sotto (?:i|gli|le)|sotto|entro (?:i|gli)|entro|(?:for )?(?:under|below|less than)|up to|at most|(?:à |pour )?moins de|jusqu\'à|maximum|unter|bis zu|bis|höchstens|<';
const MINIMO = 'min(?:imum|imo)?|almeno|sopra (?:i|gli|le)|sopra|più di|non meno di|over|above|more than|at least|plus de|au moins|über|mindestens|ab|>';
const TRA: [string, string][] = [['tra', 'e'], ['fra', 'e'], ['da', 'a'], ['dai', 'ai'], ['between', 'and'], ['from', 'to'], ['entre', 'et'], ['de', 'à'], ['zwischen', 'und'], ['von', 'bis']];
/** Dalla più severa: chi chiede «ottime» accetta anche il nuovo. I numeri sono quelli delle condizioni di Vinted. */
const CONDIZIONI: [RegExp, number[]][] = [
  [/(?:nuov[oaie] con (?:il )?cartellin[oi]|sigillat[oaie]|brand new|new with tags|neuf avec étiquette|scellée?|neu mit etikett|versiegelt)/i, [6]],
  [/(?:come nuov[oaie]|pari al nuovo|nuov[oaie] senza cartellin[oi]|like new|as new|comme neu(?:f|ve)|wie neu|neuwertig)/i, [6, 1]],
  [/(?:in )?(?:ottim[oe] (?:condizioni|stato)|very good condition|excellent condition|très bon état|excellent état|sehr gute[mnr]? zustand)/i, [6, 1, 2]],
  [/(?:in )?(?:buon[eo]? (?:condizioni|stato)|good condition|bon état|gute[mnr]? zustand)/i, [6, 1, 2, 3]],
  [/(?:[,;]\s*|solo |only |seulement |nur )(?:nuov[oaie]|new|neu(?:f|ve)?)(?=[\s,;.]|$)/i, [6, 1]],
];
const FONTE: [RegExp, Fonte][] = [[/vinted/i, 'vinted'], [/ebay/i, 'ebay'], [/subito(?:\.it)?/i, 'subito'], [/wallapop/i, 'wallapop'], [/telegram/i, 'telegram']];
const NOMI_FONTI = '(?:vinted|ebay|subito(?:\\.it)?|wallapop|telegram)';
export const RAGGIO_DI_SERIE = 50;

export function interpreta(testo: string): Frase {
  let t = ` ${testo.replace(/\s+/g, ' ').trim()} `;
  const spec: Spec = { ...SPEC_VUOTA, altriNomi: [], escluse: [], obbligatorie: [], clausole: [], marcheEscluse: [], tipiEsclusi: [], condizioni: [], fonti: ['vinted'] };
  let luogo: { nome: string; km: number } | null = null;

  const link = trovaLinkVinted(t);
  if (link) {
    const l = leggiLinkVinted(link);
    if (!l.ok) return { ok: false, motivo: l.motivo };
    spec.link = link;
    spec.nome = l.richiesta.testo;
    spec.prezzoA = l.richiesta.prezzoA;
    spec.prezzoDa = l.richiesta.prezzoDa;
    t = t.replace(/(?:https?:\/\/)?(?:www\.)?vinted\.\S+/gi, ' ');
  }

  const togli = (re: RegExp, usa: (m: RegExpMatchArray) => void, volte = 8): void => {
    for (let m = t.match(re), n = 0; m && n < volte; m = t.match(re), n++) { usa(m); t = t.replace(m[0], ' '); }
  };
  // Dove: prima dei prezzi, perché «entro 30 km» non è un prezzo.
  const CITTA = '([\\p{Lu}][\\p{L}\'’]+(?:[ -](?:[\\p{Lu}][\\p{L}\'’]+|di|del|della|dei|sul|in|al|d\'[\\p{L}]+))*(?: \\([A-Z]{2}\\))?)';
  const FORSE = '(?:(?:e|and|et|und),? )?(?:(?:preferibilmente|possibilmente|meglio se|se possibile|preferably|ideally|if possible|de préférence|idéalement|am liebsten|möglichst),? )?';
  togli(new RegExp(`\\s${FORSE}(?:entro|nel raggio di|a meno di|within|à moins de|dans un rayon de|im umkreis von|innerhalb von)\\s+(\\d{1,4})\\s*(?:km|chilometri|kilomet(?:er|re)s?|kilometern?)\\s+(?:da|di|from|of|de|d'|von|um)\\s*${CITTA}${FINE}`, 'iu'), (m) => { luogo = { nome: m[2]!, km: Math.min(1000, Math.max(1, Number(m[1]))) }; }, 1);
  // Qui la maiuscola conta: «vicino a casa» non è una città.
  const vicino = t.match(new RegExp(`\\s${FORSE}(?:vicino ad?|vicino alla|nei dintorni di|intorno a|in zona|zona|near|close to|around|près de|autour de|in der Nähe von|nahe|bei)\\s+${CITTA}${FINE}`, 'u'));
  if (vicino && !luogo) { luogo = { nome: vicino[1]!, km: RAGGIO_DI_SERIE }; t = t.replace(vicino[0], ' '); }

  for (const [da, a] of TRA) togli(new RegExp(`\\s${da}\\s+(?:€\\s*)?${CIFRA}${EURO}\\s+${a}\\s+(?:€\\s*)?${CIFRA}\\s*(?:€|euros?|eur)${FINE}`, 'i'), (m) => { spec.prezzoDa = centesimi(m[1]!); spec.prezzoA = centesimi(m[2]!); }, 1);
  togli(new RegExp(`\\s(?:${MASSIMO})\\s*€?\\s*${CIFRA}${EURO}${FINE}`, 'i'), (m) => { spec.prezzoA = centesimi(m[1]!); });
  togli(new RegExp(`\\s(?:${MINIMO})\\s*€?\\s*${CIFRA}${EURO}${FINE}`, 'i'), (m) => { spec.prezzoDa = centesimi(m[1]!); });
  togli(new RegExp(`\\s€\\s*${CIFRA}${FINE}`, 'i'), (m) => { spec.prezzoA ??= centesimi(m[1]!); });
  togli(new RegExp(`\\s${CIFRA}\\s*(?:€|euros?|eur)${FINE}`, 'i'), (m) => { spec.prezzoA ??= centesimi(m[1]!); });

  for (const [re, ids] of CONDIZIONI) { const m = t.match(re); if (m) { spec.condizioni = ids; t = t.replace(m[0], ' '); break; } }
  // «Su Vinted e Subito», «only on eBay». Senza dirlo restano i marketplace di serie.
  const dove = t.match(new RegExp(`\\s(?:solo |soltanto |only |seulement |nur )?(?:su|on|sur|auf)\\s+(${NOMI_FONTI}(?:(?:\\s*,\\s*|\\s+(?:e|and|et|und|o|or)\\s+)${NOMI_FONTI})*)${FINE}`, 'i'));
  if (dove && !spec.link) { spec.fonti = FONTE.filter(([re]) => re.test(dove[1]!)).map(([, f]) => f); t = t.replace(dove[0], ' '); }
  if (/\s(?:solo aste|all'asta|auction only|aux enchères|nur auktionen)(?=[\s,;.])/i.test(t)) { spec.mercati = { ebay: { ...spec.mercati.ebay, vendita: 'asta' } }; t = t.replace(/\s(?:solo aste|all'asta|auction only|aux enchères|nur auktionen)(?=[\s,;.])/i, ' '); }
  togli(/(?<=\S)[\s,]+(?:(?:senza|no|niente) espansion[ei]|(?:no|without) expansions?|(?:sans|pas d['’])\s?extensions?|(?:ohne|keine) erweiterungen)(?=[\s,;.])/i, () => { spec.senzaEspansioni = true; }, 1);
  togli(/(?<=\S)[\s,]+(?:(?:no|niente) (?:accessori|ricambi)|no accessories|pas d['’]accessoires|kein zubehör)(?=[\s,;.])/i, () => { spec.senzaAccessori = true; }, 1);
  if (/[\s,](?:urgente|urgent|dringend)(?=[\s,;.!])/i.test(t)) { spec.urgenza = { ...spec.urgenza, attiva: true }; t = t.replace(/[\s,](?:urgente|urgent|dringend)(?=[\s,;.!])/i, ' '); }

  t = ` ${t.replace(INIZIO, ' ').replace(ARTICOLO, '').trim()} `;

  const escluse: string[] = [];
  togli(/\s-["«]([^"»]{2,60})["»](?=\s)/, (m) => escluse.push(m[1]!), 40);
  togli(/[\s,;](?:escludi|escluse?|esclusi|tranne|excluding|except|exclude|sauf|außer|ohne die)\s+([\p{L}\p{N}][\p{L}\p{N} '’-]{1,60}?)(?=\s*(?:[,;.]|$))/iu, (m) => escluse.push(...m[1]!.split(/\s+(?:e|o|and|or|et|ou|und|oder)\s+/i)), 10);
  togli(/\s-([\p{L}\p{N}][\p{L}\p{N}'’-]{1,40})(?=[\s,;])/u, (m) => escluse.push(m[1]!), 40);
  // «no francese», «niente ristampa»: minuscolo e mai all'inizio, perché «No Man's Sky» è un nome. «Senza» no: le cuffie senza fili si cercano così.
  togli(/(?<=\S)[\s,;]+(?:(?:no|niente|not|pas de|keine?[nmrs]?)\s+|pas d['’])([\p{L}\p{N}][\p{L}\p{N} '’-]{1,60}?)(?=\s*(?:[,;.!]|$))/u, (m) => escluse.push(...m[1]!.split(/\s+(?:e|o|né|and|or|nor|et|ou|ni|und|oder|noch)\s+/i)), 10);

  const pulisci = (x: string): string => x.replace(/^[\s,;:.!?]+|[\s,;:.!?]+$/g, '').replace(/\s*,\s*(?=,|$)/g, '').replace(/(?:\s*[,;.]|\s+(?:e|in|con|and|with|for|et|avec|en|pour|und|mit|im|für))+$/i, '').trim();
  if (haOperatori(t)) {
    const f = leggiFormula(pulisci(t));
    if (!f.ok) return { ok: false, motivo: f.motivo };
    Object.assign(spec, f.parti);
    escluse.push(...f.parti.escluse);
  } else {
    const [nome, ...altri] = elenco(t.split(/\s+(?:\/|\||oppure|anche)\s+/i).map(pulisci), 9);
    if (nome) { spec.nome = nome.slice(0, 120); spec.altriNomi = altri; }
  }
  spec.escluse = elenco(escluse);
  if (!spec.nome && !spec.link) return { ok: false, motivo: 'Scrivi cosa cerchi, per esempio «Terrorscape max 60», o incolla il link di una ricerca Vinted.' };
  return { ok: true, spec, luogo };
}

/** Una lista dei desideri: una riga, una ricerca. Le righe vuote e i trattini d'elenco si saltano. */
export function interpretaLista(testo: string, massimo = 50): { riga: string; frase: Frase }[] {
  return testo.split(/\r?\n/).map((r) => r.replace(/^\s*(?:[-*•·–]|\d{1,2}[.)]|\[[ x]?\])\s+/i, '').trim()).filter((r) => r.length > 1).slice(0, massimo).map((riga) => ({ riga, frase: interpreta(riga) }));
}
