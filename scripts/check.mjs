// Controlli del repository: versioni, formati, segreti e promesse del progetto. Si ferma al primo giro con tutto l'elenco dei problemi.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const RADICE = join(import.meta.dirname, '..');
const guai = [];
const no = (dove, cosa) => guai.push(`${dove}: ${cosa}`);
const leggi = (f) => readFileSync(join(RADICE, f), 'utf8');

const SALTA = new Set(['node_modules', 'dist', 'sito', 'dati', '.git']);
const tutti = [];
(function giro(cartella) {
  for (const n of readdirSync(cartella)) {
    if (SALTA.has(n)) continue;
    const p = join(cartella, n);
    if (statSync(p).isDirectory()) giro(p); else tutti.push(relative(RADICE, p).replace(/\\/g, '/'));
  }
})(RADICE);
const testi = tutti.filter((f) => /\.(?:ts|tsx|js|mjs|cjs|json|html|css|md|yml|yaml|sql|sh|cmd|webmanifest|txt|esempio)$|Caddyfile$|Dockerfile$/.test(f));
const JSON_DI = new Map();
for (const f of testi.filter((x) => /\.(?:json|webmanifest)$/.test(x) && x !== 'tsconfig.json')) {
  try { JSON_DI.set(f, JSON.parse(leggi(f))); } catch (e) { no(f, `JSON non valido (${e.message})`); }
}

// ── Versioni: la fonte è version.json ────────────────────────────────────────────────────────────────────────
const v = JSON_DI.get('version.json') ?? {};
const versione = v.version ?? '';
if (!/^\d+\.\d+\.\d+$/.test(versione)) no('version.json', `«version» deve essere x.y.z, è «${versione}»`);
if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date ?? '')) no('version.json', '«date» deve essere AAAA-MM-GG');
if (!Array.isArray(v.notes) || !v.notes.length || v.notes.length > 12 || v.notes.some((n) => typeof n !== 'string' || n.length > 300)) no('version.json', '«notes» deve avere da 1 a 12 voci, di 300 caratteri al massimo');
if (JSON_DI.get('package.json')?.version !== versione) no('package.json', `la versione non è ${versione}`);
const blocco = JSON_DI.get('package-lock.json');
if (blocco && (blocco.version !== versione || blocco.packages?.['']?.version !== versione)) no('package-lock.json', `la versione non è ${versione}: esegui npm install`);
if (JSON_DI.get('package.json')?.private !== true) no('package.json', '«private» deve restare true');
if (!existsSync(join(RADICE, 'CHANGELOG.md')) || !new RegExp(`^## ${versione.replace(/\./g, '\\.')}\\b`, 'm').test(leggi('CHANGELOG.md'))) no('CHANGELOG.md', `manca la sezione «## ${versione}»`);
if (process.env.TAG && process.env.TAG !== `v${versione}`) no('tag', `la release è ${process.env.TAG} ma il codice è ${versione}`);

// ── links.json ───────────────────────────────────────────────────────────────────────────────────────────────
const l = JSON_DI.get('links.json') ?? {};
const HOST = { discord: ['discord.gg', 'discord.com'], kofi: ['ko-fi.com'], github: ['github.com'] };
if (l.schemaVersion !== 1 || l.project !== 'scoutly' || !Number.isInteger(l.revision)) no('links.json', 'servono schemaVersion 1, project «scoutly» e revision intera');
for (const k of ['discord', 'kofi']) if (!l.links?.[k]) no('links.json', `manca «${k}»`);
for (const [k, x] of Object.entries(l.links ?? {})) {
  let u = null;
  try { u = new URL(x.url); } catch { /* sotto */ }
  if (!/^[a-z]+$/.test(k) || typeof x.enabled !== 'boolean' || !x.label || u?.protocol !== 'https:' || !(HOST[k] ?? ['github.com', 'discord.gg', 'discord.com', 'ko-fi.com']).includes(u.hostname)) no('links.json', `la voce «${k}» non è valida`);
}

// ── File che devono esserci ──────────────────────────────────────────────────────────────────────────────────
for (const f of ['README.md', 'CHANGELOG.md', 'LICENSE', 'SECURITY.md', 'docs/ARCHITECTURE.md', 'docs/TEST_PLAN.md', 'docs/RELEASE.md', 'docs/SITE_NOTES.md', 'docs/PRIVACY.md', '.github/workflows/ci.yml', '.github/workflows/release.yml', '.github/workflows/discord.yml', '.github/ISSUE_TEMPLATE/bug.yml', '.github/ISSUE_TEMPLATE/idea.yml', '.env.esempio', '.gitignore', 'Avvia-Scoutly.cmd', 'avvia-scoutly.sh', 'deploy/compose.yml', 'deploy/Dockerfile', 'deploy/Caddyfile', 'deploy/installa.sh', 'src/web/public/manifest.webmanifest']) if (!existsSync(join(RADICE, f))) no(f, 'manca');
for (const i of JSON_DI.get('src/web/public/manifest.webmanifest')?.icons ?? []) if (!existsSync(join(RADICE, 'src/web/public', i.src))) no('manifest.webmanifest', `manca ${i.src}`);
if (existsSync(join(RADICE, 'README.md')) && leggi('README.md').split('\n').length > 210) no('README.md', 'più di 200 righe circa');
for (const f of ['.env', 'dati/chiave']) if (tutti.includes(f) && !process.env.IGNORA_ENV) { const ignorato = existsSync(join(RADICE, '.gitignore')) && leggi('.gitignore').split('\n').some((r) => r.trim() === (f === '.env' ? '.env' : 'dati/')); if (!ignorato) no(f, 'non deve finire nel repository: aggiungilo a .gitignore'); }
const numeri = tutti.filter((f) => f.startsWith('migrazioni/')).map((f) => f.match(/^migrazioni\/(\d{3})_[a-z0-9_]+\.sql$/)?.[1] ?? f);
// Dalla 0.7.0 le migrazioni aggiungono e basta: il codice di prima deve continuare a funzionare dopo un ritorno indietro (docs/RELEASE.md).
for (const f of tutti.filter((x) => /^migrazioni\/\d{3}_/.test(x) && Number(x.slice(11, 14)) >= 5)) { const t = leggi(f).replace(/--.*$/gm, ''); if (/\bdrop\s+(?:table|column|schema)\b|\btruncate\b|\bdelete\s+from\s+(?:utenti|ricerche|riscontri|canali|annunci)\b|\balter\s+column\s+\w+\s+type\b|\brename\s+(?:column|to)\b/i.test(t)) no(f, 'toglie o rinomina qualcosa: servono due versioni, prima si aggiunge e poi si toglie'); }
if (numeri.some((n, i) => Number(n) !== i + 1)) no('migrazioni', `devono essere numerate di fila da 001: ${numeri.join(', ')}`);

// ── Segreti ──────────────────────────────────────────────────────────────────────────────────────────────────
const SEGRETI = [
  [/\b\d{8,12}:AA[\w-]{30,}/g, 'codice di un bot Telegram'], [/GOCSPX-[\w-]{20,}/g, 'segreto di Google'], [/discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+/g, 'webhook di Discord'],
  [/-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g, 'chiave privata'], [/\bgh[pousr]_[A-Za-z0-9]{30,}/g, 'token di GitHub'], [/\bgithub_pat_\w{30,}/g, 'token di GitHub'], [/\bAKIA[0-9A-Z]{16}\b/g, 'chiave AWS'], [/\bAIza[\w-]{35}/g, 'chiave Google'], [/\bsk-[A-Za-z0-9_-]{30,}/g, 'chiave API'],
];
for (const f of testi.filter((x) => x !== '.env' && x !== 'package-lock.json')) {
  const t = leggi(f);
  for (const [re, nome] of SEGRETI) for (const m of t.matchAll(re)) if (!/Finto|NonEsiste|EXAMPLE$/.test(m[0])) no(f, `sembra contenere un ${nome}`);
}

// ── Promesse del progetto ────────────────────────────────────────────────────────────────────────────────────
const codice = testi.filter((f) => /^src\/.*\.tsx?$/.test(f));
// L'elenco chiuso di chi può parlare con l'esterno: un file nuovo che chiama la rete va aggiunto qui apposta.
const RETE = new Set([
  // I marketplace: si legge e basta.
  'src/server/fonti/vinted.ts', 'src/server/fonti/ebay.ts', 'src/server/fonti/telegram-gruppi.ts',
  // Gli avvisi: Telegram, email via HTTPS (Gmail, Resend, Brevo), WhatsApp Cloud API di Meta.
  'src/server/avvisi/telegram.ts', 'src/server/avvisi/email-web.ts', 'src/server/avvisi/whatsapp.ts',
  // Accesso con Google, consenso di Gmail per spedire, prova delle chiavi dal pannello.
  'src/server/http/accesso.ts', 'src/server/http/posta-google.ts', 'src/server/http/gestione.ts',
  // Copie di sicurezza su un deposito S3 e assistente esterno: solo se chi gestisce li configura.
  'src/server/gestione/s3.ts', 'src/server/fonti/assistente.ts',
  // La pagina parla solo con il suo server.
  'src/web/rete.ts', 'src/web/sw.ts', 'src/web/componenti/piede.tsx',
]);
for (const f of codice) {
  const t = leggi(f);
  // I gruppi Telegram (0.6.0) parlano con Telegram attraverso teleproto: solo da quel file, e con l'account della persona.
  if (/from ['"](?:teleproto|telegram)(?:\/|['"])/.test(t) && f !== 'src/server/fonti/telegram-gruppi.ts') no(f, 'usa la libreria di Telegram fuori da telegram-gruppi.ts');
  if (/\bfetch\(|\?\? fetch[;)]|https?\.(?:get|request)\(|XMLHttpRequest|WebSocket|sendBeacon/.test(t) && !RETE.has(f)) no(f, 'chiama la rete ma non è nell\'elenco di check.mjs');
  // Wallapop si apre soltanto con un link: niente interfaccia interna. Di Subito si legge la pagina pubblica, non l'interfaccia della sua app.
  if (/api\.wallapop\.com|hades\.subito\.it/.test(t)) no(f, 'usa l\'interfaccia interna di un marketplace che la vieta');
  // Un proxy si può configurare solo con le variabili di Node (HTTPS_PROXY): nel codice nessuno lo sceglie, lo cambia o lo fa ruotare.
  if (/ProxyAgent|socks[45]?:\/\/|proxy-?(?:pool|rotat)/i.test(t)) no(f, 'gestisce un proxy: si usa solo quello delle variabili d\'ambiente');
  if (/innerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function\(/.test(t)) no(f, 'scrive HTML a mano o esegue testo come codice');
  if (/(?:TODO|FIXME|XXX)\b/.test(t)) no(f, 'contiene un promemoria: va in TODO.md o risolto');
}
for (const f of ['src/server/fonti/vinted.ts', 'src/server/fonti/robots.ts']) {
  const t = leggi(f);
  if (/method:\s*['"](?!GET)/.test(t) || /\b(?:cookie|authorization)\b\s*['"]?\s*:/i.test(t)) no(f, 'Vinted si legge soltanto: niente invii, niente cookie, niente accesso');
  if (/proxy|captcha-?solv|stealth|undetected/i.test(t.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''))) no(f, 'niente strumenti per aggirare i blocchi');
}
const dipendenze = Object.keys(JSON_DI.get('package.json')?.dependencies ?? {});
for (const d of dipendenze) if (/puppeteer|playwright|selenium|stealth|captcha|proxy|scrap/i.test(d)) no('package.json', `«${d}» non serve a leggere con rispetto: fuori dalle dipendenze`);
for (const [nome, ver] of Object.entries({ ...JSON_DI.get('package.json')?.dependencies, ...JSON_DI.get('package.json')?.devDependencies })) if (!/^\d+\.\d+\.\d+$/.test(ver)) no('package.json', `«${nome}» deve avere una versione esatta, non «${ver}»`);

// Una variabile letta dal codice ma non spiegata, o non passata ai contenitori, per chi installa non esiste: è già successo con le chiavi di eBay.
const interne = /^(?:NODE_ENV|PORTA?|ASCOLTA|DATABASE_URL|SCOUTLY_(?:URL|RUOLO|DATI)|GOOGLE_EMITTENTE|\w+_ATTESA_MS|\w+_DETTAGLI_GIRO)$/;
const lette = new Set([...leggi('src/server/config.ts').matchAll(/pulito\('([A-Z0-9_]+)'\)|\benv\.([A-Z0-9_]+)/g)].map((x) => x[1] ?? x[2]).filter((n) => !interne.test(n)));
const spiegate = new Set([...leggi('.env.esempio').matchAll(/^([A-Z0-9_]+)=/gm)].map((x) => x[1]));
const contenitori = leggi('deploy/compose.yml');
for (const n of lette) if (!spiegate.has(n)) no('.env.esempio', `non spiega ${n}, che il codice legge`);
for (const n of spiegate) if (!new RegExp(`\\b${n}\\b`).test(contenitori)) no('deploy/compose.yml', `non passa ${n} ai contenitori`);

if (guai.length) {
  console.error(`✖ ${guai.length === 1 ? 'Un problema' : `${guai.length} problemi`}:\n${guai.map((g) => `  - ${g}`).join('\n')}`);
  process.exit(1);
}
console.log(`✔ Scoutly ${versione}: versioni, formati, segreti e regole a posto (${tutti.length} file)`);
