// Subito, avvisi email: quelli che Subito manda a una persona e che quella persona inoltra qui. Facoltativi dalla 0.5.0,
// quando Scoutly legge anche la pagina dei risultati (subito-pagine.ts); lo stesso annuncio ha lo stesso numero e resta uno solo.
//
// DEDOTTO, MAI VISTO SUL VERO: la forma di queste email. Si riconoscono solo i link agli annunci (www.subito.it/…-123456789.htm),
// anche dentro un link di tracciamento; titolo e prezzo si cercano lì vicino. Se non si trova niente, l'email resta segnata
// come «non riconosciuta» e si vede nell'app. Da sistemare con un'email vera (docs/TEST_PLAN.md).

import { centesimi } from '../../condiviso/prezzi.ts';
import type { AnnuncioLetto } from '../../condiviso/tipi.ts';
import { senzaEntita } from './vinted.ts';

const ANNUNCIO = /https?:\/\/(?:www|m)\.subito\.it\/[a-z0-9-]+\/([a-z0-9%-]*?)-?(\d{6,12})\.htm/i;
const PREZZO = /(?:€|eur)\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)|(\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)\s*(?:€|eur)/i;
/** Testi dei pulsanti: non sono titoli. */
const PULSANTE = /^(?:vedi|vai|apri|guarda|scopri|contatta|visualizza|mostra)\b|^annuncio$/i;

const testoPuro = (html: string): string => senzaEntita(html.replace(/<(?:style|script)[\s\S]*?<\/(?:style|script)>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Il link all'annuncio, anche se è chiuso dentro un link di tracciamento. */
function linkAnnuncio(href: string): { url: string; id: string; nome: string } | null {
  let h = senzaEntita(href);
  for (let i = 0; i < 3; i++) {
    const m = h.match(ANNUNCIO);
    if (m) return { url: m[0].replace(/^http:/, 'https:'), id: m[2]!, nome: m[1]!.replace(/-/g, ' ').trim() };
    try {
      const d = decodeURIComponent(h);
      if (d === h) break;
      h = d;
    } catch { break; }
  }
  return null;
}

export type EmailSubito = { annunci: AnnuncioLetto[]; diagnosi: string };

export function leggiEmailSubito(html: string, testo: string): EmailSubito {
  const trovati = new Map<string, { url: string; testi: string[]; nome: string; da: number; a: number }>();
  const sorgente = html || testo;
  const re = html ? /<a\b[^>]*?href\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/gi : /(https?:\/\/[^\s<>"]+)/gi;
  let link = 0;
  for (const m of sorgente.matchAll(re)) {
    link++;
    const l = linkAnnuncio(m[1] ?? m[2] ?? '');
    if (!l) continue;
    const v = trovati.get(l.id) ?? { url: l.url, testi: [], nome: l.nome, da: m.index, a: 0 };
    const t = html ? testoPuro(m[3] ?? '') : '';
    if (t) v.testi.push(t);
    v.a = m.index + m[0].length;
    trovati.set(l.id, v);
  }
  const ordine = [...trovati.entries()].sort((a, b) => a[1].da - b[1].da);
  const annunci = ordine.map(([id, v], i): AnnuncioLetto => {
    const fine = ordine[i + 1]?.[1].da ?? Math.min(sorgente.length, v.a + 1500);
    const intorno = testoPuro(sorgente.slice(v.da, Math.max(fine, v.a)));
    const p = intorno.match(PREZZO);
    const titolo = v.testi.map((t) => t.replace(PREZZO, '').trim()).filter((t) => t.length > 2 && !PULSANTE.test(t)).sort((a, b) => b.length - a.length)[0];
    return {
      id, url: v.url, titolo: (titolo ?? v.nome).slice(0, 200), marca: null, taglia: null, condizione: null,
      prezzo: p ? centesimi(p[1] ?? p[2]) : null, prezzoTotale: null, valuta: 'EUR', foto: null, promosso: false,
    };
  }).filter((a) => a.titolo);
  // Solo la forma: quanti link e verso dove, senza testi.
  const host = [...new Set([...sorgente.matchAll(/https?:\/\/([\w.-]+)/g)].map((m) => m[1]!))].slice(0, 8);
  return { annunci, diagnosi: `link ${link}, annunci ${annunci.length}, siti ${host.join(' ')}, byte ${sorgente.length}` };
}

/** Gmail, prima di inoltrare, manda un codice alla casella di arrivo. Forma nota ma non vista in questo progetto. */
export function confermaGmail(da: string, oggetto: string, testo: string): { codice: string | null; link: string | null } | null {
  if (!/@google\.com$/i.test(da)) return null;
  const codice = oggetto.match(/\(#(\d{6,12})\)/)?.[1] ?? testo.match(/(?:conferma|confirmation code)[^\d]{0,30}(\d{6,12})/i)?.[1] ?? null;
  const link = testo.match(/https:\/\/(?:mail-settings|mail)\.google\.com\/mail\/[^\s<>"]+/)?.[0] ?? null;
  return codice || link ? { codice, link } : null;
}
