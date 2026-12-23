// Le persone, viste da chi gestisce: numeri e stato, mai cosa cercano o cosa hanno trovato. Ogni azione finisce nel registro.
// Entrare nel conto di un altro non è possibile: non c'è nessuna funzione per farlo.

import { ePiano } from '../../condiviso/piani.ts';
import type { Contesto } from '../contesto.ts';
import type { Db } from '../db.ts';
import { ErroreRichiesta } from '../motore/errori.ts';
import { notificaPersona } from '../motore/notifiche.ts';
import { ripianifica } from '../motore/ricerche.ts';
import { annotaGestione, type Autore } from './registro-azioni.ts';

export type FiltroPersone = { testo: string | null; stato: 'attive' | 'sospese' | 'cestino' | null; ruolo: string | null; offset: number; n: number };
const COLONNE = `u.id, u.email, u.nome, u.ruolo, u.creato_il as "creatoIl", u.ultimo_accesso as "ultimoAccesso", u.sospeso_il as "sospesoIl", u.sospeso_motivo as "sospesoMotivo", u.cestinato_il as "cestinatoIl", u.piano, u.piano_fino as "pianoFino", u.lingua, u.totp_attivo_il is not null as "dueFattori",
  (select count(*)::int from ricerche_vive r where r.utente_id = u.id) as ricerche, (select count(*)::int from ricerche_vive r where r.utente_id = u.id and r.stato = 'attiva') as attive`;

export async function cercaPersone(ctx: Contesto, f: FiltroPersone): Promise<{ voci: object[]; totale: number }> {
  const v: unknown[] = [];
  const p = (x: unknown): string => { v.push(x); return `$${v.length}`; };
  const dove = ['true'];
  if (f.testo) { const k = p(`%${f.testo.replace(/[%_\\]/g, (c) => `\\${c}`)}%`); dove.push(`(u.email ilike ${k} or u.nome ilike ${k})`); }
  if (f.stato === 'attive') dove.push('u.attivo');
  if (f.stato === 'sospese') dove.push('u.sospeso_il is not null');
  if (f.stato === 'cestino') dove.push('u.cestinato_il is not null');
  if (f.ruolo) dove.push(`u.ruolo = ${p(f.ruolo)}`);
  const totale = (await ctx.db.uno<{ n: number }>(`select count(*)::int as n from utenti u where ${dove.join(' and ')}`, v))!.n;
  return { totale, voci: await ctx.db.q(`select ${COLONNE} from utenti u where ${dove.join(' and ')} order by u.ultimo_accesso desc nulls last, u.creato_il desc limit ${Math.min(100, f.n)} offset ${Math.max(0, f.offset)}`, v) };
}

export async function unaPersona(ctx: Contesto, id: string): Promise<object> {
  const u = await ctx.db.uno<{ email: string }>(`select ${COLONNE} from utenti u where u.id = $1`, [id]);
  if (!u) throw new ErroreRichiesta('Questa persona non c\'è più.', 404);
  const settimana = new Date(ctx.ora().getTime() - 7 * 86_400_000);
  return {
    ...u, daAmbiente: ctx.cfg.gestori.includes(u.email.toLowerCase()),
    canali: await ctx.db.q('select tipo, stato, count(*)::int as quanti from canali where utente_id = $1 group by 1, 2 order by 1, 2', [id]),
    fonti: await ctx.db.q(`select f.fonte, count(*)::int as ricerche from ricerche_vive r, jsonb_array_elements_text(r.spec->'fonti') as f(fonte) where r.utente_id = $1 and r.stato = 'attiva' group by 1 order by 2 desc`, [id]),
    settimana: await ctx.db.uno(`select (select count(*)::int from invii where utente_id = $1 and quando > $2 and bene) as inviati, (select count(*)::int from invii where utente_id = $1 and quando > $2 and not bene) as falliti,
      (select count(*)::int from riscontri_vivi where utente_id = $1 and trovato_il > $2 and esito = 'avviso' and not iniziale) as trovati`, [id, settimana]),
    sessioni: (await ctx.db.uno<{ n: number }>('select count(*)::int as n from sessioni where utente_id = $1 and scade_il > $2', [id, ctx.ora()]))!.n,
    segnalazioni: await ctx.db.q('select id, codice, titolo, stato, creata_il as "creataIl" from segnalazioni where utente_id = $1 order by creata_il desc limit 10', [id]),
    // Cosa ha fatto dal pannello, se è tra chi gestisce, e cosa è stato fatto su questo conto.
    registro: await ctx.db.q('select g.quando, g.azione, g.oggetto, g.dettagli, c.email as chi from registro_gestione g left join utenti c on c.id = g.chi where g.chi = $1 or g.oggetto = $2 order by g.id desc limit 30', [id, u.email]),
  };
}

type Riga = { id: string; email: string; ruolo: string; sospeso_il: Date | null; cestinato_il: Date | null };
/** Il conto su cui agire. Mai il proprio, mai quello di chi è gestore per variabile d'ambiente: ci si chiuderebbe fuori. */
async function altrui(ctx: Contesto, t: Db, chi: Autore, id: string): Promise<Riga> {
  const u = await t.uno<Riga>('select id, email, ruolo, sospeso_il, cestinato_il from utenti where id = $1 for update', [id]);
  if (!u) throw new ErroreRichiesta('Questa persona non c\'è più.', 404);
  if (u.id === chi.id) throw new ErroreRichiesta('Non puoi farlo sul tuo conto.', 409);
  if (ctx.cfg.gestori.includes(u.email.toLowerCase())) throw new ErroreRichiesta('Questa persona è gestore per scelta di chi ha configurato il server (INITIAL_ADMIN_EMAIL): si cambia da lì.', 409);
  return u;
}

export async function sospendi(ctx: Contesto, chi: Autore, id: string, motivo: string): Promise<void> {
  const m = motivo.replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!m) throw new ErroreRichiesta('Scrivi il motivo: lo vedrà la persona.');
  await ctx.db.tx(async (t) => {
    const u = await altrui(ctx, t, chi, id);
    if (u.sospeso_il) throw new ErroreRichiesta('Questo conto è già sospeso.', 409);
    await t.q('update utenti set sospeso_il = $2, sospeso_motivo = $3 where id = $1', [id, ctx.ora(), m]);
    await t.q(`update avvisi set stato = 'annullato' where utente_id = $1 and stato = 'in_attesa'`, [id]);
    await annotaGestione(ctx, t, chi, 'persona: sospesa', u.email, { motivo: m });
  });
  await ripianifica(ctx, id);
}

export async function riattiva(ctx: Contesto, chi: Autore, id: string): Promise<void> {
  await ctx.db.tx(async (t) => {
    const u = await altrui(ctx, t, chi, id);
    if (!u.sospeso_il && !u.cestinato_il) throw new ErroreRichiesta('Questo conto è già attivo.', 409);
    await t.q('update utenti set sospeso_il = null, sospeso_motivo = null, cestinato_il = null where id = $1', [id]);
    await t.q('update ricerche_piani rp set avviata_il = null from ricerche r where r.id = rp.ricerca_id and r.utente_id = $1', [id]);
    await annotaGestione(ctx, t, chi, u.cestinato_il ? 'persona: ripresa dal cestino' : 'persona: riattivata', u.email);
  });
  await ripianifica(ctx, id);
}

export async function cambiaRuolo(ctx: Contesto, chi: Autore, id: string, ruolo: unknown): Promise<void> {
  if (ruolo !== 'utente' && ruolo !== 'moderatore' && ruolo !== 'gestore') throw new ErroreRichiesta('Ruolo sconosciuto.');
  await ctx.db.tx(async (t) => {
    const u = await altrui(ctx, t, chi, id);
    if (u.ruolo === ruolo) return;
    await t.q('update utenti set ruolo = $2, ruolo_scelto = $2 where id = $1', [id, ruolo]);
    // Con un ruolo diverso si ricomincia dalla verifica: una sessione già aperta non eredita niente.
    await t.q('update sessioni set verificata_il = null where utente_id = $1', [id]);
    await annotaGestione(ctx, t, chi, 'persona: ruolo', u.email, { prima: u.ruolo, dopo: ruolo });
  });
}

export async function cambiaPiano(ctx: Contesto, chi: Autore, id: string, piano: unknown, fino: unknown): Promise<void> {
  if (!ePiano(piano)) throw new ErroreRichiesta('Piano sconosciuto.');
  const d = typeof fino === 'string' && fino ? new Date(fino) : null;
  if (d && (Number.isNaN(d.getTime()) || d <= ctx.ora())) throw new ErroreRichiesta('La scadenza del piano deve essere nel futuro.');
  await ctx.db.tx(async (t) => {
    const u = await t.uno<{ email: string }>('update utenti set piano = $2, piano_fino = $3 where id = $1 returning email', [id, piano, piano === 'free' ? null : d]);
    if (!u) throw new ErroreRichiesta('Questa persona non c\'è più.', 404);
    await annotaGestione(ctx, t, chi, 'persona: piano', u.email, { piano, fino: d?.toISOString() ?? null });
  });
}

/** Nel cestino come se l'avesse chiesto la persona: 14 giorni per ripensarci, poi sparisce tutto. */
export async function eliminaPersona(ctx: Contesto, chi: Autore, id: string): Promise<void> {
  await ctx.db.tx(async (t) => {
    const u = await altrui(ctx, t, chi, id);
    await t.q('update utenti set cestinato_il = coalesce(cestinato_il, $2) where id = $1', [id, ctx.ora()]);
    await t.q('delete from sessioni where utente_id = $1', [id]);
    await t.q(`update avvisi set stato = 'annullato' where utente_id = $1 and stato = 'in_attesa'`, [id]);
    await annotaGestione(ctx, t, chi, 'persona: nel cestino', u.email);
  });
  await ripianifica(ctx, id);
}

export async function chiudiSessioniDi(ctx: Contesto, chi: Autore, id: string): Promise<number> {
  return ctx.db.tx(async (t) => {
    const u = await altrui(ctx, t, chi, id);
    const n = (await t.q('delete from sessioni where utente_id = $1 returning id', [id])).length;
    await annotaGestione(ctx, t, chi, 'persona: sessioni chiuse', u.email, { quante: n });
    return n;
  });
}

/** Chi ha perso l'app dei codici e i codici di riserva: un altro gestore gliela toglie, e la persona lo sa. */
export async function togliDueFattori(ctx: Contesto, chi: Autore, id: string): Promise<void> {
  if (id === chi.id) throw new ErroreRichiesta('Per il tuo conto usa le Impostazioni.', 409);
  await ctx.db.tx(async (t) => {
    const u = await t.uno<{ email: string }>(`update utenti set totp_segreto = null, totp_attivo_il = null, totp_ultimo = null, totp_riserva = '{}' where id = $1 and totp_attivo_il is not null returning email`, [id]);
    if (!u) throw new ErroreRichiesta('La verifica in due passaggi non è attiva.', 409);
    await t.q('update sessioni set verificata_il = null where utente_id = $1', [id]);
    await notificaPersona(ctx, t, id, { tipo: 'collegamento', chiave: `2fa-tolta:${ctx.ora().toISOString()}`, testo: 'Chi gestisce Scoutly ha tolto la verifica in due passaggi dal tuo conto, come avevi chiesto. Se non l\'hai chiesto tu, avvisaci.', url: '/impostazioni#sicurezza' });
    await annotaGestione(ctx, t, chi, 'persona: due passaggi tolti', u.email);
  });
}
