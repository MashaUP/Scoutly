// Parte da qui: `node src/server/avvio.ts`.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { serve, type ServerType } from '@hono/node-server';
import { leggiConfig } from './config.ts';
import { creaContesto, type Contesto } from './contesto.ts';
import { avviaSentinella } from './gestione/sentinella.ts';
import { contaTraffico } from './gestione/traffico.ts';
import { segnaVersione } from './gestione/versioni.ts';
import { allineaRuoli } from './http/accesso.ts';
import { creaApp } from './http/app.ts';
import { avviaLavoro } from './lavoro.ts';
import { perPersone, scrivi, testoErrore } from './registro.ts';

export async function versione(): Promise<string> {
  return (JSON.parse(await readFile(new URL('../../version.json', import.meta.url), 'utf8')) as { version: string }).version;
}

export class GiaAcceso extends Error {}

/** Il database di casa è una cartella: due Scoutly insieme la rovinerebbero. Restituisce come liberarla. */
export function occupaDati(dati: string, porta: number): () => void {
  const file = join(dati, 'in-uso.json');
  mkdirSync(dati, { recursive: true });
  const altro = (() => { try { return JSON.parse(readFileSync(file, 'utf8')) as { pid: number; porta: number }; } catch { return null; } })();
  const vivo = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as { code?: string }).code === 'EPERM'; } };
  // Dopo un riavvio del computer lo stesso numero può essere di un altro programma: il messaggio dice come uscirne.
  if (altro && altro.pid !== process.pid && vivo(altro.pid)) throw new GiaAcceso(`Scoutly è già acceso: apri http://localhost:${altro.porta}. Se non lo trovi, riavvia il computer o cancella il file ${file}.`);
  writeFileSync(file, JSON.stringify({ pid: process.pid, porta }));
  return () => rmSync(file, { force: true });
}

export async function avvia(ctx: Contesto): Promise<{ ferma: () => Promise<void> }> {
  const { cfg } = ctx;
  // Prima di aprire le porte: i ruoli secondo le variabili di adesso, e la riga di questa versione nel registro.
  await allineaRuoli(ctx);
  await segnaVersione(ctx);
  const lavoro = cfg.ruolo === 'web' ? null : avviaLavoro(ctx);
  // In casa il database è un file dello stesso computer: se manca lui, manca tutto.
  const fermaSentinella = lavoro && cfg.modo === 'server' ? avviaSentinella(ctx) : null;
  let server: ServerType | null = null;
  if (cfg.ruolo !== 'lavoro') {
    server = await new Promise<ServerType>((bene, male) => {
      const s = serve({ fetch: creaApp(ctx, lavoro).fetch, port: cfg.porta, hostname: cfg.ascolta }, () => bene(s));
      s.once('error', male);
    });
    contaTraffico(server as Server);
    scrivi('info', 'web', `Scoutly ${ctx.versione} è pronto su ${cfg.url}`, { modo: cfg.modo });
  }
  return {
    ferma: async () => {
      fermaSentinella?.();
      if (server) { await new Promise<void>((r) => { server.close(() => r()); (server as { closeAllConnections?: () => void }).closeAllConnections?.(); }); }
      await lavoro?.ferma();
      await ctx.db.chiudi();
    },
  };
}

if (import.meta.main ?? process.argv[1]?.endsWith('avvio.ts')) {
  try {
    const cfg = await leggiConfig();
    if (cfg.modo === 'casa') perPersone();
    const libera = cfg.database ? () => {} : occupaDati(cfg.dati, cfg.porta);
    const ctx = await creaContesto(cfg, await versione());
    const tutto = await avvia(ctx);
    if (cfg.modo === 'casa') console.log(`\n  Scoutly è acceso. Apri ${cfg.url}\n  Per spegnerlo chiudi questa finestra o premi Ctrl+C.\n`);
    let fermo = false;
    const ferma = (): void => {
      if (fermo) return;
      fermo = true;
      tutto.ferma().then(() => { libera(); process.exit(0); }, () => process.exit(1));
      setTimeout(() => process.exit(1), 12_000).unref();
    };
    process.on('SIGTERM', ferma);
    process.on('SIGINT', ferma);
    process.on('SIGHUP', ferma); // su Windows: la finestra chiusa con la X
  } catch (e) {
    const porta = (e as { code?: string }).code === 'EADDRINUSE';
    console.error(porta ? 'Un altro programma usa la stessa porta. Chiudilo, oppure scrivi PORTA=3200 in un file .env nella cartella di Scoutly.' : e instanceof GiaAcceso ? e.message : `Scoutly non è partito. ${testoErrore(e)}`);
    process.exit(1);
  }
}
