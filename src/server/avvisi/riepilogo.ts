// Il riepilogo giornaliero, all'ora scelta dalla persona: quanti annunci nuovi per ricerca nelle ultime 24 ore, i migliori,
// e le ricerche da guardare a mano (Wallapop). Parte una volta al giorno sui canali di serie; con gli avvisi in pausa non parte.
// Gli annunci di eBay si contano ma non si elencano: nel riepilogo i loro dati avrebbero più di 6 ore.

import type { Traduttore } from '../../condiviso/lingua.ts';
import { giornoLocale, oraLocale } from '../../condiviso/orari.ts';
import { linkMercato } from '../../condiviso/richieste.ts';
import { aggiornaSpec } from '../../condiviso/spec.ts';
import { NOME_FONTE, type Fonte } from '../../condiviso/tipi.ts';
import { annota, type Contesto } from '../contesto.ts';
import { parla } from '../lingua.ts';
import { segnaInvio } from './coda.ts';
import { postaPronta, spedisci } from './email.ts';
import { bottoneEmail, cornice, h } from './modelli.ts';
import { notifica, type Iscrizione } from './push.ts';
import { manda } from './telegram.ts';
import { mandaModello, MODELLI, whatsappPronto } from './whatsapp.ts';

type Persona = { id: string; nome: string; fuso: string; riepilogo_ora: number; lingua: string | null };
export type Contenuto = {
  ricerche: { titolo: string; nuovi: number }[];
  migliori: { titolo: string; prezzo: number | null; valuta: string; fonte: Fonte; url: string }[];
  aMano: { titolo: string; fonte: Fonte; link: string }[];
  totale: number;
};

export async function componi(ctx: Contesto, u: { id: string }, ora: Date): Promise<Contenuto> {
  const da = new Date(ora.getTime() - 86_400_000);
  const ricerche = await ctx.db.q<{ titolo: string; nuovi: number }>(`select s.titolo, count(distinct r.annuncio_id)::int as nuovi from ricerche_vive s join riscontri_vivi r on r.ricerca_id = s.id
    where s.utente_id = $1 and r.esito = 'avviso' and not r.iniziale and r.non_centra_il is null and r.ignorato_il is null and r.trovato_il > $2 group by s.id, s.titolo order by nuovi desc, s.titolo limit 20`, [u.id, da]);
  const migliori = await ctx.db.q<Contenuto['migliori'][number]>(`select distinct on (a.id) a.titolo, a.prezzo, a.valuta, a.fonte, a.url, r.punti from riscontri_vivi r join annunci a on a.id = r.annuncio_id
    where r.utente_id = $1 and r.esito = 'avviso' and not r.iniziale and r.non_centra_il is null and r.ignorato_il is null and r.trovato_il > $2 and a.fonte <> 'ebay' and not a.svuotato
    order by a.id, r.punti desc`, [u.id, da]);
  migliori.sort((a, b) => ((b as { punti?: number }).punti ?? 0) - ((a as { punti?: number }).punti ?? 0));
  const attive = await ctx.db.q<{ titolo: string; spec: unknown }>(`select titolo, spec from ricerche_vive where utente_id = $1 and stato = 'attiva' and archiviata_il is null order by titolo`, [u.id]);
  const aMano = attive.flatMap((r) => {
    const s = aggiornaSpec(r.spec);
    if (!s.fonti.includes('wallapop')) return [];
    const link = linkMercato(s, 'wallapop');
    return link ? [{ titolo: r.titolo, fonte: 'wallapop' as Fonte, link }] : [];
  });
  return { ricerche, migliori: migliori.slice(0, 5).map(({ titolo, prezzo, valuta, fonte, url }) => ({ titolo, prezzo, valuta, fonte, url })), aMano, totale: ricerche.reduce((n, r) => n + r.nuovi, 0) };
}

export function testoRiepilogo(c: Contenuto, app: string, T: Traduttore): { oggetto: string; testo: string; html: string; telegram: string; titolo: string } {
  const titolo = c.totale === 1 ? T.t('1 annuncio nuovo nelle ultime 24 ore') : c.totale ? T.t('{0} annunci nuovi nelle ultime 24 ore', T.numero(c.totale)) : T.t('Nessun annuncio nuovo nelle ultime 24 ore');
  const suMercato = (m: Contenuto['aMano'][number]): string => T.t('{0} su {1}', m.titolo, NOME_FONTE[m.fonte]);
  const righe = c.ricerche.map((r) => `${r.titolo}: ${r.nuovi}`);
  const top = c.migliori.map((m) => `${m.titolo}, ${T.euro(m.prezzo, m.valuta)}, ${NOME_FONTE[m.fonte]}`);
  const mano = c.aMano.map((m) => `${suMercato(m)}: ${m.link}`);
  const testo = [titolo, '', ...righe, ...(top.length ? ['', T.t('I migliori:'), ...top] : []), ...(mano.length ? ['', T.t('Da guardare a mano:'), ...mano] : []), '', app].join('\n');
  const corpo = `<p style="font-size:19px;margin:0 0 12px"><b>${h(titolo)}</b></p>${righe.length ? `<ul style="padding-left:18px;line-height:1.6">${c.ricerche.map((r) => `<li>${h(r.titolo)}: <b>${r.nuovi}</b></li>`).join('')}</ul>` : ''}
${c.migliori.length ? `<p>${h(T.t('I migliori:'))}</p><ul style="padding-left:18px;line-height:1.6">${c.migliori.map((m) => `<li><a href="${h(m.url)}">${h(m.titolo)}</a>, ${h(T.euro(m.prezzo, m.valuta))}, ${NOME_FONTE[m.fonte]}</li>`).join('')}</ul>` : ''}
${c.aMano.length ? `<p>${h(T.t('Da guardare a mano:'))}</p><ul style="padding-left:18px;line-height:1.6">${c.aMano.map((m) => `<li><a href="${h(m.link)}">${h(suMercato(m))}</a></li>`).join('')}</ul>` : ''}<p>${bottoneEmail(T.t('Apri Scoutly'), app)}</p>`;
  const html = cornice(corpo, h(T.t('È il riepilogo del giorno che hai chiesto in Scoutly: si spegne dalle Impostazioni.')), T);
  const telegram = [`🗞 <b>${h(titolo)}</b>`, ...c.ricerche.map((r) => `• ${h(r.titolo)}: <b>${r.nuovi}</b>`),
    ...(c.migliori.length ? ['', h(T.t('I migliori:')), ...c.migliori.map((m) => `• <a href="${h(m.url)}">${h(m.titolo.slice(0, 70))}</a>, ${h(T.euro(m.prezzo, m.valuta))}`)] : []),
    ...(c.aMano.length ? ['', h(T.t('Da guardare a mano:')), ...c.aMano.map((m) => `• <a href="${h(m.link)}">${h(suMercato(m))}</a>`)] : [])].join('\n');
  return { oggetto: `Scoutly: ${titolo}`, testo, html, telegram, titolo };
}

/** Manda i riepiloghi dovuti adesso. Uno al giorno per persona, anche se il ciclo passa più volte nella stessa ora. */
export async function mandaRiepiloghi(ctx: Contesto): Promise<number> {
  const ora = ctx.ora();
  const persone = await ctx.db.q<Persona>(`select id, nome, fuso, riepilogo_ora, lingua from utenti where attivo and riepilogo_ora is not null and (notifiche_ferme_fino is null or notifiche_ferme_fino <= $1)`, [ora]);
  let mandati = 0;
  for (const u of persone) {
    if (oraLocale(ora, u.fuso).ora !== u.riepilogo_ora) continue;
    const c = await componi(ctx, u, ora);
    // Senza niente di nuovo e niente da guardare a mano, meglio tacere.
    if (!c.totale && !c.aMano.length) continue;
    const preso = await ctx.db.uno('insert into riepiloghi (utente_id, giorno, inviato_il) values ($1, $2, $3) on conflict do nothing returning utente_id', [u.id, giornoLocale(ora, u.fuso), ora]);
    if (!preso) continue;
    const T = parla(u.lingua);
    const m = testoRiepilogo(c, ctx.cfg.url, T);
    const canali = await ctx.db.q<{ id: string; tipo: string; indirizzo: string; segreti: string | null }>(`select id, tipo, indirizzo, segreti from canali where utente_id = $1 and stato = 'attivo' and di_serie`, [u.id]);
    for (const k of canali) {
      // Una volta sola: se un canale non risponde il riepilogo di oggi è perso lì, gli altri partono lo stesso.
      try {
        if (k.tipo === 'email') { if (!(await postaPronta(ctx))) continue; await spedisci(ctx, { a: k.indirizzo, oggetto: m.oggetto, testo: m.testo, html: m.html }); }
        else if (k.tipo === 'whatsapp') { if (!(await whatsappPronto(ctx))) continue; await mandaModello(ctx, k.indirizzo, MODELLI.riepilogo, [String(c.totale), c.ricerche.map((r) => r.titolo).join(', '), `${ctx.cfg.url}/alert`], T.lingua); }
        else if (k.tipo === 'browser') await notifica(ctx, { endpoint: k.indirizzo, keys: JSON.parse(ctx.cassaforte.apri(k.segreti!)) as Iscrizione['keys'] }, { titolo: T.t('Il riepilogo di Scoutly'), testo: m.titolo, url: '/alert', etichetta: 'riepilogo-giorno' });
        else await manda(ctx, k.indirizzo, m.telegram);
        mandati++;
        await segnaInvio(ctx, { id: k.id, utente_id: u.id, tipo: k.tipo }, 'riepilogo', c.totale);
      } catch (e) { await annota(ctx, 'riepilogo', e); }
    }
  }
  return mandati;
}
