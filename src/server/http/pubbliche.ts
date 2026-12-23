// Le rotte senza accesso: i link nelle email, le notifiche che arrivano da eBay e da Meta, lo stato del servizio per la pagina di benvenuto.

import { createHash } from 'node:crypto';
import type { Context, Hono } from 'hono';
import { confermaLink, disiscrivi } from '../avvisi/canali.ts';
import { firmaValida, riceviWhatsApp } from '../avvisi/whatsapp.ts';
import type { Contesto } from '../contesto.ts';
import { accesa, servizio } from '../gestione/bandiere.ts';
import { conservazione } from '../gestione/conservazione.ts';
import { manutenzioniPubbliche } from '../gestione/comunicazioni.ts';
import { escludiParola, nonCentra, trovato } from '../motore/azioni.ts';
import { ErroreRichiesta } from '../motore/errori.ts';
import type { Variabili } from './accesso.ts';
import { corpo, testo } from './aiuti.ts';

export function rottePubbliche(ctx: Contesto, api: Hono<Variabili>): void {
  const biglietto = async (c: Context): Promise<{ b: Record<string, unknown>; dati: Record<string, string> }> => {
    const b = await corpo(c);
    const dati = ctx.cassaforte.verifica(testo(b.biglietto, 600));
    if (dati?.t !== 'r' || !dati.r) throw new ErroreRichiesta('Questo link è scaduto o non è completo.', 410);
    return { b, dati };
  };
  api.get('/pubblico/info', async (c) => {
    const s = await ctx.servizi();
    return c.json({
      modo: ctx.cfg.modo, contatto: ctx.cfg.contatto, versione: ctx.versione, iscrizioni: await accesa(ctx, 'REGISTRATION_ENABLED'), servizio: await servizio(ctx), manutenzioni: await manutenzioniPubbliche(ctx),
      // Per la pagina Privacy: i tempi veri e i soli servizi esterni che questo Scoutly usa davvero.
      conservazione: await conservazione(ctx), esterni: { google: ctx.cfg.google !== null, telegram: s.telegram !== null, gruppi: s.telegramApp !== null, posta: s.gmail !== null, email: s.emailWeb?.fornitore ?? (s.gmail && !s.gmailSoloLettura ? 'gmail' : null), whatsapp: s.whatsapp !== null && (await accesa(ctx, 'WHATSAPP_ENABLED')), ebay: s.ebay !== null, copie: ctx.cfg.copie.s3 ? new URL(ctx.cfg.copie.s3.indirizzo).hostname : null, assistente: ctx.cfg.assistente && (await accesa(ctx, 'AI_ASSISTANT_ENABLED')) ? new URL(ctx.cfg.assistente.indirizzo).host : null },
    });
  });
  // Cancellazione degli account eBay (obbligatoria per avere le chiavi). Scoutly non conserva dati degli utenti di eBay:
  // alla notifica risponde che l'ha ricevuta e non deve cancellare niente. La verifica: SHA-256 di codice + token + indirizzo.
  const endpointEbay = `${ctx.cfg.url}/api/ebay/notifiche`;
  api.get('/ebay/notifiche', async (c) => {
    const codice = testo(c.req.query('challenge_code'), 200);
    const token = (await ctx.servizi()).ebayVerifica;
    if (!codice || !token) throw new ErroreRichiesta(token ? 'Manca challenge_code.' : 'Il codice di verifica per eBay non è ancora impostato.', token ? 400 : 503);
    return c.json({ challengeResponse: createHash('sha256').update(codice).update(token).update(endpointEbay).digest('hex') });
  });
  api.post('/ebay/notifiche', async (c) => {
    await c.req.text().catch(() => '');
    return c.body(null, 204);
  });
  // WhatsApp: Meta verifica l'indirizzo con un codice scelto da chi gestisce, poi manda gli esiti e le risposte, firmati.
  api.get('/whatsapp', async (c) => {
    const w = (await ctx.servizi()).whatsapp;
    if (!w?.verifica || c.req.query('hub.mode') !== 'subscribe' || c.req.query('hub.verify_token') !== w.verifica) return c.text('No', 403);
    return c.text(testo(c.req.query('hub.challenge'), 200));
  });
  api.post('/whatsapp', async (c) => {
    const w = (await ctx.servizi()).whatsapp;
    const grezzo = await c.req.text();
    // Senza il segreto dell'app la firma non si può controllare: in quel caso non si accetta niente.
    if (!w?.segretoApp || !firmaValida(w.segretoApp, grezzo, c.req.header('x-hub-signature-256'))) return c.text('No', 403);
    let n: unknown;
    try { n = JSON.parse(grezzo); } catch { return c.text('No', 400); }
    await riceviWhatsApp(ctx, n as Parameters<typeof riceviWhatsApp>[1]);
    return c.text('ok');
  });
  api.post('/pubblico/conferma', async (c) => c.json({ indirizzo: await confermaLink(ctx, testo((await corpo(c)).biglietto, 600)) }));
  api.post('/pubblico/disiscrivi', async (c) => c.json({ indirizzo: await disiscrivi(ctx, testo((await corpo(c)).biglietto, 600)) }));
  api.post('/pubblico/annuncio', async (c) => { const r = await trovato(ctx, null, (await biglietto(c)).dati.r!); return c.json({ titolo: r.titolo, ricerca: r.ricerca, segnato: r.non_centra_il !== null }); });
  api.post('/pubblico/non-centra', async (c) => c.json(await nonCentra(ctx, null, (await biglietto(c)).dati.r!)));
  api.post('/pubblico/escludi', async (c) => { const { b, dati } = await biglietto(c); return c.json(await escludiParola(ctx, null, dati.r!, testo(b.parola, 60))); });
}
