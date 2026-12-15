// Accende Scoutly sul proprio computer: la prima volta installa e costruisce, poi parte e apre la pagina.
// Lo usano Avvia-Scoutly.cmd (Windows) e avvia-scoutly.sh (Mac e Linux). Non serve sapere niente di npm.

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RADICE = join(import.meta.dirname, '..');
process.chdir(RADICE);
const [maggiore, minore] = process.versions.node.split('.').map(Number);
if (maggiore < 22 || (maggiore === 22 && minore < 18) || (maggiore === 23 && minore < 6)) {
  console.error(`\n  Hai Node ${process.versions.node}, serve la 22.18 o una più nuova.\n  Scarica la versione «LTS» da https://nodejs.org, installala e riapri Scoutly.\n`);
  process.exit(1);
}

const windows = process.platform === 'win32';
const url = `http://localhost:${process.env.PORTA ?? 3100}`;
const risponde = () => fetch(`${url}/salute`).then((r) => r.ok, () => false);
const apri = () => {
  if (process.env.SENZA_BROWSER) return;
  if (windows) spawn('cmd', ['/c', 'start', '""', url], { stdio: 'ignore', windowsVerbatimArguments: true });
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore' }).on('error', () => {});
};
if (await risponde()) { console.log(`\n  Scoutly è già acceso: ${url}\n`); apri(); process.exit(0); }

const npm = (...a) => {
  const r = spawnSync(windows ? 'npm.cmd' : 'npm', a, { stdio: 'inherit', shell: windows });
  if (r.status !== 0) { console.error('\n  Qualcosa è andato storto qui sopra. Controlla la connessione e riprova.\n'); process.exit(1); }
};
const impronta = (...percorsi) => {
  const h = createHash('sha256');
  const giro = (p) => { if (statSync(p).isDirectory()) for (const n of readdirSync(p).sort()) giro(join(p, n)); else h.update(p).update(readFileSync(p)); };
  for (const p of percorsi) giro(p);
  return h.digest('hex');
};
mkdirSync('dati', { recursive: true });
const FILE = 'dati/installazione.json';
const prima = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const adesso = { pacchetti: `${impronta('package-lock.json')}:${process.versions.modules}`, sito: impronta('src/web', 'src/condiviso', 'vite.config.ts', 'version.json') };
// Si rifà solo quello che è cambiato: dopo un aggiornamento basta riaprire.
if (prima.pacchetti !== adesso.pacchetti || !existsSync('node_modules')) { console.log('\n  Preparo Scoutly: la prima volta ci vuole qualche minuto.\n'); npm('ci', '--no-audit', '--no-fund'); }
if (prima.sito !== adesso.sito || !existsSync('sito/index.html')) npm('run', 'build', '--silent');
writeFileSync(FILE, JSON.stringify(adesso));

const env = { ...process.env, SCOUTLY_MODO: 'casa' };
const scoutly = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', ...(existsSync('.env') ? ['--env-file=.env'] : []), 'src/server/avvio.ts'], { stdio: 'inherit', env });
scoutly.on('exit', (c) => process.exit(c ?? 0));
// Su Windows Ctrl+C e la chiusura della finestra arrivano già a Scoutly; ucciderlo da qui lo fermerebbe a metà di un salvataggio.
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { if (!windows) scoutly.kill(s); });

for (let i = 0; i < 60; i++) {
  await new Promise((r) => setTimeout(r, 500));
  if (await risponde()) { apri(); break; }
}
