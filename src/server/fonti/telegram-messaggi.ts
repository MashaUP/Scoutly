// Dai messaggi dei gruppi Telegram agli annunci. Funzioni pure, provate a parte.
// DEDOTTO, non ancora visto sui gruppi di Andrea: la forma dei messaggi di vendita. Le regole:
// - chi cerca («Cerco Root», «#compro») non vende: il messaggio si salta;
// - nei gruppi, dove si chiacchiera, serve un segno di vendita (un prezzo in euro, «vendo», «spedizione»…); nei canali no;
// - un messaggio con più righe con un prezzo («Root 40€», «Wingspan 30€») è una lista: un annuncio per riga, con il resto
//   del messaggio (zona, spedizione) come descrizione ma senza le righe degli altri giochi;
// - altrimenti è un annuncio solo: il titolo è la prima riga, il prezzo il primo che compare.
// Niente su chi scrive: resta solo il link al messaggio, che si apre in Telegram per chi è nel gruppo.

import type { AnnuncioLetto } from '../../condiviso/tipi.ts';

/** gruppo: piccolo, di base; supergruppo: grande, con i link ai messaggi; canale: scrive solo chi lo gestisce. */
export type TipoChat = 'gruppo' | 'supergruppo' | 'canale';
export type ChatLetta = { id: string; tipo: TipoChat; username: string | null; titolo: string };
export type MessaggioLetto = { id: number; testo: string; data: Date };

// «40€», «€ 40», «40 euro», «40,50 €», «40 eur». Senza il segno dell'euro un numero non è un prezzo («2 giocatori»).
const PREZZI = /(?:€\s*(\d[\d.,]{0,12})|(?<![\d.,])(\d[\d.,]{0,12})\s*(?:€|euro\b|eur\b))/gi;
const CHI_CERCA = /^[\s#[(]*(?:cerco|cercasi|compro|wtb)\b/i;
const VENDITA = /(?:€|\b(?:vend[eoi]\w*|cedo|scambi\w*|prezz\w*|spedizion\w*|spedit\w*|spese|ritiro|disponibil\w*|offert\w*|trattabil\w*|pvt|privato)\b)/i;
/** Righe con un prezzo che non sono un gioco: iniziano con spedizione, totale, spese, o ne danno il prezzo. Restano come descrizione. */
const CONTORNO = /^[\s\-–—•·*+]*(?:spedizion\w*|sped\.?|spese|ritiro|consegna|totale|tot\.?|prezzo|pagamento|paypal)|\b(?:spedizion\w*|sped\.?|spese|totale|tot\.?)\s*[:\-–]?\s*(?:€\s*)?\d/i;
/** La coda di un titolo che parla di spedizione: «Root + sped», «Root, spedizione compresa». */
const CODA_SPEDIZIONE = /[\s,;(]*(?:\+\s*)?(?:spedizion\w*|sped\.?|spese(?: di spedizione)?)(?:\s|\)|$).*$/i;

/** Il primo prezzo in euro di un testo, in centesimi. «1.200 €» si legge 1200: il punto delle migliaia non è un decimale. */
export function prezzoDaTesto(t: string): number | null {
  for (const m of t.matchAll(PREZZI)) {
    const v = centesimi((m[1] ?? m[2])!.replace(/[.,]+$/, ''));
    if (v !== null) return v;
  }
  return null;
}

/** «40», «40,50», «40.5», «1.200», «1.200,50»: il punto con tre cifre dopo separa le migliaia. */
function centesimi(n: string): number | null {
  let s = n;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  else if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return null;
  const v = Math.round(Number(s) * 100);
  return Number.isFinite(v) && v > 0 && v < 10_000_000 ? v : null;
}

/** Una riga senza segni d'elenco, emoji di contorno, «vendo» e prezzo: quello che resta è il nome. */
export function pulisciRiga(r: string): string {
  return r.replace(PREZZI, ' ')
    .replace(/^(?:[\s\-–—•·*▪▫]|\p{Extended_Pictographic}|\u{FE0F}|\u{20E3})+/u, '')
    .replace(/^\d{1,2}[).]\s+/, '')
    .replace(/^[#[(]*(?:vendo|vendesi|vendita|cedo)\b[\])]*\s*[:\-–—]?\s*/i, '')
    .replace(/\(\s*\)/g, '')
    .replace(/[\s\-–—:|,;/(+]+$/u, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Il nome di un annuncio: la riga pulita, senza la coda sulla spedizione quando resta qualcosa. */
const nomeDa = (r: string): string => {
  const n = pulisciRiga(r);
  const corto = pulisciRiga(n.replace(CODA_SPEDIZIONE, ''));
  return corto.length >= 2 && /\p{L}/u.test(corto) ? corto : n;
};

/** Il link al messaggio: t.me per supergruppi e canali; per i gruppi piccoli, che non hanno link ai messaggi, la chat sul web. */
export function linkMessaggio(chat: ChatLetta, id: number): string {
  if (chat.username) return `https://t.me/${chat.username}/${id}`;
  if (chat.tipo !== 'gruppo') return `https://t.me/c/${chat.id.replace(/^-100/, '')}/${id}`;
  return `https://web.telegram.org/a/#-${chat.id.replace(/^-/, '')}`;
}

export function annunciDaMessaggio(m: MessaggioLetto, chat: ChatLetta): AnnuncioLetto[] {
  const testo = m.testo.replace(/\r/g, '').trim();
  if (!testo || CHI_CERCA.test(testo)) return [];
  if (chat.tipo !== 'canale' && !VENDITA.test(testo)) return [];
  const righe = testo.split('\n').map((r) => r.trim()).filter(Boolean);
  const base = {
    url: linkMessaggio(chat, m.id), marca: null, taglia: null, condizione: null, foto: null, prezzoTotale: null, valuta: 'EUR', promosso: false,
    pubblicatoIl: m.data.toISOString(), luogo: null,
  };
  const giochi = righe.map((r, i) => ({ r, i, p: prezzoDaTesto(r), nome: nomeDa(r) }))
    .filter((x) => x.p !== null && !CONTORNO.test(x.r) && x.nome.length >= 2 && /\p{L}/u.test(x.nome));
  if (giochi.length >= 2) {
    const contorno = righe.filter((_, i) => !giochi.some((g) => g.i === i));
    return giochi.slice(0, 30).map((g) => ({
      ...base, id: `${chat.id}:${m.id}:${g.i}`, titolo: g.nome.slice(0, 200), prezzo: g.p,
      descrizione: [g.r, ...contorno].join('\n').slice(0, 5000),
    }));
  }
  const titolo = nomeDa(righe[0]!) || righe[0]!;
  const prezzo = giochi[0]?.p ?? righe.map((r) => (CONTORNO.test(r) ? null : prezzoDaTesto(r))).find((p) => p !== null) ?? prezzoDaTesto(righe[0]!);
  return [{ ...base, id: `${chat.id}:${m.id}`, titolo: titolo.slice(0, 200), prezzo, descrizione: testo.slice(0, 5000) }];
}
