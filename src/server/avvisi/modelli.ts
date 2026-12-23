// I testi degli avvisi: Telegram, email, browser. Dicono cosa, quanto, dove e perché, nella lingua di chi legge.

import type { Traduttore } from '../../condiviso/lingua.ts';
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
  /** Un avviso partito in ritardo dice quando l'annuncio è stato rivisto l'ultima volta. */
  verificato?: string | null;
};

/** La riga in testa agli urgenti: si riconosce a colpo d'occhio, e dice se è una ripetizione. */
export const testaUrgente = (v: Voce, T: Traduttore): string => (v.urgente ? `🚨 ${v.urgente.volte > 1 ? T.t('URGENTE ({0} di {1})', v.urgente.volta, v.urgente.volte) : T.t('URGENTE')}` : '');

const SEGNO: Record<Priorita, string> = { alta: '🟢', media: '🟡', bassa: '⚪' };
export const priorita = (v: Voce, T: Traduttore): string => (v.priorita ? `${SEGNO[v.priorita]} ${T.tr(NOME_PRIORITA[v.priorita])}` : '');

export const h = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const taglia = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** Il prezzo con le spese: su Vinted la protezione acquisti, su eBay la spedizione. */
const conSpese = (v: Voce, T: Traduttore): string => (v.fonte === 'ebay' ? T.t('{0} con la spedizione', T.euro(v.prezzoTotale, v.valuta)) : T.t('{0} con la protezione acquisti', T.euro(v.prezzoTotale, v.valuta)));
export function prezzoDi(v: Voce, T: Traduttore): string {
  const p = v.tipo === 'ribasso' && v.prezzoPrima ? T.t('{0}, prima {1}', T.euro(v.prezzo, v.valuta), T.euro(v.prezzoPrima, v.valuta)) : T.euro(v.prezzo, v.valuta);
  return v.prezzoTotale && v.prezzoTotale !== v.prezzo ? `${p} (${conSpese(v, T)})` : p;
}
const dettagli = (v: Voce, T: Traduttore): string => [v.marca, v.taglia && T.t('taglia {0}', v.taglia), T.tr(v.condizione).toLowerCase()].filter(Boolean).join(', ');
const perche = (v: Voce, T: Traduttore): string => T.tr((v.motivi.find((m) => m.tipo === 'dubbio') ?? v.motivi.find((m) => m.tipo === 'ok'))?.testo);

export function telegramSingolo(v: Voce, T: Traduttore): { html: string; pulsanti: Pulsante[][] } {
  const righe = [
    ...(v.urgente ? [`<b>${h(testaUrgente(v, T))}</b>`] : []),
    `<b>${h(taglia(v.titolo, 200))}</b>`,
    `${v.tipo === 'ribasso' ? '📉 ' : ''}<b>${h(prezzoDi(v, T))}</b>`,
    h(dettagli(v, T)),
    '',
    h(priorita(v, T)),
    h(T.t('Ricerca: {0}', v.ricerche.join(', '))),
    h(perche(v, T)),
    ...(v.verificato ? [h(T.t('Ancora disponibile alle {0}', v.verificato))] : []),
  ];
  const vuota = v.urgente ? 4 : 3;
  return {
    html: righe.filter((r, i) => r !== '' || i === vuota).join('\n').replace(/\n{3,}/g, '\n\n'),
    // «Visto» ferma le ripetizioni di un urgente e lo stacca dalla cima della chat.
    pulsanti: [[{ text: T.t('Apri su {0}', NOME_FONTE[v.fonte]), url: v.url }], ...(v.riscontro ? [[...(v.urgente ? [{ text: `👀 ${T.t('Visto')}`, callback_data: `vis:${v.riscontro}` }] : []), { text: `☆ ${T.t('Salva')}`, callback_data: `sal:${v.riscontro}` }, { text: T.t('Non c\'entra'), callback_data: `nc:${v.riscontro}` }]] : [])],
  };
}

/** I più rilevanti prima: chi corrisponde meglio, poi chi è sceso di prezzo, poi chi costa meno. */
export const perRilevanza = (voci: Voce[], punti: (v: Voce) => number): Voce[] => [...voci].sort((a, b) => Number(Boolean(b.urgente)) - Number(Boolean(a.urgente)) || punti(b) - punti(a) || Number(b.tipo === 'ribasso') - Number(a.tipo === 'ribasso') || (a.prezzo ?? Infinity) - (b.prezzo ?? Infinity));

/** Un messaggio solo per tanti annunci: i primi `quanti` (già in ordine) e il link a tutti gli altri. */
export function telegramRiepilogo(voci: Voce[], url: string, T: Traduttore, quanti = 5): { html: string; pulsanti: Pulsante[][] } {
  const prime = voci.slice(0, quanti);
  const ricerche = [...new Set(voci.flatMap((v) => v.ricerche))];
  const righe = prime.map((v) => `• ${v.urgente ? '🚨 ' : ''}<a href="${h(v.url)}">${h(taglia(v.titolo, 70))}</a>, ${h(T.euro(v.prezzo, v.valuta))}`);
  return {
    html: [`<b>${T.n(voci.length, 'annuncio nuovo', 'annunci nuovi')}</b>`, h(taglia(ricerche.join(', '), 160)), '', ...righe, voci.length > prime.length ? `\n${T.n(voci.length - prime.length, 'Un altro è in Alert.', 'Gli altri {0} sono in Alert.')}` : ''].filter((r, i) => r !== '' || i === 2).join('\n'),
    pulsanti: url.startsWith('https://') ? [[{ text: T.t('Vedi tutti in Scoutly'), url: `${url}/alert?vista=nuovi` }]] : [],
  };
}

const VIOLA = '#5636e5';
export const cornice = (corpo: string, piede: string, T: Traduttore): string => `<!doctype html><html lang="${T.lingua}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#f1effc;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#070a2e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:16px">
<tr><td style="padding:24px 24px 8px;font-size:20px;font-weight:700;color:${VIOLA}">Scoutly</td></tr>
<tr><td style="padding:0 24px 16px">${corpo}</td></tr></table>
<p style="max-width:560px;margin:16px auto 0;font-size:13px;line-height:1.5;color:#5d5f86">${piede}</p>
</td></tr></table></body></html>`;
export const bottoneEmail = (testo: string, url: string): string => `<a href="${h(url)}" style="display:inline-block;padding:10px 16px;background:${VIOLA};color:#fff;border-radius:8px;text-decoration:none;font-weight:600">${h(testo)}</a>`;

export type LinkEmail = { nonCentra: (riscontro: string) => string; disiscrivi: string | null; app: string };
export type Lettera = { oggetto: string; testo: string; html: string };
/** Quanti annunci stanno in un'email: oltre, si dice quanti sono e si rimanda a Scoutly. */
const IN_EMAIL = 20;

export function emailAvvisi(tutte: Voce[], l: LinkEmail, T: Traduttore): Lettera {
  const voci = tutte.slice(0, IN_EMAIL);
  const altri = tutte.length - voci.length;
  const prima = voci[0]!;
  const ricerche = [...new Set(tutte.flatMap((v) => v.ricerche))];
  const urgente = voci.every((v) => v.urgente);
  const titolo = tutte.length === 1 ? `${taglia(prima.titolo, 90)}, ${T.euro(prima.prezzo, prima.valuta)}` : `${T.n(tutte.length, 'annuncio nuovo', 'annunci nuovi')}: ${taglia(ricerche.join(', '), 90)}`;
  const blocchi = voci.map((v) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6e3f7"><tr>
<td width="96" valign="top" style="padding:16px 16px 16px 0">${v.foto ? `<a href="${h(v.url)}"><img src="${h(v.foto)}" width="96" height="128" alt="" style="display:block;border-radius:10px;object-fit:cover;background:#f1effc"></a>` : ''}</td>
<td valign="top" style="padding:16px 0;font-size:15px;line-height:1.45">
<a href="${h(v.url)}" style="color:#070a2e;font-weight:600;text-decoration:none">${h(taglia(v.titolo, 140))}</a><br>
<strong style="font-size:18px">${h(T.euro(v.prezzo, v.valuta))}</strong>${v.tipo === 'ribasso' && v.prezzoPrima ? ` <span style="color:#5d5f86">${h(T.t('prima {0}', T.euro(v.prezzoPrima, v.valuta)))}</span>` : ''}${v.prezzoTotale && v.prezzoTotale !== v.prezzo ? `<br><span style="color:#5d5f86;font-size:13px">${h(conSpese(v, T))}</span>` : ''}
${dettagli(v, T) ? `<br><span style="color:#5d5f86">${h(dettagli(v, T))}</span>` : ''}
<br><span style="color:#5d5f86;font-size:13px">${priorita(v, T) ? `${h(priorita(v, T))}. ` : ''}${h(v.ricerche.join(', '))}. ${h(perche(v, T))}</span><br>
<a href="${h(v.url)}" style="display:inline-block;margin-top:8px;padding:8px 14px;background:${VIOLA};color:#ffffff;border-radius:8px;text-decoration:none;font-weight:600">${h(T.t('Apri su {0}', NOME_FONTE[v.fonte]))}</a>
${v.riscontro ? `&nbsp; <a href="${h(l.nonCentra(v.riscontro))}" style="color:${VIOLA};font-size:14px">${h(T.t('Non c\'entra'))}</a>` : ''}</td></tr></table>`).join('');
  const piede = l.disiscrivi ? `${h(T.t('Ricevi questa email perché qualcuno ha aggiunto questo indirizzo a una sua ricerca su Scoutly e tu l\'hai confermato.'))} <a href="${h(l.disiscrivi)}" style="color:${VIOLA}">${h(T.t('Non mandarmi più email'))}</a>.` : h(T.t('Ricevi questa email da Scoutly, che gira sul computer di chi ti ha aggiunto. Per non riceverne più, chiedi a quella persona di togliere il tuo indirizzo.'));
  const resto = altri > 0 ? T.n(altri, 'Un altro è in Alert.', 'Gli altri {0} sono in Alert.') : '';
  const testo = [T.n(tutte.length, 'annuncio nuovo', 'annunci nuovi'), '',
    ...voci.flatMap((v) => [v.titolo, prezzoDi(v, T), dettagli(v, T), priorita(v, T), `${T.t('Ricerca: {0}', v.ricerche.join(', '))}. ${perche(v, T)}`, v.url, '']), resto ? `${resto} ${l.app}/alert` : '', l.disiscrivi ? T.t('Per non ricevere più email: {0}', l.disiscrivi) : ''].filter((r, i, t) => r !== '' || t[i - 1] !== '').join('\n');
  const apertura = `${urgente ? `<strong style="color:#b42318">🚨 ${h(T.t('URGENTE'))}.</strong> ` : ''}${h(tutte.length === 1 ? T.t('È uscito un annuncio che cercavi.') : T.t('Sono usciti {0} annunci che cercavi.', tutte.length))}`;
  return {
    oggetto: `${urgente ? `🚨 ${T.t('URGENTE')}: ` : ''}${titolo}`, testo: urgente ? `🚨 ${T.t('URGENTE')}\n\n${testo}` : testo,
    html: cornice(`<p style="margin:0 0 12px;font-size:17px">${apertura}</p>${blocchi}${resto ? `<p style="font-size:15px">${h(resto)}</p>${bottoneEmail(T.t('Vedi tutti in Scoutly'), `${l.app}/alert?vista=nuovi`)}` : ''}`, piede, T),
  };
}

export function emailConferma(nome: string, codice: string, link: string | null, T: Traduttore): Lettera {
  const chi = nome || T.t('Una persona');
  const chiede = T.t('{0} vuole mandare a questo indirizzo gli avvisi delle sue ricerche su Scoutly.', chi);
  const ignora = T.t('Se non ne sai nulla ignora questo messaggio: senza conferma non arriverà altro.');
  return {
    oggetto: T.t('{0} è il codice per ricevere gli avvisi di Scoutly', codice),
    testo: `${chiede}\n\n${T.t('Codice: {0}', codice)}\n\n${T.t('Scrivi questo codice in Scoutly, o dillo a chi te l\'ha chiesto. Vale due giorni.')}${link ? `\n${T.t('Conferma senza codice')}: ${link}` : ''}\n${ignora}`,
    html: cornice(`<p style="font-size:17px;line-height:1.5;margin:0 0 12px">${h(chiede)}</p>
<p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:16px 0">${codice}</p>
<p style="font-size:15px;line-height:1.5;margin:0 0 12px">${h(T.t('Scrivi questo codice in Scoutly, o dillo a chi te l\'ha chiesto. Vale due giorni.'))}</p>
${link ? `<p>${bottoneEmail(T.t('Conferma senza codice'), link)}</p>` : ''}`, h(ignora), T),
  };
}

/** Un'email di servizio: manutenzione, supporto, conto. Il testo arriva già nella lingua giusta. */
export function emailServizio(titolo: string, righe: string[], bottone: { testo: string; url: string } | null, T: Traduttore): Lettera {
  return {
    oggetto: `Scoutly: ${titolo}`, testo: [titolo, '', ...righe, ...(bottone ? ['', `${bottone.testo}: ${bottone.url}`] : [])].join('\n'),
    html: cornice(`<p style="font-size:19px;font-weight:700;margin:0 0 12px">${h(titolo)}</p>${righe.map((r) => `<p style="font-size:15px;line-height:1.55;margin:0 0 12px">${h(r)}</p>`).join('')}${bottone ? `<p>${bottoneEmail(bottone.testo, bottone.url)}</p>` : ''}`, h(T.t('Un messaggio di servizio per il tuo conto Scoutly.')), T),
  };
}
