// Crea dist/Scoutly_GitHub.zip: una cartella Scoutly_GitHub/ con tutti i file del repository, e la sua impronta SHA-256.
// Scoutly è una web app: dentro non c'è un secondo zip. Non ci finiscono dati, chiavi, dipendenze o file costruiti.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RADICE = join(import.meta.dirname, '..');
const DIST = join(RADICE, 'dist');
const CARTELLA = 'Scoutly_GitHub';
const FUORI = new Set(['node_modules', 'dist', 'sito', 'dati', '.git', '.env', 'copie']);
const { version } = JSON.parse(readFileSync(join(RADICE, 'version.json'), 'utf8'));

rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, CARTELLA), { recursive: true });
for (const f of readdirSync(RADICE)) if (!FUORI.has(f)) cpSync(join(RADICE, f), join(DIST, CARTELLA, f), { recursive: true, filter: (p) => !/(?:\.DS_Store|Thumbs\.db|\.log)$/.test(p) });

const zip = join(DIST, `${CARTELLA}.zip`);
execFileSync('zip', ['-r', '-X', '-q', zip, CARTELLA], { cwd: DIST });
const dentro = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter(Boolean);
for (const f of ['README.md', 'version.json', 'links.json', 'package-lock.json', 'Avvia-Scoutly.cmd', 'src/server/avvio.ts', 'src/web/index.html', 'src/server/elenchi/luoghi.txt', 'migrazioni/001_base.sql', 'deploy/compose.yml', '.github/workflows/release.yml', '.gitignore', '.env.esempio']) if (!dentro.includes(`${CARTELLA}/${f}`)) throw new Error(`Nello zip manca ${f}`);
const estranei = dentro.filter((f) => /\/(?:node_modules|dist|sito|dati|copie|\.git)\/|\/\.env$|\.zip$/.test(f));
if (estranei.length) throw new Error(`Nello zip non devono esserci: ${estranei.slice(0, 5).join(', ')}`);
// Un file che .gitignore nasconde non arriverebbe mai su GitHub, e nessuno se ne accorgerebbe fino al primo errore in produzione.
const provvisoria = mkdtempSync(join(tmpdir(), 'scoutly-git-'));
try {
  const git = (...a) => execFileSync('git', [`--git-dir=${join(provvisoria, 'g')}`, `--work-tree=${join(DIST, CARTELLA)}`, '-c', 'core.excludesFile=', '-c', 'core.quotePath=false', '-c', 'core.safecrlf=false', ...a], { cwd: join(DIST, CARTELLA), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  git('init', '--quiet');
  git('add', '--all');
  const caricati = new Set(git('ls-files').split('\n').filter(Boolean));
  const persi = dentro.filter((f) => !f.endsWith('/')).map((f) => f.slice(CARTELLA.length + 1)).filter((f) => !caricati.has(f));
  if (persi.length) throw new Error(`.gitignore nasconde file che servono: ${persi.slice(0, 5).join(', ')}`);
} finally { rmSync(provvisoria, { recursive: true, force: true }); }
const impronta = createHash('sha256').update(readFileSync(zip)).digest('hex');
writeFileSync(`${zip}.sha256`, `${impronta}  ${CARTELLA}.zip\n`);
console.log(`✔ ${CARTELLA}.zip, Scoutly ${version}: ${dentro.filter((f) => !f.endsWith('/')).length} file, ${Math.round(statSync(zip).size / 1024)} KB\n  SHA-256 ${impronta}`);
