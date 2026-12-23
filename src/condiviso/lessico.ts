// Parole che cambiano il senso di un annuncio. In più lingue: Vinted in Italia mostra anche annunci francesi, spagnoli e tedeschi
// (visto il 15/12/2026: «Jeu de société…», «Juego de mesa…»).

import { normalizza, radice } from './testo.ts';

/** Non è l'oggetto: è la sua scatola, un pezzo, qualcosa che non funziona. Basta la presenza. */
export const SCATOLE_VUOTE = ['scatola vuota', 'solo scatola', 'solo la scatola', 'confezione vuota', 'solo confezione', 'custodia vuota', 'solo custodia',
  'empty box', 'box only', 'boite vide', 'boite seule', 'caja vacia', 'solo caja', 'leere box', 'nur box', 'leere verpackung', 'ovp leer'];
/** Le stesse due idee anche lontane: «Scatola iPhone 14 vuota». */
export const CONTENITORI = ['scatola', 'scatolo', 'confezione', 'custodia', 'box', 'boite', 'caja', 'verpackung', 'ovp'];
export const VUOTI = ['vuota', 'vuoto', 'empty', 'vide', 'vacia', 'vacio', 'leer', 'leere'];
export const RICAMBI = ['per ricambi', 'pezzi di ricambio', 'pezzo di ricambio', 'ricambi', 'ricambio', 'for parts', 'spare parts', 'spare part', 'pour pieces',
  'pieces detachees', 'piece detachee', 'para piezas', 'repuestos', 'repuesto', 'ersatzteile', 'ersatzteil', 'piece d', 'vetro posteriore', 'non funzionante', 'non funziona', 'not working', 'hors service'];

/** Accessori: da soli sono un dubbio, con «per <oggetto>» una certezza, con «+ …» un extra dentro un lotto. */
export const ACCESSORI = ['cover', 'custodia', 'coque', 'funda', 'housse', 'hulle', 'case', 'pellicola', 'vetro temperato', 'caricatore', 'caricabatterie', 'cavo', 'supporto',
  // Visti il 15/12/2026 cercando un telefono: gli accessori arrivano da tutta Europa, ognuno nella sua lingua.
  'capa', 'carcasa', 'handyhulle', 'schutzhulle', 'hoesje', 'bumper', 'protection', 'protector', 'protezione', 'screen protector', 'vetro', 'vidro', 'verre trempe', 'cristal templado', 'pelicula', 'panzerglas',
  'displayschutz', 'schutzfolie', 'chargeur', 'cargador', 'carregador', 'charger', 'ladegerat', 'ladekabel', 'cable', 'cabo', 'cordino', 'tracolla',
  'bustine', 'bustina', 'sleeves', 'sleeve', 'fundas', 'organizer', 'inserto', 'insert', 'separatori', 'tappetino', 'playmat', 'portadadi', 'segnalini', 'token', 'tokens',
  'adesivo', 'adesivi', 'sticker', 'stickers', 'autocollant', 'portachiavi', 'porte cles', 'llavero', 'keychain', 'poster', 'spilla', 'spilletta', 'pin', 'pins', 'magnete', 'toppa', 'patch',
  'manuale', 'istruzioni', 'regolamento', 'notice', 'manual', 'maglietta', 'shirt', 'tshirt', 't shirt', 'camiseta', 'felpa', 'hoodie', 'tazza', 'mug', 'promo', 'colonna sonora', 'soundtrack'];
const PREPOSIZIONI = new Set(['per', 'for', 'pour', 'para', 'fur', 'compatibile', 'compatible', 'adatto', 'adatta', 'x']);
const AGGIUNTE = new Set(['con', 'with', 'avec', 'mit', 'piu', 'plus', 'e', 'and', 'et', 'y', 'und', 'incluso', 'inclusa', 'inclusi', 'compreso', 'compresa', 'tutte', 'all']);

export const ESPANSIONI = ['espansione', 'espansioni', 'expansion', 'expansions', 'extension', 'extensions', 'ampliacion', 'expansiones', 'erweiterung', 'erweiterungen', 'add on', 'addon'];

/** Riproduzioni: un dubbio, mai un'esclusione. */
export const RIPRODUZIONI = ['stampa 3d', 'stampato 3d', 'stampata 3d', '3d print', '3d printed', 'impression 3d', 'impresion 3d', '3d druck', 'proxy', 'replica', 'fan made', 'print and play'];

/** Rotto o bloccato, ma forse ancora buono per qualcuno: un dubbio. «Casse» da solo non c'è: in francese è «rotto», in italiano sono gli altoparlanti. */
export const ROTTI = ['rotto', 'rotta', 'crepato', 'crepata', 'difettoso', 'difettosa', 'guasto', 'guasta', 'da riparare', 'cracked', 'broken', 'faulty', 'ecran casse', 'cassee', 'cassees', 'defectueux', 'defectueuse', 'roto', 'rota', 'defekt', 'kaputt', 'icloud'];

/** Dopo un nome che finisce con un numero indicano un altro modello: «iPhone 14 Pro» non è «iPhone 14». */
export const MODELLI = new Set(['pro', 'plus', 'max', 'mini', 'ultra', 'lite', 'slim', 'oled', 'xl', 'fe', 'se', 'ti', 'super', 'xt']);

/** Chi cerca, non chi vende. Solo all'inizio del titolo. */
export const RICHIESTE = ['cerco', 'cercasi', 'compro', 'cherche', 'je cherche', 'recherche', 'je recherche', 'busco', 'suche', 'ich suche', 'looking for', 'wtb', 'wanted'];

export const LOTTI = ['lotto', 'lot', 'lote', 'bundle', 'stock', 'blocco', 'set completo', 'collezione completa'];

/** Famiglie di parole: escludendo la prima si escludono anche le altre lingue. */
const FAMIGLIE: string[][] = [
  ['espansione', 'expansion', 'extension', 'erweiterung', 'ampliacion'],
  ['scatola vuota', 'empty box', 'boite vide', 'caja vacia', 'leere box'],
  ['miniatura', 'miniature', 'figurine', 'figurina', 'figura'],
  ['maglietta', 'tshirt', 't shirt', 'shirt', 'camiseta', 'tee shirt'],
  ['stampa 3d', '3d print', 'impression 3d', 'impresion 3d', '3d druck'],
  ['bustine', 'sleeves', 'fundas', 'pochettes'],
  ['francese', 'french', 'francais', 'vf', 'version francaise'],
  ['inglese', 'english', 'anglais', 'ingles'],
  ['spagnolo', 'spanish', 'espanol', 'castellano', 'espagnol'],
  ['tedesco', 'german', 'deutsch', 'allemand', 'aleman'],
  ['usato', 'used', 'occasion', 'usado'],
  ['bambino', 'bambina', 'kids', 'enfant', 'junior', 'nino', 'nina'],
];

const chiave = (v: string): string => normalizza(v).split(' ').map(radice).join(' ');

/** Le altre forme di una parola esclusa, senza quella scritta dall'utente. */
export function famiglia(voce: string): string[] {
  const k = chiave(voce);
  const f = FAMIGLIE.find((x) => x.some((y) => chiave(y) === k));
  return f ? f.filter((y) => chiave(y) !== k) : [];
}

export const ePreposizione = (p: string | undefined): boolean => p !== undefined && PREPOSIZIONI.has(p);
/** «Lacci per Air Force 1»: qualunque cosa sia, è per l'oggetto. La «x» no: «Nike x Supreme» è una collaborazione. */
export const eDestinazione = (p: string | undefined): boolean => p !== 'x' && ePreposizione(p);
export const eAggiunta = (p: string | undefined): boolean => p !== undefined && AGGIUNTE.has(p);
