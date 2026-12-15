// Una ricerca scritta come un messaggio: «Le Case della Follia / Mansions of Madness max 70 -espansione».

import { centesimi } from './prezzi.ts';
import { elenco } from './testo.ts';
import { SPEC_VUOTA, type Spec } from './tipi.ts';
import { leggiLinkVinted, trovaLinkVinted } from './vinted-url.ts';

export type Frase = { ok: true; spec: Spec } | { ok: false; motivo: string };

const CIFRA = '(\\d{1,6}(?:[.,]\\d{1,2})?)';

export function interpreta(testo: string): Frase {
  let t = ` ${testo.replace(/\s+/g, ' ').trim()} `;
  const spec: Spec = { ...SPEC_VUOTA, altriNomi: [], escluse: [], obbligatorie: [], condizioni: [], fonti: ['vinted'] };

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

  const togli = (re: RegExp, usa: (m: RegExpMatchArray) => void): void => {
    for (let m = t.match(re); m; m = t.match(re)) { usa(m); t = t.replace(m[0], ' '); }
  };
  togli(new RegExp(`\\s(?:max|massimo|fino a|fino ai|sotto i|sotto|meno di|entro|<)\\s*€?\\s*${CIFRA}\\s*(?:€|euro|eur)?(?=\\s)`, 'i'), (m) => { spec.prezzoA = centesimi(m[1]!); });
  togli(new RegExp(`\\s(?:min|minimo|almeno|sopra i|sopra|più di|>)\\s*€?\\s*${CIFRA}\\s*(?:€|euro|eur)?(?=\\s)`, 'i'), (m) => { spec.prezzoDa = centesimi(m[1]!); });
  togli(new RegExp(`\\s${CIFRA}\\s*(?:€|euro|eur)(?=\\s)`, 'i'), (m) => { spec.prezzoA ??= centesimi(m[1]!); });
  const escluse: string[] = [];
  togli(/\s-["«]([^"»]{2,60})["»](?=\s)/, (m) => escluse.push(m[1]!));
  togli(/\s-([\p{L}\p{N}][\p{L}\p{N}'’-]{1,40})(?=\s)/u, (m) => escluse.push(m[1]!));
  spec.escluse = elenco(escluse);

  const [nome, ...altri] = elenco(t.split(/\s+(?:\/|\||oppure|anche)\s+/i).map((x) => x.replace(/^[\s,;:]+|[\s,;:]+$/g, '')), 9);
  if (nome) { spec.nome = nome.slice(0, 120); spec.altriNomi = altri; }
  if (!spec.nome && !spec.link) return { ok: false, motivo: 'Scrivi cosa cerchi, per esempio «Terrorscape max 60», o incolla il link di una ricerca Vinted.' };
  return { ok: true, spec };
}
