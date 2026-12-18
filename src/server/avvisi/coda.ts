// La consegna. Ogni avviso parte una volta; se il canale non conferma si riprova tre volte in mezz'ora, poi resta in evidenza nell'app.
// «Troppi messaggi» di Telegram non è un guasto: si aspetta quanto chiede e non conta come tentativo.

import { priorita, type Esito, type Motivo, type TipoCanale } from '../../condiviso/tipi.ts';
import { annota, type Contesto } from '../contesto.ts';
import { scrivi, testoErrore } from '../registro.ts';
import { InvioChiuso, rifiutoDefinitivo, spedisci } from './email.ts';
import { emailAvvisi, prezzoDi, telegramRiepilogo, telegramSingolo, type Voce } from './modelli.ts';
import { iscrizioneFinita, notifica, type Iscrizione } from './push.ts';
import { ErroreTelegram, manda, taceFino, telegram } from './telegram.ts';

const TENTATIVI_MIN = [1, 5, 24];
const SINGOLI: Record<TipoCanale, number> = { telegram: 5, gruppo: 5, browser: 3, email: 0 };
const ATTESA_EMAIL_MS = 2 * 3600_000;
/** Con giri fitti le email restano raccolte: al massimo una all'ora per indirizzo. Gmail ne accetta 500 al giorno in tutto. */
const TRA_EMAIL_MS = 55 * 60_000;
/** Oltre mezza giornata di «aspetta» qualcosa non va: da lì contano i tentativi. */
const PAZIENZA_MS = 12 * 3600_000;

type Canale = { id: string; utente_id: string; tipo: TipoCanale; indirizzo: string; segreti: string | null; stato: string };
type RigaAvviso = {
  id: string; annuncio_id: string; tipo: 'nuovo' | 'ribasso'; tentativi: number; creato_il: Date; fonte: Voce['fonte']; titolo: string; url: string; prezzo: number | null; prezzo_totale: number | null; prezzo_prima: number | null;
  valuta: string; marca: string | null; taglia: string | null; condizione: string | null; foto: string | null; svuotato: boolean; riscontro: string | null; motivi: Motivo[] | null; etichette: string[] | null; titoli: string[] | null;
  punti: number | null; esito: Esito | null;
};

const aVoce = (r: RigaAvviso): Voce => ({
  riscontro: r.riscontro, fonte: r.fonte, titolo: r.titolo, url: r.url, prezzo: r.prezzo, prezzoTotale: r.prezzo_totale, prezzoPrima: r.prezzo_prima, valuta: r.valuta,
  marca: r.marca, taglia: r.taglia, condizione: r.condizione, foto: r.foto, tipo: r.tipo, ricerche: r.titoli ?? [], motivi: r.motivi ?? [], etichette: r.etichette ?? [],
  priorita: r.esito && r.punti !== null ? priorita({ esito: r.esito, punti: r.punti }) : null,
});

export const linkNonCentra = (ctx: Contesto, riscontro: string): string => `${ctx.cfg.url}/a/${ctx.cassaforte.firma({ t: 'r', r: riscontro }, 60)}`;
export const linkDisiscrivi = (ctx: Contesto, canale: string): string | null => (ctx.cfg.modo === 'server' ? `${ctx.cfg.url}/disiscrivi/${ctx.cassaforte.firma({ t: 'd', c: canale }, 3650)}` : null);

/** Manda quello che è pronto. Restituisce quanti avvisi sono partiti. Con `stop` finisce il messaggio in corso e rimette in fila gli altri. */
export async function consegna(ctx: Contesto, stop?: AbortSignal): Promise<number> {
  const ora = ctx.ora();
  // Chi era «in invio» quando il processo si è fermato si riprova: un doppione raro è meglio di un avviso perso.
  await ctx.db.q(`update avvisi set stato = 'in_attesa' where stato = 'in_invio' and prossimo_il < $1`, [new Date(ora.getTime() - 5 * 60_000)]);
  const canali = await ctx.db.q<Canale>(`select c.id, c.utente_id, c.tipo, c.indirizzo, c.segreti, c.stato from canali c where exists (select 1 from avvisi a where a.canale_id = c.id and a.stato = 'in_attesa' and a.prossimo_il <= $1) order by c.id limit 50`, [ora]);
  let partiti = 0;
  const uno = async (c: Canale): Promise<void> => { try { const n = await consegnaCanale(ctx, c, stop); partiti += n; } catch (e) { await annota(ctx, 'consegna', e); } };
  const suTelegram = (c: Canale): boolean => c.tipo === 'telegram' || c.tipo === 'gruppo';
  // Su Telegram tra un messaggio e l'altro si aspetta: le chat vanno insieme, così un gruppo lento non ferma gli altri.
  await Promise.all([...canali.filter(suTelegram).map(uno), (async () => { for (const c of canali.filter((x) => !suTelegram(x))) if (!stop?.aborted) await uno(c); })()]);
  return partiti;
}

async function consegnaCanale(ctx: Contesto, c: Canale, stop?: AbortSignal): Promise<number> {
  const ora = ctx.ora();
  if (c.stato !== 'attivo') {
    await ctx.db.q(`update avvisi set stato = 'annullato' where canale_id = $1 and stato = 'in_attesa'`, [c.id]);
    return 0;
  }
  const fino = c.tipo === 'telegram' || c.tipo === 'gruppo' ? taceFino(ctx, c.indirizzo) : null;
  if (fino) {
    await ctx.db.q(`update avvisi set prossimo_il = $2 where canale_id = $1 and stato = 'in_attesa' and prossimo_il < $2`, [c.id, fino]);
    return 0;
  }
  // Email: un messaggio per giro. Finché le altre ricerche della persona sono in lettura, si aspetta (al massimo due ore).
  if (c.tipo === 'email' && await giroInCorso(ctx, c)) {
    await ctx.db.q(`update avvisi set prossimo_il = $2 where canale_id = $1 and stato = 'in_attesa'`, [c.id, new Date(ora.getTime() + 60_000)]);
    return 0;
  }
  if (c.tipo === 'email') {
    const ultima = (await ctx.db.uno<{ quando: Date | null }>(`select max(inviato_il) as quando from avvisi where canale_id = $1 and stato = 'inviato'`, [c.id]))?.quando;
    if (ultima && ora.getTime() - ultima.getTime() < TRA_EMAIL_MS) {
      await ctx.db.q(`update avvisi set prossimo_il = $2 where canale_id = $1 and stato = 'in_attesa' and prossimo_il < $2`, [c.id, new Date(ultima.getTime() + TRA_EMAIL_MS)]);
      return 0;
    }
  }
  const righe = await ctx.db.q<RigaAvviso>(`with presi as (update avvisi set stato = 'in_invio', prossimo_il = $2 where id in (select id from avvisi where canale_id = $1 and stato = 'in_attesa' and prossimo_il <= $2 order by creato_il, ordine limit 60 for update skip locked) returning *)
    select p.id, p.annuncio_id, p.tipo, p.tentativi, p.creato_il, a.fonte, a.titolo, a.url, a.prezzo, a.prezzo_totale, a.prezzo_prima, a.valuta, a.marca, a.taglia, a.condizione, a.foto, a.svuotato,
      r.id as riscontro, r.motivi, r.etichette, r.punti, r.esito, (select array_agg(s.titolo order by s.titolo) from ricerche s where s.id = any(p.ricerche)) as titoli
    from presi p join annunci a on a.id = p.annuncio_id
    left join lateral (select x.id, x.motivi, x.etichette, x.punti, x.esito from riscontri x where x.annuncio_id = p.annuncio_id and x.ricerca_id = any(p.ricerche) order by x.punti desc limit 1) r on true
    order by p.creato_il, p.ordine`, [c.id, ora]);
  const vive = righe.filter((r) => !r.svuotato && r.titoli?.length);
  const morte = righe.filter((r) => !vive.includes(r));
  if (morte.length) await ctx.db.q(`update avvisi set stato = 'annullato' where id = any($1::uuid[])`, [morte.map((r) => r.id)]);
  if (!vive.length) return 0;

  let partiti = 0;
  const segnaInviati = async (ids: string[], riferimento: string | null): Promise<void> => {
    await ctx.db.q(`update avvisi set stato = 'inviato', inviato_il = $2, riferimento = $3, errore = null where id = any($1::uuid[])`, [ids, ctx.ora(), riferimento]);
    partiti += ids.length;
  };
  const gruppi: RigaAvviso[][] = c.tipo === 'email' ? [vive] : [...vive.slice(0, SINGOLI[c.tipo]).map((r) => [r]), ...(vive.length > SINGOLI[c.tipo] ? [vive.slice(SINGOLI[c.tipo])] : [])];
  for (const [n, gruppo] of gruppi.entries()) {
    const singolo = n < SINGOLI[c.tipo];
    if (stop?.aborted) {
      await ctx.db.q(`update avvisi set stato = 'in_attesa' where id = any($1::uuid[])`, [gruppi.slice(n).flat().map((r) => r.id)]);
      break;
    }
    try {
      await segnaInviati(gruppo.map((r) => r.id), await inviaGruppo(ctx, c, gruppo.map(aVoce), singolo));
    } catch (e) {
      // Il resto della fila aspetta insieme a questo: se il canale è giù, insistere non serve.
      await fallito(ctx, c, gruppi.slice(n).flat(), e);
      break;
    }
  }
  return partiti;
}

async function giroInCorso(ctx: Contesto, c: Canale): Promise<boolean> {
  const ora = ctx.ora();
  const r = await ctx.db.uno<{ letture: number; vecchio: Date | null }>(`select
    (select count(*)::int from piani p join ricerche_piani rp on rp.piano_id = p.id join ricerche s on s.id = rp.ricerca_id join fonti f on f.id = p.fonte
      where s.utente_id = $1 and s.stato = 'attiva' and f.stato = 'attiva' and (p.in_corso_da is not null or p.prossimo_il <= $2)) as letture,
    (select min(creato_il) from avvisi where canale_id = $3 and stato = 'in_attesa') as vecchio`, [c.utente_id, ora, c.id]);
  return r!.letture > 0 && r!.vecchio !== null && ora.getTime() - r!.vecchio.getTime() < ATTESA_EMAIL_MS;
}

async function inviaGruppo(ctx: Contesto, c: Canale, voci: Voce[], singolo: boolean): Promise<string | null> {
  if (c.tipo === 'email') {
    const m = emailAvvisi(voci, { nonCentra: (r) => linkNonCentra(ctx, r), disiscrivi: linkDisiscrivi(ctx, c.id), app: ctx.cfg.url });
    return spedisci(ctx, { a: c.indirizzo, ...m, disiscrivi: linkDisiscrivi(ctx, c.id) });
  }
  if (c.tipo === 'browser') {
    const i: Iscrizione = { endpoint: c.indirizzo, keys: JSON.parse(ctx.cassaforte.apri(c.segreti!)) as Iscrizione['keys'] };
    const v = voci[0]!;
    await notifica(ctx, i, singolo
      ? { titolo: v.titolo.slice(0, 120), testo: `${prezzoDi(v)}. ${v.ricerche.join(', ')}`, immagine: v.foto, url: v.riscontro ? `/alert/${v.riscontro}` : '/alert', etichetta: v.riscontro ?? 'scoutly', ...(v.riscontro ? { riscontro: v.riscontro } : {}) }
      : { titolo: `Altri ${voci.length} annunci`, testo: voci.slice(0, 3).map((x) => x.titolo).join(', ').slice(0, 180), url: '/alert', etichetta: 'riepilogo' });
    return null;
  }
  if (!singolo) {
    const r = telegramRiepilogo(voci, ctx.cfg.url);
    return String((await manda(ctx, c.indirizzo, r.html, r.pulsanti)).message_id);
  }
  const v = voci[0]!;
  const { html, pulsanti } = telegramSingolo(v);
  if (v.foto) {
    try {
      return String((await telegram<{ message_id: number }>(ctx, 'sendPhoto', { chat_id: c.indirizzo, photo: v.foto, caption: html, parse_mode: 'HTML', reply_markup: { inline_keyboard: pulsanti } })).message_id);
    } catch (e) {
      // La foto può essere già sparita: l'avviso parte lo stesso, senza immagine.
      if (!(e instanceof ErroreTelegram) || e.codice !== 400 || e.definitivo || e.nuovaChat) throw e;
    }
  }
  return String((await manda(ctx, c.indirizzo, html, pulsanti)).message_id);
}

async function fallito(ctx: Contesto, c: Canale, righe: RigaAvviso[], e: unknown): Promise<void> {
  const ora = ctx.ora();
  const ids = righe.map((r) => r.id);
  const messaggio = testoErrore(e);
  if (e instanceof ErroreTelegram && e.nuovaChat) {
    // Il gruppo è diventato un supergruppo: cambia numero, non persone.
    await ctx.db.q('update canali set indirizzo = $2 where id = $1', [c.id, e.nuovaChat]);
    await ctx.db.q(`update avvisi set stato = 'in_attesa', prossimo_il = $2 where id = any($1::uuid[])`, [ids, ora]);
    return;
  }
  if (e instanceof InvioChiuso) {
    // Non è la casella di chi riceve: è il server che non spedisce. Riprovare non serve, e il canale resta com'è.
    await ctx.db.q(`update avvisi set stato = 'fallito', errore = $2 where id = any($1::uuid[])`, [ids, messaggio]);
    return;
  }
  const guasto = (e instanceof ErroreTelegram && e.definitivo) ? 'Telegram non permette più di scriverti: ricollegalo.'
    : iscrizioneFinita(e) ? 'Il browser ha tolto il permesso: riattiva le notifiche.'
      : c.tipo === 'email' && rifiutoDefinitivo(e) ? 'La casella rifiuta i messaggi: controlla l\'indirizzo.' : null;
  if (guasto) {
    await ctx.db.q(`update canali set stato = 'guasto', motivo = $2 where id = $1`, [c.id, guasto]);
    await ctx.db.q(`update avvisi set stato = 'fallito', errore = $2 where canale_id = $1 and stato in ('in_attesa', 'in_invio')`, [c.id, guasto]);
    scrivi('avviso', 'consegna', `Canale ${c.tipo} guasto: ${messaggio}`);
    return;
  }
  await annota(ctx, `consegna/${c.tipo}`, e);
  for (const r of righe) {
    if (e instanceof ErroreTelegram && e.codice === 429 && ora.getTime() - r.creato_il.getTime() < PAZIENZA_MS) {
      await ctx.db.q(`update avvisi set stato = 'in_attesa', errore = $2, prossimo_il = $3 where id = $1`, [r.id, messaggio, new Date(ora.getTime() + (e.attesaSec ?? 30) * 1000 + 1000)]);
      continue;
    }
    const n = r.tentativi + 1;
    if (n > TENTATIVI_MIN.length) await ctx.db.q(`update avvisi set stato = 'fallito', tentativi = $2, errore = $3 where id = $1`, [r.id, n, messaggio]);
    else {
      const attesa = e instanceof ErroreTelegram && e.attesaSec ? e.attesaSec * 1000 + 1000 : TENTATIVI_MIN[n - 1]! * 60_000;
      await ctx.db.q(`update avvisi set stato = 'in_attesa', tentativi = $2, errore = $3, prossimo_il = $4 where id = $1`, [r.id, n, messaggio, new Date(ora.getTime() + attesa)]);
    }
  }
}
