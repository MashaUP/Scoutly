// La verifica in due passaggi di chi gestisce: si collega un'app per i codici, si ricevono dieci codici di riserva, e il pannello
// si apre solo con un codice di quel momento. Google protegge già l'accesso: questo protegge le azioni che toccano tutti.

import { randomBytes } from 'node:crypto';
import { impronta } from '../cifra.ts';
import type { Contesto } from '../contesto.ts';
import { annotaGestione } from '../gestione/registro-azioni.ts';
import { ErroreRichiesta } from '../motore/ricerche.ts';
import { indirizzoApp, nuovoSegreto, verifica } from '../totp.ts';
import type { Utente } from './accesso.ts';

const TENTATIVI = 5;
const FINESTRA_MS = 5 * 60_000;
const prove = new Map<string, { n: number; fine: number }>();
/** Cinque codici sbagliati in cinque minuti: poi si aspetta. */
function conta(id: string): void {
  const ora = Date.now();
  const p = prove.get(id);
  if (!p || p.fine < ora) { prove.set(id, { n: 1, fine: ora + FINESTRA_MS }); return; }
  if (++p.n > TENTATIVI) throw new ErroreRichiesta('Troppi codici sbagliati: riprova tra cinque minuti.', 429);
}

type Riga = { totp_segreto: string | null; totp_attivo_il: Date | null; totp_ultimo: number | null; totp_riserva: string[] };
const leggi = async (ctx: Contesto, id: string): Promise<Riga> => (await ctx.db.uno<Riga>('select totp_segreto, totp_attivo_il, totp_ultimo, totp_riserva from utenti where id = $1', [id]))!;
const soloSulServer = (ctx: Contesto): void => { if (ctx.cfg.modo === 'casa') throw new ErroreRichiesta('In casa la verifica in due passaggi non serve.'); };

export async function inizia(ctx: Contesto, u: Utente): Promise<{ segreto: string; indirizzo: string }> {
  soloSulServer(ctx);
  if (u.totp_attivo_il) throw new ErroreRichiesta('La verifica in due passaggi è già attiva.');
  const segreto = nuovoSegreto();
  await ctx.db.q('update utenti set totp_segreto = $2, totp_ultimo = null where id = $1', [u.id, ctx.cassaforte.chiudi(segreto)]);
  return { segreto, indirizzo: indirizzoApp(segreto, u.email) };
}

export async function attiva(ctx: Contesto, u: Utente, scritto: string): Promise<{ riserva: string[] }> {
  soloSulServer(ctx);
  conta(u.id);
  const r = await leggi(ctx, u.id);
  if (r.totp_attivo_il) throw new ErroreRichiesta('La verifica in due passaggi è già attiva.');
  if (!r.totp_segreto) throw new ErroreRichiesta('Prima inquadra il codice QR.');
  const p = verifica(ctx.cassaforte.apri(r.totp_segreto), scritto, ctx.ora(), null);
  if (p === null) throw new ErroreRichiesta('Il codice non è giusto: usa quello che l\'app mostra adesso.');
  const riserva = Array.from({ length: 10 }, () => randomBytes(5).toString('hex').replace(/(.{5})/, '$1-'));
  await ctx.db.tx(async (t) => {
    await t.q('update utenti set totp_attivo_il = $2, totp_ultimo = $3, totp_riserva = $4 where id = $1', [u.id, ctx.ora(), p, riserva.map(impronta)]);
    await t.q('update sessioni set verificata_il = $2 where id = $1', [u.sessione, ctx.ora()]);
    await annotaGestione(ctx, t, u, 'due passaggi: attivata', null);
  });
  prove.delete(u.id);
  return { riserva };
}

/** Un codice dell'app, oppure uno di riserva (che poi non vale più). */
async function accetta(ctx: Contesto, u: Utente, scritto: string): Promise<{ restano: number }> {
  conta(u.id);
  const r = await leggi(ctx, u.id);
  if (!r.totp_attivo_il || !r.totp_segreto) throw new ErroreRichiesta('La verifica in due passaggi non è attiva.');
  const p = verifica(ctx.cassaforte.apri(r.totp_segreto), scritto, ctx.ora(), r.totp_ultimo);
  if (p !== null) await ctx.db.q('update utenti set totp_ultimo = $2 where id = $1', [u.id, p]);
  else {
    const i = impronta(scritto.trim().toLowerCase());
    const tolto = await ctx.db.uno('update utenti set totp_riserva = array_remove(totp_riserva, $2) where id = $1 and $2 = any(totp_riserva) returning id', [u.id, i]);
    if (!tolto) throw new ErroreRichiesta('Il codice non è giusto: usa quello che l\'app mostra adesso.');
    r.totp_riserva = r.totp_riserva.filter((x) => x !== i);
  }
  prove.delete(u.id);
  return { restano: r.totp_riserva.length };
}

export async function supera(ctx: Contesto, u: Utente, scritto: string): Promise<{ restano: number }> {
  soloSulServer(ctx);
  const e = await accetta(ctx, u, scritto);
  await ctx.db.q('update sessioni set verificata_il = $2 where id = $1', [u.sessione, ctx.ora()]);
  return e;
}

export async function togli(ctx: Contesto, u: Utente, scritto: string): Promise<void> {
  soloSulServer(ctx);
  await accetta(ctx, u, scritto);
  await ctx.db.tx(async (t) => {
    await t.q(`update utenti set totp_segreto = null, totp_attivo_il = null, totp_ultimo = null, totp_riserva = '{}' where id = $1`, [u.id]);
    await t.q('update sessioni set verificata_il = null where utente_id = $1', [u.id]);
    await annotaGestione(ctx, t, u, 'due passaggi: tolta', null);
  });
}
