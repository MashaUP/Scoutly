// Quanto regge Scoutly: riempie un database di prova con 10, 100, 1.000 e 10.000 persone e misura le pagine, la lettura di una pagina
// di risultati, la consegna degli avvisi, lo spazio e la memoria.
//   CARICO_DATABASE_URL=postgres://…  npm run carico              (tutte e quattro le misure)
//   CARICO_DATABASE_URL=postgres://…  npm run carico -- 100 1000 --lente     (con le interrogazioni più lente)
// Lavora in uno schema suo, usa e getta. Marketplace, Telegram e posta sono finti: nessuna richiesta esce da questo computer.
// Senza CARICO_DATABASE_URL usa il database in memoria (solo per guardare: i tempi veri sono quelli di PostgreSQL).

import { performance } from 'node:perf_hooks';

const url = process.env.CARICO_DATABASE_URL?.trim();
if (url && url === process.env.DATABASE_URL?.trim()) { console.error('✖ CARICO_DATABASE_URL è il database che Scoutly sta usando: serve un altro database.'); process.exit(1); }
if (url) process.env.TEST_DATABASE_URL = url; else delete process.env.TEST_DATABASE_URL;

const { mondo, naviga, spec } = await import('../test/aiuti.ts');
const { VINTED } = await import('../src/server/fonti/connettori.ts');
const { passo } = await import('../src/server/motore/lettore.ts');
const { ritmo } = await import('../src/server/motore/ricerche.ts');
const { consegna } = await import('../src/server/avvisi/coda.ts');
const { richiesteVinted } = await import('../src/condiviso/richieste.ts');
const { pulisci } = await import('../src/server/motore/pulizia.ts');
const { faiCopia, provaRipristino } = await import('../src/server/gestione/copie.ts');

const PER_PERSONA = 3;
/** Quante ricerche sono davvero diverse: le altre le ha già qualcun altro e si leggono una volta sola. */
const DIVERSE = 0.7;
const ANNUNCI = 8;
const LENTE = process.argv.includes('--lente');
const chieste = process.argv.slice(2).filter((x) => x !== '--lente');
const misure = (chieste.length ? chieste : ['10', '100', '1000', '10000']).map(Number);
if (misure.some((n) => !Number.isInteger(n) || n < 1 || n > 20_000)) { console.error('✖ Scrivi quante persone, da 1 a 20000.'); process.exit(1); }

const centile = (v: number[], p: number): number => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))]!;
const ms = (n: number): string => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
/** Fa `n` lavori, `insieme` per volta, e ne tiene i tempi. */
async function cronometra(n: number, insieme: number, fai: (i: number) => Promise<unknown>): Promise<{ tempi: number[]; tutto: number }> {
  const tempi: number[] = [];
  let i = 0;
  const da = performance.now();
  await Promise.all(Array.from({ length: Math.min(insieme, n) }, async () => { while (i < n) { const mio = i++; const t = performance.now(); await fai(mio); tempi.push(performance.now() - t); } }));
  return { tempi, tutto: performance.now() - da };
}

const PAGINE = ['/api/io', '/api/dashboard', '/api/ricerche', '/api/trovati?vista=avvisi&n=24', '/api/notifiche?n=30', '/api/analytics?giorni=30'];
type Esito = { persone: number; ricerche: number; letture: number; righe: number; pagine: Record<string, { p50: number; p95: number }>; lettura: { p50: number; p95: number }; avvisi: number; giri: number | null; pulizia: number; copia: { ms: number; mb: number; prova: number; memoria: number }; mb: number; memoria: number };

async function misura(persone: number): Promise<Esito> {
  const m = await mondo({ quando: '2026-12-15T10:00:00Z', env: { VINTED_INTERVALLO_SEC: '0', VINTED_PAGINE_GIORNO: '1000' } });
  try {
    const q = (sql: string, v: unknown[] = []): Promise<unknown> => m.db.q(sql, v);
    const piani = Math.max(1, Math.round(persone * PER_PERSONA * DIVERSE));
    const ora = m.orologio.ora();
    await q(`insert into utenti (google_sub, email, nome, creato_il, ultimo_accesso, avvio) select 'c' || n, 'persona' || n || '@carico.prova', 'Persona ' || n, $1::timestamptz - interval '60 days', $1::timestamptz - (n % 20) * interval '1 day', '{"visita": null, "finitoIl": "2026-12-01T00:00:00Z"}' from generate_series(1, $2::int) n`, [ora, persone]);
    await q(`insert into canali (utente_id, tipo, indirizzo, etichetta, stato, di_serie, segreti, creato_il) select id, 'telegram', '9' || substr(google_sub, 2), 'Telegram', 'attivo', true, $1, $2 from utenti`, [m.ctx.cassaforte.chiudi('555'), ora]);
    // I piani hanno l'indirizzo vero di una pagina di risultati: il lettore li tratta come quelli di sempre.
    const modello = richiesteVinted(spec({ nome: 'Oggetto-0' }))[0]!.indirizzo;
    await q(`insert into piani (fonte, chiave, indirizzo, prossimo_il, ultimo_il, creato_il) select 'vinted', 'carico-' || n, replace($1, 'Oggetto-0', 'Oggetto-' || n), $2::timestamptz + interval '3 hours', $2::timestamptz - interval '1 hour', $2::timestamptz - interval '30 days' from generate_series(1, $3::int) n`, [modello, ora, piani]);
    await q(`with u as (select id, row_number() over (order by google_sub) as n from utenti)
      insert into ricerche (utente_id, titolo, spec, stato, ordine, creata_il, modificata_il) select u.id, 'Oggetto-' || k.p, jsonb_set($1::jsonb, '{nome}', to_jsonb('Oggetto-' || k.p)), 'attiva', x, $2::timestamptz - interval '30 days', $2::timestamptz - interval '30 days'
      from u cross join generate_series(1, ${PER_PERSONA}) x cross join lateral (select 1 + ((u.n - 1) * ${PER_PERSONA} + x - 1) % $3::int as p) k`, [JSON.stringify(spec({ nome: 'x', prezzoA: 5000 })), ora, piani]);
    await q(`insert into ricerche_piani (ricerca_id, piano_id, avviata_il) select r.id, p.id, r.creata_il from ricerche r join piani p on p.chiave = 'carico-' || substr(r.titolo, 9)`);
    await q(`insert into annunci (fonte, id_esterno, titolo, url, prezzo, valuta, visto_il, ricontrollato_il) select 'vinted', 'c' || p || '-' || a, 'Oggetto-' || p || ' numero ' || a, 'https://www.vinted.it/items/' || p || '0' || a, 1000 + a * 100, 'EUR', $1::timestamptz - (a * 7 || ' hours')::interval, $1 from generate_series(1, $2::int) p cross join generate_series(1, ${ANNUNCI}) a`, [ora, piani]);
    await q(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, trovato_il, visto_il, salvato_il) select r.utente_id, r.id, a.id, case when a.prezzo > 1700 then 'controllare' else 'avviso' end, 'precisa', 90, '[{"tipo": "ok", "testo": "Il nome è nel titolo"}]', a.visto_il, case when a.prezzo > 1200 then a.visto_il end, case when a.prezzo = 1500 then a.visto_il end
      from ricerche r join annunci a on a.id_esterno like 'c' || substr(r.titolo, 9) || '-%' and split_part(a.id_esterno, '-', 1) = 'c' || substr(r.titolo, 9)`);
    await q(`insert into notifiche (utente_id, tipo, chiave, testo, valori, url, creata_il, letta_il) select id, 'annunci', 'c' || n, 'Annunci nuovi per «{0}»: {1}', '["Oggetto", 2]', '/alert', $1::timestamptz - n * interval '6 hours', case when n > 2 then $1::timestamptz end from utenti cross join generate_series(1, 20) n`, [ora]);
    await q(`insert into letture (fonte, piano_id, motivo, indirizzo, chiave, stato, creata_il, iniziata_il, finita_il, durata_ms, quanti, totale, nuovi) select 'vinted', id, 'giro', indirizzo, chiave, 'riuscita', t, t, t, 800, 96, 400, 2 from piani cross join lateral (select $1::timestamptz - n * interval '5 hours' as t from generate_series(1, 3) n) x`, [ora]);
    await q('analyze');

    // Le pagine: venti persone a caso, otto richieste insieme, dall'app vera (sessione, ruoli, limiti).
    const chi = await m.db.q<{ id: string }>('select id from utenti order by md5(google_sub) limit 20');
    const chiama = await Promise.all(chi.map((u) => naviga(m, u.id)));
    const pagine: Esito['pagine'] = {};
    // --lente: le interrogazioni che pesano di più mentre si aprono le pagine.
    const peso = new Map<string, { n: number; ms: number }>();
    if (LENTE) for (const k of ['q', 'uno'] as const) {
      const vera = m.ctx.db[k] as (sql: string, v?: unknown[]) => Promise<unknown>;
      m.ctx.db[k] = (async (sql: string, v?: unknown[]) => { const t = performance.now(); try { return await vera(sql, v); } finally { const c = peso.get(sql) ?? { n: 0, ms: 0 }; c.n++; c.ms += performance.now() - t; peso.set(sql, c); } }) as never;
    }
    for (const p of PAGINE) {
      await cronometra(chiama.length, 4, (i) => chiama[i]!('GET', p)); // un giro a vuoto: le prime richieste preparano le interrogazioni
      const r = await cronometra(160, 8, async (i) => { const x = await chiama[i % chiama.length]!('GET', p); if (x.stato !== 200) throw new Error(`${p}: ${x.stato} ${x.testo.slice(0, 200)}`); });
      pagine[p.split('?')[0]!] = { p50: centile(r.tempi, 0.5), p95: centile(r.tempi, 0.95) };
    }

    if (LENTE) for (const [sql, c] of [...peso].sort((x, y) => y[1].ms / y[1].n - x[1].ms / x[1].n).slice(0, 8)) console.log(`  ${ms(c.ms / c.n)} ms × ${c.n}  ${sql.replace(/\s+/g, ' ').slice(0, 220)}`);

    // Il motore: trenta pagine da leggere adesso, 96 annunci l'una, 12 nuovi. Dentro c'è anche la risposta del marketplace finto.
    const scelti = await m.db.q<{ id: string; chiave: string }>('select id, chiave from piani order by md5(chiave) limit 30');
    const nuovi = scelti.flatMap((s) => Array.from({ length: 12 }, (_, i) => ({ id: 6_000_000 + Number(s.chiave.slice(7)) * 100 + i, titolo: `Oggetto-${s.chiave.slice(7)} appena uscito ${i}`, prezzo: 12 })));
    // «~»: annunci che il marketplace mostra comunque, come fa Vinted con i «simili».
    m.vinted.annunci = [...nuovi, ...Array.from({ length: 84 }, (_, i) => ({ id: 5_000_000 + i, titolo: `~ Annuncio qualsiasi ${i}`, prezzo: 20 }))];
    await q('update piani set prossimo_il = $1 where id = any($2::uuid[])', [new Date(ora.getTime() - 1000), scelti.map((s) => s.id)]);
    const lettura = await cronometra(scelti.length, 1, async () => { if (!(await passo(m.ctx, VINTED))) throw new Error('Il lettore non ha trovato lavoro'); m.orologio.t += 1000; });

    // Gli avvisi appena nati, uno dopo l'altro, verso un Telegram finto.
    const inFila = (await m.db.uno<{ n: number }>(`select count(*)::int as n from avvisi where stato = 'in_attesa'`))!.n;
    let partiti = 0;
    const t = performance.now();
    for (let giri = 0; giri < 400 && partiti < inFila; giri++) { partiti += await consegna(m.ctx); m.orologio.t += 2000; }
    const avvisi = partiti / Math.max(0.001, (performance.now() - t) / 1000);

    const memoria = process.memoryUsage().rss / 1024 / 1024;
    // I lavori di fondo più pesanti: la pulizia e la copia di sicurezza con la sua prova di ripristino.
    let da = performance.now();
    await pulisci(m.ctx);
    const pulizia = performance.now() - da;
    da = performance.now();
    const c = await faiCopia(m.ctx, 'a_mano', { scarico: true });
    const fatta = performance.now() - da;
    da = performance.now();
    const prova = await provaRipristino(m.ctx.cfg.chiave, c.file);
    const copia = { ms: fatta, mb: c.byte / 1024 / 1024, prova: performance.now() - da, memoria: prova.memoria };

    const giri = (await ritmo(m.db, 'vinted', 1000)).giri;
    const tabelle = await m.db.q<{ n: string; b: string }>(`select c.relname as n, pg_total_relation_size(c.oid)::bigint as b from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = current_schema() and c.relkind = 'r'`);
    // Contate davvero: le stime di PostgreSQL, sulle tabelle piccole, sbagliano anche di tre volte.
    let righe = 0;
    for (const t of tabelle) righe += (await m.db.uno<{ n: number }>(`select count(*)::int as n from "${t.n}"`))!.n;
    const spazio = { b: tabelle.reduce((a, t) => a + Number(t.b), 0) };
    return { persone, ricerche: persone * PER_PERSONA, letture: piani, righe, pagine, lettura: { p50: centile(lettura.tempi, 0.5), p95: centile(lettura.tempi, 0.95) }, avvisi, giri, pulizia, copia, mb: Number(spazio.b) / 1024 / 1024, memoria };
  } finally { await m.chiudi(); }
}

const esiti: Esito[] = [];
for (const n of misure) {
  const da = performance.now();
  process.stdout.write(`${n.toLocaleString('it-IT')} persone… `);
  esiti.push(await misura(n));
  console.log(`fatto in ${Math.round((performance.now() - da) / 1000)} s`);
}
const riga = (nome: string, f: (e: Esito) => string): string => `| ${nome} | ${esiti.map(f).join(' | ')} |`;
console.log(`\nNode ${process.version}, ${url ? 'PostgreSQL' : 'database in memoria'}. Tempi in millisecondi: metà delle richieste sotto il primo numero, 95 su 100 sotto il secondo.\n`);
console.log([
  riga('Persone', (e) => e.persone.toLocaleString('it-IT')), `|---|${esiti.map(() => '---:').join('|')}|`,
  riga('Ricerche attive', (e) => e.ricerche.toLocaleString('it-IT')), riga('Letture diverse', (e) => e.letture.toLocaleString('it-IT')), riga('Righe nel database', (e) => e.righe.toLocaleString('it-IT')),
  ...PAGINE.map((p) => p.split('?')[0]!).map((p) => riga(`\`${p}\``, (e) => `${ms(e.pagine[p]!.p50)} / ${ms(e.pagine[p]!.p95)}`)),
  riga('Elaborare una pagina di 96 annunci', (e) => `${ms(e.lettura.p50)} / ${ms(e.lettura.p95)}`), riga('Avvisi consegnati al secondo', (e) => ms(e.avvisi)),
  riga('Controlli per ricerca, con 1.000 pagine al giorno', (e) => (e.giri === null ? 'tutti quelli chiesti' : e.letture > 950 ? `uno ogni ${Math.ceil(e.letture / 950)} giorni` : `al massimo ${e.giri} al giorno`)),
  riga('Pulizia periodica (s)', (e) => ms(e.pulizia / 1000)), riga('Copia di sicurezza (s, MB)', (e) => `${ms(e.copia.ms / 1000)}, ${ms(e.copia.mb)}`), riga('Prova di ripristino (s, memoria del suo processo in MB)', (e) => `${ms(e.copia.prova / 1000)}, ${ms(e.copia.memoria)}`),
  riga('Spazio (MB)', (e) => ms(e.mb)), riga('Memoria del processo (MB)', (e) => ms(e.memoria)),
].join('\n'));
