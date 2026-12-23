// Dove si trova un annuncio: dal nome del comune («Roma (RM)», «Milano, IT») alle coordinate, senza chiedere niente a nessuno.
// L'elenco è un file di diecimila righe dentro Scoutly (elenchi/luoghi.txt, GeoNames, CC BY 4.0): si legge la prima volta che serve.

import { readFileSync } from 'node:fs';
import { normalizza } from '../condiviso/testo.ts';

export type Luogo = { nome: string; sigla: string; lat: number; lon: number };
/** I capoluoghi: a parità di nome vengono prima, e fanno da centro quando di un annuncio si sa solo la provincia. */
const CAPOLUOGHI: Record<string, string> = {
  AG: 'Agrigento', AL: 'Alessandria', AN: 'Ancona', AO: 'Aosta', AP: 'Ascoli Piceno', AQ: 'L\'Aquila', AR: 'Arezzo', AT: 'Asti', AV: 'Avellino', BA: 'Bari', BG: 'Bergamo', BI: 'Biella', BL: 'Belluno', BN: 'Benevento', BO: 'Bologna', BR: 'Brindisi', BS: 'Brescia',
  BT: 'Barletta', BZ: 'Bolzano', CA: 'Cagliari', CB: 'Campobasso', CE: 'Caserta', CH: 'Chieti', CL: 'Caltanissetta', CN: 'Cuneo', CO: 'Como', CR: 'Cremona', CS: 'Cosenza', CT: 'Catania', CZ: 'Catanzaro', EN: 'Enna', FC: 'Forlì', FE: 'Ferrara', FG: 'Foggia',
  FI: 'Firenze', FM: 'Fermo', FR: 'Frosinone', GE: 'Genova', GO: 'Gorizia', GR: 'Grosseto', IM: 'Imperia', IS: 'Isernia', KR: 'Crotone', LC: 'Lecco', LE: 'Lecce', LI: 'Livorno', LO: 'Lodi', LT: 'Latina', LU: 'Lucca', MB: 'Monza', MC: 'Macerata', ME: 'Messina',
  MI: 'Milano', MN: 'Mantova', MO: 'Modena', MS: 'Massa', MT: 'Matera', NA: 'Napoli', NO: 'Novara', NU: 'Nuoro', OR: 'Oristano', PA: 'Palermo', PC: 'Piacenza', PD: 'Padova', PE: 'Pescara', PG: 'Perugia', PI: 'Pisa', PN: 'Pordenone', PO: 'Prato', PR: 'Parma',
  PT: 'Pistoia', PU: 'Pesaro', PV: 'Pavia', PZ: 'Potenza', RA: 'Ravenna', RC: 'Reggio Calabria', RE: 'Reggio nell\'Emilia', RG: 'Ragusa', RI: 'Rieti', RM: 'Roma', RN: 'Rimini', RO: 'Rovigo', SA: 'Salerno', SI: 'Siena', SO: 'Sondrio', SP: 'La Spezia', SR: 'Siracusa',
  SS: 'Sassari', SU: 'Carbonia', SV: 'Savona', TA: 'Taranto', TE: 'Teramo', TN: 'Trento', TO: 'Torino', TP: 'Trapani', TR: 'Terni', TS: 'Trieste', TV: 'Treviso', UD: 'Udine', VA: 'Varese', VB: 'Verbania', VC: 'Vercelli', VE: 'Venezia', VI: 'Vicenza', VR: 'Verona', VT: 'Viterbo', VV: 'Vibo Valentia',
};

let elenco: { tutti: { k: string; l: Luogo }[]; per: Map<string, Luogo[]> } | null = null;
function carica(): NonNullable<typeof elenco> {
  if (elenco) return elenco;
  const tutti = readFileSync(new URL('./elenchi/luoghi.txt', import.meta.url), 'utf8').split('\n').filter((r) => r && !r.startsWith('#')).map((r) => {
    const [nome, sigla, lat, lon] = r.split('|') as [string, string, string, string];
    return { k: normalizza(nome), l: { nome, sigla, lat: Number(lat), lon: Number(lon) } };
  });
  const per = new Map<string, Luogo[]>();
  for (const { k, l } of tutti) per.set(k, [...(per.get(k) ?? []), l]);
  return (elenco = { tutti, per });
}
const eCapoluogo = (l: Luogo): boolean => CAPOLUOGHI[l.sigla] === l.nome;

/** Le coordinate di quello che scrive un marketplace. `null` se non si capisce: meglio niente di un posto sbagliato. */
export function coordinate(testo: string | null | undefined): [number, number] | null {
  if (!testo) return null;
  const m = /^(.*?)(?:\s*\(([A-Z]{2})\)|,\s*[A-Z]{2})?$/.exec(testo.trim());
  const nome = normalizza(m?.[1] ?? '');
  const sigla = m?.[2];
  const { per } = carica();
  const voci = per.get(nome) ?? [];
  const giusto = sigla ? voci.find((l) => l.sigla === sigla) : voci.length === 1 ? voci[0] : voci.find(eCapoluogo);
  if (giusto) return [giusto.lat, giusto.lon];
  // Una frazione che l'elenco non ha: con la provincia si resta vicini, a partire dal capoluogo.
  const capo = sigla ? (per.get(normalizza(CAPOLUOGHI[sigla] ?? '')) ?? []).find((l) => l.sigla === sigla) : undefined;
  return capo ? [capo.lat, capo.lon] : null;
}

/** L'annuncio con le sue coordinate, se dice dove si trova: serve alle ricerche con una distanza. */
export const conCoord = <T extends { luogo?: string | null }>(a: T): T & { coord: [number, number] | null } => ({ ...a, coord: coordinate(a.luogo) });

/** I luoghi che iniziano così, prima i capoluoghi. */
export function cercaLuoghi(testo: string, n = 8): Luogo[] {
  const m = /^(.*?)\s*(?:\(?([a-z]{2})\)?)?$/i.exec(testo.trim());
  const k = normalizza(testo);
  if (k.length < 2) return [];
  const conSigla = m?.[2] && /\(/.test(testo) ? { k: normalizza(m[1]!), sigla: m[2].toUpperCase() } : null;
  const { tutti } = carica();
  const trovati = tutti.filter((x) => (conSigla ? x.k === conSigla.k && x.l.sigla === conSigla.sigla : x.k.startsWith(k)));
  return trovati.sort((a, b) => Number(b.k === k) - Number(a.k === k) || Number(eCapoluogo(b.l)) - Number(eCapoluogo(a.l)) || a.k.length - b.k.length || a.k.localeCompare(b.k)).slice(0, n).map((x) => x.l);
}
