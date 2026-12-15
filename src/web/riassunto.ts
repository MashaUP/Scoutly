// Una ricerca detta in poche parole, per i menu e le schede.

import { euro } from '../condiviso/prezzi.ts';
import { CONDIZIONI, NOME_FONTE, type Spec } from '../condiviso/tipi.ts';

/** `filtri` sono i nomi che Vinted dà a marca, taglia… di un link incollato: senza link dicono le stesse cose delle regole. */
export function regole(s: Spec, filtri: string[] = []): string[] {
  return [
    s.prezzoDa !== null && s.prezzoA !== null ? `da ${euro(s.prezzoDa)} a ${euro(s.prezzoA)}` : s.prezzoA !== null ? `fino a ${euro(s.prezzoA)}` : s.prezzoDa !== null ? `da ${euro(s.prezzoDa)}` : '',
    s.categoria?.titolo ?? '', ...(s.link ? filtri : []), s.variante,
    s.condizioni.length ? CONDIZIONI.filter((c) => s.condizioni.includes(c.id)).map((c) => c.nome.toLowerCase()).join(' o ') : '',
    s.obbligatorie.length ? `con ${s.obbligatorie.join(', ')}` : '', s.escluse.length ? `senza ${s.escluse.join(', ')}` : '',
  ].filter(Boolean);
}

export const dove = (s: Spec): string => s.fonti.map((f) => NOME_FONTE[f]).join(' e ');
