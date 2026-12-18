// Una lettura sola di eBay da questo computer, senza chiavi, con le stesse regole dell'app: dice se da qui eBay si legge e cosa troverebbe.
// Uso:  npm run prova:ebay -- terrorscape max 60      (senza parole prova «terrorscape»)
// Chiede una sola pagina di risultati. Non riprova, non usa il database, non serve l'accesso.
// Il robots.txt di eBay chiude ai programmi la pagina dei risultati: leggerla lo stesso è una scelta di Andrea (18/12/2026).

import { readFile } from 'node:fs/promises';
import { conta, giudicaPer } from '../src/condiviso/confronto.ts';
import { interpreta } from '../src/condiviso/frase.ts';
import { paginaEbay, richiesteEbay } from '../src/condiviso/richieste.ts';
import { euro } from '../src/condiviso/prezzi.ts';
import { leggiRicercaEbay } from '../src/server/fonti/ebay-pagine.ts';
import { ErroreFonte } from '../src/server/fonti/errori.ts';
import type { Lettore } from '../src/server/fonti/vinted.ts';

const { version } = JSON.parse(await readFile(new URL('../version.json', import.meta.url), 'utf8')) as { version: string };
const base = process.env.NODE_ENV === 'test' ? process.env.EBAY_FINTO ?? null : null;
const l: Lettore = { agente: `Scoutly/${version} (prova a mano)`, attesaMs: 20_000, base, nome: 'eBay' };

const frase = interpreta(process.argv.slice(2).join(' ') || 'terrorscape');
if (!frase.ok) { console.error(frase.motivo); process.exit(1); }
const spec = { ...frase.spec, fonti: ['ebay' as const] };
const [prima] = richiesteEbay(spec);
if (!prima) { console.error('Per eBay serve il nome di quello che cerchi.'); process.exit(1); }
console.log(`\nProvo «${spec.nome}» su eBay, una volta sola.\n${paginaEbay(prima.indirizzo)}\n`);

try {
  const da = performance.now();
  const p = await leggiRicercaEbay(prima.indirizzo, l);
  const giudizi = p.annunci.map((a) => ({ a, g: giudicaPer(spec, 'ebay', a) }));
  const n = conta(giudizi.map((x) => x.g));
  console.log(`Pagina letta in ${((performance.now() - da) / 1000).toFixed(1)} secondi: ${p.annunci.length} annunci${p.totale !== null ? ` (eBay ne conta ${p.totale.toLocaleString('it-IT')})` : ''}`);
  console.log(`Individuati ${n.individuati}: ${n.precise} precisi, ${n.parziali} parziali, ${n.escluse} esclusi. Altri ${n.estranee} non c'entrano.\n`);
  for (const { a, g } of giudizi.filter((x) => x.g.esito === 'avviso').slice(0, 8)) console.log(`  ${euro(a.prezzo, a.valuta).padStart(9)}  ${a.titolo.slice(0, 80)}${g.etichette.length ? `  (${g.etichette.join(', ')})` : ''}`);
  for (const nota of p.note) console.log(`Attenzione: ${nota}`);
  console.log('\nDa qui eBay si legge. Una lettura non garantisce le prossime: guarda il diario nei primi giorni.\n');
} catch (e) {
  if (!(e instanceof ErroreFonte)) throw e;
  console.error(`\n${e.message}\n${JSON.stringify({ classe: e.classe, ...e.diagnosi })}\n`);
  console.error(e.classe === 'blocco' ? 'eBay non vuole letture da qui. Non insistere: Scoutly si ferma da solo fino al giorno dopo.\n' : 'Non è un blocco: riprova tra qualche minuto.\n');
  process.exit(2);
}
