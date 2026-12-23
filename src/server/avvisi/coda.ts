// La consegna: il lavoratore della outbox. Ogni avviso parte una volta; se il canale non conferma si riprova tre volte in mezz'ora, poi resta
// tra i falliti (nel pannello si può rimandare) e la persona lo sa dal centro notifiche. L'annuncio è comunque in Alert.
// «Troppi messaggi» di Telegram non è un guasto: si aspetta quanto chiede e non conta come tentativo.
// Contro le raffiche: oltre `avvisi_giro` annunci insieme parte un messaggio solo con i più rilevanti; oltre `avvisi_ora` messaggi si aspetta.
// Gli urgenti (0.6.0) passano davanti, partono da soli, l'email non li raccoglie, e su Telegram e nel browser
// si ripetono finché l'annuncio non è visto, salvato, scartato, ignorato o comprato.

import type { Lingua, Traduttore } from '../../condiviso/lingua.ts';
import { oraLocale } from '../../condiviso/orari.ts';
import { priorita, type Disponibilita, type Esito, type Motivo, type TipoCanale } from '../../condiviso/tipi.ts';
import { annota, type Contesto } from '../contesto.ts';
import { parla } from '../lingua.ts';
import { notificaPersona } from '../motore/notifiche.ts';
import { ATTESA_VERIFICA_MS, CONTROLLATO, MASSIMO_VERIFICHE, RITARDO_MS } from '../motore/ritardi.ts';
import { scrivi, testoErrore } from '../registro.ts';
import { ErroreEmailWeb } from './email-web.ts';
import { InvioChiuso, rifiutoDefinitivo, spedisci } from './email.ts';
import { avvisaGestori } from './gestori.ts';
import { emailAvvisi, perRilevanza, prezzoDi, taglia, telegramRiepilogo, telegramSingolo, testaUrgente, type Voce } from './modelli.ts';
import { iscrizioneFinita, notifica, type Iscrizione } from './push.ts';
import { ErroreTelegram, manda, taceFino, telegram } from './telegram.ts';
import { ErroreWhatsApp, mandaModello, MODELLI, whatsappPronto } from './whatsapp.ts';

const TENTATIVI_MIN = [1, 5, 24];
/** Quanti urgenti da soli per volta: di più è una ricerca troppo larga, e vanno insieme. */
const URGENTI_SINGOLI = 10;
/** Quanti annunci si raccolgono in un giro: il resto parte al giro dopo. */
const PER_GIRO = 500;
const ATTESA_EMAIL_MS = 2 * 3600_000;
/** Con giri fitti le email restano raccolte: al massimo una all'ora per indirizzo. Gmail ne accetta 500 al giorno in tutto. */
const TRA_EMAIL_MS = 55 * 60_000;
/** Oltre mezza giornata di «aspetta» qualcosa non va: da lì contano i tentativi. */
const PAZIENZA_MS = 12 * 3600_000;

type Canale = {
  id: string; utente_id: string; tipo: TipoCanale; indirizzo: string; segreti: string | null; stato: string; etichetta: string;
  lingua: Lingua | null; fuso: string; avvisi_giro: number; avvisi_ora: number; cadenza: string;
};
type RigaAvviso = {
  id: string; annuncio_id: string; tipo: 'nuovo' | 'ribasso'; tentativi: number; creato_il: Date; urgente: boolean; volta: number; volte: number; ogni_min: number; fissato: string | null; fonte: Voce['fonte']; titolo: string; url: string; prezzo: number | null; prezzo_totale: number | null; prezzo_prima: number | null;
  valuta: string; marca: string | null; taglia: string | null; condizione: string | null; foto: string | null; svuotato: boolean; riscontro: string | null; motivi: Motivo[] | null; etichette: string[] | null; titoli: string[] | null;
  punti: number | null; esito: Esito | null; disponibilita: Disponibilita | null; disponibilita_il: Date | null;
};

const orario = (d: Date, fuso: string): string => { const l = oraLocale(d, fuso); return `${l.ora}:${String(l.minuto).padStart(2, '0')}`; };
const aVoce = (r: RigaAvviso, c: Canale): Voce => ({
  riscontro: r.riscontro, fonte: r.fonte, titolo: r.titolo, url: r.url, prezzo: r.prezzo, prezzoTotale: r.prezzo_totale, prezzoPrima: r.prezzo_prima, valuta: r.valuta,
  marca: r.marca, taglia: r.taglia, condizione: r.condizione, foto: r.foto, tipo: r.tipo, ricerche: r.titoli ?? [], motivi: r.motivi ?? [], etichette: r.etichette ?? [],
  priorita: r.esito && r.punti !== null ? priorita({ esito: r.esito, punti: r.punti }) : null,
  ...(r.urgente ? { urgente: { volta: r.volta, volte: r.volte } } : {}),
  ...(r.disponibilita === 'disponibile' && r.disponibilita_il && r.disponibilita_il > r.creato_il ? { verificato: orario(r.disponibilita_il, c.fuso) } : {}),
});

/** Un annuncio «chiuso» per chi lo riceve: visto, salvato, scartato, ignorato o comprato. Gli urgenti smettono di insistere. */
const CHIUSO = `exists (select 1 from riscontri x where x.annuncio_id = a.annuncio_id and x.ricerca_id = any(a.ricerche)
  and (x.visto_il is not null or x.salvato_il is not null or x.non_centra_il is not null or x.ignorato_il is not null or x.acquistato_il is not null))`;
/** In ritardo, non ricontrollato da mezz'ora, su un marketplace che adesso si legge: conviene aspettare il lettore. $2 adesso, $3 mezz'ora fa, $4 sei minuti fa. */
const DA_VERIFICARE = `not v.urgente and v.tentativi = 0 and v.creato_il < $3 and v.prossimo_il between $4 and $2 and exists (select 1 from annunci n join fonti f on f.id = n.fonte where n.id = v.annuncio_id
  and n.fonte in ('vinted', 'ebay', 'subito') and f.stato = 'attiva' and f.circuito = 'chiuso' and f.sospesa_il is null and not n.svuotato and coalesce(n.disponibilita, '') not in ('chiuso', 'rimosso') and ${CONTROLLATO('n')} < $3)`;
const DATI_CANALE = 'c.id, c.utente_id, c.tipo, c.indirizzo, c.segreti, c.stato, c.etichetta, u.lingua, u.fuso, u.avvisi_giro, u.avvisi_ora, u.cadenza';

export const linkNonCentra = (ctx: Contesto, riscontro: string): string => `${ctx.cfg.url}/a/${ctx.cassaforte.firma({ t: 'r', r: riscontro }, 60)}`;
export const linkDisiscrivi = (ctx: Contesto, canale: string): string | null => (ctx.cfg.modo === 'server' ? `${ctx.cfg.url}/disiscrivi/${ctx.cassaforte.firma({ t: 'd', c: canale }, 3650)}` : null);

/** Manda quello che è pronto. Restituisce quanti avvisi sono partiti. Con `stop` finisce il messaggio in corso e rimette in fila gli altri. */
export async function consegna(ctx: Contesto, stop?: AbortSignal): Promise<number> {
  const ora = ctx.ora();
  // Chi era «in invio» quando il processo si è fermato si riprova: un doppione raro è meglio di un avviso perso.
  await ctx.db.q(`update avvisi set stato = 'in_attesa' where stato = 'in_invio' and prossimo_il < $1`, [new Date(ora.getTime() - 5 * 60_000)]);
  await staccaFissati(ctx);
  const canali = await ctx.db.q<Canale>(`select ${DATI_CANALE} from canali c join utenti u on u.id = c.utente_id where u.attivo and exists (select 1 from avvisi a where a.canale_id = c.id and a.stato = 'in_attesa' and a.prossimo_il <= $1)
    order by exists (select 1 from avvisi a where a.canale_id = c.id and a.stato = 'in_attesa' and a.prossimo_il <= $1 and a.urgente) desc, c.id limit 50`, [ora]);
  let partiti = 0;
  const uno = async (c: Canale): Promise<void> => { try { const n = await consegnaCanale(ctx, c, stop); partiti += n; } catch (e) { await annota(ctx, 'consegna', e); } };
  const suTelegram = (c: Canale): boolean => c.tipo === 'telegram' || c.tipo === 'gruppo';
  // Su Telegram tra un messaggio e l'altro si aspetta: le chat vanno insieme, così un gruppo lento non ferma gli altri.
  await Promise.all([...canali.filter(suTelegram).map(uno), (async () => { for (const c of canali.filter((x) => !suTelegram(x))) if (!stop?.aborted) await uno(c); })()]);
  return partiti;
}

type Forma = 'singolo' | 'riepilogo' | 'urgente' | 'prova' | 'sistema';
/** Una riga per messaggio, senza testo: serve al limite orario, ai numeri del pannello e alla diagnostica. */
export async function segnaInvio(ctx: Contesto, c: { id: string; utente_id: string; tipo: string }, forma: Forma, quanti: number, errore: string | null = null): Promise<void> {
  await ctx.db.q('insert into invii (utente_id, canale_id, tipo, forma, quanti, bene, errore, quando) values ($1, $2, $3, $4, $5, $6, $7, $8)', [c.utente_id, c.id, c.tipo, forma, quanti, errore === null, errore, ctx.ora()]);
}

async function consegnaCanale(ctx: Contesto, c: Canale, stop?: AbortSignal): Promise<number> {
  const ora = ctx.ora();
  const annulla = (motivo: string): Promise<unknown> => ctx.db.q(`update avvisi set stato = 'annullato', errore = $2 where canale_id = $1 and stato = 'in_attesa'`, [c.id, motivo]);
  if (c.stato !== 'attivo') { await annulla('Il canale non è attivo'); return 0; }
  // Spento dal pannello, o senza chiavi: non è colpa della persona e non è un avviso perso.
  if (c.tipo === 'whatsapp' && !(await whatsappPronto(ctx))) { await annulla('WhatsApp è spento su questo Scoutly'); return 0; }
  const fino = c.tipo === 'telegram' || c.tipo === 'gruppo' ? taceFino(ctx, c.indirizzo) : null;
  if (fino) {
    await ctx.db.q(`update avvisi set prossimo_il = $2 where canale_id = $1 and stato = 'in_attesa' and prossimo_il < $2`, [c.id, fino]);
    return 0;
  }
  let soloUrgenti = false;
  let posti = Infinity;
  if (c.tipo === 'email') {
    // Un messaggio per giro. Finché le altre ricerche della persona sono in lettura, si aspetta (al massimo due ore). Gli urgenti no.
    if (await giroInCorso(ctx, c)) {
      await ctx.db.q(`update avvisi set prossimo_il = $2 where canale_id = $1 and stato = 'in_attesa' and not urgente`, [c.id, new Date(ora.getTime() + 60_000)]);
      soloUrgenti = true;
    } else {
      const ultima = (await ctx.db.uno<{ quando: Date | null }>(`select max(inviato_il) as quando from avvisi where canale_id = $1 and stato = 'inviato'`, [c.id]))?.quando;
      if (ultima && ora.getTime() - ultima.getTime() < TRA_EMAIL_MS) {
        await ctx.db.q(`update avvisi set prossimo_il = $2 where canale_id = $1 and stato = 'in_attesa' and prossimo_il < $2 and not urgente`, [c.id, new Date(ultima.getTime() + TRA_EMAIL_MS)]);
        soloUrgenti = true;
      }
    }
  } else {
    // Il tetto orario di messaggi: finito, gli avvisi normali aspettano e poi partono insieme. Gli urgenti passano sempre.
    const u = (await ctx.db.uno<{ n: number; prima: Date | null }>(`select count(*)::int as n, min(quando) as prima from invii where canale_id = $1 and quando > $2 and bene and forma <> 'prova'`, [c.id, new Date(ora.getTime() - 3600_000)]))!;
    posti = c.avvisi_ora - u.n;
    if (posti <= 0) {
      await ctx.db.q(`update avvisi set prossimo_il = $2 where canale_id = $1 and stato = 'in_attesa' and prossimo_il < $2 and not urgente`, [c.id, new Date(u.prima!.getTime() + 3600_000)]);
      soloUrgenti = true;
    }
  }
  // Le ripetizioni di un urgente già chiuso non partono: è come se fossero arrivate.
  await ctx.db.q(`update avvisi a set stato = 'inviato', volte = volta - 1 where a.canale_id = $1 and a.stato = 'in_attesa' and a.urgente and a.volta > 1 and ${CHIUSO}`, [c.id]);
  const aspettano = (await ctx.db.q<{ id: string }>(`select v.id from avvisi v where v.canale_id = $1 and v.stato = 'in_attesa' and ${DA_VERIFICARE} limit ${MASSIMO_VERIFICHE + 1}`,
    [c.id, ora, new Date(ora.getTime() - RITARDO_MS), new Date(ora.getTime() - ATTESA_VERIFICA_MS)])).map((r) => r.id);
  const verifiche = aspettano.length > MASSIMO_VERIFICHE ? [] : aspettano;
  const righe = await ctx.db.q<RigaAvviso>(`with presi as (update avvisi set stato = 'in_invio', prossimo_il = $2 where id in (select id from avvisi where canale_id = $1 and stato = 'in_attesa' and prossimo_il <= $2 and (urgente or not $3) and not (id = any($4::uuid[]))
      order by urgente desc, creato_il, ordine limit ${PER_GIRO} for update skip locked) returning *)
    select p.id, p.annuncio_id, p.tipo, p.tentativi, p.creato_il, p.urgente, p.volta, p.volte, p.ogni_min, p.fissato, a.fonte, a.titolo, a.url, a.prezzo, a.prezzo_totale, a.prezzo_prima, a.valuta, a.marca, a.taglia, a.condizione, a.foto, a.svuotato, a.disponibilita, a.disponibilita_il,
      r.id as riscontro, r.motivi, r.etichette, r.punti, r.esito, (select array_agg(s.titolo order by s.titolo) from ricerche s where s.id = any(p.ricerche) and s.cestinata_il is null) as titoli
    from presi p join annunci a on a.id = p.annuncio_id
    left join lateral (select x.id, x.motivi, x.etichette, x.punti, x.esito from riscontri x where x.annuncio_id = p.annuncio_id and x.ricerca_id = any(p.ricerche) order by x.punti desc limit 1) r on true
    order by p.urgente desc, p.creato_il, p.ordine`, [c.id, ora, soloUrgenti, verifiche]);
  // Venduto o tolto mentre l'avviso aspettava: non si manda. L'annuncio resta in Alert, con il suo stato.
  const finite = righe.filter((r) => r.disponibilita === 'chiuso' || r.disponibilita === 'rimosso');
  if (finite.length) await ctx.db.q(`update avvisi set stato = 'annullato', errore = 'Non più disponibile quando è arrivato il suo turno' where id = any($1::uuid[])`, [finite.map((r) => r.id)]);
  const vive = righe.filter((r) => !finite.includes(r) && !r.svuotato && r.titoli?.length);
  const morte = righe.filter((r) => !vive.includes(r) && !finite.includes(r));
  if (morte.length) await ctx.db.q(`update avvisi set stato = 'annullato' where id = any($1::uuid[])`, [morte.map((r) => r.id)]);
  if (!vive.length) return 0;

  let partiti = 0;
  const segnaInviati = async (righe: RigaAvviso[], riferimento: string | null, forma: Forma): Promise<void> => {
    const quando = ctx.ora();
    const ancora = righe.filter((r) => r.urgente && r.volta < r.volte && c.tipo !== 'email' && forma === 'urgente');
    const finiti = righe.filter((r) => !ancora.includes(r));
    if (finiti.length) await ctx.db.q(`update avvisi set stato = 'inviato', inviato_il = $2, riferimento = $3, errore = null where id = any($1::uuid[])`, [finiti.map((r) => r.id), quando, riferimento]);
    // Un urgente torna in fila per la volta dopo; il primo invio su Telegram resta fissato in cima alla chat.
    for (const r of ancora) await ctx.db.q(`update avvisi set stato = 'in_attesa', inviato_il = $2, riferimento = coalesce(riferimento, $3), errore = null, tentativi = 0, volta = volta + 1, prossimo_il = $4 where id = $1`, [r.id, quando, riferimento, new Date(quando.getTime() + r.ogni_min * 60_000)]);
    if (forma === 'urgente') for (const r of righe.filter((x) => x.urgente && x.volta === 1 && !x.fissato && riferimento && (c.tipo === 'telegram' || c.tipo === 'gruppo'))) {
      // Fissare può non essere permesso (in un gruppo serve essere amministratori): l'avviso è partito lo stesso.
      const ok = await telegram(ctx, 'pinChatMessage', { chat_id: c.indirizzo, message_id: Number(riferimento), disable_notification: true }).then(() => true, () => false);
      if (ok) await ctx.db.q('update avvisi set fissato = $2 where id = $1', [r.id, riferimento]);
    }
    await segnaInvio(ctx, c, forma, righe.length);
    partiti += righe.length;
  };
  // Gli urgenti partono uno per uno (via email insieme, in un messaggio loro). Gli altri uno per uno se sono pochi, altrimenti in un riepilogo solo.
  const urgenti = vive.filter((r) => r.urgente);
  const normali = vive.filter((r) => !r.urgente);
  const soglia = Math.max(1, Math.min(c.tipo === 'telegram' || c.tipo === 'gruppo' ? c.avvisi_giro : Math.min(3, c.avvisi_giro), posti - urgenti.length));
  const insieme = normali.length > 1 && (c.cadenza !== 'subito' || normali.length > soglia);
  const gruppi: { righe: RigaAvviso[]; forma: Forma }[] = c.tipo === 'email'
    ? [...(urgenti.length ? [{ righe: urgenti, forma: 'urgente' as const }] : []), ...(normali.length ? [{ righe: normali, forma: normali.length > 1 ? 'riepilogo' as const : 'singolo' as const }] : [])]
    : [...(urgenti.length > URGENTI_SINGOLI ? [{ righe: urgenti, forma: 'riepilogo' as const }] : urgenti.map((r) => ({ righe: [r], forma: 'urgente' as const }))),
      ...(insieme ? [{ righe: normali, forma: 'riepilogo' as const }] : normali.map((r) => ({ righe: [r], forma: 'singolo' as const })))];
  for (const [n, g] of gruppi.entries()) {
    if (stop?.aborted) {
      await ctx.db.q(`update avvisi set stato = 'in_attesa' where id = any($1::uuid[])`, [gruppi.slice(n).flatMap((x) => x.righe).map((r) => r.id)]);
      break;
    }
    try {
      await segnaInviati(g.righe, await inviaGruppo(ctx, c, g.righe, g.forma), g.forma);
    } catch (e) {
      // Il resto della fila aspetta insieme a questo: se il canale è giù, insistere non serve.
      await fallito(ctx, c, gruppi.slice(n).flatMap((x) => x.righe), e);
      break;
    }
  }
  return partiti;
}

/**
 * Stacca da Telegram i messaggi urgenti fissati quando l'annuncio è stato visto (o chiuso in altro modo),
 * oppure dopo tre giorni: in cima alla chat deve restare solo quello che aspetta davvero.
 */
export async function staccaFissati(ctx: Contesto): Promise<number> {
  const ora = ctx.ora();
  const righe = await ctx.db.q<{ id: string; fissato: string; indirizzo: string }>(`select a.id, a.fissato, c.indirizzo from avvisi a join canali c on c.id = a.canale_id
    where a.fissato is not null and c.tipo in ('telegram', 'gruppo') and (${CHIUSO} or a.creato_il < $1) limit 20`, [new Date(ora.getTime() - 3 * 86_400_000)]);
  for (const r of righe) {
    await telegram(ctx, 'unpinChatMessage', { chat_id: r.indirizzo, message_id: Number(r.fissato) }).catch(() => {});
    await ctx.db.q('update avvisi set fissato = null where id = $1', [r.id]);
  }
  return righe.length;
}

async function giroInCorso(ctx: Contesto, c: Canale): Promise<boolean> {
  const ora = ctx.ora();
  const r = await ctx.db.uno<{ letture: number; vecchio: Date | null }>(`select
    (select count(*)::int from piani p join ricerche_piani rp on rp.piano_id = p.id join ricerche s on s.id = rp.ricerca_id join fonti f on f.id = p.fonte
      where s.utente_id = $1 and s.stato = 'attiva' and f.stato = 'attiva' and (p.in_corso_da is not null or p.prossimo_il <= $2)) as letture,
    (select min(creato_il) from avvisi where canale_id = $3 and stato = 'in_attesa') as vecchio`, [c.utente_id, ora, c.id]);
  return r!.letture > 0 && r!.vecchio !== null && ora.getTime() - r!.vecchio.getTime() < ATTESA_EMAIL_MS;
}

async function inviaGruppo(ctx: Contesto, c: Canale, righe: RigaAvviso[], forma: Forma): Promise<string | null> {
  const T = parla(c.lingua);
  const punti = new Map(righe.map((r) => [r.id, r.punti ?? 0]));
  const coppie = righe.map((r) => ({ v: aVoce(r, c), id: r.id }));
  const voci = forma === 'riepilogo' ? perRilevanza(coppie.map((x) => x.v), (v) => punti.get(coppie.find((x) => x.v === v)!.id)!) : coppie.map((x) => x.v);
  const v = voci[0]!;
  if (c.tipo === 'email') {
    const m = emailAvvisi(voci, { nonCentra: (r) => linkNonCentra(ctx, r), disiscrivi: linkDisiscrivi(ctx, c.id), app: ctx.cfg.url }, T);
    return spedisci(ctx, { a: c.indirizzo, ...m, disiscrivi: linkDisiscrivi(ctx, c.id) });
  }
  if (c.tipo === 'browser') {
    const i: Iscrizione = { endpoint: c.indirizzo, keys: JSON.parse(ctx.cassaforte.apri(c.segreti!)) as Iscrizione['keys'] };
    await notifica(ctx, i, forma !== 'riepilogo'
      ? { titolo: `${v.urgente ? `${testaUrgente(v, T)}: ` : ''}${v.titolo}`.slice(0, 120), testo: `${prezzoDi(v, T)}. ${v.ricerche.join(', ')}`, immagine: v.foto, url: v.riscontro ? `/alert/${v.riscontro}` : '/alert', etichetta: v.riscontro ?? 'scoutly', ...(v.riscontro ? { riscontro: v.riscontro } : {}), ...(v.urgente ? { urgente: true } : {}), pulsanti: { apri: T.t('Guarda'), no: T.t('Non c\'entra') } }
      : { titolo: T.n(voci.length, 'annuncio nuovo', 'annunci nuovi'), testo: voci.slice(0, 3).map((x) => x.titolo).join(', ').slice(0, 180), url: '/alert?vista=nuovi', etichetta: 'riepilogo' });
    return null;
  }
  if (c.tipo === 'whatsapp') return whatsappDi(ctx, c, voci, forma, T);
  if (forma === 'riepilogo') {
    const r = telegramRiepilogo(voci, ctx.cfg.url, T, c.cadenza === 'subito' ? 5 : 10);
    return String((await manda(ctx, c.indirizzo, r.html, r.pulsanti)).message_id);
  }
  const { html, pulsanti } = telegramSingolo(v, T);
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

const whatsappDi = (ctx: Contesto, c: Canale, voci: Voce[], forma: Forma, T: Traduttore): Promise<string> => (forma === 'riepilogo'
  ? mandaModello(ctx, c.indirizzo, MODELLI.riepilogo, [String(voci.length), taglia([...new Set(voci.flatMap((v) => v.ricerche))].join(', '), 200), `${ctx.cfg.url}/alert?vista=nuovi`], T.lingua)
  : mandaModello(ctx, c.indirizzo, MODELLI.annuncio, [`${voci[0]!.urgente ? `${testaUrgente(voci[0]!, T)} ` : ''}${taglia(voci[0]!.titolo, 200)}`, prezzoDi(voci[0]!, T), voci[0]!.ricerche.join(', '), voci[0]!.url], T.lingua));

/** Il motivo per cui un canale non riceverà più niente, detto alla persona. `null`: vale la pena riprovare. */
function guastoDi(c: Canale, e: unknown): string | null {
  if (e instanceof ErroreTelegram && e.definitivo) return 'Telegram non permette più di scriverti: ricollegalo.';
  if (e instanceof ErroreWhatsApp && e.definitivo) return 'WhatsApp non consegna a questo numero: controllalo o ricollegalo.';
  if (iscrizioneFinita(e)) return 'Il browser ha tolto il permesso: riattiva le notifiche.';
  return c.tipo === 'email' && rifiutoDefinitivo(e) ? 'La casella rifiuta i messaggi: controlla l\'indirizzo.' : null;
}
/** Il nome di un canale come lo riconosce la persona. */
export const nomeCanale = (c: { tipo: string; etichetta: string; indirizzo: string }): string => (c.tipo === 'email' ? c.indirizzo : c.tipo === 'telegram' ? 'Telegram' : c.tipo === 'whatsapp' ? 'WhatsApp' : c.etichetta);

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
    // Non è la casella di chi riceve: è il server che non spedisce. Non sono avvisi persi, e la pagina dei canali lo dice già.
    await ctx.db.q(`update avvisi set stato = 'annullato', errore = $2 where id = any($1::uuid[])`, [ids, messaggio]);
    return;
  }
  await segnaInvio(ctx, c, righe.length > 1 ? 'riepilogo' : 'singolo', righe.length, messaggio);
  const guasto = guastoDi(c, e);
  if (guasto) {
    await ctx.db.q(`update canali set stato = 'guasto', motivo = $2 where id = $1`, [c.id, guasto]);
    await ctx.db.q(`update avvisi set stato = 'fallito', fallito_il = $3, errore = $2 where canale_id = $1 and stato in ('in_attesa', 'in_invio')`, [c.id, guasto, ora]);
    await notificaPersona(ctx, ctx.db, c.utente_id, { tipo: 'collegamento', chiave: `canale:${c.id}:${ora.toISOString().slice(0, 10)}`, testo: 'Gli avvisi su {0} non arrivano più. {1}', valori: [nomeCanale(c), guasto], url: '/impostazioni#avvisi' });
    scrivi('avviso', 'consegna', `Canale ${c.tipo} guasto: ${messaggio}`);
    return;
  }
  await annota(ctx, `consegna/${c.tipo}`, e);
  // Chiavi scadute, modelli non approvati, pagamento: la persona non può farci niente, chi gestisce sì.
  if ((e instanceof ErroreEmailWeb && e.chiaveNo) || (e instanceof ErroreWhatsApp && e.diChiGestisce)) await avvisaGestori(ctx, `Gli avvisi ${c.tipo === 'email' ? 'via email' : 'su WhatsApp'} non partono: ${messaggio}`, c.tipo);
  let persi = 0;
  for (const r of righe) {
    if (e instanceof ErroreTelegram && e.codice === 429 && ora.getTime() - r.creato_il.getTime() < PAZIENZA_MS) {
      await ctx.db.q(`update avvisi set stato = 'in_attesa', errore = $2, prossimo_il = $3 where id = $1`, [r.id, messaggio, new Date(ora.getTime() + (e.attesaSec ?? 30) * 1000 + 1000)]);
      continue;
    }
    const n = r.tentativi + 1;
    if (n > TENTATIVI_MIN.length) { persi++; await ctx.db.q(`update avvisi set stato = 'fallito', fallito_il = $4, tentativi = $2, errore = $3 where id = $1`, [r.id, n, messaggio, ora]); }
    else {
      const attesa = e instanceof ErroreTelegram && e.attesaSec ? e.attesaSec * 1000 + 1000 : TENTATIVI_MIN[n - 1]! * 60_000 * (1 + Math.random() * 0.1);
      await ctx.db.q(`update avvisi set stato = 'in_attesa', tentativi = $2, errore = $3, prossimo_il = $4 where id = $1`, [r.id, n, messaggio, new Date(ora.getTime() + attesa)]);
    }
  }
  if (persi) await notificaPersona(ctx, ctx.db, c.utente_id, { tipo: 'errore', chiave: `falliti:${c.id}:${ora.toISOString().slice(0, 13)}`, testo: 'Avvisi non partiti su {0}: {1}. Gli annunci li trovi in Alert.', valori: [nomeCanale(c), persi], url: '/alert?vista=nuovi' });
}
