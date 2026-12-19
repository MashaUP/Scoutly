// Il lavoro in sottofondo: un ciclo per compito, ognuno per conto suo. Se uno si inceppa gli altri continuano.

import { setTimeout as aspetta } from 'node:timers/promises';
import { annota, scriviImpostazione, type Contesto } from './contesto.ts';
import { ascolta, avanzaBozze } from './avvisi/bot.ts';
import { consegna } from './avvisi/coda.ts';
import { ErroreTelegram, telegram } from './avvisi/telegram.ts';
import { mandaRiepiloghi } from './avvisi/riepilogo.ts';
import { EBAY, SUBITO, VINTED } from './fonti/connettori.ts';
import { passo, recuperaInterrotte } from './motore/lettore.ts';
import { leggiGruppi } from './motore/gruppi.ts';
import { controllaPostaConStato } from './motore/posta.ts';
import { pulisci, pulisciEbay } from './motore/pulizia.ts';
import { scrivi } from './registro.ts';

type Compito = { nome: string; ogniMs: number; fai: (segnale: AbortSignal) => Promise<unknown> };

export function avviaLavoro(ctx: Contesto): { ferma: () => Promise<void> } {
  const stop = new AbortController();
  let tokenPronto: string | null = null;

  const compiti: Compito[] = [
    // Un lettore per marketplace: se eBay si ferma, Vinted continua.
    { nome: 'lettore', ogniMs: 1000, fai: () => passo(ctx, VINTED) },
    { nome: 'lettore-ebay', ogniMs: 1000, fai: () => passo(ctx, EBAY) },
    { nome: 'lettore-subito', ogniMs: 1000, fai: () => passo(ctx, SUBITO) },
    { nome: 'bozze', ogniMs: 2000, fai: () => avanzaBozze(ctx) },
    { nome: 'consegna', ogniMs: 2000, fai: (segnale) => consegna(ctx, segnale) },
    { nome: 'telegram', ogniMs: 500, fai: async (segnale) => {
      const { telegram: token } = await ctx.servizi();
      if (!token) { await aspetta(15_000, undefined, { signal: segnale }); return; }
      if (tokenPronto !== token) {
        // Se il bot aveva un webhook, getUpdates non funzionerebbe.
        await telegram(ctx, 'deleteWebhook', {});
        await telegram(ctx, 'setMyCommands', { commands: [{ command: 'nuova', description: 'Crea una ricerca' }, { command: 'ricerche', description: 'Le tue ricerche' }, { command: 'aiuto', description: 'Come si usa' }] });
        tokenPronto = token;
      }
      await ascolta(ctx, { segnale });
    } },
    { nome: 'posta', ogniMs: 120_000, fai: () => controllaPostaConStato(ctx) },
    // I gruppi Telegram: ogni 15 secondi si guarda chi tocca; ogni account si legge ogni TELEGRAM_GRUPPI_OGNI_SEC.
    { nome: 'gruppi-telegram', ogniMs: 15_000, fai: () => leggiGruppi(ctx) },
    { nome: 'riepilogo', ogniMs: 300_000, fai: () => mandaRiepiloghi(ctx) },
    { nome: 'ebay-6-ore', ogniMs: 600_000, fai: () => pulisciEbay(ctx) },
    { nome: 'interrotte', ogniMs: 60_000, fai: () => recuperaInterrotte(ctx) },
    { nome: 'pulizia', ogniMs: 3600_000, fai: () => pulisci(ctx) },
    { nome: 'battito', ogniMs: 20_000, fai: () => scriviImpostazione(ctx, 'battito', ctx.ora().toISOString()) },
  ];

  const ciclo = async (c: Compito): Promise<void> => {
    let errori = 0;
    while (!stop.signal.aborted) {
      let pausa = c.ogniMs;
      try { await c.fai(stop.signal); errori = 0; } catch (e) {
        if (stop.signal.aborted) return;
        errori++;
        // Lo stesso guasto non riempie il registro: si scrive la prima volta, poi ogni tanto.
        if (errori === 1 || errori % 20 === 0) await annota(ctx, c.nome, e);
        pausa = Math.min(300_000, Math.max(c.ogniMs, 2000) * 2 ** Math.min(errori, 8));
        if (e instanceof ErroreTelegram && e.codice === 401) { tokenPronto = null; pausa = 300_000; }
      }
      await aspetta(pausa, undefined, { signal: stop.signal }).catch(() => {});
    }
  };
  // All'avvio nessuna lettura può essere davvero in corso: quelle segnate così si sono interrotte.
  const corse = recuperaInterrotte(ctx, true).then(() => Promise.all(compiti.map(ciclo)));
  corse.catch((e) => annota(ctx, 'lavoro', e));
  scrivi('info', 'lavoro', 'Avviato');
  return { ferma: async () => { stop.abort(); await Promise.race([corse.catch(() => {}), aspetta(8000)]); } };
}
