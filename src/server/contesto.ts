// Quello che serve a ogni modulo: configurazione, dati, orologio, segreti. Si passa a mano, niente variabili globali.

import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { Cassaforte } from './cifra.ts';
import type { Config } from './config.ts';
import type { ClientTelegram } from './fonti/telegram-client.ts';
import { apriInterno, apriPostgres, aspettaDatabase, contaMigrazioni, migra, migrazioniMancanti, type Db } from './db.ts';
import { copiaPrimaDiAggiornare } from './gestione/copie.ts';
import { scrivi, testoErrore } from './registro.ts';

export type Contesto = {
  cfg: Config;
  db: Db;
  cassaforte: Cassaforte;
  versione: string;
  ora: () => Date;
  /** Segreti dei servizi: prima l'ambiente, poi quelli scritti dal gestore nell'interfaccia. */
  servizi: () => Promise<Servizi>;
  scordaServizi: () => void;
  /** Il collegamento con Telegram per i gruppi (0.6.0): null finché chi gestisce non registra l'app. Nei test è finto. */
  gruppiTelegram: () => Promise<ClientTelegram | null>;
};

export type Servizi = {
  telegram: string | null;
  gmail: { indirizzo: string; password: string } | null;
  /** Gmail che riceve ma non può spedire (per esempio su Railway gratuito, dove l'invio è chiuso). */
  gmailSoloLettura: boolean;
  ebay: { id: string; segreto: string } | null;
  ebayVerifica: string | null;
  /** L'app Telegram per leggere i gruppi con l'account delle persone. */
  telegramApp: { id: number; hash: string } | null;
  /** Email via HTTPS. Per Gmail `chiave` è il permesso dato da chi gestisce; per gli altri la chiave del servizio. */
  emailWeb: { fornitore: 'gmail' | 'resend' | 'brevo'; chiave: string; mittente: string } | null;
  whatsapp: { token: string; numeroId: string; segretoApp: string | null; verifica: string | null } | null;
};

export async function creaContesto(cfg: Config, versione: string, opzioni: { db?: Db; ora?: () => Date; gruppiTelegram?: ClientTelegram } = {}): Promise<Contesto> {
  let db = opzioni.db;
  if (!db) {
    if (cfg.database) { db = await apriPostgres(cfg.database); await aspettaDatabase(db); }
    else {
      await mkdir(cfg.dati, { recursive: true });
      db = await apriInterno(join(cfg.dati, 'db'));
    }
  }
  // Se lo schema sta per cambiare e ci sono già dati, prima se ne fa una copia (dove è configurato un posto per metterla).
  const attese = await migrazioniMancanti(db);
  const copia = attese.length && attese.length < (await contaMigrazioni()) ? await copiaPrimaDiAggiornare(cfg, db, versione) : null;
  const nuove = await migra(db);
  if (nuove.length) scrivi('info', 'db', `Migrazioni applicate: ${nuove.join(', ')}`);
  if (copia) await db.q(`insert into copie (motivo, dove, nome, byte, impronta, righe) values ('aggiornamento', $1, $2, $3, $4, $5)`, [copia.dove, copia.nome, copia.byte, copia.impronta, JSON.stringify(copia.righe)]);
  const cassaforte = new Cassaforte(cfg.chiave);
  const ora = opzioni.ora ?? ((): Date => new Date());
  let memoria: { quando: number; valore: Servizi } | null = null;
  let client: { chiave: string; c: ClientTelegram } | null = null;

  const ctx: Contesto = {
    cfg, db, cassaforte, versione, ora,
    scordaServizi: () => { memoria = null; },
    servizi: async () => {
      if (memoria && Date.now() - memoria.quando < 15_000) return memoria.valore;
      const telegram = cfg.telegram.token ?? (await leggiImpostazione(ctx, 'telegram_token'));
      const indirizzo = cfg.gmail.indirizzo ?? (await leggiImpostazione(ctx, 'gmail_indirizzo'));
      const password = cfg.gmail.password ?? (await leggiImpostazione(ctx, 'gmail_password'));
      const ebayId = cfg.ebay.id ?? (await leggiImpostazione(ctx, 'ebay_id'));
      const ebaySegreto = cfg.ebay.segreto ?? (await leggiImpostazione(ctx, 'ebay_segreto'));
      const appId = cfg.gruppiTelegram.id ?? Number(await leggiImpostazione(ctx, 'telegram_app_id'));
      const appHash = cfg.gruppiTelegram.hash ?? (await leggiImpostazione(ctx, 'telegram_app_hash'));
      const valore: Servizi = {
        telegram, gmail: indirizzo && password ? { indirizzo, password } : null,
        gmailSoloLettura: cfg.gmail.indirizzo ? cfg.gmail.soloLettura : (await leggiImpostazione(ctx, 'gmail_solo_lettura')) === 'si',
        ebay: ebayId && ebaySegreto ? { id: ebayId, segreto: ebaySegreto } : null,
        ebayVerifica: cfg.ebay.tokenVerifica ?? (await leggiImpostazione(ctx, 'ebay_verifica')),
        telegramApp: appId > 0 && appHash ? { id: appId, hash: appHash } : null,
        emailWeb: await emailWebDi(ctx),
        whatsapp: await whatsappDi(ctx),
      };
      memoria = { quando: Date.now(), valore };
      return valore;
    },
    gruppiTelegram: async () => {
      const app = (await ctx.servizi()).telegramApp;
      if (!app) return null;
      if (opzioni.gruppiTelegram) return opzioni.gruppiTelegram;
      const chiave = `${app.id}:${app.hash}`;
      // La libreria di Telegram si carica solo qui, la prima volta che serve: chi non usa i gruppi non la paga.
      if (client?.chiave !== chiave) client = { chiave, c: (await import('./fonti/telegram-gruppi.ts')).clientVero(app) };
      return client.c;
    },
  };
  return ctx;
}

/** Prima l'ambiente, poi quello scelto dal pannello. Il Gmail collegato vale finché Google non toglie il permesso. */
async function emailWebDi(ctx: Contesto): Promise<Servizi['emailWeb']> {
  const a = ctx.cfg.emailWeb;
  if (a.fornitore && a.chiave && a.mittente) return { fornitore: a.fornitore, chiave: a.chiave, mittente: a.mittente };
  const fornitore = await leggiImpostazione(ctx, 'email_web');
  const mittente = await leggiImpostazione(ctx, 'email_web_mittente');
  const chiave = fornitore ? await leggiImpostazione(ctx, 'email_web_chiave') : null;
  if (!chiave || !mittente || (fornitore !== 'gmail' && fornitore !== 'resend' && fornitore !== 'brevo')) return null;
  if (fornitore === 'gmail' && (!ctx.cfg.google || (await leggiImpostazione(ctx, 'gmail_api_errore')))) return null;
  return { fornitore, chiave, mittente };
}

async function whatsappDi(ctx: Contesto): Promise<Servizi['whatsapp']> {
  const a = ctx.cfg.whatsapp;
  if (a.token && a.numeroId) return { token: a.token, numeroId: a.numeroId, segretoApp: a.segretoApp, verifica: a.verifica };
  const token = await leggiImpostazione(ctx, 'whatsapp_token');
  const numeroId = await leggiImpostazione(ctx, 'whatsapp_numero_id');
  return token && numeroId ? { token, numeroId, segretoApp: await leggiImpostazione(ctx, 'whatsapp_app_segreto'), verifica: await leggiImpostazione(ctx, 'whatsapp_verifica') } : null;
}

export async function leggiImpostazione(ctx: Contesto, chiave: string): Promise<string | null> {
  const r = await ctx.db.uno<{ valore: string; cifrato: boolean }>('select valore, cifrato from impostazioni where chiave = $1', [chiave]);
  if (!r) return null;
  return r.cifrato ? ctx.cassaforte.apri(r.valore) : r.valore;
}

export async function scriviImpostazione(ctx: Contesto, chiave: string, valore: string | null, cifrato = false): Promise<void> {
  if (valore === null) {
    await ctx.db.q('delete from impostazioni where chiave = $1', [chiave]);
    return;
  }
  await ctx.db.q(`insert into impostazioni (chiave, valore, cifrato) values ($1, $2, $3)
    on conflict (chiave) do update set valore = excluded.valore, cifrato = excluded.cifrato, quando = now()`,
  [chiave, cifrato ? ctx.cassaforte.chiudi(valore) : valore, cifrato]);
}

/** Errore tecnico: nel registro e negli ultimi 200 del report diagnostico. */
export async function annota(ctx: Contesto, dove: string, errore: unknown): Promise<void> {
  const messaggio = testoErrore(errore);
  scrivi('errore', dove, messaggio);
  await ctx.db.q('insert into errori (dove, messaggio) values ($1, $2)', [dove, messaggio]).catch(() => {});
}
