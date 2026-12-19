// Il bot di Telegram: collega le chat, crea ricerche da un messaggio, risponde ai pulsanti degli avvisi.
// Chiede lui i messaggi a Telegram (niente indirizzo pubblico da esporre), quindi funziona anche in casa.

import { conta, giudicaPer } from '../../condiviso/confronto.ts';
import { aggiornaSpec } from '../../condiviso/spec.ts';
import { interpreta } from '../../condiviso/frase.ts';
import { euro } from '../../condiviso/prezzi.ts';
import { titoloDi } from '../../condiviso/richieste.ts';
import { NOME_FONTE, type AnnuncioLetto, type Fonte, type Spec } from '../../condiviso/tipi.ts';
import { annota, leggiImpostazione, scriviImpostazione, type Contesto } from '../contesto.ts';
import { escludiParola, nonCentra, salva } from '../motore/azioni.ts';
import { attesa } from '../motore/lettore.ts';
import { ErroreRichiesta, cambiaStato, chiediAnteprima, controllaSpec, salvaRicerca } from '../motore/ricerche.ts';
import type { PaginaSalvata } from '../motore/valuta.ts';
import { usaCodice } from './canali.ts';
import { staccaFissati } from './coda.ts';
import { h } from './modelli.ts';
import { ErroreTelegram, manda, modifica, taceFino, telegram, type Pulsante } from './telegram.ts';

type Chat = { id: number; type: 'private' | 'group' | 'supergroup' | 'channel'; title?: string; first_name?: string };
type Persona = { id: number; first_name?: string; username?: string };
type Aggiornamento = {
  update_id: number;
  message?: { message_id: number; chat: Chat; from?: Persona; text?: string };
  callback_query?: { id: string; from: Persona; data?: string; message?: { message_id: number; chat: Chat } };
  my_chat_member?: { chat: Chat; new_chat_member: { status: string } };
};
type Collegato = { canaleId: string; utenteId: string; gruppo: boolean };

const AIUTO = `Scrivimi cosa cerchi e lo controllo su Vinted negli orari che hai scelto.

Esempi:
<code>Terrorscape max 60</code>
<code>Le Case della Follia / Mansions of Madness max 70 -espansione</code>

Puoi anche incollare il link di una ricerca Vinted con i tuoi filtri.

/ricerche mostra le tue ricerche`;

async function collegato(ctx: Contesto, chat: Chat, persona: Persona | undefined): Promise<Collegato | null> {
  const gruppo = chat.type !== 'private';
  const righe = await ctx.db.q<{ id: string; utente_id: string; segreti: string | null }>(`select id, utente_id, segreti from canali where tipo = $1 and indirizzo = $2 and stato = 'attivo' order by confermato_il desc`, [gruppo ? 'gruppo' : 'telegram', String(chat.id)]);
  // Nei gruppi comanda solo chi ha collegato Scoutly: gli altri leggono gli avvisi.
  const r = righe.find((x) => persona && x.segreti && ctx.cassaforte.apri(x.segreti) === String(persona.id));
  return r ? { canaleId: r.id, utenteId: r.utente_id, gruppo } : null;
}

/** Un giro di ascolto. Restituisce quanti messaggi ha gestito. */
export async function ascolta(ctx: Contesto, opzioni: { attesaSec?: number; segnale?: AbortSignal } = {}): Promise<number> {
  const offset = Number((await leggiImpostazione(ctx, 'telegram_offset')) ?? 0);
  const attesaSec = opzioni.attesaSec ?? 25;
  const nuovi = await telegram<Aggiornamento[]>(ctx, 'getUpdates', { offset, timeout: attesaSec, allowed_updates: ['message', 'callback_query', 'my_chat_member'] }, { attesaMs: (attesaSec + 15) * 1000, ...(opzioni.segnale ? { segnale: opzioni.segnale } : {}) });
  for (const u of nuovi) {
    try { await gestisci(ctx, u); } catch (e) {
      await annota(ctx, 'bot', e);
      const chat = u.message?.chat;
      if (chat?.type === 'private') await manda(ctx, String(chat.id), h(e instanceof ErroreRichiesta ? e.message : 'Qualcosa non ha funzionato. Riprova tra poco.')).catch(() => {});
      if (u.callback_query) await rispondi(ctx, u.callback_query.id, e instanceof ErroreRichiesta ? e.message : 'Non ha funzionato, riprova').catch(() => {});
    }
    // Si segna dopo ogni messaggio: un riavvio non lo fa gestire due volte.
    await scriviImpostazione(ctx, 'telegram_offset', String(u.update_id + 1));
  }
  return nuovi.length;
}

const rispondi = (ctx: Contesto, id: string, testo = ''): Promise<unknown> => telegram(ctx, 'answerCallbackQuery', { callback_query_id: id, text: testo.slice(0, 190) });

async function gestisci(ctx: Contesto, u: Aggiornamento): Promise<void> {
  if (u.my_chat_member) {
    if (['kicked', 'left'].includes(u.my_chat_member.new_chat_member.status)) {
      await ctx.db.q(`update canali set stato = 'guasto', motivo = 'Il bot non è più in questa chat: ricollegalo.' where indirizzo = $1 and tipo in ('telegram', 'gruppo')`, [String(u.my_chat_member.chat.id)]);
    }
    return;
  }
  if (u.callback_query) return pulsante(ctx, u.callback_query);
  const m = u.message;
  if (!m?.text || m.chat.type === 'channel') return;
  const comando = m.text.match(/^\/([a-z_]+)(?:@(\w+))?(?:\s+([\s\S]*))?$/i);
  const chat = String(m.chat.id);
  const privata = m.chat.type === 'private';

  if (comando?.[1]?.toLowerCase() === 'start' && comando[3]) {
    const fatto = await usaCodice(ctx, comando[3].trim(), { id: chat, nome: privata ? m.from?.first_name ?? 'Telegram' : m.chat.title ?? 'Gruppo', gruppo: !privata, persona: String(m.from?.id ?? '') });
    await manda(ctx, chat, fatto
      ? privata ? `Collegato! Gli avvisi arrivano qui.\n\n${AIUTO}` : 'Collegato! In Scoutly scegli quali ricerche mandano gli avvisi in questo gruppo. Da qui puoi crearne una con <code>/nuova Terrorscape max 60</code>.'
      : 'Questo codice è scaduto. Torna in Scoutly e premi di nuovo «Collega».');
    return;
  }
  const io = await collegato(ctx, m.chat, m.from);
  if (!io) {
    // In un gruppo non si risponde a chi non c'entra.
    if (privata) await manda(ctx, chat, `Ciao! Per usarmi collega prima Telegram da Scoutly: ${h(ctx.cfg.url)}/impostazioni`);
    return;
  }
  switch (comando?.[1]?.toLowerCase()) {
    case 'start': case 'help': case 'aiuto': await manda(ctx, chat, AIUTO); return;
    case 'ricerche': await elenca(ctx, io, chat); return;
    case 'nuova':
      if (!comando[3]) { await manda(ctx, chat, 'Scrivi anche cosa cerchi, per esempio <code>/nuova Terrorscape max 60</code>.'); return; }
      await nuova(ctx, io, chat, comando[3]); return;
    case undefined: if (privata) await nuova(ctx, io, chat, m.text); return;
    default: if (privata) await manda(ctx, chat, AIUTO);
  }
}

// ── Nuova ricerca ────────────────────────────────────────────────────────────────────────────────────────────

async function nuova(ctx: Contesto, io: Collegato, chat: string, testo: string): Promise<void> {
  const f = interpreta(testo);
  if (!f.ok) { await manda(ctx, chat, h(f.motivo)); return; }
  const spec = controllaSpec(f.spec);
  const letture = await chiediAnteprima(ctx, io.utenteId, spec);
  const sec = await attesa(ctx);
  const m = await manda(ctx, chat, `Guardo su Vinted <b>${h(titoloDi(spec))}</b>${sec > 5 && letture.some((l) => !l.pronta) ? `, ci vogliono circa ${sec + 5} secondi` : ''}…`);
  await ctx.db.q('insert into bozze (utente_id, canale_id, chat, messaggio, spec, letture, creata_il) values ($1, $2, $3, $4, $5, $6, $7)', [io.utenteId, io.canaleId, chat, String(m.message_id), JSON.stringify(spec), letture.map((l) => l.id), ctx.ora()]);
}

const riga = (s: Spec): string => [s.altriNomi.length && `anche «${s.altriNomi.join('», «')}»`, s.prezzoA !== null && `fino a ${euro(s.prezzoA)}`, s.prezzoDa !== null && `da ${euro(s.prezzoDa)}`, s.escluse.length && `senza «${s.escluse.join('», «')}»`].filter(Boolean).join(', ');

/** Quando le letture di una bozza sono finite, il messaggio «Guardo su Vinted…» diventa l'anteprima. */
export async function avanzaBozze(ctx: Contesto): Promise<void> {
  const pronte = await ctx.db.q<{ id: string; chat: string; messaggio: string; spec: Spec; letture: string[] }>(`select b.* from bozze b where b.stato = 'lettura' and not exists (select 1 from letture l where l.id = any(b.letture) and l.stato in ('in_coda', 'in_corso'))`);
  for (const b of pronte) {
    if (taceFino(ctx, b.chat)) continue;
    const presa = await ctx.db.uno(`update bozze set stato = 'pronta' where id = $1 and stato = 'lettura' returning id`, [b.id]);
    if (!presa) continue;
    const letture = await ctx.db.q<{ fonte: Fonte; stato: string; errore: string | null; risultati: PaginaSalvata | null }>('select fonte, stato, errore, risultati from letture where id = any($1::uuid[])', [b.letture]);
    const titolo = `<b>${h(titoloDi(b.spec))}</b>${riga(b.spec) ? `\n${h(riga(b.spec))}` : ''}`;
    const lette = letture.filter((l) => l.risultati);
    let testo: string;
    if (!lette.length) testo = `${titolo}\n\n${h(letture[0]?.errore ?? 'Non sono riuscito a leggere Vinted.')} Puoi attivarla lo stesso: la controllo appena riprendo.`;
    else {
      const spec = aggiornaSpec(b.spec);
      const annunci = [...new Map(lette.flatMap((l) => l.risultati!.annunci.map((a) => ({ ...a, fonte: l.fonte }))).map((a) => [`${a.fonte}:${a.id}`, a])).values()];
      const giudicati = annunci.map((a) => ({ a, g: giudicaPer(spec, a.fonte, a) }));
      const n = conta(giudicati.map((x) => x.g));
      const esempi = giudicati.filter((x) => x.g.esito === 'avviso').slice(0, 3).map(({ a }: { a: AnnuncioLetto }) => `• ${h(a.titolo.slice(0, 70))}, ${h(euro(a.prezzo, a.valuta))}`);
      testo = [titolo, '', `Risultati individuati: <b>${n.individuati}</b>`, `Corrispondenze precise: <b>${n.precise}</b>`, `Corrispondenze parziali: <b>${n.parziali}</b>`, `Risultati esclusi: <b>${n.escluse}</b>`,
        ...(esempi.length ? ['', 'Adesso ci sono:', ...esempi] : []), '', 'Ti avviso solo per quelli nuovi.'].join('\n');
    }
    await modifica(ctx, b.chat, b.messaggio, testo, [[{ text: 'Attiva la ricerca', callback_data: `att:${b.id}` }, { text: 'Annulla', callback_data: `ann:${b.id}` }]]).catch(async (e) => {
      // Se Telegram chiede di aspettare l'anteprima arriva al giro dopo, invece di restare «Guardo su Vinted…».
      if (e instanceof ErroreTelegram && e.codice === 429) await ctx.db.q(`update bozze set stato = 'lettura' where id = $1 and stato = 'pronta'`, [b.id]);
      else await annota(ctx, 'bot', e);
    });
  }
}

// ── Elenco ───────────────────────────────────────────────────────────────────────────────────────────────────

async function elenca(ctx: Contesto, io: Collegato, chat: string, messaggio?: number): Promise<void> {
  const r = await ctx.db.q<{ id: string; titolo: string; stato: string; nuovi: number }>(`select r.id, r.titolo, r.stato, (select count(*)::int from riscontri x where x.ricerca_id = r.id and x.esito = 'avviso' and not x.iniziale and x.non_centra_il is null and x.visto_il is null) as nuovi
    from ricerche r where r.utente_id = $1 order by r.stato, r.creata_il desc limit 25`, [io.utenteId]);
  if (!r.length) { await manda(ctx, chat, 'Non hai ancora ricerche. Scrivimi cosa cerchi!'); return; }
  const testo = ['<b>Le tue ricerche</b>', ...r.map((x) => `${x.stato === 'attiva' ? '🟢' : '⏸'} ${h(x.titolo)}${x.nuovi ? ` <b>+${x.nuovi}</b>` : ''}`)].join('\n');
  const pulsanti: Pulsante[][] = r.slice(0, 20).map((x) => [{ text: `${x.stato === 'attiva' ? 'Metti in pausa' : 'Riattiva'}: ${x.titolo.slice(0, 30)}`, callback_data: `${x.stato === 'attiva' ? 'pa' : 'ri'}:${x.id}` }]);
  if (messaggio) await modifica(ctx, chat, messaggio, testo, pulsanti);
  else await manda(ctx, chat, testo, pulsanti);
}

// ── Pulsanti ─────────────────────────────────────────────────────────────────────────────────────────────────

async function pulsante(ctx: Contesto, q: NonNullable<Aggiornamento['callback_query']>): Promise<void> {
  const m = q.message;
  const [azione, id, ...resto] = (q.data ?? '').split(':');
  if (!m || !azione || azione === 'ok') { await rispondi(ctx, q.id); return; }
  const io = await collegato(ctx, m.chat, q.from);
  if (!io) { await rispondi(ctx, q.id, 'Può farlo solo chi ha collegato Scoutly.'); return; }
  const chat = String(m.chat.id);
  const tastiera = (p: Pulsante[][]): Promise<unknown> => telegram(ctx, 'editMessageReplyMarkup', { chat_id: chat, message_id: m.message_id, reply_markup: { inline_keyboard: p } }).catch(() => {});
  const apri = async (): Promise<Pulsante[]> => {
    const a = await ctx.db.uno<{ url: string; fonte: Fonte }>('select a.url, a.fonte from riscontri r join annunci a on a.id = r.annuncio_id where r.id = $1', [id]);
    return a?.url ? [{ text: `Apri su ${NOME_FONTE[a.fonte]}`, url: a.url }] : [];
  };
  switch (azione) {
    case 'att': {
      const b = await ctx.db.uno<{ spec: Spec; canale_id: string }>(`update bozze set stato = 'chiusa' where id = $1 and utente_id = $2 and stato = 'pronta' returning spec, canale_id`, [id, io.utenteId]);
      if (!b) { await rispondi(ctx, q.id, 'Già fatto.'); return; }
      await salvaRicerca(ctx, io.utenteId, { spec: b.spec, canali: io.gruppo ? [b.canale_id] : null });
      await rispondi(ctx, q.id, 'Ricerca attivata');
      await modifica(ctx, chat, m.message_id, `✅ <b>${h(titoloDi(b.spec))}</b> è attiva.\nTi scrivo ${io.gruppo ? 'in questo gruppo' : 'qui'} quando esce qualcosa di nuovo.`);
      return;
    }
    case 'ann':
      await ctx.db.q(`update bozze set stato = 'chiusa' where id = $1 and utente_id = $2`, [id, io.utenteId]);
      await rispondi(ctx, q.id);
      await modifica(ctx, chat, m.message_id, 'Ricerca annullata.');
      return;
    case 'pa': case 'ri':
      await cambiaStato(ctx, io.utenteId, id!, azione === 'pa' ? 'pausa' : 'attiva');
      await rispondi(ctx, q.id, azione === 'pa' ? 'In pausa' : 'Riattivata');
      await elenca(ctx, io, chat, m.message_id);
      return;
    case 'vis':
      // Visto da Telegram: l'urgente smette di ripetersi e si stacca dalla cima della chat.
      await ctx.db.q('update riscontri set visto_il = coalesce(visto_il, $3) where annuncio_id = (select annuncio_id from riscontri where id = $1) and utente_id = $2', [id, io.utenteId, ctx.ora()]);
      await rispondi(ctx, q.id, 'Visto: non te lo ripeto');
      await tastiera([await apri(), [{ text: '✓ Visto', callback_data: 'ok' }, { text: '☆ Salva', callback_data: `sal:${id}` }, { text: 'Non c\'entra', callback_data: `nc:${id}` }]]);
      await staccaFissati(ctx);
      return;
    case 'sal':
      await salva(ctx, io.utenteId, id!, true);
      await rispondi(ctx, q.id, 'Salvato nei preferiti');
      await tastiera([await apri(), [{ text: '★ Salvato', callback_data: 'ok' }, { text: 'Non c\'entra', callback_data: `nc:${id}` }]]);
      return;
    case 'nc': {
      const r = await nonCentra(ctx, io.utenteId, id!);
      await rispondi(ctx, q.id, 'Segnato');
      const voci = r.proposte.filter((p) => Buffer.byteLength(`ex:${id}:${p.parola}`) <= 64).slice(0, 3);
      await tastiera([...voci.map((p) => [{ text: `Escludi «${p.parola}»${p.evita > 1 ? ` (${p.evita} avvisi in meno)` : ''}`, callback_data: `ex:${id}:${p.parola}` }]), [{ text: 'Solo questo annuncio', callback_data: `so:${id}` }]]);
      return;
    }
    case 'ex': {
      const r = await escludiParola(ctx, io.utenteId, id!, resto.join(':'));
      await rispondi(ctx, q.id, `D'ora in poi niente «${r.parola}»`);
      await tastiera([[{ text: `✓ Esclusa «${r.parola}»`, callback_data: 'ok' }]]);
      return;
    }
    case 'so':
      await rispondi(ctx, q.id);
      await tastiera([[{ text: '✓ Non c\'entra', callback_data: 'ok' }]]);
      return;
    default: await rispondi(ctx, q.id);
  }
}
