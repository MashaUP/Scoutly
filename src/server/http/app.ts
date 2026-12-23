// Il sito: sicurezza, API, pagine. L'interfaccia è un'app sola, costruita in `sito/`.
// Ogni richiesta ha un numero: sta nella risposta (x-request-id), negli errori mostrati e in ogni riga del registro che la riguarda.

import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { disiscrivi } from '../avvisi/canali.ts';
import { ErroreTelegram } from '../avvisi/telegram.ts';
import { annota, leggiImpostazione, type Contesto } from '../contesto.ts';
import { turnoAttuale } from '../gestione/turni.ts';
import type { Lavoro } from '../lavoro.ts';
import { ErroreRichiesta } from '../motore/errori.ts';
import { conRichiesta, richiestaAttuale } from '../registro.ts';
import { tornaDaGoogle, vaiDaGoogle } from './accesso.ts';
import { secchiello } from './aiuti.ts';
import { creaApi } from './api.ts';
import { tornaDaGmail, vaiDaGmail } from './posta-google.ts';

const RADICE = fileURLToPath(new URL('../../../', import.meta.url));
const SITO = join(RADICE, 'sito');
const TIPI: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const CSP = ['default-src \'self\'', 'script-src \'self\'', 'style-src \'self\'', 'img-src \'self\' data: https://*.vinted.net https://*.ebayimg.com https://images.sbito.it', 'font-src \'self\'', 'connect-src \'self\'', 'worker-src \'self\'', 'manifest-src \'self\'', 'frame-ancestors \'none\'', 'base-uri \'none\'', 'form-action \'self\'', 'object-src \'none\''].join('; ');

/** Un numero di richiesta che arriva da fuori si tiene solo se è innocuo: finisce nei registri. */
const idValido = (v: string | undefined): string | null => (v && /^[\w-]{8,64}$/.test(v) ? v : null);

const MINUTI_AVVIO = 2;
/** Pronto a servire: database, e qualcuno che lavora in sottofondo (questo processo o quello che ha il turno). Durante un cambio di versione non si blocca. */
async function pronto(ctx: Contesto, lavoro: Lavoro | null): Promise<{ ok: boolean; componenti: Record<string, string> }> {
  const componenti: Record<string, string> = {};
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([ctx.db.uno('select 1 as c'), new Promise((_, no) => { timer = setTimeout(() => no(new Error('lento')), 3000); })]);
    componenti.database = 'ok';
  } catch { return { ok: false, componenti: { database: 'non risponde' } }; } finally { clearTimeout(timer); }
  const battito = await leggiImpostazione(ctx, 'battito');
  const vivo = battito !== null && ctx.ora().getTime() - Date.parse(battito) < 120_000;
  const turno = await turnoAttuale(ctx, 'lavoro');
  const giovane = process.uptime() < MINUTI_AVVIO * 60;
  componenti.scheduler = vivo ? 'ok' : giovane ? 'in avvio' : 'fermo';
  componenti.lavoratore = lavoro?.alLavoro() ? 'ok' : turno?.vivo ? 'ok (un altro processo)' : giovane ? 'in avvio' : 'fermo';
  return { ok: componenti.scheduler !== 'fermo' && componenti.lavoratore !== 'fermo', componenti };
}

export function creaApp(ctx: Contesto, lavoro: Lavoro | null = null): Hono {
  const app = new Hono();
  const origine = ctx.cfg.url;
  const casa = ctx.cfg.modo === 'casa';
  const host = new URL(origine).host;
  const letture = secchiello(600, 60_000);
  const scritture = secchiello(120, 60_000);
  const ingressi = secchiello(30, 60_000);

  app.use('*', async (c, avanti) => {
    const id = idValido(c.req.header('x-request-id')) ?? randomUUID();
    await conRichiesta(id, avanti);
    c.res.headers.set('x-request-id', id);
  });
  // Testi e script compressi: su una rete lenta la prima apertura dimezza. Immagini e font lo sono già.
  app.use('*', compress());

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
    // Lo stesso per le notifiche di WhatsApp, che sono firmate da Meta.
    const daFuori = c.req.method === 'POST' && (c.req.path === '/api/ebay/notifiche' || c.req.path === '/api/whatsapp');
    if (scrive && !daFuori && c.req.header('origin') !== origine && !(casa && c.req.header('origin') === origine.replace('localhost', '127.0.0.1'))) return c.json({ errore: 'Richiesta da un altro sito.' }, 403);
    if (!(scrive ? scritture : letture)(chi)) { c.header('retry-after', '60'); return c.json({ errore: 'Troppe richieste insieme: aspetta un minuto.' }, 429); }
    return avanti();
  });
  // Quanto può essere grande quello che arriva: un file di dati o un'immagine sì, un fiume no.
  const troppo = (c: Context): Response => c.json({ errore: 'Quello che hai mandato è troppo grande.' }, 413);
  const grande = bodyLimit({ maxSize: 12 * 1024 * 1024, onError: troppo });
  const piccolo = bodyLimit({ maxSize: 512 * 1024, onError: troppo });
  const GRANDI = new Set(['/api/io/importa', '/api/segnalazioni', '/api/ricerca-immagine']);
  app.use('/api/*', (c, avanti) => (GRANDI.has(c.req.path) ? grande : piccolo)(c, avanti));
  app.route('/api', creaApi(ctx));
  app.all('/api/*', (c) => c.json({ errore: 'Non trovato.' }, 404));

  app.use('/accesso/*', async (c, avanti) => {
    if (!ingressi((c.req.header('x-forwarded-for') ?? 'locale').split(',').pop()!.trim())) return c.text('Troppi tentativi: aspetta un minuto.', 429);
    return avanti();
  });
  app.get('/accesso/google', (c) => vaiDaGoogle(ctx, c));
  app.get('/accesso/google/ritorno', (c) => tornaDaGoogle(ctx, c));
  // Il permesso di spedire con Gmail, dato una volta da chi gestisce.
  app.get('/accesso/gmail', (c) => vaiDaGmail(ctx, c));
  app.get('/accesso/gmail/ritorno', (c) => tornaDaGmail(ctx, c));

  // Il pulsante «Annulla iscrizione» di Gmail: una POST senza pagina.
  app.post('/disiscrivi/:b', async (c) => { await disiscrivi(ctx, c.req.param('b')); return c.text('Fatto'); });

  // health: il processo risponde. ready: può lavorare davvero (database, scheduler, lavoratore). salute: il controllo di sempre, usato dal deploy.
  app.get('/health', (c) => c.json({ ok: true, versione: ctx.versione, daSecondi: Math.round(process.uptime()) }, 200, { 'cache-control': 'no-store' }));
  app.get('/ready', async (c) => { const p = await pronto(ctx, lavoro); return c.json({ ...p, versione: ctx.versione }, p.ok ? 200 : 503, { 'cache-control': 'no-store' }); });
  app.get('/salute', async (c) => { await ctx.db.uno('select 1 as c'); return c.json({ ok: true, versione: ctx.versione }); });
  for (const f of ['version.json', 'links.json']) {
    app.get(`/${f}`, async (c) => c.body(await readFile(join(RADICE, f), 'utf8'), 200, { 'content-type': TIPI['.json']!, 'cache-control': 'no-cache' }));
  }
  app.get('/robots.txt', (c) => c.text('User-agent: *\nDisallow: /api/\nDisallow: /a/\nDisallow: /conferma/\nDisallow: /disiscrivi/\nDisallow: /condiviso/\nDisallow: /accesso/\nAllow: /\n'));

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
    const richiesta = richiestaAttuale();
    await annota(ctx, 'web', e);
    const messaggio = e instanceof ErroreTelegram ? `Telegram ha risposto: ${e.message}.` : /EAUTH|ESOCKET|ECONNECTION|ETIMEDOUT|EENVELOPE/.test((e as { code?: string }).code ?? '') ? 'L\'email non è partita: controlla la configurazione della posta.' : 'Qualcosa non ha funzionato. Riprova; se succede ancora, copia il report dalle Impostazioni.';
    return c.req.path.startsWith('/api/') ? c.json({ errore: messaggio, ...(richiesta ? { richiesta } : {}) }, 500) : c.text(messaggio, 500);
  });
  return app;
}
