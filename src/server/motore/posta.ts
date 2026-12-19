// La casella di Scoutly: ogni persona ha un indirizzo suo (nome+codice@gmail.com) a cui inoltra gli avvisi di Subito.

import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { giudicaPer } from '../../condiviso/confronto.ts';
import { aggiornaSpec, notificaPer } from '../../condiviso/spec.ts';
import type { AnnuncioLetto } from '../../condiviso/tipi.ts';
import { annota, type Contesto } from '../contesto.ts';
import { confermaGmail, leggiEmailSubito } from '../fonti/subito.ts';
import { registraGiudizi, salvaAnnunci, type Riepilogo } from './valuta.ts';

const GIORNI = 7;

/** L'indirizzo personale: lo stesso Gmail, con un'etichetta segreta dopo il «+». */
export function indirizzoPersonale(gmail: string, codice: string): string {
  const [nome, dominio] = gmail.split('@');
  return `${nome}+${codice}@${dominio}`;
}

export type Lettera = { idMessaggio: string; destinatari: string; da: string; oggetto: string; html: string; testo: string };

/** Gestisce una lettera. `null` se non è per nessuno. */
export async function ricevi(ctx: Contesto, l: Lettera): Promise<{ tipo: string; quanti: number } | null> {
  const codici = [...new Set([...l.destinatari.matchAll(/\+([0-9a-f]{12})@/gi)].map((m) => m[1]!.toLowerCase()))];
  if (!codici.length) return null;
  const u = await ctx.db.uno<Utente>('select id, fuso, silenzio_da, silenzio_a, fonti_spente, notifiche_ferme_fino, avvisa_ribassi from utenti where indirizzo_subito = any($1::text[]) limit 1', [codici]);
  if (!u) return null;
  if (await ctx.db.uno('select 1 as c from posta where id_messaggio = $1', [l.idMessaggio])) return { tipo: 'gia_letta', quanti: 0 };

  const conferma = confermaGmail(l.da, l.oggetto, `${l.testo}\n${l.html}`);
  if (conferma) {
    await ctx.db.q(`insert into posta (utente_id, id_messaggio, ricevuta_il, tipo, codice, collegamento) values ($1, $2, $3, 'conferma', $4, $5) on conflict do nothing`, [u.id, l.idMessaggio, ctx.ora(), conferma.codice, conferma.link]);
    return { tipo: 'conferma', quanti: 0 };
  }
  const { annunci, diagnosi } = leggiEmailSubito(l.html, l.testo);
  const tipo = annunci.length ? 'annunci' : /subito\.it/i.test(`${l.da} ${l.html} ${l.testo}`) ? 'non_riconosciuta' : 'estranea';
  await ctx.db.tx(async (t) => {
    const nuova = await t.uno(`insert into posta (utente_id, id_messaggio, ricevuta_il, tipo, quanti, diagnosi) values ($1, $2, $3, $4, $5, $6) on conflict do nothing returning id`, [u.id, l.idMessaggio, ctx.ora(), tipo, annunci.length, diagnosi]);
    if (nuova && annunci.length && !u.fonti_spente.includes('subito')) await registraSubito(ctx, t, u, annunci);
    if (nuova && annunci.length) await t.q(`update fonti set ultima_lettura = $1, ultimo_successo = $1 where id = 'subito'`, [ctx.ora()]);
  });
  return { tipo, quanti: annunci.length };
}

type Utente = { id: string; fuso: string; silenzio_da: number | null; silenzio_a: number | null; fonti_spente: string[]; notifiche_ferme_fino: Date | null; avvisa_ribassi: boolean };

async function registraSubito(ctx: Contesto, t: Contesto['db'], u: Utente, annunci: AnnuncioLetto[]): Promise<Riepilogo> {
  const ricerche = (await t.q<{ id: string; spec: unknown; notifiche: boolean }>(`select id, spec, notifiche from ricerche where utente_id = $1 and stato = 'attiva'`, [u.id]))
    .map((r) => ({ ...r, spec: aggiornaSpec(r.spec) })).filter((r) => r.spec.fonti.includes('subito'));
  const giudizi = ricerche.map((r) => ({ r, g: annunci.map((a) => ({ a, g: giudicaPer(r.spec, 'subito', a) })).filter((x) => x.g.corrispondenza !== 'estranea') }));
  const utili = new Map(giudizi.flatMap((x) => x.g.map((y) => [y.a.id, y.a] as const)));
  const righe = await salvaAnnunci(t, 'subito', [...utili.values()], ctx.ora());
  const somma = { nuovi: 0, avvisi: 0 };
  for (const { r, g } of giudizi) {
    const i = { ricerca_id: r.id, utente_id: u.id, fuso: u.fuso, silenzio_da: u.silenzio_da, silenzio_a: u.silenzio_a, avvisa: r.notifiche && notificaPer(r.spec, 'subito'), ferme_fino: u.notifiche_ferme_fino, avvisa_ribassi: u.avvisa_ribassi, fonte: 'subito' as const, urgenza: r.spec.urgenza };
    const e = await registraGiudizi(ctx, t, i, g.map((x) => ({ riga: righe.get(x.a.id)!, g: x.g, testo: x.a })), false);
    somma.nuovi += e.nuovi;
    somma.avvisi += e.avvisi;
  }
  return somma;
}

const INTESTAZIONI = ['delivered-to', 'x-forwarded-to', 'x-forwarded-for', 'to', 'cc', 'x-original-to'];

/** Apre la casella, legge le lettere nuove degli ultimi tre giorni, cancella quelle già lette da una settimana. */
/** Prova solo la lettura della casella (IMAP): serve per Subito anche dove l'invio è chiuso. */
export async function provaImap(ctx: Contesto, indirizzo: string, password: string): Promise<void> {
  const { host, porta, tls } = ctx.cfg.gmail.imap;
  const c = new ImapFlow({ host, port: porta, secure: tls, auth: { user: indirizzo, pass: password }, logger: false, socketTimeout: 20_000, greetingTimeout: 15_000 });
  c.on('error', () => {});
  await c.connect();
  await c.logout().catch(() => c.close());
}

/**
 * Legge la casella. Dalla 0.5.0 Subito si legge anche dal sito, con il suo stato e i suoi errori: quelli della casella
 * stanno a parte, in `fonti.dati.posta_errore`, e non fermano né confondono la lettura del sito.
 */
export async function controllaPostaConStato(ctx: Contesto): Promise<number> {
  if (!(await ctx.servizi()).gmail) return 0;
  try {
    const n = await controllaPosta(ctx);
    await ctx.db.q(`update fonti set dati = (dati - 'posta_errore') || jsonb_build_object('posta_ok_il', $1::text) where id = 'subito'`, [ctx.ora().toISOString()]);
    return n;
  } catch (e) {
    await ctx.db.q(`update fonti set dati = dati || jsonb_build_object('posta_errore', $1::text, 'posta_errore_il', $2::text) where id = 'subito'`, ['La casella Gmail non risponde o non accetta l\'accesso.', ctx.ora().toISOString()]);
    throw e;
  }
}

export async function controllaPosta(ctx: Contesto): Promise<number> {
  const { gmail } = await ctx.servizi();
  if (!gmail) return 0;
  const { host, porta, tls } = ctx.cfg.gmail.imap;
  const c = new ImapFlow({ host, port: porta, secure: tls, auth: { user: gmail.indirizzo, pass: gmail.password }, logger: false, socketTimeout: 60_000, greetingTimeout: 15_000 });
  c.on('error', () => {});
  let gestite = 0;
  await c.connect();
  try {
    const chiave = await c.getMailboxLock('INBOX');
    try {
      const nuove = (await c.search({ seen: false, since: new Date(ctx.ora().getTime() - 3 * 86_400_000) }, { uid: true })) || [];
      for (const uid of nuove.slice(0, 50)) {
        const m = await c.fetchOne(String(uid), { uid: true, source: { maxLength: 2 * 1024 * 1024 } }, { uid: true });
        if (!m || !m.source) continue;
        const l = await simpleParser(m.source, { skipImageLinks: true, skipTextToHtml: true });
        const destinatari = INTESTAZIONI.flatMap((h) => { const v = l.headers.get(h); return v === undefined ? [] : [typeof v === 'object' && v !== null && 'text' in v ? String(v.text) : JSON.stringify(v)]; }).join(' ');
        const esito = await ricevi(ctx, {
          idMessaggio: l.messageId ?? `uid:${uid}`, destinatari, da: l.from?.value[0]?.address ?? '', oggetto: l.subject ?? '', html: typeof l.html === 'string' ? l.html : '', testo: l.text ?? '',
        }).catch(async (e) => { await annota(ctx, 'posta', e); return null; });
        if (esito) { gestite++; await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }); }
      }
      const vecchie = (await c.search({ seen: true, before: new Date(ctx.ora().getTime() - GIORNI * 86_400_000) }, { uid: true })) || [];
      const daCancellare: number[] = [];
      for (const uid of vecchie.slice(0, 100)) {
        const m = await c.fetchOne(String(uid), { uid: true, headers: INTESTAZIONI }, { uid: true });
        if (m && m.headers && /\+[0-9a-f]{12}@/i.test(m.headers.toString())) daCancellare.push(uid);
      }
      if (daCancellare.length) await c.messageDelete(daCancellare.join(','), { uid: true });
    } finally { chiave.release(); }
  } finally { await c.logout().catch(() => c.close()); }
  return gestite;
}
