// Il conto: chi sono, preferenze, sessioni, verifica in due passaggi, dati (esporta, importa, elimina), cestino, centro notifiche.

import type { Hono } from 'hono';
import { aspettoValido } from '../../condiviso/aspetto.ts';
import { avvioValido, passiFatti, PASSI } from '../../condiviso/avvio.ts';
import { eLingua } from '../../condiviso/lingua.ts';
import { fusoValido } from '../../condiviso/orari.ts';
import { limitiDi, PIANI, pianoDi } from '../../condiviso/piani.ts';
import { postaPronta } from '../avvisi/email.ts';
import { chiaviPush } from '../avvisi/push.ts';
import { whatsappPronto } from '../avvisi/whatsapp.ts';
import type { Contesto } from '../contesto.ts';
import { bandiere, servizio } from '../gestione/bandiere.ts';
import { bannerDi } from '../gestione/comunicazioni.ts';
import { scollega } from '../motore/gruppi.ts';
import { importa } from '../motore/importa.ts';
import { agisciNotifiche, chiudi, daLeggere, eAzioneNotifiche, elencoNotifiche, TIPI_NOTIFICA, type TipoNotifica } from '../motore/notifiche.ts';
import { GIORNI_RIPENSAMENTO } from '../motore/pulizia.ts';
import { cestino, controllaIntervallo, controllaOrari, ErroreRichiesta, ripianifica, riprendiRicerca, svuotaCestino } from '../motore/ricerche.ts';
import { chiudiSessioni, elencoSessioni, esci, mancaVerifica, type Utente, type Variabili } from './accesso.ts';
import { corpo, elencoId, tetto, testo, uuid } from './aiuti.ts';
import { attiva, inizia, supera, togli } from './duefattori.ts';
import { righeEsporta } from './mieidati.ts';

/** Chi è fermo vede solo perché, e cosa può fare. */
const fermoDi = (u: Utente): object | null => (u.sospeso_il ? { tipo: 'sospeso', motivo: u.sospeso_motivo, dal: u.sospeso_il.toISOString() }
  : u.cestinato_il ? { tipo: 'cestinato', dal: u.cestinato_il.toISOString(), sparisceIl: new Date(u.cestinato_il.getTime() + GIORNI_RIPENSAMENTO * 86_400_000).toISOString() } : null);

export async function io(ctx: Contesto, u: Utente): Promise<object> {
  const s = await ctx.servizi();
  const base = {
    nome: u.nome, email: ctx.cfg.modo === 'casa' ? null : u.email, ruolo: u.ruolo, gestore: u.ruolo === 'gestore', modo: ctx.cfg.modo, versione: ctx.versione, fuso: u.fuso,
    lingua: u.lingua, tema: u.tema, aspetto: aspettoValido(u.aspetto), fermo: fermoDi(u), servizio: await servizio(ctx), creatoIl: u.creato_il.toISOString(),
  };
  if (base.fermo) return base;
  const n = (await ctx.db.uno<{ nuovi: number; urgenti: number; canali: number; prove: number; ricerche: number; attive: number }>(`select
      (select count(distinct annuncio_id)::int from riscontri_vivi where utente_id = $1 and esito = 'avviso' and not iniziale and visto_il is null and non_centra_il is null and ignorato_il is null and archiviato_il is null) as nuovi,
      (select count(distinct annuncio_id)::int from riscontri_vivi where utente_id = $1 and esito = 'avviso' and not iniziale and visto_il is null and non_centra_il is null and urgente and salvato_il is null and ignorato_il is null and acquistato_il is null and archiviato_il is null) as urgenti,
      (select count(*)::int from canali where utente_id = $1 and stato = 'attivo') as canali, (select count(*)::int from invii where utente_id = $1 and bene) as prove,
      (select count(*)::int from ricerche_vive where utente_id = $1) as ricerche, (select count(*)::int from ricerche_vive where utente_id = $1 and stato = 'attiva') as attive`, [u.id]))!;
  const avvio = avvioValido(u.avvio);
  const flag = await bandiere(ctx);
  const piano = pianoDi(u, ctx.ora());
  return {
    ...base, orari: u.orari, intervallo: u.intervallo, silenzioDa: u.silenzio_da, silenzioA: u.silenzio_a, nuovi: n.nuovi, urgenti: n.urgenti,
    servizi: { telegram: s.telegram !== null, email: await postaPronta(ctx), ebay: s.ebay !== null, whatsapp: await whatsappPronto(ctx), assistente: flag.AI_ASSISTANT_ENABLED && ctx.cfg.assistente !== null }, push: (await chiaviPush(ctx)).pubblica,
    notifiche: {
      fermeFino: u.notifiche_ferme_fino && u.notifiche_ferme_fino > ctx.ora() ? u.notifiche_ferme_fino.toISOString() : null, riepilogoOra: u.riepilogo_ora, avvisaRibassi: u.avvisa_ribassi,
      giro: u.avvisi_giro, ora: u.avvisi_ora, cadenza: u.cadenza, soloOccasioni: u.solo_occasioni, daLeggere: await daLeggere(ctx, u.id),
    },
    avvio: { ...avvio, passi: passiFatti(avvio, n), tutti: PASSI.length }, banner: await bannerDi(ctx, u.id),
    bandiere: { wallapop: flag.WALLAPOP_ENABLED, immagini: flag.IMAGE_SEARCH_ENABLED && s.ebay !== null, condivisioni: flag.SHARING_ENABLED, whatsapp: flag.WHATSAPP_ENABLED },
    piano: flag.PLANS_ENABLED ? { id: piano, nome: PIANI[piano].nome, fino: u.piano_fino?.toISOString() ?? null, limiti: limitiDi(u, ctx.ora()), ricerche: n.ricerche } : null,
    dueFattori: { attiva: u.totp_attivo_il !== null, serve: u.ruolo === 'utente' ? null : mancaVerifica(ctx, u) },
  };
}

export function rotteConto(ctx: Contesto, api: Hono<Variabili>): void {
  api.get('/io', async (c) => c.json(await io(ctx, c.get('utente'))));
  api.put('/io', async (c) => {
    const u = c.get('utente');
    const b = await corpo(c);
    const orari = 'orari' in b ? controllaOrari(b.orari) : u.orari;
    const intervallo = 'intervallo' in b ? controllaIntervallo(b.intervallo) : u.intervallo;
    const fuso = typeof b.fuso === 'string' && fusoValido(b.fuso) ? b.fuso : u.fuso;
    const ora = (v: unknown, prima: number | null): number | null => (v === undefined ? prima : v === null ? null : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23 ? (v as number) : prima);
    // Pausa degli avvisi: fino a una data (al massimo 30 giorni) o tolta con null.
    let ferme = u.notifiche_ferme_fino;
    if (b.notificheFermeFino === null) ferme = null;
    else if (typeof b.notificheFermeFino === 'string') {
      const d = Date.parse(b.notificheFermeFino);
      if (Number.isNaN(d) || d <= ctx.ora().getTime() || d > ctx.ora().getTime() + 30 * 86_400_000) throw new ErroreRichiesta('La pausa degli avvisi va da adesso a 30 giorni.');
      ferme = new Date(d);
    }
    const tra = (v: unknown, da: number, a: number, prima: number, nome: string): number => {
      if (v === undefined) return prima;
      if (!Number.isInteger(v) || (v as number) < da || (v as number) > a) throw new ErroreRichiesta(`${nome} va da ${da} a ${a}.`);
      return v as number;
    };
    if (b.cadenza !== undefined && !['subito', 'ora', 'tre_ore', 'giorno'].includes(b.cadenza as string)) throw new ErroreRichiesta('Scegli quando ricevere gli avvisi.');
    await ctx.db.q(`update utenti set nome = $2, orari = $3, fuso = $4, silenzio_da = $5, silenzio_a = $6, intervallo = $7, notifiche_ferme_fino = $8, riepilogo_ora = $9, avvisa_ribassi = $10,
        avvisi_giro = $11, avvisi_ora = $12, cadenza = $13, solo_occasioni = $14 where id = $1`,
    [u.id, 'nome' in b ? testo(b.nome, 80).trim() : u.nome, orari, fuso, ora(b.silenzioDa, u.silenzio_da), ora(b.silenzioA, u.silenzio_a), intervallo, ferme, ora(b.riepilogoOra, u.riepilogo_ora),
      typeof b.avvisaRibassi === 'boolean' ? b.avvisaRibassi : u.avvisa_ribassi, tra(b.avvisiGiro, 1, 20, u.avvisi_giro, 'Il numero di messaggi per giro'), tra(b.avvisiOra, 5, 120, u.avvisi_ora, 'Il numero di messaggi all\'ora'),
      b.cadenza ?? u.cadenza, typeof b.soloOccasioni === 'boolean' ? b.soloOccasioni : u.solo_occasioni]);
    await ripianifica(ctx, u.id);
    return c.json({ ok: true });
  });
  // Lingua, tema e disposizione: valgono su tutti i dispositivi. Si possono cambiare anche con il conto fermo.
  api.put('/io/aspetto', async (c) => {
    const u = c.get('utente');
    const b = await corpo(c);
    if (b.lingua !== undefined && !eLingua(b.lingua)) throw new ErroreRichiesta('Lingua sconosciuta.');
    if (b.tema !== undefined && !['sistema', 'chiaro', 'scuro'].includes(b.tema as string)) throw new ErroreRichiesta('Tema sconosciuto.');
    const aspetto = b.aspetto === undefined ? null : aspettoValido({ ...aspettoValido(u.aspetto), ...(b.aspetto && typeof b.aspetto === 'object' ? b.aspetto : {}) });
    await ctx.db.q('update utenti set lingua = coalesce($2, lingua), tema = coalesce($3, tema), aspetto = coalesce($4, aspetto) where id = $1', [u.id, b.lingua ?? null, b.tema ?? null, aspetto ? JSON.stringify(aspetto) : null]);
    return c.json({ ok: true });
  });
  api.put('/io/avvio', async (c) => {
    const u = c.get('utente');
    const b = await corpo(c);
    const nuovo = b.daCapo === true ? avvioValido({}) : avvioValido({ ...avvioValido(u.avvio), ...b });
    await ctx.db.q('update utenti set avvio = $2 where id = $1', [u.id, JSON.stringify(nuovo)]);
    return c.json({ ok: true });
  });

  // ── I miei dati ────────────────────────────────────────────────────────────────────────────────────────────
  api.get('/io/esporta', async (c) => {
    const u = c.get('utente');
    tetto(ctx, 'esporta', u.id, 10, 3600_000, 'Hai già scaricato i tuoi dati dieci volte nell\'ultima ora: riprova più tardi.');
    c.header('content-disposition', 'attachment; filename="scoutly-dati.json"');
    return c.json(await righeEsporta(ctx, u));
  });
  api.post('/io/importa', async (c) => {
    const u = c.get('utente');
    tetto(ctx, 'importa', u.id, 20, 3600_000, 'Troppe importazioni nell\'ultima ora: riprova più tardi.');
    const b = await corpo(c);
    return c.json(await importa(ctx, u, b.dati, { prova: b.prova === true, preferenze: b.preferenze === true }));
  });
  // Eliminare il conto: di serie finisce nel cestino per 14 giorni, con tutto fermo e gli accessi esterni chiusi. Con «subito» sparisce adesso.
  api.delete('/io', async (c) => {
    const b = await corpo(c);
    if (b.conferma !== 'cancella') throw new ErroreRichiesta('Conferma mancante.');
    const u = c.get('utente');
    // L'accesso ai gruppi Telegram si chiude anche su Telegram: cancellare la riga non basterebbe.
    await scollega(ctx, u.id);
    if (b.subito === true) {
      const piani = (await ctx.db.q<{ piano_id: string }>('select distinct rp.piano_id from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1', [u.id])).map((p) => p.piano_id);
      await esci(ctx, c);
      await ctx.db.q('delete from utenti where id = $1', [u.id]);
      await ctx.db.q('update piani p set prossimo_il = null where id = any($1::uuid[]) and not exists (select 1 from ricerche_piani rp where rp.piano_id = p.id)', [piani]);
      return c.json({ ok: true, sparisceIl: null });
    }
    const ora = ctx.ora();
    await ctx.db.tx(async (t) => {
      await t.q('update utenti set cestinato_il = $2 where id = $1', [u.id, ora]);
      await t.q(`update avvisi set stato = 'annullato' where utente_id = $1 and stato = 'in_attesa'`, [u.id]);
    });
    await ripianifica(ctx, u.id);
    if (u.sessione) { await chiudiSessioni(ctx, u, 'altre'); await esci(ctx, c); }
    return c.json({ ok: true, sparisceIl: new Date(ora.getTime() + GIORNI_RIPENSAMENTO * 86_400_000).toISOString() });
  });
  api.post('/io/riprendi', async (c) => {
    const u = c.get('utente');
    if (!u.cestinato_il) throw new ErroreRichiesta('Il tuo conto non è nel cestino.', 409);
    if (u.sospeso_il) throw new ErroreRichiesta('Il tuo conto è sospeso.', 403);
    await ctx.db.q('update utenti set cestinato_il = null where id = $1', [u.id]);
    // Quello che è uscito nel frattempo si vedrà, senza una raffica di avvisi.
    await ctx.db.q('update ricerche_piani rp set avviata_il = null from ricerche r where r.id = rp.ricerca_id and r.utente_id = $1', [u.id]);
    await ripianifica(ctx, u.id);
    return c.json({ ok: true });
  });
  api.post('/esci', async (c) => { await esci(ctx, c); return c.json({ ok: true }); });

  // ── Dispositivi e verifica in due passaggi ─────────────────────────────────────────────────────────────────
  api.get('/sessioni', async (c) => c.json({ voci: await elencoSessioni(ctx, c.get('utente')) }));
  api.post('/sessioni/chiudi', async (c) => {
    const quale = (await corpo(c)).quale;
    const u = c.get('utente');
    if (quale === 'tutte') { const chiuse = await chiudiSessioni(ctx, u, 'tutte'); await esci(ctx, c); return c.json({ chiuse }); }
    return c.json({ chiuse: await chiudiSessioni(ctx, u, quale === 'altre' ? 'altre' : uuid(testo(quale, 40))) });
  });
  api.post('/due-fattori/inizia', async (c) => c.json(await inizia(ctx, c.get('utente'))));
  api.post('/due-fattori/attiva', async (c) => c.json(await attiva(ctx, c.get('utente'), testo((await corpo(c)).codice, 20))));
  api.post('/due-fattori/verifica', async (c) => c.json(await supera(ctx, c.get('utente'), testo((await corpo(c)).codice, 20))));
  api.post('/due-fattori/togli', async (c) => { await togli(ctx, c.get('utente'), testo((await corpo(c)).codice, 20)); return c.json({ ok: true }); });

  // ── Cestino ────────────────────────────────────────────────────────────────────────────────────────────────
  api.get('/cestino', async (c) => c.json({ voci: await cestino(ctx, c.get('utente').id) }));
  api.post('/cestino/:id/riprendi', async (c) => c.json(await riprendiRicerca(ctx, c.get('utente').id, uuid(c.req.param('id')))));
  api.delete('/cestino/:id', async (c) => c.json({ tolte: await svuotaCestino(ctx, c.get('utente').id, uuid(c.req.param('id'))) }));
  api.delete('/cestino', async (c) => c.json({ tolte: await svuotaCestino(ctx, c.get('utente').id, null) }));

  // ── Centro notifiche ───────────────────────────────────────────────────────────────────────────────────────
  api.get('/notifiche', async (c) => {
    const tipo = c.req.query('tipo');
    if (tipo && !TIPI_NOTIFICA.includes(tipo as TipoNotifica)) throw new ErroreRichiesta('Tipo di notifica sconosciuto.');
    const prima = c.req.query('prima');
    return c.json(await elencoNotifiche(ctx, c.get('utente').id, { tipo: (tipo as TipoNotifica) ?? null, archiviate: c.req.query('archiviate') === '1', nonLette: c.req.query('nonLette') === '1', prima: prima && !Number.isNaN(Date.parse(prima)) ? new Date(prima) : null, n: Number(c.req.query('n')) || 30 }));
  });
  api.post('/notifiche/azioni', async (c) => {
    const b = await corpo(c);
    if (!eAzioneNotifiche(b.azione)) throw new ErroreRichiesta('Azione sconosciuta.');
    const ids = b.ids === undefined || b.ids === null ? null : elencoId(b.ids, 200);
    if (ids?.length === 0) throw new ErroreRichiesta('Scegli almeno una notifica.');
    const fatte = await agisciNotifiche(ctx, c.get('utente').id, b.azione, ids);
    return c.json({ fatte, daLeggere: await daLeggere(ctx, c.get('utente').id) });
  });
  // Quello che si chiude con la X resta chiuso su ogni dispositivo, e torna solo per fatti nuovi.
  api.post('/chiusure', async (c) => {
    const cosa = testo((await corpo(c)).cosa, 120);
    if (!/^(?:avvisi-falliti|installa|consiglio:[a-z-]{2,40}|(?:comunicazione|manutenzione):[0-9a-f-]{36}(?::\d{1,12})?)$/.test(cosa)) throw new ErroreRichiesta('Non so cosa chiudere.');
    await chiudi(ctx, c.get('utente').id, cosa);
    return c.json({ ok: true });
  });

  // ── Avvisi non partiti ─────────────────────────────────────────────────────────────────────────────────────
  api.get('/avvisi-falliti', async (c) => c.json({ voci: await ctx.db.q(`select a.id, a.tipo, a.errore, coalesce(a.fallito_il, a.creato_il) as quando, c.id as canale, c.tipo as "tipoCanale", c.etichetta, c.stato as "statoCanale", n.titolo, n.fonte,
      (select r.id from riscontri_vivi r where r.annuncio_id = a.annuncio_id and r.utente_id = a.utente_id order by r.punti desc limit 1) as riscontro
    from avvisi a join canali c on c.id = a.canale_id join annunci n on n.id = a.annuncio_id where a.utente_id = $1 and a.stato = 'fallito' and a.archiviato_il is null order by coalesce(a.fallito_il, a.creato_il) desc limit 100`, [c.get('utente').id]) }));
  api.post('/avvisi-falliti/:azione', async (c) => {
    const u = c.get('utente');
    const azione = c.req.param('azione');
    if (azione === 'archivia') return c.json({ fatti: (await ctx.db.q(`update avvisi set archiviato_il = $2 where utente_id = $1 and stato = 'fallito' and archiviato_il is null returning id`, [u.id, ctx.ora()])).length });
    if (azione !== 'riprova') throw new ErroreRichiesta('Azione sconosciuta.', 404);
    tetto(ctx, 'riprova', u.id, 5, 3600_000, 'Hai già riprovato cinque volte nell\'ultima ora: aspetta un po\'.');
    // Solo dove il canale adesso funziona, e solo annunci che ci sono ancora. Partono insieme, in un riepilogo.
    return c.json({ fatti: (await ctx.db.q(`update avvisi a set stato = 'in_attesa', tentativi = 0, errore = null, fallito_il = null, prossimo_il = $2 from canali c, annunci n
      where a.utente_id = $1 and a.stato = 'fallito' and a.archiviato_il is null and c.id = a.canale_id and c.stato = 'attivo' and n.id = a.annuncio_id and not n.svuotato and coalesce(n.disponibilita, '') not in ('chiuso', 'rimosso') returning a.id`, [u.id, ctx.ora()])).length });
  });
}
