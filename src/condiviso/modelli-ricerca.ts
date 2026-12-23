// I modelli per partire: categorie frequenti, con le parole da escludere già messe. Tutto si cambia. Le esclusioni sono scelte per non togliere
// annunci buoni: niente parole che chi vende l'oggetto giusto scrive spesso (per questo «scatola» da sola non c'è: «completo di scatola» è un bene).

import { SPEC_VUOTA, type Fonte, type Spec, type TipoAnnuncio } from './tipi.ts';

export type Modello = { id: string; nome: string; spiega: string; esempi: string[]; nota?: string; spec: Partial<Spec> };
const TUTTI: Fonte[] = ['vinted', 'ebay', 'subito'];
const m = (id: string, nome: string, spiega: string, esempi: string[], escluse: string[], altro: Partial<Spec> & { tipi?: TipoAnnuncio[] } = {}, nota?: string): Modello => {
  const { tipi = [], ...spec } = altro;
  return { id, nome, spiega, esempi, ...(nota ? { nota } : {}), spec: { escluse, tipiEsclusi: tipi, fonti: TUTTI, ...spec } };
};

export const MODELLI_RICERCA: readonly Modello[] = [
  m('console', 'Console e Gaming', 'Console, giochi e accessori ufficiali.', ['Nintendo Switch OLED', 'PlayStation 5', 'Steam Deck'], ['cerco', 'solo scatola', 'non funzionante', 'per ricambi', 'noleggio'], { tipi: ['rotti'] }),
  m('telefoni', 'Smartphone', 'Telefoni interi e funzionanti: le cover si scartano da sole.', ['iPhone 14', 'Samsung Galaxy S24', 'Pixel 8'], ['cerco', 'solo scatola', 'per ricambi', 'icloud', 'bloccato', 'display rotto'], { tipi: ['rotti', 'modelli'] }, 'Lascia fuori gli altri modelli: «iPhone 14 Pro» non arriva se cerchi «iPhone 14».'),
  m('sneakers', 'Sneakers e abbigliamento', 'Scarpe e vestiti. La taglia si mette tra le parole o con un link di Vinted.', ['Nike Dunk Low', 'New Balance 550', 'Carhartt giacca'], ['cerco', 'replica', 'ua', 'lacci'], { fonti: ['vinted', 'subito'] }),
  m('carte', 'Carte collezionabili e hobby', 'Carte singole, buste, box, modellismo.', ['Charizard 151', 'Magic Black Lotus', 'Gundam Master Grade'], ['cerco', 'proxy', 'custom', 'orica', 'solo bustine'], { tipi: ['copie'], senzaAccessori: false }, 'Qui «box» e «bustine» possono essere proprio l\'oggetto: gli accessori non si scartano da soli.'),
  m('giochi', 'Giochi da tavolo', 'Scatole complete, anche in altre lingue.', ['Terraforming Mars', 'Le Case della Follia', 'Wingspan'], ['cerco', 'solo scatola', 'incompleto', 'print and play', 'solo regolamento'], { tipi: ['copie'] }, 'Se non vuoi le espansioni, accendi «Senza espansioni».'),
  m('informatica', 'Informatica', 'Portatili, componenti, monitor.', ['MacBook Air M2', 'RTX 4070', 'Monitor 27 144Hz'], ['cerco', 'solo scatola', 'per ricambi', 'non si accende', 'mining'], { tipi: ['rotti'] }),
  m('foto', 'Fotografia', 'Corpi macchina e obiettivi.', ['Sony A7 III', 'Fujifilm X100V', 'Canon 50mm 1.8'], ['cerco', 'noleggio', 'per ricambi', 'funghi', 'solo scatola'], { tipi: ['rotti'] }),
  m('elettronica', 'Elettronica', 'Audio, TV, elettrodomestici, domotica.', ['Sony WH-1000XM5', 'Dyson V11', 'Kindle Paperwhite'], ['cerco', 'solo scatola', 'per ricambi', 'non funzionante', 'telecomando'], { tipi: ['rotti'] }),
];

/** Una ricerca nuova a partire da un modello: il resto resta di serie. */
export const daModello = (x: Modello): Spec => ({ ...SPEC_VUOTA, ...x.spec, escluse: [...(x.spec.escluse ?? [])], tipiEsclusi: [...(x.spec.tipiEsclusi ?? [])], fonti: [...(x.spec.fonti ?? TUTTI)] });
