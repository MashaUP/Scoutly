// Spedire le email di Scoutly con Gmail attraverso HTTPS: dove l'SMTP è chiuso (Railway sotto il piano Pro) è la strada senza costi.
// Chi gestisce apre questa pagina una volta, sceglie il Gmail di Scoutly e dà il permesso «inviare email». Google rilascia un permesso
// che resta cifrato nel database; non dà accesso alla posta in arrivo. Lo stesso client OAuth dell'accesso, con un indirizzo di ritorno in più.

import { createHash } from 'node:crypto';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { casuale } from '../cifra.ts';
import { scriviImpostazione, type Contesto } from '../contesto.ts';
import { scordaGettone } from '../avvisi/email-web.ts';
import { annotaGestione } from '../gestione/registro-azioni.ts';
import { scrivi } from '../registro.ts';
import { chi, mancaVerifica, type Utente } from './accesso.ts';

const GIRO = 'scoutly_gmail';
const PERMESSO = 'https://www.googleapis.com/auth/gmail.send';
const ritorno = (ctx: Contesto): string => `${ctx.cfg.url}/accesso/gmail/ritorno`;
const torna = (c: Context, esito: string): Response => c.redirect(`/gestione?servizi=${esito}#servizi`);

/** Solo chi gestisce, con la verifica fatta: è un'impostazione che tocca tutti. */
async function gestore(ctx: Contesto, c: Context): Promise<Utente | null> {
  const u = await chi(ctx, c);
  return u && u.ruolo === 'gestore' && !u.sospeso_il && !u.cestinato_il && !mancaVerifica(ctx, u) ? u : null;
}

export async function vaiDaGmail(ctx: Contesto, c: Context): Promise<Response> {
  const g = ctx.cfg.google;
  if (!g || ctx.cfg.modo === 'casa' || !(await gestore(ctx, c))) return torna(c, 'no');
  const giro = { s: casuale(18), v: casuale(48), q: Date.now() };
  setCookie(c, GIRO, ctx.cassaforte.chiudi(JSON.stringify(giro)), { httpOnly: true, secure: ctx.cfg.url.startsWith('https://'), sameSite: 'Lax', path: '/accesso', maxAge: 600 });
  const u = new URL('/o/oauth2/v2/auth', g.emittente);
  // `offline` e `consent`: serve il permesso che dura, e Google lo dà solo se la persona lo conferma di nuovo.
  u.search = new URLSearchParams({ client_id: g.id, redirect_uri: ritorno(ctx), response_type: 'code', scope: `openid email ${PERMESSO}`, state: giro.s, access_type: 'offline', prompt: 'consent select_account',
    code_challenge: createHash('sha256').update(giro.v).digest('base64url'), code_challenge_method: 'S256' }).toString();
  return c.redirect(u.href);
}

export async function tornaDaGmail(ctx: Contesto, c: Context): Promise<Response> {
  const g = ctx.cfg.google;
  const chiuso = getCookie(c, GIRO);
  deleteCookie(c, GIRO, { path: '/accesso' });
  const no = (perche: string): Response => { scrivi('avviso', 'gmail', perche); return torna(c, 'gmail-no'); };
  const io = await gestore(ctx, c);
  if (!g || !chiuso || !io) return no('Permesso di spedire: giro mancante o scaduto');
  let giro: { s: string; v: string; q: number };
  try { giro = JSON.parse(ctx.cassaforte.apri(chiuso)) as typeof giro; } catch { return no('Permesso di spedire: giro illeggibile'); }
  const codice = c.req.query('code');
  if (!codice || c.req.query('state') !== giro.s || Date.now() - giro.q > 600_000) return no('Permesso di spedire: risposta di Google non corrispondente');
  const r = await fetch(`${ctx.cfg.emailWeb.basi.google}/token`, {
    method: 'POST', signal: AbortSignal.timeout(15_000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: codice, client_id: g.id, client_secret: g.segreto, redirect_uri: ritorno(ctx), grant_type: 'authorization_code', code_verifier: giro.v }),
  }).catch(() => null);
  const j = r?.ok ? ((await r.json().catch(() => null)) as { refresh_token?: string; scope?: string; id_token?: string } | null) : null;
  if (!j) return no(`Permesso di spedire: Google ha risposto ${r?.status ?? 'niente'}`);
  // La persona può togliere la spunta al permesso: senza, le email non partirebbero.
  if (!j.scope?.split(' ').includes(PERMESSO)) return torna(c, 'gmail-permesso');
  let email = '';
  try { const i = JSON.parse(Buffer.from(j.id_token!.split('.')[1]!, 'base64url').toString('utf8')) as { email?: string; email_verified?: boolean; aud?: string }; if (i.aud === g.id && i.email_verified === true) email = (i.email ?? '').toLowerCase(); } catch { /* sotto */ }
  if (!j.refresh_token || !email) return no('Permesso di spedire: manca il permesso che dura, o l\'indirizzo');
  await scriviImpostazione(ctx, 'email_web', 'gmail');
  await scriviImpostazione(ctx, 'email_web_mittente', email);
  await scriviImpostazione(ctx, 'email_web_chiave', j.refresh_token, true);
  await scriviImpostazione(ctx, 'gmail_api_errore', null);
  scordaGettone();
  ctx.scordaServizi();
  await annotaGestione(ctx, ctx.db, { id: io.id, ruolo: io.ruolo }, 'servizi: email con Gmail', email);
  return torna(c, 'gmail-si');
}
