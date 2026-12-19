// I testi degli avvisi: Telegram, email, browser. Dicono cosa, quanto, dove e perché.

import { euro } from '../../condiviso/prezzi.ts';
import { NOME_FONTE, NOME_PRIORITA, type Fonte, type Motivo, type Priorita } from '../../condiviso/tipi.ts';
import type { Pulsante } from './telegram.ts';

export type Voce = {
  riscontro: string | null; fonte: Fonte; titolo: string; url: string; prezzo: number | null; prezzoTotale: number | null; prezzoPrima: number | null; valuta: string;
  marca: string | null; taglia: string | null; condizione: string | null; foto: string | null; tipo: 'nuovo' | 'ribasso';
  ricerche: string[]; motivi: Motivo[]; etichette: string[];
  /** Alta: corrisponde in pieno; media: in parte; bassa: da controllare. Si dice sempre, così si capisce perché è arrivato. */
  priorita?: Priorita | null;
  /** Avviso urgente (0.6.0): quale invio è, su quanti. */
  urgente?: { volta: number; volte: number };
};

/** La riga in testa agli urgenti: si riconosce a colpo d'occhio, e dice se è una ripetizione. */
export const testaUrgente = (v: Voce): string => (v.urgente ? `🚨 URGENTE${v.urgente.volte > 1 ? ` (${v.urgente.volta} di ${v.urgente.volte})` : ''}` : '');

const SEGNO: Record<Priorita, string> = { alta: '🟢', media: '🟡', bassa: '⚪' };
export const priorita = (v: Voce): string => (v.priorita ? `${SEGNO[v.priorita]} ${NOME_PRIORITA[v.priorita]}` : '');
/** Il prezzo con le spese: su Vinted la protezione acquisti, su eBay la spedizione. */
const conSpese = (v: Voce): string => (v.fonte === 'ebay' ? 'con la spedizione' : 'con la protezione acquisti');

export const h = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const taglia = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export function prezzoDi(v: Voce): string {
  const p = euro(v.prezzo, v.valuta);
  const prima = v.tipo === 'ribasso' && v.prezzoPrima ? `, prima ${euro(v.prezzoPrima, v.valuta)}` : '';
  return v.prezzoTotale && v.prezzoTotale !== v.prezzo ? `${p}${prima} (${euro(v.prezzoTotale, v.valuta)} ${conSpese(v)})` : `${p}${prima}`;
}
const dettagli = (v: Voce): string => [v.marca, v.taglia && `taglia ${v.taglia}`, v.condizione?.toLowerCase()].filter(Boolean).join(', ');
const perche = (v: Voce): string => (v.motivi.find((m) => m.tipo === 'dubbio') ?? v.motivi.find((m) => m.tipo === 'ok'))?.testo ?? '';

export function telegramSingolo(v: Voce): { html: string; pulsanti: Pulsante[][] } {
  const righe = [
    ...(v.urgente ? [`<b>${h(testaUrgente(v))}</b>`] : []),
    `<b>${h(taglia(v.titolo, 200))}</b>`,
    `${v.tipo === 'ribasso' ? '📉 ' : ''}<b>${h(prezzoDi(v))}</b>`,
    h(dettagli(v)),
    '',
    h(priorita(v)),
    h(`Ricerca: ${v.ricerche.join(', ')}`),
    h(perche(v)),
  ];
  const vuota = v.urgente ? 4 : 3;
  return {
    html: righe.filter((r, i) => r !== '' || i === vuota).join('\n').replace(/\n{3,}/g, '\n\n'),
    // «Visto» ferma le ripetizioni di un urgente e lo stacca dalla cima della chat.
    pulsanti: [[{ text: `Apri su ${NOME_FONTE[v.fonte]}`, url: v.url }], ...(v.riscontro ? [[...(v.urgente ? [{ text: '👀 Visto', callback_data: `vis:${v.riscontro}` }] : []), { text: '☆ Salva', callback_data: `sal:${v.riscontro}` }, { text: 'Non c\'entra', callback_data: `nc:${v.riscontro}` }]] : [])],
  };
}

export function telegramRiepilogo(voci: Voce[], url: string): { html: string; pulsanti: Pulsante[][] } {
  const prime = voci.slice(0, 10);
  const righe = prime.map((v) => `• <a href="${h(v.url)}">${h(taglia(v.titolo, 70))}</a>, ${h(euro(v.prezzo, v.valuta))}`);
  return {
    html: [`<b>${voci.length === 1 ? 'Un altro annuncio' : `Altri ${voci.length} annunci`}</b>`, ...righe, voci.length > prime.length ? `…e altri ${voci.length - prime.length}` : ''].filter(Boolean).join('\n'),
    pulsanti: url.startsWith('https://') ? [[{ text: 'Vedi tutti in Scoutly', url: `${url}/alert` }]] : [],
  };
}

const VIOLA = '#5636e5';
const cornice = (corpo: string, piede: string): string => `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#f1effc;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#070a2e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:16px">
<tr><td style="padding:24px 24px 8px;font-size:20px;font-weight:700;color:${VIOLA}">Scoutly</td></tr>
<tr><td style="padding:0 24px 16px">${corpo}</td></tr></table>
<p style="max-width:560px;margin:16px auto 0;font-size:13px;line-height:1.5;color:#5d5f86">${piede}</p>
</td></tr></table></body></html>`;

export type LinkEmail = { nonCentra: (riscontro: string) => string; disiscrivi: string | null; app: string };

export function emailAvvisi(voci: Voce[], l: LinkEmail): { oggetto: string; testo: string; html: string } {
  const prima = voci[0]!;
  const ricerche = [...new Set(voci.flatMap((v) => v.ricerche))];
  const urgente = voci.every((v) => v.urgente);
  const oggetto = `${urgente ? '🚨 URGENTE: ' : ''}${voci.length === 1 ? `${taglia(prima.titolo, 90)}, ${euro(prima.prezzo, prima.valuta)}` : `${voci.length} annunci nuovi: ${taglia(ricerche.join(', '), 90)}`}`;
  const blocchi = voci.map((v) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6e3f7"><tr>
<td width="96" valign="top" style="padding:16px 16px 16px 0">${v.foto ? `<a href="${h(v.url)}"><img src="${h(v.foto)}" width="96" height="128" alt="" style="display:block;border-radius:10px;object-fit:cover;background:#f1effc"></a>` : ''}</td>
<td valign="top" style="padding:16px 0;font-size:15px;line-height:1.45">
<a href="${h(v.url)}" style="color:#070a2e;font-weight:600;text-decoration:none">${h(taglia(v.titolo, 140))}</a><br>
<strong style="font-size:18px">${h(euro(v.prezzo, v.valuta))}</strong>${v.tipo === 'ribasso' && v.prezzoPrima ? ` <span style="color:#5d5f86">prima ${h(euro(v.prezzoPrima, v.valuta))}</span>` : ''}${v.prezzoTotale && v.prezzoTotale !== v.prezzo ? `<br><span style="color:#5d5f86;font-size:13px">${h(euro(v.prezzoTotale, v.valuta))} ${conSpese(v)}</span>` : ''}
${dettagli(v) ? `<br><span style="color:#5d5f86">${h(dettagli(v))}</span>` : ''}
<br><span style="color:#5d5f86;font-size:13px">${priorita(v) ? `${h(priorita(v))}. ` : ''}${h(v.ricerche.join(', '))}. ${h(perche(v))}</span><br>
<a href="${h(v.url)}" style="display:inline-block;margin-top:8px;padding:8px 14px;background:${VIOLA};color:#ffffff;border-radius:8px;text-decoration:none;font-weight:600">Apri su ${NOME_FONTE[v.fonte]}</a>
${v.riscontro ? `&nbsp; <a href="${h(l.nonCentra(v.riscontro))}" style="color:${VIOLA};font-size:14px">Non c'entra</a>` : ''}</td></tr></table>`).join('');
  const piede = l.disiscrivi ? `Ricevi questa email perché qualcuno ha aggiunto questo indirizzo a una sua ricerca su Scoutly e tu l'hai confermato. <a href="${h(l.disiscrivi)}" style="color:${VIOLA}">Non mandarmi più email</a>.` : 'Ricevi questa email da Scoutly, che gira sul computer di chi ti ha aggiunto. Per non riceverne più, chiedi a quella persona di togliere il tuo indirizzo.';
  const testo = [voci.length === 1 ? 'Un annuncio nuovo' : `${voci.length} annunci nuovi`, '',
    ...voci.flatMap((v) => [v.titolo, prezzoDi(v), dettagli(v), priorita(v), `Ricerca: ${v.ricerche.join(', ')}. ${perche(v)}`, v.url, '']), l.disiscrivi ? `Per non ricevere più email: ${l.disiscrivi}` : ''].filter((r, i, t) => r !== '' || t[i - 1] !== '').join('\n');
  const apertura = `${urgente ? '<strong style="color:#b42318">🚨 Urgente.</strong> ' : ''}${voci.length === 1 ? 'È uscito un annuncio che cercavi.' : `Sono usciti ${voci.length} annunci che cercavi.`}`;
  return { oggetto, testo: urgente ? `🚨 URGENTE\n\n${testo}` : testo, html: cornice(`<p style="margin:0 0 12px;font-size:17px">${apertura}</p>${blocchi}`, piede) };
}

export function emailConferma(nome: string, codice: string, link: string | null): { oggetto: string; testo: string; html: string } {
  const chi = nome || 'Una persona';
  return {
    oggetto: `${codice} è il codice per ricevere gli avvisi di Scoutly`,
    testo: `${chi} vuole mandare a questo indirizzo gli avvisi delle sue ricerche su Scoutly.\n\nCodice: ${codice}\n\nSe per te va bene, ${link ? `apri ${link} oppure ` : ''}comunica il codice a chi te l'ha chiesto. Vale due giorni.\nSe non ne sai nulla, ignora questo messaggio: senza conferma non arriverà altro.`,
    html: cornice(`<p style="font-size:17px;line-height:1.5;margin:0 0 12px">${h(chi)} vuole mandare a questo indirizzo gli avvisi delle sue ricerche su Scoutly.</p>
<p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:16px 0">${codice}</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 12px">Scrivi questo codice in Scoutly, o dillo a chi te l'ha chiesto. Vale due giorni.</p>
${link ? `<p><a href="${h(link)}" style="display:inline-block;padding:10px 16px;background:${VIOLA};color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Conferma senza codice</a></p>` : ''}`,
    'Se non ne sai nulla ignora questo messaggio: senza conferma non arriverà altro.'),
  };
}
