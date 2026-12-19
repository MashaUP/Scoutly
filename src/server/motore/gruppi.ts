// I gruppi Telegram di ogni persona (0.6.0): accesso con il suo account, scelta dei gruppi, lettura a intervalli.
// Si legge e basta: Scoutly non scrive nei gruppi e non apre le chat private. Dei messaggi resta solo quello che
// corrisponde a una ricerca (titolo, testo, link); gli altri si guardano e si dimenticano.

import { giudicaPer } from '../../condiviso/confronto.ts';
import { aggiornaSpec, notificaPer } from '../../condiviso/spec.ts';
import type { AnnuncioLetto, Spec } from '../../condiviso/tipi.ts';
import { annota, type Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import { ErroreTelegramGruppi, type ChatTelegram, type ClientTelegram } from '../fonti/telegram-client.ts';
import { annunciDaMessaggio, type TipoChat } from '../fonti/telegram-messaggi.ts';
import { annotaModifica, ErroreRichiesta } from './ricerche.ts';
import { registraGiudizi, salvaAnnunci } from './valuta.ts';

const ATTESA_MS = 10 * 60_000;
const CODICI_ORA = 5;
const TENTATIVI = 5;
const MASSIMO_CHAT = 50;
const MESSAGGI_GIRO = 100;

type Attesa = { telefono: string; sessione: string; hash: string; fase: 'codice' | 'password'; scade: number; suggerimento: string | null; tentativi: number };
/** Gli accessi a metà: solo in memoria, per dieci minuti. Un server che riparte li dimentica e si chiede un codice nuovo. */
const attese = new WeakMap<Contesto, Map<string, Attesa>>();
const codiciChiesti = new WeakMap<Contesto, Map<string, number[]>>();
const di = <T>(m: WeakMap<Contesto, Map<string, T>>, ctx: Contesto): Map<string, T> => {
  let x = m.get(ctx);
  if (!x) m.set(ctx, (x = new Map()));
  return x;
};

export type StatoGruppi = {
  app: boolean;
  account: { nome: string | null; stato: 'attivo' | 'da_rifare'; motivo: string | null; lettoIl: string | null; collegatoIl: string } | null;
  attesa: { fase: 'codice' | 'password'; telefono: string; suggerimento: string | null } | null;
  chat: { id: string; titolo: string; tipo: TipoChat; errore: string | null }[];
  ricerche: { con: number; senza: number };
  ogniSec: number;
};

/** Un errore di Telegram detto alla persona: con il suo testo, e 429 quando bisogna aspettare. */
function perLaPersona(e: unknown): never {
  if (e instanceof ErroreRichiesta) throw e;
  if (e instanceof ErroreTelegramGruppi) throw new ErroreRichiesta(e.message, e.tipo === 'attesa' ? 429 : e.tipo === 'app' ? 409 : 400);
  throw e;
}

async function client(ctx: Contesto): Promise<ClientTelegram> {
  const c = await ctx.gruppiTelegram();
  if (!c) throw new ErroreRichiesta('Chi gestisce Scoutly non ha ancora registrato l\'app Telegram (Impostazioni › Gestione).', 409);
  return c;
}

/** Il numero con il prefisso internazionale. Un cellulare italiano scritto senza prefisso diventa +39. */
export function numeroTelefono(grezzo: string): string {
  let n = grezzo.replace(/[\s\-./()]/g, '');
  if (n.startsWith('00')) n = `+${n.slice(2)}`;
  if (/^3\d{8,9}$/.test(n)) n = `+39${n}`;
  if (!/^\+\d{8,15}$/.test(n)) throw new ErroreRichiesta('Scrivi il numero con il prefisso, per esempio +39 333 1234567.');
  return n;
}

const nascosto = (telefono: string): string => `${telefono.slice(0, 3)} ••• ${telefono.slice(-3)}`;

export async function statoGruppi(ctx: Contesto, utenteId: string): Promise<StatoGruppi> {
  const a = await ctx.db.uno<{ nome: string | null; stato: 'attivo' | 'da_rifare'; motivo: string | null; letto_il: Date | null; collegato_il: Date }>('select nome, stato, motivo, letto_il, collegato_il from telegram_account where utente_id = $1', [utenteId]);
  const chat = a ? await ctx.db.q<{ id: string; titolo: string; tipo: TipoChat; errore: string | null }>('select chat_id as id, titolo, tipo, errore from telegram_chat where utente_id = $1 order by lower(titolo)', [utenteId]) : [];
  const r = await ctx.db.q<{ spec: unknown }>(`select spec from ricerche where utente_id = $1 and stato = 'attiva'`, [utenteId]);
  const con = r.filter((x) => aggiornaSpec(x.spec).fonti.includes('telegram')).length;
  const w = di(attese, ctx).get(utenteId);
  const attesa = w && w.scade > ctx.ora().getTime() ? { fase: w.fase, telefono: nascosto(w.telefono), suggerimento: w.suggerimento } : null;
  return {
    app: (await ctx.servizi()).telegramApp !== null,
    account: a ? { nome: a.nome, stato: a.stato, motivo: a.motivo, lettoIl: a.letto_il?.toISOString() ?? null, collegatoIl: a.collegato_il.toISOString() } : null,
    attesa, chat, ricerche: { con, senza: r.length - con }, ogniSec: ctx.cfg.gruppiTelegram.ogniSec,
  };
}

/** Primo passo dell'accesso: Telegram manda il codice all'app della persona (non per SMS, di solito). */
export async function chiediCodice(ctx: Contesto, utenteId: string, grezzo: string): Promise<void> {
  const telefono = numeroTelefono(grezzo);
  const c = await client(ctx);
  const ora = ctx.ora().getTime();
  const chiesti = (di(codiciChiesti, ctx).get(utenteId) ?? []).filter((t) => ora - t < 3600_000);
  if (chiesti.length >= CODICI_ORA) throw new ErroreRichiesta('Hai chiesto troppi codici: riprova tra un\'ora.', 429);
  di(codiciChiesti, ctx).set(utenteId, [...chiesti, ora]);
  const r = await c.chiediCodice(telefono).catch(perLaPersona);
  di(attese, ctx).set(utenteId, { telefono, sessione: r.sessione, hash: r.hash, fase: 'codice', scade: ora + ATTESA_MS, suggerimento: null, tentativi: 0 });
}

function attesaDi(ctx: Contesto, utenteId: string, fase: Attesa['fase']): Attesa {
  const w = di(attese, ctx).get(utenteId);
  if (!w || w.scade <= ctx.ora().getTime()) {
    di(attese, ctx).delete(utenteId);
    throw new ErroreRichiesta('L\'accesso è scaduto: chiedi un codice nuovo.', 409);
  }
  if (w.fase !== fase) throw new ErroreRichiesta(fase === 'codice' ? 'Ora serve la password della verifica in due passaggi.' : 'Prima scrivi il codice.', 409);
  if (++w.tentativi > TENTATIVI) {
    di(attese, ctx).delete(utenteId);
    throw new ErroreRichiesta('Troppi tentativi: chiedi un codice nuovo.', 429);
  }
  return w;
}

export async function accedi(ctx: Contesto, utenteId: string, codiceGrezzo: string): Promise<{ serve: 'password'; suggerimento: string | null } | { nome: string }> {
  const codice = codiceGrezzo.replace(/\D/g, '');
  if (!/^\d{5,6}$/.test(codice)) throw new ErroreRichiesta('Il codice di Telegram è di 5 cifre.');
  const w = attesaDi(ctx, utenteId, 'codice');
  const c = await client(ctx);
  const r = await c.accedi(w.sessione, w.telefono, w.hash, codice).catch(perLaPersona);
  if ('serve' in r) {
    Object.assign(w, { fase: 'password', sessione: r.sessione, suggerimento: r.suggerimento, tentativi: 0 });
    return { serve: 'password', suggerimento: r.suggerimento };
  }
  await salvaAccount(ctx, utenteId, r.sessione, r.nome);
  return { nome: r.nome };
}

export async function password(ctx: Contesto, utenteId: string, pw: string): Promise<{ nome: string }> {
  if (!pw) throw new ErroreRichiesta('Scrivi la password della verifica in due passaggi di Telegram.');
  const w = attesaDi(ctx, utenteId, 'password');
  const c = await client(ctx);
  const r = await c.password(w.sessione, pw).catch(perLaPersona);
  await salvaAccount(ctx, utenteId, r.sessione, r.nome);
  return { nome: r.nome };
}

export function annullaAccesso(ctx: Contesto, utenteId: string): void {
  di(attese, ctx).delete(utenteId);
}

/** Dopo un nuovo accesso i gruppi scelti restano: si riparte dal messaggio dove ci si era fermati. */
async function salvaAccount(ctx: Contesto, utenteId: string, sessione: string, nome: string): Promise<void> {
  di(attese, ctx).delete(utenteId);
  await ctx.db.q(`insert into telegram_account (utente_id, sessione, nome, stato, motivo, prossimo_il, collegato_il) values ($1, $2, $3, 'attivo', null, $4, $4)
    on conflict (utente_id) do update set sessione = excluded.sessione, nome = excluded.nome, stato = 'attivo', motivo = null, prossimo_il = excluded.prossimo_il, collegato_il = excluded.collegato_il`,
  [utenteId, ctx.cassaforte.chiudi(sessione), nome.slice(0, 120), ctx.ora()]);
}

type RigaAccount = { sessione: string; stato: string };

async function sessioneDi(ctx: Contesto, utenteId: string): Promise<string> {
  const a = await ctx.db.uno<RigaAccount>('select sessione, stato from telegram_account where utente_id = $1', [utenteId]);
  if (!a) throw new ErroreRichiesta('Prima collega il tuo account Telegram.', 409);
  if (a.stato !== 'attivo') throw new ErroreRichiesta('Telegram ha chiuso l\'accesso di Scoutly: collegalo di nuovo.', 409);
  return ctx.cassaforte.apri(a.sessione);
}

/** Una sessione che Telegram non accetta più: il conto va rifatto, i gruppi restano. */
async function sessioneChiusa(ctx: Contesto, utenteId: string, e: unknown): Promise<void> {
  if (e instanceof ErroreTelegramGruppi && e.tipo === 'sessione') await ctx.db.q(`update telegram_account set stato = 'da_rifare', motivo = $2 where utente_id = $1`, [utenteId, e.message]);
}

/** Tutti i gruppi e i canali dell'account, con quelli già scelti in cima. */
export async function elencoChat(ctx: Contesto, utenteId: string): Promise<{ id: string; titolo: string; tipo: TipoChat; pubblico: boolean; scelta: boolean }[]> {
  const sessione = await sessioneDi(ctx, utenteId);
  const c = await client(ctx);
  const tutte = await c.chat(sessione).catch(async (e) => { await sessioneChiusa(ctx, utenteId, e); return perLaPersona(e); });
  const scelte = new Set((await ctx.db.q<{ chat_id: string }>('select chat_id from telegram_chat where utente_id = $1', [utenteId])).map((r) => r.chat_id));
  return tutte.map((x) => ({ id: x.id, titolo: x.titolo, tipo: x.tipo, pubblico: x.username !== null, scelta: scelte.has(x.id) }))
    .sort((a, b) => Number(b.scelta) - Number(a.scelta) || a.titolo.localeCompare(b.titolo, 'it'));
}

/** I gruppi da leggere. Quelli nuovi partono dall'ultimo messaggio: niente raffica di avvisi per i vecchi. */
export async function scegliChat(ctx: Contesto, utenteId: string, ids: string[]): Promise<number> {
  const voluti = [...new Set(ids)];
  if (voluti.length > MASSIMO_CHAT) throw new ErroreRichiesta(`Al massimo ${MASSIMO_CHAT} gruppi.`);
  const sessione = await sessioneDi(ctx, utenteId);
  const c = await client(ctx);
  const tutte = await c.chat(sessione).catch(async (e) => { await sessioneChiusa(ctx, utenteId, e); return perLaPersona(e); });
  const scelte = tutte.filter((x) => voluti.includes(x.id));
  const gia = new Set((await ctx.db.q<{ chat_id: string }>('select chat_id from telegram_chat where utente_id = $1', [utenteId])).map((r) => r.chat_id));
  const nuove = scelte.filter((x) => !gia.has(x.id));
  const ultimi = new Map<string, number>();
  if (nuove.length) {
    const r = await c.leggi(sessione, nuove.map((chat) => ({ chat, dopo: null })), 1).catch(async (e) => { await sessioneChiusa(ctx, utenteId, e); return perLaPersona(e); });
    for (const x of r) if ('ultimo' in x) ultimi.set(x.id, x.ultimo);
  }
  await ctx.db.tx(async (t) => {
    await t.q('delete from telegram_chat where utente_id = $1 and not (chat_id = any($2::text[]))', [utenteId, scelte.map((x) => x.id)]);
    for (const x of scelte) {
      await t.q(`insert into telegram_chat (utente_id, chat_id, tipo, hash, titolo, username, ultimo, aggiunta_il) values ($1, $2, $3, $4, $5, $6, $7, $8)
        on conflict (utente_id, chat_id) do update set tipo = excluded.tipo, hash = excluded.hash, titolo = excluded.titolo, username = excluded.username`,
      [utenteId, x.id, x.tipo, x.hash, x.titolo.slice(0, 200), x.username, ultimi.get(x.id) ?? null, ctx.ora()]);
    }
  });
  return scelte.length;
}

/** Aggiunge Telegram a tutte le ricerche attive che non lo hanno, con la riga nella storia di ognuna. */
export async function cercaInTutte(ctx: Contesto, utenteId: string): Promise<number> {
  return ctx.db.tx(async (t) => {
    const r = await t.q<{ id: string; spec: unknown }>(`select id, spec from ricerche where utente_id = $1 and stato = 'attiva' for update`, [utenteId]);
    let fatte = 0;
    for (const x of r) {
      const s = aggiornaSpec(x.spec);
      if (s.fonti.includes('telegram')) continue;
      const nuova: Spec = { ...s, fonti: [...s.fonti, 'telegram'] };
      await t.q('update ricerche set spec = $2, modificata_il = $3 where id = $1', [x.id, JSON.stringify(aggiornaSpec(nuova)), ctx.ora()]);
      await annotaModifica(t, x.id, ['Telegram: aggiunto'], ctx.ora());
      fatte++;
    }
    return fatte;
  });
}

/** Chiude l'accesso anche su Telegram (come «Termina sessione» in Dispositivi), poi cancella sessione e gruppi. */
export async function scollega(ctx: Contesto, utenteId: string): Promise<void> {
  di(attese, ctx).delete(utenteId);
  const a = await ctx.db.uno<RigaAccount>('select sessione, stato from telegram_account where utente_id = $1', [utenteId]);
  if (!a) return;
  const c = await ctx.gruppiTelegram();
  if (c && a.stato === 'attivo') {
    try { await c.esci(ctx.cassaforte.apri(a.sessione)); } catch (e) { await annota(ctx, 'gruppi-telegram', e); }
  }
  await ctx.db.q('delete from telegram_account where utente_id = $1', [utenteId]);
}

// ── Il giro di lettura ───────────────────────────────────────────────────────────────────────────────────────

type Conto = { utente_id: string; sessione: string; fuso: string; silenzio_da: number | null; silenzio_a: number | null; fonti_spente: string[]; notifiche_ferme_fino: Date | null; avvisa_ribassi: boolean };
type RigaChat = { chat_id: string; tipo: TipoChat; hash: string | null; titolo: string; username: string | null; ultimo: string | null };

/** Legge i gruppi degli account il cui turno è arrivato. Uno alla volta: ognuno ha la sua connessione e la chiude. */
export async function leggiGruppi(ctx: Contesto): Promise<number> {
  const conti = await ctx.db.q<Conto>(`select a.utente_id, a.sessione, u.fuso, u.silenzio_da, u.silenzio_a, u.fonti_spente, u.notifiche_ferme_fino, u.avvisa_ribassi
    from telegram_account a join utenti u on u.id = a.utente_id where a.stato = 'attivo' and a.prossimo_il <= $1 order by a.prossimo_il limit 10`, [ctx.ora()]);
  if (!conti.length) return 0;
  // La libreria di Telegram si carica qui solo se c'è qualcuno da leggere: un server senza gruppi collegati non la paga.
  const c = await ctx.gruppiTelegram();
  if (!c) return 0;
  for (const a of conti) {
    try { await leggiConto(ctx, c, a); } catch (e) {
      await annota(ctx, 'gruppi-telegram', e);
      await ctx.db.q('update telegram_account set prossimo_il = $2 where utente_id = $1', [a.utente_id, new Date(ctx.ora().getTime() + 2 * ctx.cfg.gruppiTelegram.ogniSec * 1000)]);
    }
  }
  return conti.length;
}

async function leggiConto(ctx: Contesto, c: ClientTelegram, a: Conto): Promise<void> {
  const ora = ctx.ora();
  const ogni = ctx.cfg.gruppiTelegram.ogniSec * 1000;
  const prossimo = (ms = ogni): Promise<unknown> => ctx.db.q('update telegram_account set prossimo_il = $2 where utente_id = $1', [a.utente_id, new Date(ora.getTime() + ms)]);
  // Spento da te in Marketplace: non si legge niente, nemmeno per tenere il segno.
  if (a.fonti_spente.includes('telegram')) { await prossimo(); return; }
  const chat = await ctx.db.q<RigaChat>('select chat_id, tipo, hash, titolo, username, ultimo::text as ultimo from telegram_chat where utente_id = $1', [a.utente_id]);
  if (!chat.length) { await prossimo(); return; }
  const ricerche = (await ctx.db.q<{ id: string; spec: unknown; notifiche: boolean }>(`select id, spec, notifiche from ricerche where utente_id = $1 and stato = 'attiva'`, [a.utente_id]))
    .map((r) => ({ ...r, spec: aggiornaSpec(r.spec) })).filter((r) => r.spec.fonti.includes('telegram'));
  let sessione: string;
  try { sessione = ctx.cassaforte.apri(a.sessione); } catch {
    await ctx.db.q(`update telegram_account set stato = 'da_rifare', motivo = $2 where utente_id = $1`, [a.utente_id, 'La sessione salvata non si apre più (è cambiata la chiave del server?): collega di nuovo Telegram.']);
    return;
  }
  const comeChat = (x: RigaChat): ChatTelegram => ({ id: x.chat_id, tipo: x.tipo, hash: x.hash, titolo: x.titolo, username: x.username });
  // Senza ricerche su Telegram si tiene solo il segno dell'ultimo messaggio: quando ne aggiungi una, si parte da lì.
  const letture = chat.map((x) => ({ chat: comeChat(x), dopo: ricerche.length && x.ultimo !== null ? Number(x.ultimo) : null }));
  let risultati;
  try { risultati = await c.leggi(sessione, letture, MESSAGGI_GIRO); } catch (e) {
    const t = e instanceof ErroreTelegramGruppi ? e : new ErroreTelegramGruppi('altro', 'Telegram ha risposto in modo inatteso.');
    if (t.tipo === 'sessione') await ctx.db.q(`update telegram_account set stato = 'da_rifare', motivo = $2 where utente_id = $1`, [a.utente_id, t.message]);
    else {
      await ctx.db.q('update telegram_account set motivo = $2 where utente_id = $1', [a.utente_id, t.message]);
      await prossimo(t.tipo === 'attesa' && t.secondi ? Math.max(ogni, t.secondi * 1000) : 2 * ogni);
      if (t.tipo !== 'attesa' && t.tipo !== 'rete') await annota(ctx, 'gruppi-telegram', e);
    }
    return;
  }
  for (const r of risultati) {
    if ('errore' in r) {
      await ctx.db.q('update telegram_chat set errore = $3 where utente_id = $1 and chat_id = $2', [a.utente_id, r.id, r.errore.message]);
      continue;
    }
    const x = chat.find((y) => y.chat_id === r.id);
    if (!x) continue;
    const annunci = r.messaggi.flatMap((m) => annunciDaMessaggio(m, comeChat(x)));
    await ctx.db.tx(async (t) => {
      if (annunci.length && ricerche.length) await registraTelegram(ctx, t, a, ricerche, annunci);
      await t.q('update telegram_chat set ultimo = greatest(coalesce(ultimo, 0), $3), errore = null where utente_id = $1 and chat_id = $2', [a.utente_id, r.id, r.ultimo]);
    });
  }
  await ctx.db.q('update telegram_account set letto_il = $2, prossimo_il = $3, motivo = null where utente_id = $1', [a.utente_id, ora, new Date(ora.getTime() + ogni)]);
  await ctx.db.q(`update fonti set ultima_lettura = $1, ultimo_successo = $1 where id = 'telegram'`, [ora]);
}

/** Come per gli avvisi email di Subito: si salva solo quello che riguarda almeno una ricerca, con il testo per i confronti. */
async function registraTelegram(ctx: Contesto, t: Db, u: Conto, ricerche: { id: string; spec: Spec; notifiche: boolean }[], annunci: AnnuncioLetto[]): Promise<void> {
  const giudizi = ricerche.map((r) => ({ r, g: annunci.map((a) => ({ a, g: giudicaPer(r.spec, 'telegram', a) })).filter((x) => x.g.corrispondenza !== 'estranea') }));
  const utili = new Map(giudizi.flatMap((x) => x.g.map((y) => [y.a.id, y.a] as const)));
  if (!utili.size) return;
  const righe = await salvaAnnunci(t, 'telegram', [...utili.values()], ctx.ora());
  await t.q(`update annunci a set descrizione = x.d, descrizione_letta_il = $2 from jsonb_to_recordset($1::jsonb) as x(id text, d text) where a.fonte = 'telegram' and a.id_esterno = x.id`,
    [JSON.stringify([...utili.values()].map((a) => ({ id: a.id, d: a.descrizione ?? '' }))), ctx.ora()]);
  for (const { r, g } of giudizi) {
    if (!g.length) continue;
    const i = { ricerca_id: r.id, utente_id: u.utente_id, fuso: u.fuso, silenzio_da: u.silenzio_da, silenzio_a: u.silenzio_a, avvisa: r.notifiche && notificaPer(r.spec, 'telegram'), ferme_fino: u.notifiche_ferme_fino, avvisa_ribassi: u.avvisa_ribassi, fonte: 'telegram' as const, urgenza: r.spec.urgenza };
    await registraGiudizi(ctx, t, i, g.map((x) => ({ riga: righe.get(x.a.id)!, g: x.g, testo: x.a })), false);
  }
}
