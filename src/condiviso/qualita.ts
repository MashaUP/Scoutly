// Com'è fatta una ricerca, prima di lasciarla lavorare: troppo generica, troppo specifica, troppo restrittiva. Si basa solo su quello che c'è
// scritto e, quando c'è, su quello che l'anteprima ha trovato davvero. Ogni consiglio è un gesto che si può fare con un tocco.

import { nomiDi } from './confronto.ts';
import { euro } from './prezzi.ts';
import { daCercareAnche } from './sinonimi.ts';
import { significative, parole } from './testo.ts';
import type { Spec } from './tipi.ts';

export type Livello = 'buona' | 'generica' | 'specifica' | 'restrittiva';
export type Consiglio = { testo: string; valori?: string[]; cambia: Partial<Spec> | null };
export type Qualita = { livello: Livello; titolo: string; perche: string; valori?: string[]; consigli: Consiglio[]; /** Si è guardata anche l'anteprima? */ misurata: boolean };
/** I numeri di un'anteprima finita. `motivi`: quante volte ogni regola ha escluso un annuncio che nominava l'oggetto. */
export type Misura = { letti: number; totale: number | null; individuati: number; giusti: number; motivi: { testo: string; n: number }[]; prezzoTipico: number | null };

const TITOLI: Record<Livello, string> = { buona: 'Ricerca equilibrata', generica: 'Troppo generica', specifica: 'Troppo specifica', restrittiva: 'Troppo restrittiva' };

export function qualita(spec: Spec, m: Misura | null): Qualita {
  const consigli: Consiglio[] = [];
  const nomi = nomiDi(spec);
  const lunghe = nomi.map((n) => significative(parole(n)));
  const una = lunghe.length > 0 && lunghe.every((p) => p.length <= 1);
  const limiti = spec.prezzoA !== null || spec.categoria !== null || spec.link !== null || spec.obbligatorie.length > 0 || spec.alternative.length > 0 || spec.clausole.length > 0 || spec.variante !== '';
  const dice = (livello: Livello, perche: string, valori?: string[]): Qualita => ({ livello, titolo: TITOLI[livello], perche, ...(valori ? { valori } : {}), consigli, misurata: m !== null });
  const sinonimo = !spec.sinonimi && !spec.esatta ? nomi.map(daCercareAnche).find(Boolean) ?? null : null;
  if (sinonimo) consigli.push({ testo: 'Cerca anche «{0}»: è lo stesso oggetto', valori: [sinonimo], cambia: { sinonimi: true } });

  if (m && m.letti > 0) {
    if (m.individuati === 0) {
      if (spec.esatta) consigli.unshift({ testo: 'Togli «frase esatta»', cambia: { esatta: false } });
      const lungo = lunghe.find((p) => p.length >= 5);
      if (lungo) consigli.push({ testo: 'Accorcia il nome: bastano le parole che ci sono sempre', cambia: null });
      return dice('specifica', 'Tra gli annunci letti nessuno nomina quello che cerchi. Può essere un oggetto raro: in quel caso va bene così.');
    }
    if (m.giusti === 0 || (m.individuati >= 8 && m.giusti / m.individuati < 0.1)) {
      const primo = m.motivi[0];
      const prezzo = primo && /oltre il tuo massimo/.test(primo.testo) && spec.prezzoA !== null;
      if (prezzo && m.prezzoTipico && m.prezzoTipico > spec.prezzoA!) {
        consigli.unshift({ testo: 'Alza il massimo a {0}: è il prezzo di mezzo degli annunci letti', valori: [euro(m.prezzoTipico)], cambia: { prezzoA: m.prezzoTipico } });
        if (!spec.prezzoFlessibile) consigli.push({ testo: 'Accetta annunci fino al 10% sopra il massimo', cambia: { prezzoFlessibile: 10 } });
      }
      const manca = spec.obbligatorie.find((o) => m.motivi.some((x) => x.testo === `Manca «${o}»` && x.n >= m.individuati * 0.4));
      if (manca) consigli.unshift({ testo: 'Togli «{0}» dalle parole obbligatorie', valori: [manca], cambia: { obbligatorie: spec.obbligatorie.filter((o) => o !== manca) } });
      const esclusa = spec.escluse.find((e) => m.motivi.some((x) => x.testo === `Contiene «${e}», che hai escluso` && x.n >= m.individuati * 0.4));
      if (esclusa) consigli.unshift({ testo: 'Togli «{0}» dalle parole escluse', valori: [esclusa], cambia: { escluse: spec.escluse.filter((e) => e !== esclusa) } });
      if (spec.condizioni.length === 1) consigli.push({ testo: 'Accetta più condizioni', cambia: { condizioni: [] } });
      return dice('restrittiva', 'Gli annunci ci sono, ma le tue regole ne lasciano passare {0} su {1}.', [String(m.giusti), String(m.individuati)]);
    }
    if ((m.totale ?? 0) > 3000 && !limiti) {
      consigli.push({ testo: 'Metti un prezzo massimo', cambia: null });
      if (una) consigli.push({ testo: 'Aggiungi il modello o la variante al nome', cambia: null });
      return dice('generica', 'Il marketplace ha più di {0} annunci così: rischi di ricevere troppi avvisi.', [String(Math.floor((m.totale ?? 0) / 1000) * 1000)]);
    }
    return dice('buona', 'Dagli annunci letti passano {0} su {1} che nominano l\'oggetto.', [String(m.giusti), String(m.individuati)]);
  }

  if (!nomi.length && !spec.link && !spec.categoria) return dice('generica', 'Manca il nome di quello che cerchi.');
  if (una && !limiti && parole(nomi[0] ?? '').join('').length <= 5) {
    consigli.push({ testo: 'Metti un prezzo massimo', cambia: null }, { testo: 'Aggiungi il modello o la variante al nome', cambia: null });
    return dice('generica', 'Una parola sola e corta compare in tanti annunci che non c\'entrano.');
  }
  if (spec.obbligatorie.length >= 4 || (spec.esatta && lunghe.some((p) => p.length >= 5)) || spec.obbligatorie.length + spec.clausole.length >= 5) return dice('specifica', 'Chi vende scrive poco: con tante parole obbligatorie rischi di perdere annunci giusti.');
  if (spec.prezzoDa !== null && spec.prezzoA !== null && spec.prezzoA - spec.prezzoDa < spec.prezzoA * 0.1) return dice('restrittiva', 'Tra prezzo minimo e massimo c\'è pochissimo spazio.');
  return dice('buona', 'Le regole sembrano equilibrate. L\'anteprima lo dice con gli annunci veri.');
}
