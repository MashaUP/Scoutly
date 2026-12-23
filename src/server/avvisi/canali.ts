// Dove arrivano gli avvisi: indirizzi email (quanti se ne vuole, ognuno confermato), Telegram, gruppi, browser, WhatsApp.

import { randomInt } from 'node:crypto';
import type { TipoCanale } from '../../condiviso/tipi.ts';
import { casuale, impronta } from '../cifra.ts';
import type { Contesto } from '../contesto.ts';
import { limitiDi } from '../../condiviso/piani.ts';
import { parla } from '../lingua.ts';
import { ErroreRichiesta } from '../motore/errori.ts';
import { scrivi, testoErrore } from '../registro.ts';
import { segnaInvio } from './coda.ts';
import { InvioChiuso, postaPronta, spedisci } from './email.ts';
import { emailAvvisi, emailConferma, telegramSingolo, type Voce } from './modelli.ts';
import { iscrizioneValida, notifica, type Iscrizione } from './push.ts';
import { manda, nomeDelBot } from './telegram.ts';
import { mandaModello, MODELLI, numeroValido, whatsappPronto } from './whatsapp.ts';

const CODICE_VALE_MS = 48 * 3600_000;
const CONFERME_ORA = 6;
const TENTATIVI_CODICE = 8;

export type Canale = { id: string; utente_id: string; tipo: TipoCanale; etichetta: string; indirizzo: string; segreti: string | null; stato: string; motivo: string | null; di_serie: boolean };

const mio = async (ctx: Contesto, utenteId: string, id: string): Promise<Canale> => {
  const c = await ctx.db.uno<Canale>('select * from canali where id = $1 and utente_id = $2', [id, utenteId]);
  if (!c) throw new ErroreRichiesta('Questo canale non esiste più.', 404);
  return c;
};
type Chi = { nome: string; email: string; lingua: string | null; piano: string; piano_fino: Date | null };
const chiE = async (ctx: Contesto, id: string): Promise<Chi> => (await ctx.db.uno<Chi>('select nome, email, lingua, piano, piano_fino from utenti where id = $1', [id]))!;

/** Un tetto largo: serve a fermare chi usa Scoutly per scrivere a mezzo mondo, non chi lo usa davvero. */
async function postoPerUnCanale(ctx: Contesto, utenteId: string): Promise<Chi> {
  const io = await chiE(ctx, utenteId);
  const n = (await ctx.db.uno<{ n: number }>('select count(*)::int as n from canali where utente_id = $1', [utenteId]))!.n;
  const massimo = limitiDi(io, ctx.ora()).canali;
  if (n >= massimo) throw new ErroreRichiesta(`Puoi avere al massimo ${massimo} canali: togline uno.`, 409);
  return io;
}

// ── Email ────────────────────────────────────────────────────────────────────────────────────────────────────

export async function aggiungiEmail(ctx: Contesto, utenteId: string, grezzo: string): Promise<string> {
  const indirizzo = grezzo.trim().toLowerCase();
  if (indirizzo.length > 254 || !/^[^\s@"<>(),;:\\]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(indirizzo)) throw new ErroreRichiesta('Questo indirizzo non sembra giusto: controllalo.');
  const s = await ctx.servizi();
  if (!s.gmail && !s.emailWeb) throw new ErroreRichiesta('La posta di Scoutly non è ancora configurata.', 409);
  if (!(await postaPronta(ctx))) throw new ErroreRichiesta('Su questo Scoutly le email non partono ancora: usa Telegram o le notifiche del browser.', 409);
  if (await ctx.db.uno('select 1 as c from rifiuti where impronta = $1', [impronta(indirizzo)])) throw new ErroreRichiesta('Chi usa questo indirizzo ha chiesto di non ricevere email da Scoutly.', 409);
  const gia = await ctx.db.uno<{ id: string; stato: string }>(`select id, stato from canali where utente_id = $1 and tipo = 'email' and indirizzo = $2`, [utenteId, indirizzo]);
  if (gia?.stato === 'attivo') throw new ErroreRichiesta('Questo indirizzo c\'è già.', 409);
  const io = gia ? await chiE(ctx, utenteId) : await postoPerUnCanale(ctx, utenteId);
  // L'indirizzo con cui si entra è già stato verificato da Google.
  const verificato = ctx.cfg.modo === 'server' && io.email.toLowerCase() === indirizzo;
  const id = gia?.id ?? (await ctx.db.uno<{ id: string }>(`insert into canali (utente_id, tipo, indirizzo, etichetta, stato, confermato_il) values ($1, 'email', $2, $2, $3, $4) returning id`,
    [utenteId, indirizzo, verificato ? 'attivo' : 'da_confermare', verificato ? ctx.ora() : null]))!.id;
  if (!verificato) await mandaConferma(ctx, utenteId, id);
  return id;
}

export async function mandaConferma(ctx: Contesto, utenteId: string, id: string): Promise<void> {
  const c = await mio(ctx, utenteId, id);
  if ((c.tipo !== 'email' && c.tipo !== 'whatsapp') || c.stato === 'attivo') throw new ErroreRichiesta('Questo indirizzo è già confermato.', 409);
  // Poche alla volta: nessuno deve poter usare Scoutly per riempire la posta degli altri.
  const r = await ctx.db.uno<{ n: number; ultima: Date | null }>(`select count(*)::int as n, max(conferma_inviata_il) filter (where id = $3) as ultima from canali where utente_id = $1 and conferma_inviata_il > $2`,
    [utenteId, new Date(ctx.ora().getTime() - 3600_000), id]);
  if (r!.n >= CONFERME_ORA) throw new ErroreRichiesta('Hai chiesto molte conferme: riprova tra un\'ora.', 429);
  if (r!.ultima && ctx.ora().getTime() - r!.ultima.getTime() < 60_000) throw new ErroreRichiesta('Il codice è appena partito: aspetta un minuto prima di chiederne un altro.', 429);
  const codice = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const io = await chiE(ctx, utenteId);
  await ctx.db.q('update canali set conferma_impronta = $2, conferma_inviata_il = $3, motivo = null where id = $1', [id, impronta(`${id}:${codice}`), ctx.ora()]);
  const link = ctx.cfg.modo === 'server' ? `${ctx.cfg.url}/conferma/${ctx.cassaforte.firma({ t: 'c', c: id, k: impronta(`${id}:${codice}`).slice(0, 16) }, 2)}` : null;
  try {
    if (c.tipo === 'whatsapp') await mandaModello(ctx, c.indirizzo, MODELLI.conferma, [codice], parla(io.lingua).lingua);
    else await spedisci(ctx, { a: c.indirizzo, ...emailConferma(io.nome, codice, link, parla(io.lingua)) });
  } catch (e) {
    await ctx.db.q('update canali set conferma_inviata_il = null, motivo = $2 where id = $1', [id, c.tipo === 'whatsapp' ? 'Il codice su WhatsApp non è partito.' : 'L\'email di conferma non è partita.']);
    if (e instanceof InvioChiuso) throw new ErroreRichiesta('Su questo Scoutly le email non partono ancora: usa Telegram o le notifiche del browser.', 409);
    throw e;
  }
}

const prove = new Map<string, { n: number; da: number }>();

export async function confermaCodice(ctx: Contesto, utenteId: string, id: string, codice: string): Promise<void> {
  const c = await ctx.db.uno<{ conferma_impronta: string | null; conferma_inviata_il: Date | null; stato: string }>('select * from canali where id = $1 and utente_id = $2', [id, utenteId]);
  if (!c) throw new ErroreRichiesta('Questo indirizzo non c\'è più.', 404);
  if (c.stato === 'attivo') return;
  const p = prove.get(id);
  if (p && Date.now() - p.da < 3600_000 && p.n >= TENTATIVI_CODICE) throw new ErroreRichiesta('Troppi tentativi: chiedi un codice nuovo tra un\'ora.', 429);
  prove.set(id, p && Date.now() - p.da < 3600_000 ? { n: p.n + 1, da: p.da } : { n: 1, da: Date.now() });
  if (!c.conferma_inviata_il || ctx.ora().getTime() - c.conferma_inviata_il.getTime() > CODICE_VALE_MS) throw new ErroreRichiesta('Il codice è scaduto: chiedine uno nuovo.', 410);
  if (c.conferma_impronta !== impronta(`${id}:${codice.replace(/\D/g, '')}`)) throw new ErroreRichiesta('Il codice non è giusto.');
  prove.delete(id);
  await ctx.db.q(`update canali set stato = 'attivo', confermato_il = $2, conferma_impronta = null where id = $1`, [id, ctx.ora()]);
}

/** Dal link nell'email, senza accesso. */
export async function confermaLink(ctx: Contesto, biglietto: string): Promise<string> {
  const b = ctx.cassaforte.verifica(biglietto);
  if (b?.t !== 'c' || !b.c) throw new ErroreRichiesta('Questo link non è più valido. Chiedi una nuova conferma.', 410);
  const c = await ctx.db.uno<{ indirizzo: string; stato: string; conferma_impronta: string | null }>('select indirizzo, stato, conferma_impronta from canali where id = $1', [b.c]);
  if (!c) throw new ErroreRichiesta('Questo indirizzo non è più in Scoutly.', 410);
  if (c.stato === 'attivo') return c.indirizzo;
  if (!c.conferma_impronta?.startsWith(b.k ?? '-')) throw new ErroreRichiesta('È partita una conferma più recente: usa quella.', 410);
  await ctx.db.q(`update canali set stato = 'attivo', confermato_il = $2, conferma_impronta = null where id = $1`, [b.c, ctx.ora()]);
  return c.indirizzo;
}

/** «Non mandarmi più email»: vale per tutte le persone che avevano aggiunto l'indirizzo, e per il futuro. */
export async function disiscrivi(ctx: Contesto, biglietto: string): Promise<string> {
  const b = ctx.cassaforte.verifica(biglietto);
  if (b?.t !== 'd' || !b.c) throw new ErroreRichiesta('Questo link non è valido.', 410);
  const c = await ctx.db.uno<{ indirizzo: string }>('select indirizzo from canali where id = $1', [b.c]);
  if (!c) return '';
  await ctx.db.tx(async (t) => {
    await t.q('insert into rifiuti (impronta) values ($1) on conflict do nothing', [impronta(c.indirizzo)]);
    await t.q(`update canali set stato = 'rifiutato', motivo = 'Chi usa questo indirizzo ha chiesto di non ricevere più email.', di_serie = false where tipo = 'email' and indirizzo = $1`, [c.indirizzo]);
  });
  return c.indirizzo;
}

// ── WhatsApp ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Il numero si verifica con un codice, come le email: nessuno riceve messaggi che non ha chiesto. */
export async function aggiungiWhatsApp(ctx: Contesto, utenteId: string, grezzo: string): Promise<string> {
  if (!(await whatsappPronto(ctx))) throw new ErroreRichiesta('WhatsApp non è attivo su questo Scoutly.', 409);
  const numero = numeroValido(grezzo);
  if (!numero) throw new ErroreRichiesta('Scrivi il numero con il prefisso internazionale, per esempio +39 333 1234567.');
  const gia = await ctx.db.uno<{ id: string; stato: string }>(`select id, stato from canali where utente_id = $1 and tipo = 'whatsapp' and indirizzo = $2`, [utenteId, numero]);
  if (gia?.stato === 'attivo') throw new ErroreRichiesta('Questo numero c\'è già.', 409);
  if (!gia) await postoPerUnCanale(ctx, utenteId);
  // Chi ha scritto STOP e rimette lo stesso numero lo sta chiedendo di nuovo: il codice dimostra che è lui.
  const id = gia?.id ?? (await ctx.db.uno<{ id: string }>(`insert into canali (utente_id, tipo, indirizzo, etichetta, stato) values ($1, 'whatsapp', $2, $3, 'da_confermare') returning id`, [utenteId, numero, `+${numero.slice(0, 2)} … ${numero.slice(-4)}`]))!.id;
  if (gia) await ctx.db.q(`update canali set stato = 'da_confermare' where id = $1`, [id]);
  await mandaConferma(ctx, utenteId, id);
  return id;
}

// ── Telegram ─────────────────────────────────────────────────────────────────────────────────────────────────

export async function codiceTelegram(ctx: Contesto, utenteId: string, gruppo: boolean): Promise<{ link: string; codice: string; bot: string }> {
  const bot = await nomeDelBot(ctx).catch(() => null);
  if (!bot) throw new ErroreRichiesta('Telegram non è ancora configurato, o il bot non risponde.', 409);
  await postoPerUnCanale(ctx, utenteId);
  const codice = casuale(18);
  await ctx.db.q('insert into codici (impronta, tipo, utente_id, scade_il) values ($1, $2, $3, $4)', [impronta(codice), gruppo ? 'gruppo' : 'telegram', utenteId, new Date(ctx.ora().getTime() + 10 * 60_000)]);
  return { codice, bot, link: gruppo ? `https://t.me/${bot}?startgroup=${codice}` : `https://t.me/${bot}?start=${codice}` };
}

export async function usaCodice(ctx: Contesto, codice: string, chat: { id: string; nome: string; gruppo: boolean; persona: string }): Promise<{ utenteId: string; canaleId: string } | null> {
  const c = await ctx.db.uno<{ utente_id: string; tipo: string }>('delete from codici where impronta = $1 and scade_il > $2 returning utente_id, tipo', [impronta(codice), ctx.ora()]);
  if (!c || (c.tipo === 'gruppo') !== chat.gruppo) return null;
  // `segreti` conserva, cifrato, chi può premere i pulsanti: nei gruppi solo chi ha collegato Scoutly.
  const r = await ctx.db.uno<{ id: string }>(`insert into canali (utente_id, tipo, indirizzo, etichetta, segreti, stato, confermato_il, di_serie) values ($1, $2, $3, $4, $5, 'attivo', $6, $7)
    on conflict (utente_id, tipo, indirizzo) do update set stato = 'attivo', motivo = null, etichetta = excluded.etichetta, segreti = excluded.segreti returning id`,
  [c.utente_id, chat.gruppo ? 'gruppo' : 'telegram', chat.id, chat.nome.slice(0, 80), ctx.cassaforte.chiudi(chat.persona), ctx.ora(), !chat.gruppo]);
  return { utenteId: c.utente_id, canaleId: r!.id };
}

// ── Browser ──────────────────────────────────────────────────────────────────────────────────────────────────

export async function aggiungiBrowser(ctx: Contesto, utenteId: string, dati: unknown, etichetta: string): Promise<string> {
  const i = iscrizioneValida(dati, process.env.NODE_ENV === 'test');
  if (!i) throw new ErroreRichiesta('Il browser ha mandato un\'iscrizione che non riconosco.');
  if (!(await ctx.db.uno(`select 1 as c from canali where utente_id = $1 and tipo = 'browser' and indirizzo = $2`, [utenteId, i.endpoint]))) await postoPerUnCanale(ctx, utenteId);
  const r = await ctx.db.uno<{ id: string }>(`insert into canali (utente_id, tipo, indirizzo, etichetta, segreti, stato, confermato_il) values ($1, 'browser', $2, $3, $4, 'attivo', $5)
    on conflict (utente_id, tipo, indirizzo) do update set stato = 'attivo', motivo = null, segreti = excluded.segreti, etichetta = excluded.etichetta returning id`,
  [utenteId, i.endpoint, etichetta.slice(0, 80) || 'Questo browser', ctx.cassaforte.chiudi(JSON.stringify(i.keys)), ctx.ora()]);
  return r!.id;
}

// ── Comuni ───────────────────────────────────────────────────────────────────────────────────────────────────

const ESEMPIO: Voce = {
  riscontro: null, fonte: 'vinted', titolo: 'Annuncio di prova: se lo leggi, gli avvisi funzionano', url: 'https://www.vinted.it', prezzo: 1200, prezzoTotale: null, prezzoPrima: null, valuta: 'EUR',
  marca: null, taglia: null, condizione: null, foto: null, tipo: 'nuovo', ricerche: ['Prova'], motivi: [{ tipo: 'ok', testo: 'L\'hai chiesto tu da Scoutly' }], etichette: [],
};

/** Un messaggio di prova vero, sul canale vero. L'esito resta negli invii: il pannello e la diagnostica lo mostrano. */
export async function provaCanale(ctx: Contesto, utenteId: string, id: string): Promise<void> {
  const c = await mio(ctx, utenteId, id);
  if (c.stato === 'da_confermare') throw new ErroreRichiesta('Prima conferma questo indirizzo.', 409);
  if (c.stato === 'rifiutato') throw new ErroreRichiesta('Chi usa questo indirizzo ha chiesto di non ricevere più avvisi.', 409);
  const T = parla((await chiE(ctx, utenteId)).lingua);
  const v: Voce = { ...ESEMPIO, titolo: T.t('Annuncio di prova: se lo leggi, gli avvisi funzionano'), ricerche: [T.t('Prova')] };
  try {
    if (c.tipo === 'email') await spedisci(ctx, { a: c.indirizzo, ...emailAvvisi([v], { nonCentra: () => ctx.cfg.url, disiscrivi: null, app: ctx.cfg.url }, T), oggetto: T.t('Prova di Scoutly: gli avvisi funzionano') });
    else if (c.tipo === 'browser') await notifica(ctx, { endpoint: c.indirizzo, keys: JSON.parse(ctx.cassaforte.apri(c.segreti!)) as Iscrizione['keys'] }, { titolo: T.t('Gli avvisi funzionano'), testo: T.t('Ti scrivo qui quando esce quello che cerchi.'), url: '/alert', etichetta: 'prova' });
    else if (c.tipo === 'whatsapp') {
      if (!(await whatsappPronto(ctx))) throw new ErroreRichiesta('WhatsApp non è attivo su questo Scoutly.', 409);
      await mandaModello(ctx, c.indirizzo, MODELLI.annuncio, [v.titolo, T.euro(1200), T.t('Prova'), ctx.cfg.url], T.lingua);
    } else {
      const m = telegramSingolo(v, T);
      await manda(ctx, c.indirizzo, m.html, m.pulsanti);
    }
  } catch (e) {
    if (e instanceof ErroreRichiesta) throw e;
    if (e instanceof InvioChiuso) throw new ErroreRichiesta('Su questo Scoutly le email non partono ancora: usa Telegram o le notifiche del browser.', 409);
    await segnaInvio(ctx, c, 'prova', 1, testoErrore(e));
    scrivi('avviso', 'canali', `Prova di un canale ${c.tipo} non riuscita: ${testoErrore(e)}`);
    throw new ErroreRichiesta(`La prova non è partita: ${testoErrore(e)}`, 502);
  }
  await segnaInvio(ctx, c, 'prova', 1);
  if (c.stato === 'guasto') await ctx.db.q(`update canali set stato = 'attivo', motivo = null where id = $1`, [id]);
}

export async function togliCanale(ctx: Contesto, utenteId: string, id: string): Promise<void> {
  await mio(ctx, utenteId, id);
  await ctx.db.q('delete from canali where id = $1', [id]);
}

export async function canaleDiSerie(ctx: Contesto, utenteId: string, id: string, si: boolean): Promise<void> {
  await mio(ctx, utenteId, id);
  await ctx.db.q('update canali set di_serie = $2 where id = $1', [id, si]);
}
