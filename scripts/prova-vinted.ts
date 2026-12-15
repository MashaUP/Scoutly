// Una lettura sola di Vinted da questo computer, con le stesse regole dell'app: dice se da qui si può leggere e cosa troverebbe.
// Uso:  npm run prova:vinted -- terrorscape max 60      (senza parole prova «terrorscape»)
// Chiede robots.txt e una pagina di risultati. Non riprova, non usa il database, non serve l'accesso.

import { readFile } from 'node:fs/promises';
import { setTimeout as aspetta } from 'node:timers/promises';
import { conta, giudica } from '../src/condiviso/confronto.ts';
import { interpreta } from '../src/condiviso/frase.ts';
import { richiesteDi } from '../src/condiviso/richieste.ts';
import { euro } from '../src/condiviso/prezzi.ts';
import { ErroreFonte } from '../src/server/fonti/errori.ts';
import { robotsPermette } from '../src/server/fonti/robots.ts';
import { controllaBlocco, leggiRicerca, scarica, type Lettore } from '../src/server/fonti/vinted.ts';

const { version } = JSON.parse(await readFile(new URL('../version.json', import.meta.url), 'utf8')) as { version: string };
const base = process.env.NODE_ENV === 'test' ? process.env.VINTED_FINTO ?? null : null;
const l: Lettore = { agente: `Scoutly/${version} (prova a mano)`, attesaMs: 25_000, base };

const frase = interpreta(process.argv.slice(2).join(' ') || 'terrorscape');
if (!frase.ok) { console.error(frase.motivo); process.exit(1); }
const [prima] = richiesteDi(frase.spec);
console.log(`\nProvo «${frase.spec.nome || 'link'}» su Vinted, una volta sola.\n${prima!.indirizzo}\n`);

try {
  const r = await scarica('https://www.vinted.it/robots.txt', l);
  controllaBlocco(r.stato, r.intestazioni, r.testo);
  const u = new URL(prima!.indirizzo);
  const permesso = robotsPermette(r.testo, 'Scoutly', u.pathname + u.search);
  console.log(`robots.txt: ${permesso ? 'permette' : 'NON permette'} di leggere i risultati`);
  if (!permesso) process.exit(2);
  if (!base) await aspetta(5000);
  const da = performance.now();
  const p = await leggiRicerca(prima!.indirizzo, l);
  const giudizi = p.annunci.map((a) => ({ a, g: giudica(frase.spec, a) }));
  const n = conta(giudizi.map((x) => x.g));
  console.log(`Pagina letta in ${((performance.now() - da) / 1000).toFixed(1)} secondi: ${p.annunci.length} annunci${p.modo === 'carte' ? ' (letti dalle carte: i dati della pagina sono cambiati)' : ''}`);
  console.log(`Individuati ${n.individuati}: ${n.precise} precisi, ${n.parziali} parziali, ${n.escluse} esclusi. Altri ${n.estranee} non c'entrano.\n`);
  for (const { a, g } of giudizi.filter((x) => x.g.esito === 'avviso').slice(0, 8)) console.log(`  ${euro(a.prezzo, a.valuta).padStart(9)}  ${a.titolo.slice(0, 80)}${g.etichette.length ? `  (${g.etichette.join(', ')})` : ''}`);
  for (const nota of p.note) console.log(`Attenzione: ${nota}`);
  console.log('\nDa qui Vinted si legge. Una lettura non garantisce le prossime: guarda il diario nei primi giorni.\n');
} catch (e) {
  if (!(e instanceof ErroreFonte)) throw e;
  console.error(`\n${e.message}\n${JSON.stringify({ classe: e.classe, ...e.diagnosi })}\n`);
  console.error(e.classe === 'blocco' ? 'Vinted non vuole letture da qui. Non insistere: prova da un altro collegamento, per esempio il computer di casa.\n' : 'Non è un blocco: riprova tra qualche minuto.\n');
  process.exit(2);
}
