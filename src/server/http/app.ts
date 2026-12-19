// Il sito: sicurezza, API, pagine. L'interfaccia è un'app sola, costruita in `sito/`.

import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { disiscrivi } from '../avvisi/canali.ts';
import { ErroreTelegram } from '../avvisi/telegram.ts';
import { annota, type Contesto } from '../contesto.ts';
import { ErroreRichiesta } from '../motore/ricerche.ts';
import { tornaDaGoogle, vaiDaGoogle } from './accesso.ts';
import { creaApi } from './api.ts';

const RADICE = fileURLToPath(new URL('../../../', import.meta.url));
const SITO = join(RADICE, 'sito');
const TIPI: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const CSP = ['default-src \'self\'', 'script-src \'self\'', 'style-src \'self\'', 'img-src \'self\' data: https://*.vinted.net https://*.ebayimg.com https://images.sbito.it', 'font-src \'self\'', 'connect-src \'self\'', 'worker-src \'self\'', 'manifest-src \'self\'', 'frame-ancestors \'none\'', 'base-uri \'none\'', 'form-action \'self\'', 'object-src \'none\''].join('; ');

/** Secchiello di richieste per persona o indirizzo: ferma le raffiche, non l'uso normale. */
function limite(massimo: number, finestraMs: number): (chiave: string) => boolean {
  const viste = new Map<string, { n: number; fine: number }>();
  return (chiave) => {
    const ora = Date.now();
    if (viste.size > 5000) for (const [k, v] of viste) if (v.fine < ora) viste.delete(k);
    const v = viste.get(chiave);
    if (!v || v.fine < ora) { viste.set(chiave, { n: 1, fine: ora + finestraMs }); return true; }
    return ++v.n <= massimo;
  };
}

export function creaApp(ctx: Contesto): Hono {
  const app = new Hono();
  const origine = ctx.cfg.url;
  const casa = ctx.cfg.modo === 'casa';
  const host = new URL(origine).host;
  const letture = limite(600, 60_000);
  const scritture = limite(120, 60_000);
  const ingressi = limite(30, 60_000);

  app.use('*', async (c, avanti) => {
    // In casa non c'è accesso: un sito qualsiasi non deve poter raggiungere Scoutly facendosi passare per localhost.
    if (casa && ![host, host.replace('localhost', '127.0.0.1')].includes(c.req.header('host') ?? '')) return c.text('Apri Scoutly da ' + origine, 421);
    await avanti();
    const h = c.res.headers;
    h.set('content-security-policy', CSP);
    h.set('x-content-type-options', 'nosniff');
    h.set('referrer-policy', 'no-referrer');
    h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    h.set('cross-origin-opener-policy', 'same-origin');
    if (origine.startsWith('https://')) h.set('strict-transport-security', 'max-age=31536000');
    if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/accesso/')) h.set('cache-control', 'no-store');
    return undefined;
  });

  app.use('/api/*', async (c, avanti) => {
    const chi = (c.req.header('x-forwarded-for') ?? '').split(',').pop()!.trim() || 'locale';
    const scrive = !['GET', 'HEAD'].includes(c.req.method);
    // Le modifiche si accettano solo dalle pagine di Scoutly. Eccezione: la notifica di eBay sulla cancellazione degli account,
    // che arriva dai server di eBay e non cambia niente (Scoutly non conserva dati degli utenti di eBay).
    const daEbay = c.req.method === 'POST' && c.req.path === '/api/ebay/notifiche';
    if (scrive && !daEbay && c.req.header('origin') !== origine && !(casa && c.req.header('origin') === origine.replace('localhost', '127.0.0.1'))) return c.json({ errore: 'Richiesta da un altro sito.' }, 403);
    if (!(scrive ? scritture : letture)(chi)) return c.json({ errore: 'Troppe richieste insieme: aspetta un minuto.' }, 429);
    return avanti();
  });
  app.route('/api', creaApi(ctx));
  app.all('/api/*', (c) => c.json({ errore: 'Non trovato.' }, 404));

  app.use('/accesso/*', async (c, avanti) => {
    if (!ingressi((c.req.header('x-forwarded-for') ?? 'locale').split(',').pop()!.trim())) return c.text('Troppi tentativi: aspetta un minuto.', 429);
    return avanti();
  });
  app.get('/accesso/google', (c) => vaiDaGoogle(ctx, c));
  app.get('/accesso/google/ritorno', (c) => tornaDaGoogle(ctx, c));

  // Il pulsante «Annulla iscrizione» di Gmail: una POST senza pagina.
  app.post('/disiscrivi/:b', async (c) => { await disiscrivi(ctx, c.req.param('b')); return c.text('Fatto'); });

  app.get('/salute', async (c) => { await ctx.db.uno('select 1 as c'); return c.json({ ok: true, versione: ctx.versione }); });
  for (const f of ['version.json', 'links.json']) {
    app.get(`/${f}`, async (c) => c.body(await readFile(join(RADICE, f), 'utf8'), 200, { 'content-type': TIPI['.json']!, 'cache-control': 'no-cache' }));
  }
  app.get('/robots.txt', (c) => c.text('User-agent: *\nDisallow: /api/\nDisallow: /a/\nDisallow: /conferma/\nDisallow: /disiscrivi/\nAllow: /\n'));

  app.get('*', async (c) => {
    let chiesto: string;
    try { chiesto = decodeURIComponent(c.req.path); } catch { return c.text('Indirizzo non valido', 400); }
    // Su Windows le barre sono al contrario: dentro il programma restano sempre «/».
    const percorso = normalize(chiesto).replace(/\\/g, '/').replace(/^(?:\/|\.\.)+/, '');
    const file = join(SITO, percorso);
    // Solo le estensioni conosciute sono file: anche i link delle email hanno un punto dentro, prima della firma.
    const tipo = TIPI[extname(file)];
    if (percorso && file.startsWith(SITO) && tipo) {
      const s = await stat(file).catch(() => null);
      if (!s?.isFile()) return c.text('Non trovato', 404);
      const fisso = percorso.startsWith('assets/');
      return c.body(Readable.toWeb(createReadStream(file)) as ReadableStream, 200, { 'content-type': tipo, 'content-length': String(s.size), 'cache-control': fisso ? 'public, max-age=31536000, immutable' : 'no-cache' });
    }
    const pagina = await readFile(join(SITO, 'index.html'), 'utf8').catch(() => null);
    return pagina ? c.html(pagina, 200, { 'cache-control': 'no-cache' }) : c.text('L\'interfaccia non è ancora costruita: esegui «npm run build».', 503);
  });

  app.onError(async (e, c) => {
    if (e instanceof ErroreRichiesta) return c.json({ errore: e.message }, e.stato as 400);
    await annota(ctx, 'web', e);
    const messaggio = e instanceof ErroreTelegram ? `Telegram ha risposto: ${e.message}.` : /EAUTH|ESOCKET|ECONNECTION|ETIMEDOUT|EENVELOPE/.test((e as { code?: string }).code ?? '') ? 'L\'email non è partita: controlla la configurazione della posta.' : 'Qualcosa non ha funzionato. Riprova; se succede ancora, copia il report dalle Impostazioni.';
    return c.req.path.startsWith('/api/') ? c.json({ errore: messaggio }, 500) : c.text(messaggio, 500);
  });
  return app;
}
