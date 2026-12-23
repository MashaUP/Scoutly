// Il palco delle prove nel browser: Scoutly vero (server, lavoro in sottofondo, interfaccia costruita) con i servizi finti.

import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { serve, type ServerType } from '@hono/node-server';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { mondo, Orologio, type Mondo } from '../aiuti.ts';
import { GoogleFinto } from '../finti/google.ts';
import { avviaLavoro } from '../../src/server/lavoro.ts';
import { creaApp } from '../../src/server/http/app.ts';

/** Un orologio che cammina da solo ma si può spostare: il server e la pagina devono vedere la stessa ora. */
class OrologioVivo extends Orologio {
  #scarto: number;
  constructor(iso: string) { super(iso); this.#scarto = Date.parse(iso) - Date.now(); Object.defineProperty(this, 't', { get: () => Date.now() + this.#scarto, set: (v: number) => { this.#scarto = v - Date.now(); } }); }
}

export const portaLibera = (): Promise<number> => new Promise((bene, male) => {
  const s = createServer();
  s.once('error', male);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => bene(port)); });
});

export function trovaChromium(): string {
  const dato = process.env.CHROMIUM;
  if (dato) return dato;
  const radici = [process.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers', `${process.env.HOME}/.cache/ms-playwright`, `${process.env.LOCALAPPDATA}\\ms-playwright`].filter((x): x is string => Boolean(x) && existsSync(x!));
  for (const r of radici) {
    for (const d of readdirSync(r).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) {
      for (const f of ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) if (existsSync(`${r}/${d}/${f}`)) return `${r}/${d}/${f}`;
    }
  }
  for (const f of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe']) if (existsSync(f)) return f;
  throw new Error('Non trovo Chromium: installalo con «npx playwright install chromium» o indica CHROMIUM.');
}

export type Palco = Mondo & {
  url: string; google: GoogleFinto; browser: Browser;
  /** Una finestra nuova, come un'altra persona o un altro dispositivo. */
  finestra: (o?: { larghezza?: number; altezza?: number; telefono?: boolean; prima?: (c: BrowserContext) => Promise<void> }) => Promise<{ pagina: Page; contesto: BrowserContext; errori: string[] }>;
  /** Entra con Google. La visita guidata del primo accesso si salta, tranne nella prova che la guarda. */
  entra: (p: Page, o?: { visita?: boolean }) => Promise<void>;
  smonta: () => Promise<void>;
};

export async function palco(o: { modo?: 'casa' | 'server'; quando?: string; env?: Record<string, string>; lavoro?: boolean } = {}): Promise<Palco> {
  if (!existsSync(fileURLToPath(new URL('../../sito/index.html', import.meta.url)))) throw new Error('Prima costruisci l\'interfaccia: npm run build');
  const porta = await portaLibera();
  const google = await new GoogleFinto().apri();
  const url = `http://localhost:${porta}`;
  const quando = o.quando ?? new Date().toISOString();
  const m = await mondo({ modo: o.modo ?? 'server', quando, orologio: new OrologioVivo(quando), env: { PORTA: String(porta), SCOUTLY_URL: url, GOOGLE_EMITTENTE: google.base, VINTED_INTERVALLO_SEC: '0', EBAY_INTERVALLO_SEC: '0', SUBITO_INTERVALLO_SEC: '0', ...o.env } });
  const server = await new Promise<ServerType>((r) => { const s = serve({ fetch: creaApp(m.ctx).fetch, port: porta, hostname: '127.0.0.1' }, () => r(s)); });
  const lavoro = o.lavoro === false ? null : avviaLavoro(m.ctx);
  const browser = await chromium.launch({ executablePath: trovaChromium() });
  return {
    ...m, url, google, browser,
    finestra: async (f = {}) => {
      const contesto = await browser.newContext({ locale: 'it-IT', timezoneId: 'Europe/Rome', viewport: { width: f.larghezza ?? (f.telefono ? 390 : 1440), height: f.altezza ?? (f.telefono ? 844 : 900) }, ...(f.telefono ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
      // Nessuna prova esce su Internet: le foto di Vinted sono disegnate qui.
      await contesto.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => (r.request().resourceType() === 'image' ? r.fulfill({ contentType: 'image/svg+xml', body: fotoFinta(r.request().url()) }) : r.abort()));
      await f.prima?.(contesto);
      const pagina = await contesto.newPage();
      if (process.env.E2E_ATTESA) pagina.setDefaultTimeout(Number(process.env.E2E_ATTESA));
      if (o.quando) await pagina.clock.setSystemTime(m.orologio.ora());
      const errori: string[] = [];
      pagina.on('pageerror', (e) => errori.push(`pagina: ${e.message}`));
      pagina.on('console', (c) => { if (c.type() === 'error' && !/Failed to load resource/.test(c.text())) errori.push(`console: ${c.text()}`); });
      return { pagina, contesto, errori };
    },
    entra: async (p, f = {}) => {
      await p.goto(url);
      await p.getByRole('link', { name: 'Entra con Google' }).first().click();
      await p.getByRole('heading', { level: 1, name: /Ciao/ }).waitFor();
      const via = p.getByRole('button', { name: 'Salta la visita' });
      if (!f.visita && await via.count()) { await via.click(); await via.waitFor({ state: 'detached' }); }
    },
    smonta: async () => {
      await browser.close();
      await lavoro?.ferma();
      await new Promise<void>((r) => { server.close(() => r()); (server as { closeAllConnections?: () => void }).closeAllConnections?.(); });
      await google.chiudi();
      await m.chiudi();
    },
  };
}

/** Una «foto» inventata, diversa per ogni indirizzo: nessuna immagine vera nelle prove. */
export function fotoFinta(url: string): string {
  const n = [...url].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const [tinta, forma] = [n % 360, new URL(url).searchParams.get('forma') ?? ['scatola', 'telefono', 'scarpa'][n % 3]];
  const fondo = `hsl(${(tinta + 40) % 360} 24% 84%)`;
  const c = `hsl(${tinta} 46% 42%)`;
  const s = `hsl(${tinta} 50% 30%)`;
  const corpo = forma === 'telefono' ? `<rect x="98" y="70" width="114" height="236" rx="20" fill="${s}"/><rect x="106" y="78" width="98" height="220" rx="13" fill="${c}"/><rect x="138" y="88" width="34" height="9" rx="4" fill="${s}"/>`
    : forma === 'scarpa' ? `<path d="M52 258c-4-34 12-74 40-98l34 22c20 26 58 40 98 44 26 3 40 14 40 36v10H52z" fill="${c}"/><path d="M52 262h212v18a10 10 0 0 1-10 10H62a10 10 0 0 1-10-10z" fill="#f6f3ee"/><path d="M118 190l22-16m-6 30 22-16m-4 26 20-14" stroke="#f6f3ee" stroke-width="5" stroke-linecap="round"/>`
      : `<path d="M62 132 168 100l84 30v138l-92 42-98-40z" fill="${s}"/><path d="M62 132l98 34v144l-98-40z" fill="${c}"/><path d="M160 166l92-36v138l-92 42z" fill="${s}"/><circle cx="110" cy="212" r="24" fill="${fondo}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="310" height="430" viewBox="0 0 310 430"><rect width="310" height="430" fill="${fondo}"/><rect y="300" width="310" height="130" fill="hsl(${(tinta + 40) % 360} 20% 76%)"/><g transform="translate(0 24)">${corpo}</g></svg>`;
}

const CARTELLA = process.env.FOTO ?? '';
/** Con FOTO=cartella salva quello che si vede: serve a guardare l'interfaccia, non a decidere se la prova passa. */
export async function foto(p: Page, nome: string, intera = false): Promise<void> {
  if (!CARTELLA) return;
  mkdirSync(CARTELLA, { recursive: true });
  await p.screenshot({ path: `${CARTELLA}/${nome}.png`, fullPage: intera, animations: 'disabled' });
}

/** Niente deve uscire di lato: lo scorrimento orizzontale è sempre un errore. */
export const sborda = (p: Page): Promise<string[]> => p.evaluate(() => {
  const largo = document.documentElement.clientWidth;
  // Anche dentro una finestra, che taglia quello che esce senza far comparire la barra di scorrimento. Quello che scorre apposta non conta.
  return [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > largo + 1 && !e.closest('.scorri, .linguette, .solo-voce, .salta, .onda, .pannello-menu, .barra-azioni'); }).slice(0, 5).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)}>${largo}`);
});
