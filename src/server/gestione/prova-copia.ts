// Il processo a parte che prova una copia di sicurezza (copie.ts, provaRipristino): la ripristina in una cartella provvisoria, conta, risponde e finisce.
// Non conosce il database vero: riceve solo il file e la chiave per aprirlo.

import { writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { provaQui } from './copie.ts';

// Se la memoria finisce, il sistema deve fermare questa prova e non Scoutly. Solo su Linux: altrove il file non c'è.
try { writeFileSync('/proc/self/oom_score_adj', '1000'); } catch { /* non serve */ }

try {
  const r = await provaQui(process.env.SCOUTLY_CHIAVE ?? '', await readFile(process.argv[2] ?? ''));
  process.stdout.write(JSON.stringify(r));
} catch (e) { process.stderr.write(`${(e as Error).message.replace(/\s+/g, ' ')}\n`); process.exitCode = 1; }
