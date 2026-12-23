// Chi sta usando Scoutly. Online si entra con Google; in casa c'è una persona sola, quella davanti al computer.
// Tre ruoli: utente (i suoi dati), moderatore (segnalazioni), gestore (tutto). Il controllo sta qui, sul server: la pagina nasconde e basta.

import { createHash } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { casuale, impronta } from '../cifra.ts';
import type { Contesto } from '../contesto.ts';
import { accesa } from '../gestione/bandiere.ts';
import { scrivi } from '../registro.ts';
import { nomeDispositivo } from '../../condiviso/dispositivo.ts';
import { eLingua, linguaDa, type Lingua } from '../../condiviso/lingua.ts';
import { fusoValido } from '../../condiviso/orari.ts';

export type Ruolo = 'utente' | 'moderatore' | 'gestore';
export type Utente = {
  id: string; email: string; nome: string; ruolo: Ruolo; fuso: string; orari: number[]; intervallo: number; silenzio_da: number | null; silenzio_a: number | null; fonti_spente: string[]; indirizzo_subito: string;
  notifiche_ferme_fino: Date | null; riepilogo_ora: number | null; avvisa_ribassi: boolean;
  lingua: Lingua | null; tema: 'sistema' | 'chiaro' | 'scuro'; aspetto: Record<string, unknown>; avvio: Record<string, unknown>; creato_il: Date;
  sospeso_il: Date | null; sospeso_motivo: string | null; cestinato_il: Date | null; totp_attivo_il: Date | null;
  avvisi_giro: number; avvisi_ora: number; cadenza: 'subito' | 'ora' | 'tre_ore' | 'giorno'; solo_occasioni: boolean; piano: string; piano_fino: Date | null;
  /** La sessione di questo dispositivo (vuota in casa) e quando ha superato la verifica in due passaggi. */
  sessione: string | null; verificata_il: Date | null;
};
export type Variabili = { Variables: { utente: Utente } };

const GIORNI_SESSIONE = 60;
/** Dopo quanto il pannello richiede di nuovo il codice a sei cifre. */
const ORE_VERIFICA = 12;
const CAMPI = `u.id, u.email, u.nome, u.ruolo, u.fuso, u.orari, u.intervallo, u.silenzio_da, u.silenzio_a, u.fonti_spente, u.indirizzo_subito, u.notifiche_ferme_fino, u.riepilogo_ora, u.avvisa_ribassi,
  u.lingua, u.tema, u.aspetto, u.avvio, u.creato_il, u.sospeso_il, u.sospeso_motivo, u.cestinato_il, u.totp_attivo_il, u.avvisi_giro, u.avvisi_ora, u.cadenza, u.solo_occasioni, u.piano, u.piano_fino`;

const sicuro = (ctx: Contesto): boolean => ctx.cfg.url.startsWith('https://');
const nomeBiscotto = (ctx: Contesto): string => (sicuro(ctx) ? '__Host-scoutly' : 'scoutly');
const opzioni = (ctx: Contesto, secondi: number): Parameters<typeof setCookie>[3] => ({ httpOnly: true, secure: sicuro(ctx), sameSite: 'Lax', path: '/', maxAge: secondi });

export async function utenteDiCasa(ctx: Contesto): Promise<Utente> {
  const u = await ctx.db.uno<Utente>(`select ${CAMPI}, null as sessione, null::timestamptz as verificata_il from utenti u order by creato_il limit 1`);
  if (u) return u;
  const fuso = Intl.DateTimeFormat().resolvedOptions().timeZone;
  await ctx.db.q(`insert into utenti (email, nome, ruolo, fuso) values ('casa@localhost', '', 'gestore', $1)`, [fusoValido(fuso) ? fuso : 'Europe/Rome']);
  return utenteDiCasa(ctx);
}

export async function chi(ctx: Contesto, c: Context): Promise<Utente | null> {
  if (ctx.cfg.modo === 'casa') return utenteDiCasa(ctx);
  const gettone = getCookie(c, nomeBiscotto(ctx));
  if (!gettone) return null;
  const ora = ctx.ora();
  const r = await ctx.db.uno<Utente & { usata_il: Date }>(`select ${CAMPI}, s.id as sessione, s.verificata_il, s.usata_il from sessioni s join utenti u on u.id = s.utente_id where s.impronta = $1 and s.scade_il > $2`, [impronta(gettone), ora]);
  if (!r) return null;
  if (ora.getTime() - r.usata_il.getTime() > 3600_000) {
    // Il nome del dispositivo si aggiorna qui: così le sessioni aperte prima della 0.7.0 ne prendono uno.
    await ctx.db.q('update sessioni set usata_il = $2, scade_il = $3, dispositivo = $4 where impronta = $1', [impronta(gettone), ora, new Date(ora.getTime() + GIORNI_SESSIONE * 86_400_000), nomeDispositivo(c.req.header('user-agent') ?? '')]);
    await ctx.db.q('update utenti set ultimo_accesso = $2 where id = $1', [r.id, ora]);
    setCookie(c, nomeBiscotto(ctx), gettone, opzioni(ctx, GIORNI_SESSIONE * 86_400));
  }
  return r;
}

/** Con il conto sospeso o nel cestino restano: vedere perché, scaricare i dati, riprenderlo, eliminarlo, uscire. */
const ANCHE_FERMI = new Set(['GET /api/io', 'GET /api/io/esporta', 'DELETE /api/io', 'POST /api/io/riprendi', 'POST /api/esci', 'PUT /api/io/aspetto']);

export const serveUtente = (ctx: Contesto): MiddlewareHandler<Variabili> => async (c, avanti) => {
  const u = await chi(ctx, c);
  if (!u) return c.json({ errore: 'Entra per continuare.' }, 401);
  if ((u.sospeso_il || u.cestinato_il) && !ANCHE_FERMI.has(`${c.req.method} ${c.req.path}`)) {
    return c.json({ errore: u.sospeso_il ? 'Il tuo conto è sospeso.' : 'Il tuo conto è nel cestino: riprendilo per continuare.', fermo: u.sospeso_il ? 'sospeso' : 'cestinato' }, 403);
  }
  c.set('utente', u);
  return avanti();
};

export const soloGestore: MiddlewareHandler<Variabili> = async (c, avanti) => {
  if (c.get('utente').ruolo !== 'gestore') return c.json({ errore: 'Può farlo solo chi gestisce Scoutly.' }, 403);
  return avanti();
};
export const soloStaff: MiddlewareHandler<Variabili> = async (c, avanti) => {
  if (c.get('utente').ruolo === 'utente') return c.json({ errore: 'Può farlo solo chi gestisce Scoutly.' }, 403);
  return avanti();
};

/** Manca la verifica in due passaggi? `attiva`: va ancora collegata l'app dei codici; `verifica`: basta il codice di adesso. */
export function mancaVerifica(ctx: Contesto, u: Utente): 'attiva' | 'verifica' | null {
  if (ctx.cfg.modo === 'casa') return null;
  if (!u.totp_attivo_il) return ctx.cfg.dueFattori === 'obbligatoria' ? 'attiva' : null;
  return u.verificata_il && ctx.ora().getTime() - u.verificata_il.getTime() < ORE_VERIFICA * 3600_000 ? null : 'verifica';
}
export const conVerifica = (ctx: Contesto): MiddlewareHandler<Variabili> => async (c, avanti) => {
  const serve = mancaVerifica(ctx, c.get('utente'));
  if (serve) return c.json({ errore: serve === 'attiva' ? 'Per il pannello serve la verifica in due passaggi: collega un\'app per i codici.' : 'Scrivi il codice della tua app per aprire il pannello.', serve: serve === 'attiva' ? '2fa-attiva' : '2fa' }, 403);
  return avanti();
};

/** Il ruolo di una persona: chi è nell'elenco delle variabili d'ambiente è sempre gestore; per gli altri decide il pannello. */
export const ruoloDi = (ctx: Contesto, email: string, scelto: string | null): Ruolo => (ctx.cfg.gestori.includes(email.toLowerCase()) ? 'gestore' : (scelto as Ruolo | null) ?? 'utente');

/** Chi gestisce di diritto e può entrare: è nell'elenco delle variabili, oppure ha avuto il ruolo dal pannello. */
const GESTISCE = `sospeso_il is null and cestinato_il is null and (lower(email) = any($1::text[]) or ruolo_scelto = 'gestore')`;

/**
 * All'avvio: se l'elenco dei gestori è cambiato, i ruoli si aggiornano senza aspettare il prossimo accesso.
 * Un elenco che manca, o che non corrisponde a nessun account, non toglie il pannello a chi lo aveva: Scoutly resterebbe senza nessuno
 * che lo gestisce, e dalla pagina non si potrebbe più sistemare niente. Appena c'è un gestore di diritto, gli altri smettono.
 */
export async function allineaRuoli(ctx: Contesto): Promise<void> {
  if (ctx.cfg.modo === 'casa') return;
  const giusto = `case when lower(email) = any($1::text[]) then 'gestore' else coalesce(ruolo_scelto, 'utente') end`;
  await ctx.db.q(`update utenti set ruolo = ${giusto} where ruolo is distinct from ${giusto} and (ruolo <> 'gestore' or exists (select 1 from utenti where ${GESTISCE}))`, [ctx.cfg.gestori]);
  const n = (await ctx.db.uno<{ persone: number; gestori: number; diritto: number }>(`select count(*)::int as persone, count(*) filter (where ruolo = 'gestore')::int as gestori, count(*) filter (where ${GESTISCE})::int as diritto from utenti`, [ctx.cfg.gestori]))!;
  if (n.persone && !n.gestori) scrivi('avviso', 'accesso', 'Nessun account gestisce Scoutly: metti in SCOUTLY_GESTORI l\'email con cui entri e riavvia.');
  else if (n.gestori && !n.diritto) scrivi('avviso', 'accesso', 'SCOUTLY_GESTORI non corrisponde a nessun account: chi gestiva continua a farlo. Metti lì la sua email.');
}

// ── Google ───────────────────────────────────────────────────────────────────────────────────────────────────

const GIRO = 'scoutly_giro';
const ritorno = (ctx: Contesto): string => `${ctx.cfg.url}/accesso/google/ritorno`;
/** Solo percorsi interni: un «verso» esterno porterebbe chi entra su un altro sito. */
export const versoSicuro = (v: string | undefined): string => (v && /^\/(?![/\\])[\w\-./?=&%]*$/.test(v) ? v : '/');

export function vaiDaGoogle(ctx: Contesto, c: Context): Response {
  const g = ctx.cfg.google;
  if (!g) return c.redirect('/');
  const verifica = casuale(48);
  const giro = { s: casuale(18), n: casuale(18), v: verifica, d: versoSicuro(c.req.query('verso')), l: c.req.query('lingua') ?? '' };
  setCookie(c, GIRO, ctx.cassaforte.chiudi(JSON.stringify({ ...giro, q: Date.now() })), { ...opzioni(ctx, 600), path: '/accesso' });
  const u = new URL('/o/oauth2/v2/auth', g.emittente);
  u.search = new URLSearchParams({
    client_id: g.id, redirect_uri: ritorno(ctx), response_type: 'code', scope: 'openid email profile', state: giro.s, nonce: giro.n,
    code_challenge: createHash('sha256').update(verifica).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account', ...(eLingua(giro.l) ? { hl: giro.l } : {}),
  }).toString();
  return c.redirect(u.href);
}

type Identita = { iss: string; aud: string; exp: number; nonce?: string; sub: string; email?: string; email_verified?: boolean; name?: string; given_name?: string };

export async function tornaDaGoogle(ctx: Contesto, c: Context): Promise<Response> {
  const g = ctx.cfg.google;
  const chiuso = getCookie(c, GIRO);
  deleteCookie(c, GIRO, { path: '/accesso' });
  const no = (perche: string): Response => { scrivi('avviso', 'accesso', perche); return c.redirect('/?accesso=no'); };
  if (!g || !chiuso) return no('Giro di accesso mancante o scaduto');
  let giro: { s: string; n: string; v: string; d: string; l?: string; q: number };
  try { giro = JSON.parse(ctx.cassaforte.apri(chiuso)) as typeof giro; } catch { return no('Giro di accesso illeggibile'); }
  const codice = c.req.query('code');
  if (!codice || c.req.query('state') !== giro.s || Date.now() - giro.q > 600_000) return no('Risposta di Google non corrispondente');

  const vero = g.emittente === 'https://accounts.google.com';
  const r = await fetch(vero ? 'https://oauth2.googleapis.com/token' : `${g.emittente}/token`, {
    method: 'POST', signal: AbortSignal.timeout(15_000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: codice, client_id: g.id, client_secret: g.segreto, redirect_uri: ritorno(ctx), grant_type: 'authorization_code', code_verifier: giro.v }),
  }).catch(() => null);
  if (!r?.ok) return no(`Google non ha confermato l'accesso (${r?.status ?? 'nessuna risposta'})`);
  const { id_token: token } = (await r.json()) as { id_token?: string };
  // Il token arriva direttamente da Google su HTTPS: per OpenID Connect questo sostituisce il controllo della firma.
  let io: Identita;
  try { io = JSON.parse(Buffer.from(token!.split('.')[1]!, 'base64url').toString('utf8')) as Identita; } catch { return no('Identità illeggibile'); }
  const emittenti = vero ? ['https://accounts.google.com', 'accounts.google.com'] : [g.emittente];
  if (!emittenti.includes(io.iss) || io.aud !== g.id || io.exp * 1000 < Date.now() || io.nonce !== giro.n || !io.sub) return no('Identità non valida');
  if (!io.email || io.email_verified !== true) return no('Email di Google non verificata');

  const email = io.email.toLowerCase();
  const ora = ctx.ora();
  const gia = await ctx.db.uno<{ id: string; ruolo: Ruolo; ruolo_scelto: string | null }>('select id, ruolo, ruolo_scelto from utenti where google_sub = $1', [io.sub]);
  let ruolo = ruoloDi(ctx, email, gia?.ruolo_scelto ?? null);
  // L'unico che gestisce resta tale anche rientrando: vedi allineaRuoli.
  if (gia?.ruolo === 'gestore' && ruolo !== 'gestore' && !(await ctx.db.uno(`select 1 as c from utenti where id <> $2 and ${GESTISCE} limit 1`, [ctx.cfg.gestori, gia.id]))) ruolo = 'gestore';
  // Chi gestisce entra sempre, anche con le iscrizioni chiuse: altrimenti potrebbe restare fuori da casa sua.
  if (!gia && ruolo !== 'gestore' && !(await accesa(ctx, 'REGISTRATION_ENABLED'))) { scrivi('info', 'accesso', 'Iscrizione rifiutata: sono chiuse'); return c.redirect('/?accesso=chiuse'); }
  const u = (await ctx.db.uno<{ id: string; nuovo: boolean }>(`insert into utenti (google_sub, email, nome, ruolo, ultimo_accesso, lingua) values ($1, $2, $3, $4, $5, $6)
    on conflict (google_sub) do update set email = excluded.email, nome = case when utenti.nome = '' then excluded.nome else utenti.nome end, ruolo = excluded.ruolo, ultimo_accesso = excluded.ultimo_accesso
    returning id, (xmax = 0) as nuovo`, [io.sub, email, (io.given_name ?? io.name ?? '').slice(0, 80), ruolo, ora, eLingua(giro.l) ? giro.l : linguaDa(c.req.header('accept-language'))]))!;
  if (u.nuovo) {
    // L'indirizzo con cui si entra è già verificato da Google: diventa il primo canale, così nessuna ricerca resta senza avvisi.
    await ctx.db.q(`insert into canali (utente_id, tipo, indirizzo, etichetta, stato, confermato_il) values ($1, 'email', $2, $2, 'attivo', $3) on conflict do nothing`, [u.id, email, ora]);
  }
  const gettone = casuale(32);
  await ctx.db.q('insert into sessioni (impronta, utente_id, creata_il, usata_il, scade_il, dispositivo) values ($1, $2, $3, $3, $4, $5)', [impronta(gettone), u.id, ora, new Date(ora.getTime() + GIORNI_SESSIONE * 86_400_000), nomeDispositivo(c.req.header('user-agent') ?? '')]);
  setCookie(c, nomeBiscotto(ctx), gettone, opzioni(ctx, GIORNI_SESSIONE * 86_400));
  return c.redirect(giro.d);
}

export async function esci(ctx: Contesto, c: Context): Promise<void> {
  const gettone = getCookie(c, nomeBiscotto(ctx));
  if (gettone) await ctx.db.q('delete from sessioni where impronta = $1', [impronta(gettone)]);
  deleteCookie(c, nomeBiscotto(ctx), { path: '/', secure: sicuro(ctx) });
}

// ── Sessioni ─────────────────────────────────────────────────────────────────────────────────────────────────

export const elencoSessioni = (ctx: Contesto, u: Utente): Promise<object[]> => ctx.db.q(`select id, dispositivo, creata_il as "creataIl", usata_il as "usataIl", id = $2::uuid as questa from sessioni where utente_id = $1 and scade_il > $3 order by usata_il desc limit 50`, [u.id, u.sessione, ctx.ora()]);

/** Chiude una sessione, o tutte le altre. Restituisce quante ne ha chiuse. */
export async function chiudiSessioni(ctx: Contesto, u: Utente, quale: string | 'altre' | 'tutte'): Promise<number> {
  const r = quale === 'tutte' ? await ctx.db.q('delete from sessioni where utente_id = $1 returning id', [u.id])
    : quale === 'altre' ? await ctx.db.q('delete from sessioni where utente_id = $1 and id is distinct from $2::uuid returning id', [u.id, u.sessione])
      : await ctx.db.q('delete from sessioni where utente_id = $1 and id = $2 returning id', [u.id, quale]);
  return r.length;
}
