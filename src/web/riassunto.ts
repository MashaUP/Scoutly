// Una ricerca detta in poche parole, per i menu e le schede.

import { CONDIZIONI, NOME_FONTE, type Spec } from '../condiviso/tipi.ts';
import { euro, inFrase, insieme, tx } from './lingua.ts';

/** `filtri` sono i nomi che Vinted dà a marca, taglia… di un link incollato: senza link dicono le stesse cose delle regole. */
export function regole(s: Spec, filtri: string[] = []): string[] {
  return [
    s.prezzoDa !== null && s.prezzoA !== null ? tx('da {0} a {1}', euro(s.prezzoDa), euro(s.prezzoA)) : s.prezzoA !== null ? tx('fino a {0}', euro(s.prezzoA)) : s.prezzoDa !== null ? tx('da {0}', euro(s.prezzoDa)) : '',
    s.categoria?.titolo ?? '', ...(s.link ? filtri : []), s.variante,
    insieme(CONDIZIONI.filter((c) => s.condizioni.includes(c.id)).map((c) => inFrase(tx(c.nome))), 'o'),
    s.obbligatorie.length ? tx('con {0}', s.obbligatorie.join(', ')) : '', s.escluse.length ? tx('senza {0}', s.escluse.join(', ')) : '',
    ...s.clausole.filter((c) => c.length).map((c) => tx('una tra {0}', c.join(', '))), s.distanza ? tx('entro {0} km da {1}', s.distanza.km, s.distanza.luogo) : '',
  ].filter(Boolean);
}

export const dove = (s: Spec): string => insieme(s.fonti.map((f) => NOME_FONTE[f]));
