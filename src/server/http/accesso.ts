// Chi sta usando Scoutly. Online si entra con Google; in casa c'è una persona sola, quella davanti al computer.

import { createHash } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { casuale, impronta } from '../cifra.ts';
import type { Contesto } from '../contesto.ts';
import { scrivi } from '../registro.ts';
import { fusoValido } from '../../condiviso/orari.ts';

export type Utente = {
  id: string; email: string; nome: string; ruolo: 'utente' | 'gestore'; fuso: string; orari: number[]; intervallo: number; silenzio_da: number | null; silenzio_a: number | null; fonti_spente: string[]; indirizzo_subito: string;
  notifiche_ferme_fino: Date | null; riepilogo_ora: number | null; avvisa_ribassi: boolean;
};
export type Variabili = { Variables: { utente: Utente } };

const GIORNI_SESSIONE = 60;
const CAMPI = 'u.id, u.email, u.nome, u.ruolo, u.fuso, u.orari, u.intervallo, u.silenzio_da, u.silenzio_a, u.fonti_spente, u.indirizzo_subito, u.notifiche_ferme_fino, u.riepilogo_ora, u.avvisa_ribassi';

const sicuro = (ctx: Contesto): boolean => ctx.cfg.url.startsWith('https://');
const nomeBiscotto = (ctx: Contesto): string => (sicuro(ctx) ? '__Host-scoutly' : 'scoutly');
const opzioni = (ctx: Contesto, secondi: number): Parameters<typeof setCookie>[3] => ({ httpOnly: true, secure: sicuro(ctx), sameSite: 'Lax', path: '/', maxAge: secondi });

export async function utenteDiCasa(ctx: Contesto): Promise<Utente> {
  const u = await ctx.db.uno<Utente>(`select ${CAMPI} from utenti u order by creato_il limit 1`);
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
  const r = await ctx.db.uno<Utente & { usata_il: Date }>(`select ${CAMPI}, s.usata_il from sessioni s join utenti u on u.id = s.utente_id where s.impronta = $1 and s.scade_il > $2`, [impronta(gettone), ora]);
  if (!r) return null;
  if (ora.getTime() - r.usata_il.getTime() > 3600_000) {
    await ctx.db.q('update sessioni set usata_il = $2, scade_il = $3 where impronta = $1', [impronta(gettone), ora, new Date(ora.getTime() + GIORNI_SESSIONE * 86_400_000)]);
    await ctx.db.q('update utenti set ultimo_accesso = $2 where id = $1', [r.id, ora]);
    setCookie(c, nomeBiscotto(ctx), gettone, opzioni(ctx, GIORNI_SESSIONE * 86_400));
  }
  return r;
}

export const serveUtente = (ctx: Contesto): MiddlewareHandler<Variabili> => async (c, avanti) => {
  const u = await chi(ctx, c);
  if (!u) return c.json({ errore: 'Entra per continuare.' }, 401);
  c.set('utente', u);
  return avanti();
};

export const soloGestore: MiddlewareHandler<Variabili> = async (c, avanti) => {
  if (c.get('utente').ruolo !== 'gestore') return c.json({ errore: 'Può farlo solo chi gestisce Scoutly.' }, 403);
  return avanti();
};

// ── Google ───────────────────────────────────────────────────────────────────────────────────────────────────

const GIRO = 'scoutly_giro';
const ritorno = (ctx: Contesto): string => `${ctx.cfg.url}/accesso/google/ritorno`;
/** Solo percorsi interni: un «verso» esterno porterebbe chi entra su un altro sito. */
export const versoSicuro = (v: string | undefined): string => (v && /^\/(?![/\\])[\w\-./?=&%]*$/.test(v) ? v : '/');

export function vaiDaGoogle(ctx: Contesto, c: Context): Response {
  const g = ctx.cfg.google;
  if (!g) return c.redirect('/');
  const verifica = casuale(48);
  const giro = { s: casuale(18), n: casuale(18), v: verifica, d: versoSicuro(c.req.query('verso')) };
  setCookie(c, GIRO, ctx.cassaforte.chiudi(JSON.stringify({ ...giro, q: Date.now() })), { ...opzioni(ctx, 600), path: '/accesso' });
  const u = new URL('/o/oauth2/v2/auth', g.emittente);
  u.search = new URLSearchParams({
    client_id: g.id, redirect_uri: ritorno(ctx), response_type: 'code', scope: 'openid email profile', state: giro.s, nonce: giro.n,
    code_challenge: createHash('sha256').update(verifica).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account',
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
  let giro: { s: string; n: string; v: string; d: string; q: number };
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
  const ruolo = ctx.cfg.gestori.includes(email) ? 'gestore' : 'utente';
  const ora = ctx.ora();
  const u = (await ctx.db.uno<{ id: string; nuovo: boolean }>(`insert into utenti (google_sub, email, nome, ruolo, ultimo_accesso) values ($1, $2, $3, $4, $5)
    on conflict (google_sub) do update set email = excluded.email, nome = case when utenti.nome = '' then excluded.nome else utenti.nome end, ruolo = excluded.ruolo, ultimo_accesso = excluded.ultimo_accesso
    returning id, (xmax = 0) as nuovo`, [io.sub, email, (io.given_name ?? io.name ?? '').slice(0, 80), ruolo, ora]))!;
  if (u.nuovo) {
    // L'indirizzo con cui si entra è già verificato da Google: diventa il primo canale, così nessuna ricerca resta senza avvisi.
    await ctx.db.q(`insert into canali (utente_id, tipo, indirizzo, etichetta, stato, confermato_il) values ($1, 'email', $2, $2, 'attivo', $3) on conflict do nothing`, [u.id, email, ora]);
  }
  const gettone = casuale(32);
  await ctx.db.q('insert into sessioni (impronta, utente_id, creata_il, usata_il, scade_il) values ($1, $2, $3, $3, $4)', [impronta(gettone), u.id, ora, new Date(ora.getTime() + GIORNI_SESSIONE * 86_400_000)]);
  setCookie(c, nomeBiscotto(ctx), gettone, opzioni(ctx, GIORNI_SESSIONE * 86_400));
  return c.redirect(giro.d);
}

export async function esci(ctx: Contesto, c: Context): Promise<void> {
  const gettone = getCookie(c, nomeBiscotto(ctx));
  if (gettone) await ctx.db.q('delete from sessioni where impronta = $1', [impronta(gettone)]);
  deleteCookie(c, nomeBiscotto(ctx), { path: '/', secure: sicuro(ctx) });
}
