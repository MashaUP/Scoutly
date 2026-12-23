// Riapre una copia di sicurezza. Da solo non tocca niente: la ripristina in una cartella provvisoria e conta le righe.
//   npm run ripristina -- scoutly-….copia                                     prova: si apre? torna tutto?
//   RIPRISTINA_IN=postgres://…  npm run ripristina -- scoutly-….copia --scrivi    la mette in un database PostgreSQL vuoto
//   RIPRISTINA_IN=./dati-nuovi  npm run ripristina -- scoutly-….copia --scrivi    la mette in una cartella nuova (Scoutly di casa)
// Serve SCOUTLY_CHIAVE, la stessa con cui la copia è stata fatta. Il database di arrivo non è mai quello di DATABASE_URL e deve essere vuoto:
// si controlla lì, poi si sposta Scoutly su quello (docs/RELEASE.md, «Se il database si rompe»).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { apriInterno, apriPostgres, migra } from '../src/server/db.ts';
import { apriCopia, migrazioneDi, provaQui, ripristina } from '../src/server/gestione/copie.ts';

const basta = (perche: string): never => { console.error(`✖ ${perche}`); process.exit(1); };
const [nome, ...altri] = process.argv.slice(2);
if (!nome || nome.startsWith('--')) basta('Scrivi quale copia: npm run ripristina -- scoutly-….copia');
if (altri.some((x) => x !== '--scrivi')) basta(`Non conosco «${altri.find((x) => x !== '--scrivi')}»: c'è solo --scrivi.`);
const file = resolve(nome!);
if (!existsSync(file)) basta(`Non trovo ${file}`);
const diCasa = resolve('dati/chiave');
const chiave = process.env.SCOUTLY_CHIAVE?.trim() || (existsSync(diCasa) ? readFileSync(diCasa, 'utf8').trim() : '');
if (!chiave) basta('Manca SCOUTLY_CHIAVE: senza la chiave con cui è stata fatta, una copia non si apre.');

const inRiga = (n: Record<string, number>): string => Object.entries(n).filter(([, x]) => x > 0).map(([t, x]) => `${t} ${x}`).join(', ');
try {
  if (!altri.includes('--scrivi')) {
    const { testata, righe } = await provaQui(chiave, readFileSync(file));
    console.log(`✔ La copia è buona: Scoutly ${testata.versione}, fatta il ${testata.creataIl.slice(0, 16).replace('T', ' alle ')} (UTC), ${righe} righe.\n  ${inRiga(testata.tabelle)}\n  Non ho scritto niente. Per metterla in un database vuoto: RIPRISTINA_IN=… e --scrivi.`);
  } else {
    const dove = process.env.RIPRISTINA_IN?.trim() ?? '';
    if (!dove) basta('Dimmi dove scriverla: RIPRISTINA_IN=postgres://… oppure RIPRISTINA_IN=./dati-nuovi');
    if (process.env.DATABASE_URL && dove === process.env.DATABASE_URL.trim()) basta('RIPRISTINA_IN è il database che Scoutly sta usando. Il ripristino si fa altrove, si controlla e poi si cambia indirizzo.');
    const postgres = /^postgres(?:ql)?:\/\//.test(dove);
    if (!postgres && existsSync(dove) && readdirSync(dove).length) basta(`La cartella ${resolve(dove)} non è vuota.`);
    const copia = apriCopia(chiave, readFileSync(file));
    if (!postgres) mkdirSync(resolve(dove), { recursive: true });
    const db = postgres ? await apriPostgres(dove) : await apriInterno(join(resolve(dove), 'db'));
    try {
      // Una copia vecchia arriva allo schema di oggi con le migrazioni venute dopo.
      const r = await ripristina(db, copia, migrazioneDi, { poi: () => migra(db) });
      const diverse = Object.entries(r.testata.tabelle).filter(([n, quante]) => r.tabelle[n] !== quante);
      if (diverse.length) throw new Error(`I conteggi non tornano: ${diverse.map(([n, q]) => `${n} ${r.tabelle[n]} invece di ${q}`).join(', ')}`);
      // In casa la chiave sta accanto al database: senza, i collegamenti salvati non si riaprono.
      if (!postgres) writeFileSync(join(resolve(dove), 'chiave'), chiave, { mode: 0o600 });
      console.log(`✔ Ripristinata: ${inRiga(r.tabelle)}.\n  Accessi aperti e codici non si ripristinano: ognuno rientra con Google. ${postgres ? 'Adesso punta DATABASE_URL a questo database, con la stessa SCOUTLY_CHIAVE.' : `Adesso avvia Scoutly con SCOUTLY_DATI=${resolve(dove)}`}`);
    } finally { await db.chiudi(); }
  }
} catch (e) { basta((e as Error).message); }
