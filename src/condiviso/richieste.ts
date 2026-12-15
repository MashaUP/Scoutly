// Da una ricerca alle pagine da chiedere a Vinted. Lo usa il server per leggere e l'interfaccia per sapere se l'anteprima è ancora buona.

import { nomiDi } from './confronto.ts';
import type { Spec } from './tipi.ts';
import { chiaveVinted, indirizzoVinted, leggiLinkVinted, type RichiestaVinted } from './vinted-url.ts';

export type RichiestaPiano = { fonte: 'vinted'; chiave: string; indirizzo: string; richiesta: RichiestaVinted };

/** Cosa chiedere a Vinted per questa ricerca: una pagina per ogni nome. */
export function richiesteDi(spec: Spec): RichiestaPiano[] {
  if (!spec.fonti.includes('vinted')) return [];
  const daLink = spec.link ? leggiLinkVinted(spec.link) : null;
  const base: RichiestaVinted = daLink?.ok ? daLink.richiesta : {
    host: 'www.vinted.it', testo: '', categorie: spec.categoria ? [spec.categoria.id] : [],
    filtri: spec.condizioni.length ? { status_ids: [...spec.condizioni].sort((a, b) => a - b) } : {}, prezzoDa: null, prezzoA: null, valuta: 'EUR',
  };
  const prezzi = { prezzoDa: spec.prezzoDa ?? base.prezzoDa, prezzoA: spec.prezzoA ?? base.prezzoA };
  const testi = base.testo ? [base.testo] : nomiDi(spec);
  const uniche = new Map<string, RichiestaPiano>();
  for (const testo of testi.length ? testi : ['']) {
    const richiesta = { ...base, ...prezzi, testo };
    const chiave = chiaveVinted(richiesta);
    if (!uniche.has(chiave)) uniche.set(chiave, { fonte: 'vinted', chiave, indirizzo: indirizzoVinted(richiesta), richiesta });
  }
  return [...uniche.values()];
}

export const titoloDi = (spec: Spec): string => {
  if (spec.nome) return spec.nome;
  if (spec.altriNomi[0]) return spec.altriNomi[0];
  const l = spec.link ? leggiLinkVinted(spec.link) : null;
  return (l?.ok && l.richiesta.testo) || spec.categoria?.titolo || 'Ricerca da link';
};

/**
 * Una pagina letta per `prima` basta anche per giudicare `dopo`? Sì se si cerca la stessa cosa con regole uguali o più strette:
 * così l'anteprima si aggiorna da sola senza tornare su Vinted.
 */
export function coperta(prima: Spec, dopo: Spec): boolean {
  const chiavi = (s: Spec): string => richiesteDi({ ...s, prezzoDa: null, prezzoA: null, condizioni: [] }).map((r) => r.chiave).sort().join('|');
  if (chiavi(prima) !== chiavi(dopo)) return false;
  if (prima.prezzoA !== null && (dopo.prezzoA === null || dopo.prezzoA > prima.prezzoA)) return false;
  if (prima.prezzoDa !== null && (dopo.prezzoDa === null || dopo.prezzoDa < prima.prezzoDa)) return false;
  if (!prima.link && prima.condizioni.length && (!dopo.condizioni.length || dopo.condizioni.some((c) => !prima.condizioni.includes(c)))) return false;
  return true;
}
