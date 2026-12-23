// Il lavoro in sottofondo: un ciclo per compito, ognuno per conto suo. Se uno si inceppa gli altri continuano.
// Lavora un processo solo per volta: quello che ha il turno. Gli altri aspettano, pronti a subentrare (un deploy, un processo morto).

import { setTimeout as aspetta } from 'node:timers/promises';
import { annota, scriviImpostazione, type Contesto } from './contesto.ts';
import { ascolta, avanzaBozze } from './avvisi/bot.ts';
import { consegna } from './avvisi/coda.ts';
import { ErroreTelegram, telegram } from './avvisi/telegram.ts';
import { mandaRiepiloghi } from './avvisi/riepilogo.ts';
import { EBAY, SUBITO, VINTED } from './fonti/connettori.ts';
import { servizio } from './gestione/bandiere.ts';
import { copieAutomatiche } from './gestione/copie.ts';
import { notificaComunicazioni, notificaManutenzioni } from './gestione/comunicazioni.ts';
import { sorveglia, type StatoCompito } from './gestione/sorveglianza.ts';
import { DURATA_SEC, lasciaTurno, prendiTurno } from './gestione/turni.ts';
import { parla } from './lingua.ts';
import { passo, recuperaInterrotte } from './motore/lettore.ts';
import { leggiGruppi } from './motore/gruppi.ts';
import { controllaPostaConStato } from './motore/posta.ts';
import { pulisci, pulisciEbay } from './motore/pulizia.ts';
import { scrivi, testoErrore } from './registro.ts';
import { LINGUE } from '../condiviso/lingua.ts';

type Compito = { nome: string; ogniMs: number; fai: (segnale: AbortSignal) => Promise<unknown>; /** Gira anche durante una manutenzione. */ sempre?: true };
const TURNO = 'lavoro';
const RINNOVO_MS = 15_000;

export type Lavoro = { ferma: () => Promise<void>; compiti: () => StatoCompito[]; alLavoro: () => boolean };

export function avviaLavoro(ctx: Contesto): Lavoro {
  const stop = new AbortController();
  let tokenPronto: string | null = null;
  const stati = new Map<string, StatoCompito>();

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
        // I comandi nel menu del bot, in ogni lingua: Telegram mostra quella del telefono.
        for (const l of LINGUE) {
          const T = parla(l);
          await telegram(ctx, 'setMyCommands', { commands: [{ command: 'nuova', description: T.t('Crea una ricerca') }, { command: 'ricerche', description: T.t('Le tue ricerche') }, { command: 'aiuto', description: T.t('Come si usa') }], ...(l === 'it' ? {} : { language_code: l }) });
        }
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
    { nome: 'comunicazioni', ogniMs: 60_000, sempre: true, fai: async () => { await notificaManutenzioni(ctx); await notificaComunicazioni(ctx); } },
    { nome: 'copie', ogniMs: 1800_000, sempre: true, fai: () => copieAutomatiche(ctx) },
    { nome: 'sorveglianza', ogniMs: 120_000, sempre: true, fai: () => sorveglia(ctx, [...stati.values()]) },
    { nome: 'battito', ogniMs: 20_000, sempre: true, fai: async () => {
      await scriviImpostazione(ctx, 'battito', ctx.ora().toISOString());
      await scriviImpostazione(ctx, 'compiti', JSON.stringify([...stati.values()]));
    } },
  ];

  const ciclo = async (c: Compito, segnale: AbortSignal): Promise<void> => {
    const s: StatoCompito = { nome: c.nome, ogniMs: c.ogniMs, inizio: null, ultimoBene: null, errori: 0, ultimoErrore: null };
    stati.set(c.nome, s);
    while (!segnale.aborted) {
      let pausa = c.ogniMs;
      try {
        // In manutenzione si legge e si scrive il meno possibile: chi gestisce sta lavorando sul database.
        if (!c.sempre && (await servizio(ctx)).stato === 'chiuso') { await aspetta(5000, undefined, { signal: segnale }).catch(() => {}); continue; }
        s.inizio = Date.now();
        await c.fai(segnale);
        s.errori = 0;
        s.ultimoBene = Date.now();
      } catch (e) {
        if (segnale.aborted) return;
        s.errori++;
        s.ultimoErrore = testoErrore(e);
        // Lo stesso guasto non riempie il registro: si scrive la prima volta, poi ogni tanto.
        if (s.errori === 1 || s.errori % 20 === 0) await annota(ctx, c.nome, e);
        pausa = Math.min(300_000, Math.max(c.ogniMs, 2000) * 2 ** Math.min(s.errori, 8));
        if (e instanceof ErroreTelegram && e.codice === 401) { tokenPronto = null; pausa = 300_000; }
      } finally { s.inizio = null; }
      await aspetta(pausa, undefined, { signal: segnale }).catch(() => {});
    }
  };

  let alLavoro = false;
  /** Prende il turno, lavora finché lo tiene, lo lascia. Se il database non risponde e il turno scade, si ferma prima che parta un altro. */
  const turno = async (): Promise<void> => {
    let detto = false;
    while (!stop.signal.aborted) {
      const mio = await prendiTurno(ctx, TURNO).catch(() => false);
      if (!mio) {
        if (!detto) { scrivi('info', 'lavoro', 'Un altro processo ha il turno: aspetto che finisca'); detto = true; }
        await aspetta(5000, undefined, { signal: stop.signal }).catch(() => {});
        continue;
      }
      detto = false;
      alLavoro = true;
      scrivi('info', 'lavoro', 'Avviato');
      const giro = new AbortController();
      const segnale = AbortSignal.any([giro.signal, stop.signal]);
      // All'avvio nessuna lettura può essere davvero in corso: quelle segnate così si sono interrotte.
      await recuperaInterrotte(ctx, true).catch((e) => annota(ctx, 'lavoro', e));
      const corse = Promise.all(compiti.map((c) => ciclo(c, segnale)));
      corse.catch((e) => annota(ctx, 'lavoro', e));
      let ultimo = Date.now();
      while (!stop.signal.aborted) {
        await aspetta(RINNOVO_MS, undefined, { signal: stop.signal }).catch(() => {});
        if (stop.signal.aborted) break;
        const ancora = await prendiTurno(ctx, TURNO).then((x) => x, () => null);
        if (ancora) ultimo = Date.now();
        // `false`: lo ha già un altro. `null`: il database non risponde; ci si ferma prima della scadenza.
        else if (ancora === false || Date.now() - ultimo > (DURATA_SEC - 20) * 1000) { scrivi('avviso', 'lavoro', 'Turno perso: mi fermo'); break; }
      }
      giro.abort();
      await Promise.race([corse.catch(() => {}), aspetta(8000)]);
      alLavoro = false;
    }
    await lasciaTurno(ctx, TURNO).catch(() => {});
  };
  const tutto = turno().catch((e) => annota(ctx, 'lavoro', e));
  return {
    ferma: async () => { stop.abort(); await Promise.race([tutto, aspetta(9000)]); },
    compiti: () => [...stati.values()],
    alLavoro: () => alLavoro,
  };
}
