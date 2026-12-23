// Il pannello di chi gestisce. Ogni rotta sotto /gestione chiede, sul server, un ruolo e la verifica in due passaggi: nascondere i pulsanti non basta.
// Moderatore: segnalazioni e la panoramica. Gestore: tutto. Quello che cambia qualcosa finisce nel registro.

import type { Hono } from 'hono';
import { BANDIERE, eBandiera } from '../../condiviso/bandiere.ts';
import { CONSERVAZIONE, conservazioneValida } from '../../condiviso/conservazione.ts';
import { FONTI, type Fonte } from '../../condiviso/tipi.ts';
import { provaPosta, postaPronta, spedisci } from '../avvisi/email.ts';
import { spedisciWeb } from '../avvisi/email-web.ts';
import { emailServizio } from '../avvisi/modelli.ts';
import { nomeDelBot, telegram } from '../avvisi/telegram.ts';
import { annota, leggiImpostazione, scriviImpostazione } from '../contesto.ts';
import type { Contesto } from '../contesto.ts';
import { CONNETTORI, connettore } from '../fonti/connettori.ts';
import { scordaToken, tokenEbay } from '../fonti/ebay.ts';
import { ErroreFonte } from '../fonti/errori.ts';
import { accesa, bandiere, scordaBandiere, servizio } from '../gestione/bandiere.ts';
import { chiudiManutenzione, creaComunicazione, elencoComunicazioni, elencoManutenzioni, ritiraComunicazione, salvaManutenzione } from '../gestione/comunicazioni.ts';
import { conservazione } from '../gestione/conservazione.ts';
import { depositoDi, faiCopia, verificaCopia } from '../gestione/copie.ts';
import { consumi, panoramica, prezziDi, statoMercati } from '../gestione/panoramica.ts';
import { cambiaPiano, cambiaRuolo, cercaPersone, chiudiSessioniDi, eliminaPersona, riattiva, sospendi, togliDueFattori, unaPersona } from '../gestione/persone.ts';
import { annotaGestione } from '../gestione/registro-azioni.ts';
import { gestisciSegnalazione, immagineDi, tutteSegnalazioni, unaSegnalazione } from '../gestione/segnalazioni.ts';
import { parla } from '../lingua.ts';
import { ErroreRichiesta } from '../motore/errori.ts';
import { FUSO_SERVER, riaccendiFonte, riprendiFonte, sospendiFonte, statoFonte, usoOggi } from '../motore/fonti.ts';
import { provaImap } from '../motore/posta.ts';
import { testoErrore } from '../registro.ts';
import { conVerifica, soloGestore, soloStaff, type Variabili } from './accesso.ts';
import { corpo, testo, uuid, type C } from './aiuti.ts';

export function rotteGestione(ctx: Contesto, api: Hono<Variabili>): void {
  api.use('/gestione/*', soloStaff, conVerifica(ctx));
  const chi = (c: C): { id: string; ruolo: string } => ({ id: c.get('utente').id, ruolo: c.get('utente').ruolo });
  /** Scrive nel registro un'azione che non ha una transazione sua. */
  const segna = (c: C, azione: string, oggetto: string | null = null, dettagli: Record<string, unknown> = {}): Promise<void> => annotaGestione(ctx, ctx.db, chi(c), azione, oggetto, dettagli);

  // ── Per tutto lo staff ─────────────────────────────────────────────────────────────────────────────────────
  api.get('/gestione/panoramica', async (c) => c.json(await panoramica(ctx)));
  api.get('/gestione/segnalazioni', async (c) => {
    const q = (k: string): string | null => testo(c.req.query(k), 80).trim() || null;
    return c.json(await tutteSegnalazioni(ctx, { stato: q('stato'), categoria: q('categoria'), priorita: q('priorita'), testo: q('testo'), offset: Number(q('offset')) || 0 }));
  });
  api.get('/gestione/segnalazioni/:id', async (c) => c.json(await unaSegnalazione(ctx, null, uuid(c.req.param('id')))));
  api.get('/gestione/segnalazioni/:id/immagine', async (c) => {
    const i = await immagineDi(ctx, null, uuid(c.req.param('id')));
    if (!i) throw new ErroreRichiesta('Non c\'è nessuna immagine.', 404);
    return c.body(new Uint8Array(i.immagine), 200, { 'content-type': i.tipo, 'content-disposition': 'inline', 'cache-control': 'private, no-store' });
  });
  api.post('/gestione/segnalazioni/:id', async (c) => { await gestisciSegnalazione(ctx, chi(c), uuid(c.req.param('id')), await corpo(c)); return c.json({ ok: true }); });

  // ── Da qui in poi solo il gestore ──────────────────────────────────────────────────────────────────────────
  api.use('/gestione/*', soloGestore);

  // Marketplace: stato, interruttore, ripresa.
  api.get('/gestione/marketplace', async (c) => c.json({ voci: await statoMercati(ctx), fuso: FUSO_SERVER }));
  const fonteDi = (c: C): Fonte => { const f = c.req.param('fonte') as Fonte; if (!FONTI.includes(f)) throw new ErroreRichiesta('Marketplace sconosciuto.', 404); return f; };
  api.post('/gestione/marketplace/:fonte/sospendi', async (c) => {
    const f = fonteDi(c);
    const motivo = testo((await corpo(c)).motivo, 200).trim();
    await sospendiFonte(ctx, f, motivo);
    await segna(c, 'marketplace: sospeso', f, { motivo });
    return c.json({ ok: true });
  });
  api.post('/gestione/marketplace/:fonte/riaccendi', async (c) => { const f = fonteDi(c); await riaccendiFonte(ctx, f); await segna(c, 'marketplace: riacceso', f); return c.json({ ok: true }); });
  const riprendi = async (c: C): Promise<Response> => {
    const f = c.req.param('fonte') as Fonte;
    if (!connettore(f)) throw new ErroreRichiesta('Marketplace sconosciuto.', 404);
    await ctx.db.q(`update fonti set dati = dati - 'autenticazione' - 'dettagli_fermi_fino' - 'dettagli_motivo' where id = $1`, [f]);
    await riprendiFonte(ctx, f);
    await segna(c, 'marketplace: ripresa la lettura', f);
    return c.json({ ok: true });
  };
  api.post('/gestione/marketplace/:fonte/riprendi', riprendi);

  // Funzioni, manutenzioni, comunicazioni.
  api.get('/gestione/bandiere', async (c) => {
    const stato = await bandiere(ctx);
    const storia = await ctx.db.q<{ oggetto: string; quando: Date; chi: string | null; dettagli: object }>(`select g.oggetto, g.quando, u.email as chi, g.dettagli from registro_gestione g left join utenti u on u.id = g.chi where g.azione = 'funzione: cambiata' order by g.id desc limit 100`);
    return c.json({ voci: BANDIERE.map((b) => ({ ...b, accesa: stato[b.nome], storia: storia.filter((s) => s.oggetto === b.nome).slice(0, 5).map(({ quando, chi: da, dettagli }) => ({ quando, chi: da, dettagli })) })), servizio: await servizio(ctx) });
  });
  api.put('/gestione/bandiere/:nome', async (c) => {
    const nome = c.req.param('nome');
    const b = BANDIERE.find((x) => x.nome === nome);
    if (!eBandiera(nome) || !b) throw new ErroreRichiesta('Funzione sconosciuta.', 404);
    if ('bloccata' in b) throw new ErroreRichiesta(`Questa funzione non si può accendere. ${b.bloccata}`, 409);
    const d = await corpo(c);
    const si = d.accesa === true;
    const prima = await accesa(ctx, nome);
    await ctx.db.tx(async (t) => {
      await t.q('insert into bandierine (nome, accesa, cambiata_il, cambiata_da) values ($1, $2, $3, $4) on conflict (nome) do update set accesa = excluded.accesa, cambiata_il = excluded.cambiata_il, cambiata_da = excluded.cambiata_da', [nome, si, ctx.ora(), c.get('utente').id]);
      await annotaGestione(ctx, t, chi(c), 'funzione: cambiata', nome, { prima, dopo: si });
    });
    if (nome === 'MAINTENANCE_MODE' || nome === 'READ_ONLY_MODE') {
      const fino = typeof d.finoA === 'string' && !Number.isNaN(Date.parse(d.finoA)) ? new Date(d.finoA).toISOString() : null;
      await scriviImpostazione(ctx, 'manutenzione', si ? JSON.stringify({ messaggio: testo(d.messaggio, 500).trim(), finoA: fino }) : null);
    }
    scordaBandiere(ctx);
    return c.json({ ok: true, servizio: await servizio(ctx) });
  });
  api.get('/gestione/manutenzioni', async (c) => c.json({ voci: await elencoManutenzioni(ctx) }));
  api.post('/gestione/manutenzioni', async (c) => c.json({ id: await salvaManutenzione(ctx, chi(c), null, await corpo(c)) }, 201));
  api.put('/gestione/manutenzioni/:id', async (c) => c.json({ id: await salvaManutenzione(ctx, chi(c), uuid(c.req.param('id')), await corpo(c)) }));
  api.delete('/gestione/manutenzioni/:id', async (c) => { await chiudiManutenzione(ctx, chi(c), uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.get('/gestione/comunicazioni', async (c) => c.json({ voci: await elencoComunicazioni(ctx) }));
  api.post('/gestione/comunicazioni', async (c) => c.json({ id: await creaComunicazione(ctx, chi(c), await corpo(c)) }, 201));
  api.delete('/gestione/comunicazioni/:id', async (c) => { await ritiraComunicazione(ctx, chi(c), uuid(c.req.param('id'))); return c.json({ ok: true }); });

  // Persone.
  api.get('/gestione/persone', async (c) => {
    const q = (k: string): string | null => testo(c.req.query(k), 120).trim() || null;
    const stato = q('stato');
    return c.json(await cercaPersone(ctx, { testo: q('testo'), stato: stato === 'attive' || stato === 'sospese' || stato === 'cestino' ? stato : null, ruolo: q('ruolo'), offset: Number(q('offset')) || 0, n: 50 }));
  });
  api.get('/gestione/persone/:id', async (c) => c.json(await unaPersona(ctx, uuid(c.req.param('id')))));
  api.post('/gestione/persone/:id/:azione', async (c) => {
    const id = uuid(c.req.param('id'));
    const b = await corpo(c);
    switch (c.req.param('azione')) {
      case 'sospendi': await sospendi(ctx, chi(c), id, testo(b.motivo, 300)); break;
      case 'riattiva': await riattiva(ctx, chi(c), id); break;
      case 'ruolo': await cambiaRuolo(ctx, chi(c), id, b.ruolo); break;
      case 'piano': await cambiaPiano(ctx, chi(c), id, b.piano, b.fino); break;
      case 'elimina': if (b.conferma !== 'elimina') throw new ErroreRichiesta('Conferma mancante.'); await eliminaPersona(ctx, chi(c), id); break;
      case 'sessioni': return c.json({ chiuse: await chiudiSessioniDi(ctx, chi(c), id) });
      case 'due-fattori': await togliDueFattori(ctx, chi(c), id); break;
      default: throw new ErroreRichiesta('Azione sconosciuta.', 404);
    }
    return c.json({ ok: true });
  });

  // Registri, avvisi falliti, consumi, versioni, conservazione.
  api.get('/gestione/registro', async (c) => c.json({ voci: await ctx.db.q('select g.id, g.quando, u.email as chi, g.ruolo, g.azione, g.oggetto, g.dettagli, g.richiesta from registro_gestione g left join utenti u on u.id = g.chi where ($1::bigint is null or g.id < $1) order by g.id desc limit 100', [Number(c.req.query('prima')) || null]) }));
  api.get('/gestione/errori', async (c) => {
    const dove = testo(c.req.query('dove'), 60).trim() || null;
    return c.json({
      voci: await ctx.db.q('select id, quando, dove, messaggio from errori where ($1::text is null or dove = $1) and ($2::bigint is null or id < $2) order by id desc limit 100', [dove, Number(c.req.query('prima')) || null]),
      dove: (await ctx.db.q<{ dove: string }>('select distinct dove from errori order by 1')).map((x) => x.dove),
    });
  });
  api.get('/gestione/falliti', async (c) => c.json({ gruppi: await ctx.db.q(`select c.tipo, coalesce(a.errore, 'Senza motivo') as motivo, count(*)::int as quanti, count(distinct a.utente_id)::int as persone, max(coalesce(a.fallito_il, a.creato_il)) as ultimo
    from avvisi a join canali c on c.id = a.canale_id where a.stato = 'fallito' and a.archiviato_il is null group by 1, 2 order by 3 desc limit 50`) }));
  // La coda degli avvisi persi: si rimandano (dove il canale adesso funziona e l'annuncio c'è ancora) o si mettono da parte. Sempre in riepilogo, mai a raffica.
  api.post('/gestione/falliti/:azione', async (c) => {
    const b = await corpo(c);
    const tipo = testo(b.tipo, 20) || null;
    const azione = c.req.param('azione');
    if (azione !== 'riprova' && azione !== 'archivia') throw new ErroreRichiesta('Azione sconosciuta.', 404);
    const r = azione === 'archivia'
      ? await ctx.db.q(`update avvisi a set archiviato_il = $1 from canali c where c.id = a.canale_id and a.stato = 'fallito' and a.archiviato_il is null and ($2::text is null or c.tipo = $2) returning a.id`, [ctx.ora(), tipo])
      : await ctx.db.q(`update avvisi a set stato = 'in_attesa', tentativi = 0, errore = null, fallito_il = null, prossimo_il = $1 from canali c, annunci n where c.id = a.canale_id and a.stato = 'fallito' and a.archiviato_il is null and ($2::text is null or c.tipo = $2)
          and c.stato = 'attivo' and n.id = a.annuncio_id and not n.svuotato and coalesce(n.disponibilita, '') not in ('chiuso', 'rimosso') and a.creato_il > $1::timestamptz - interval '3 days' returning a.id`, [ctx.ora(), tipo]);
    await segna(c, `avvisi falliti: ${azione === 'archivia' ? 'archiviati' : 'rimandati'}`, tipo, { quanti: r.length });
    return c.json({ fatti: r.length });
  });
  api.get('/gestione/consumi', async (c) => c.json(await consumi(ctx)));
  api.put('/gestione/consumi', async (c) => {
    const b = await corpo(c);
    const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
    await scriviImpostazione(ctx, 'consumi', JSON.stringify({ costoWhatsApp: num(b.costoWhatsApp), costoMese: num(b.costoMese) }));
    await scriviImpostazione(ctx, 'limite_db_mb', num(b.limiteDbMb) ? String(Math.round(num(b.limiteDbMb)!)) : null);
    await segna(c, 'consumi: prezzi cambiati');
    return c.json(await prezziDi(ctx));
  });
  api.get('/gestione/versioni', async (c) => c.json({ voci: await ctx.db.q('select versione, installata_il as "installataIl", avviata_il as "avviataIl", avvii from versioni order by installata_il desc limit 50'), attuale: ctx.versione }));
  api.get('/gestione/conservazione', async (c) => c.json({ regole: CONSERVAZIONE, valori: await conservazione(ctx) }));
  api.put('/gestione/conservazione', async (c) => {
    const prima = await conservazione(ctx);
    const dopo = conservazioneValida({ ...prima, ...(await corpo(c)) });
    await scriviImpostazione(ctx, 'conservazione', JSON.stringify(dopo));
    await segna(c, 'conservazione: cambiata', null, Object.fromEntries(Object.entries(dopo).filter(([k, v]) => prima[k as keyof typeof prima] !== v)));
    return c.json({ valori: dopo });
  });

  // Copie di sicurezza.
  api.get('/gestione/copie', async (c) => {
    const d = depositoDi(ctx.cfg);
    return c.json({ dove: d?.dove ?? null, ogniOre: d ? ctx.cfg.copie.ogniOre : 0, tieni: ctx.cfg.copie.tieni,
      voci: await ctx.db.q(`select id, creata_il as "creataIl", motivo, dove, nome, byte::bigint as byte, durata_ms as durata, errore, verificata_il as "verificataIl", verifica_errore as "verificaErrore", eliminata_il as "eliminataIl" from copie order by creata_il desc limit 60`) });
  });
  api.post('/gestione/copie', async (c) => {
    try { const f = await faiCopia(ctx, 'a_mano'); await segna(c, 'copie: fatta', f.nome); return c.json({ id: f.id, nome: f.nome, byte: f.byte }, 201); } catch (e) { throw new ErroreRichiesta(`La copia non è riuscita. ${testoErrore(e)}`, 502); }
  });
  api.post('/gestione/copie/scarica', async (c) => {
    const f = await faiCopia(ctx, 'a_mano', { scarico: true });
    await segna(c, 'copie: scaricata', f.nome);
    return c.body(new Uint8Array(f.file), 200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${f.nome}"`, 'x-nome-file': f.nome });
  });
  api.post('/gestione/copie/:id/verifica', async (c) => {
    try { const r = await verificaCopia(ctx, uuid(c.req.param('id'))); await segna(c, 'copie: provato il ripristino', null, r); return c.json(r); } catch (e) { throw new ErroreRichiesta(`La prova di ripristino non è riuscita. ${testoErrore(e)}`, 502); }
  });

  // ── Servizi collegati ──────────────────────────────────────────────────────────────────────────────────────
  api.get('/gestione/stato', async (c) => {
    const s = await ctx.servizi();
    const f = await statoFonte(ctx, 'vinted');
    const e = await statoFonte(ctx, 'ebay');
    const n = await ctx.db.uno('select (select count(*)::int from utenti) as utenti, (select count(*)::int from ricerche_vive where stato = \'attiva\') as ricerche, (select count(*)::int from letture where stato = \'riuscita\' and finita_il > $1) as riuscite, (select count(*)::int from letture where stato = \'fallita\' and finita_il > $1) as fallite', [new Date(ctx.ora().getTime() - 7 * 86_400_000)]);
    return c.json({
      telegram: { pronto: s.telegram !== null, daAmbiente: ctx.cfg.telegram.token !== null, bot: s.telegram ? await nomeDelBot(ctx).catch(() => null) : null },
      gmail: { pronto: s.gmail !== null, daAmbiente: ctx.cfg.gmail.indirizzo !== null, indirizzo: s.gmail?.indirizzo ?? null, soloLettura: s.gmailSoloLettura },
      email: {
        parte: await postaPronta(ctx), fornitore: s.emailWeb?.fornitore ?? null, mittente: s.emailWeb?.mittente ?? null, daAmbiente: ctx.cfg.emailWeb.fornitore !== null, googlePronto: ctx.cfg.google !== null && ctx.cfg.modo === 'server',
        permessoTolto: (await leggiImpostazione(ctx, 'email_web')) === 'gmail' && (await leggiImpostazione(ctx, 'gmail_api_errore')) !== null, ritorno: `${ctx.cfg.url}/accesso/gmail/ritorno`,
      },
      whatsapp: { pronto: s.whatsapp !== null, acceso: await accesa(ctx, 'WHATSAPP_ENABLED'), daAmbiente: ctx.cfg.whatsapp.token !== null, numeroId: s.whatsapp ? `${s.whatsapp.numeroId.slice(0, 4)}…` : null, verifica: s.whatsapp?.verifica !== null, firma: s.whatsapp?.segretoApp !== null, webhook: `${ctx.cfg.url}/api/whatsapp` },
      vinted: { stato: f.stato, motivo: f.motivo, finoA: f.fino_a, ...(await usoOggi(ctx, 'vinted')), oggi: (await usoOggi(ctx, 'vinted')).pagine, massimo: ctx.cfg.vinted.pagineGiorno, dettagliMassimo: CONNETTORI.vinted.dettagliGiorno(ctx), stop: await ctx.db.q(`select quando, motivo from stop_fonti where fonte = 'vinted' order by quando desc limit 5`), fuso: FUSO_SERVER },
      ebay: {
        pronto: s.ebay !== null, daAmbiente: ctx.cfg.ebay.id !== null, idCliente: s.ebay ? `${s.ebay.id.slice(0, 6)}…` : null, verifica: s.ebayVerifica !== null, verificaDaAmbiente: ctx.cfg.ebay.tokenVerifica !== null,
        endpoint: `${ctx.cfg.url}/api/ebay/notifiche`, stato: e.stato, motivo: e.motivo, finoA: e.fino_a, ...(await usoOggi(ctx, 'ebay')), massimo: ctx.cfg.ebay.chiamateGiorno,
      },
      telegramApp: {
        pronta: s.telegramApp !== null, daAmbiente: ctx.cfg.gruppiTelegram.id !== null, id: s.telegramApp ? `${String(s.telegramApp.id).slice(0, 3)}…` : null,
        account: (await ctx.db.uno<{ n: number }>('select count(*)::int as n from telegram_account'))!.n,
      },
      assistente: ctx.cfg.assistente ? { servizio: new URL(ctx.cfg.assistente.indirizzo).host, modello: ctx.cfg.assistente.modello } : null,
      proxy: Boolean(process.env.NODE_USE_ENV_PROXY && (process.env.HTTPS_PROXY ?? process.env.https_proxy)),
      numeri: n,
    });
  });
  api.put('/gestione/telegram', async (c) => {
    const token = testo((await corpo(c)).token, 120).trim();
    if (!/^\d{6,12}:[\w-]{30,}$/.test(token)) throw new ErroreRichiesta('Non sembra il codice di un bot: è fatto di numeri, due punti e una sequenza lunga. Copialo da @BotFather.');
    let bot: { username: string };
    try { bot = await telegram<{ username: string }>(ctx, 'getMe', {}, { token }); } catch { throw new ErroreRichiesta('Telegram non riconosce questo codice. Controlla di averlo copiato tutto.'); }
    await scriviImpostazione(ctx, 'telegram_token', token, true);
    await scriviImpostazione(ctx, 'telegram_offset', null);
    ctx.scordaServizi();
    await segna(c, 'servizi: bot Telegram', bot.username);
    return c.json({ bot: bot.username });
  });
  api.put('/gestione/gmail', async (c) => {
    const b = await corpo(c);
    const indirizzo = testo(b.indirizzo, 254).trim().toLowerCase();
    const password = testo(b.password, 60).replace(/\s+/g, '');
    if (!/^[^\s@+]+@(?:gmail|googlemail)\.com$/.test(indirizzo)) throw new ErroreRichiesta('Serve un indirizzo Gmail, meglio se creato apposta per Scoutly.');
    if (!/^[a-z]{16}$/i.test(password)) throw new ErroreRichiesta('Serve la «password per le app» di Google: sono 16 lettere. Quella normale non funziona.');
    // Prima la lettura (serve per Subito), poi l'invio: dove l'invio è chiuso (Railway gratuito) la casella si usa lo stesso, solo per leggere.
    try { await provaImap(ctx, indirizzo, password); } catch (e) {
      await annota(ctx, 'gmail', e);
      throw new ErroreRichiesta('Gmail non ha accettato l\'accesso. Controlla l\'indirizzo e crea una nuova password per le app.');
    }
    let soloLettura = false;
    try { await provaPosta(ctx, indirizzo, password); } catch (e) { await annota(ctx, 'gmail-invio', e); soloLettura = true; }
    await scriviImpostazione(ctx, 'gmail_indirizzo', indirizzo);
    await scriviImpostazione(ctx, 'gmail_password', password, true);
    await scriviImpostazione(ctx, 'gmail_solo_lettura', soloLettura ? 'si' : null);
    ctx.scordaServizi();
    await segna(c, 'servizi: Gmail', indirizzo, { soloLettura });
    return c.json({ ok: true, soloLettura });
  });
  // Resend o Brevo: prima di salvare la chiave si manda davvero un'email a chi la sta scrivendo. (Gmail via HTTPS passa dal consenso di Google: accesso.ts.)
  api.put('/gestione/email-web', async (c) => {
    const b = await corpo(c);
    const fornitore = b.fornitore;
    const mittente = testo(b.mittente, 254).trim().toLowerCase();
    const chiave = testo(b.chiave, 300).trim();
    if (fornitore !== 'resend' && fornitore !== 'brevo') throw new ErroreRichiesta('Scegli Resend o Brevo.');
    if (!/^[^\s@"<>]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(mittente)) throw new ErroreRichiesta('Scrivi l\'indirizzo da cui partono le email, verificato nel servizio.');
    if (!/^[\w-]{16,300}$/.test(chiave)) throw new ErroreRichiesta('La chiave non sembra giusta: copiala tutta dal servizio.');
    const u = c.get('utente');
    const a = ctx.cfg.modo === 'casa' ? mittente : u.email;
    const T = parla(u.lingua);
    try { await spedisciWeb(ctx, { fornitore, chiave, mittente }, { a, ...emailServizio(T.t('L\'invio funziona'), [T.t('Da adesso le email di Scoutly partono da qui.')], null, T) }); } catch (e) { throw new ErroreRichiesta(testoErrore(e), 502); }
    await scriviImpostazione(ctx, 'email_web', fornitore);
    await scriviImpostazione(ctx, 'email_web_mittente', mittente);
    await scriviImpostazione(ctx, 'email_web_chiave', chiave, true);
    await scriviImpostazione(ctx, 'gmail_api_errore', null);
    ctx.scordaServizi();
    await segna(c, 'servizi: email via HTTPS', fornitore, { mittente });
    return c.json({ ok: true, a });
  });
  api.post('/gestione/email-prova', async (c) => {
    const u = c.get('utente');
    const T = parla(u.lingua);
    const a = ctx.cfg.modo === 'casa' ? (await ctx.servizi()).gmail?.indirizzo : u.email;
    if (!a) throw new ErroreRichiesta('La posta di Scoutly non è ancora configurata.', 409);
    try { await spedisci(ctx, { a, ...emailServizio(T.t('L\'invio funziona'), [T.t('Se leggi questo messaggio, le email di Scoutly partono e arrivano.')], null, T) }); } catch (e) { throw new ErroreRichiesta(testoErrore(e), 502); }
    return c.json({ a });
  });
  // WhatsApp: si controlla che Meta riconosca token e numero, poi si salvano cifrati. Resta spento finché non si accende la funzione.
  api.put('/gestione/whatsapp', async (c) => {
    const b = await corpo(c);
    const token = testo(b.token, 600).trim();
    const numeroId = testo(b.numeroId, 30).trim();
    const segretoApp = testo(b.segretoApp, 100).trim();
    const verifica = testo(b.verifica, 100).trim();
    if (!/^\d{6,20}$/.test(numeroId)) throw new ErroreRichiesta('Il «Phone number ID» è fatto solo di cifre: copialo da Meta › WhatsApp › API Setup.');
    if (!/^[\w|-]{40,600}$/.test(token)) throw new ErroreRichiesta('Il token non sembra giusto: serve quello permanente di un utente di sistema.');
    if (segretoApp && !/^[0-9a-f]{32}$/i.test(segretoApp)) throw new ErroreRichiesta('L\'«App secret» sono 32 caratteri tra cifre e lettere a-f.');
    const r = await fetch(`${ctx.cfg.whatsapp.base}/${ctx.cfg.whatsapp.versione}/${numeroId}?fields=display_phone_number,verified_name`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000), redirect: 'error' }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { display_phone_number?: string; verified_name?: string } | null;
    if (!r?.ok || !j?.display_phone_number) throw new ErroreRichiesta('Meta non riconosce questo token o questo numero.', 502);
    await scriviImpostazione(ctx, 'whatsapp_token', token, true);
    await scriviImpostazione(ctx, 'whatsapp_numero_id', numeroId);
    await scriviImpostazione(ctx, 'whatsapp_app_segreto', segretoApp || null, true);
    await scriviImpostazione(ctx, 'whatsapp_verifica', verifica || null, true);
    ctx.scordaServizi();
    await segna(c, 'servizi: WhatsApp', j.verified_name ?? null);
    return c.json({ numero: j.display_phone_number, nome: j.verified_name ?? null });
  });
  // Le chiavi di produzione di eBay: si provano chiedendo un accesso prima di salvarle. Il segreto resta cifrato.
  api.put('/gestione/ebay', async (c) => {
    const b = await corpo(c);
    const id = testo(b.id, 200).trim();
    const segreto = testo(b.segreto, 200).trim();
    const verifica = testo(b.verifica, 80).trim();
    if (!/^[\w.-]{10,200}$/.test(id) || !/^[\w.-]{10,200}$/.test(segreto)) throw new ErroreRichiesta('Servono App ID (Client ID) e Cert ID (Client Secret) di produzione, copiati da developer.ebay.com › Application Keys.');
    if (verifica && !/^[\w-]{32,80}$/.test(verifica)) throw new ErroreRichiesta('Il codice di verifica per eBay va da 32 a 80 caratteri: lettere, numeri, «_» e «-».');
    scordaToken();
    try { await tokenEbay({ base: ctx.cfg.ebay.base, chiavi: { id, segreto }, attesaMs: ctx.cfg.ebay.attesaMs }); } catch (e) {
      await annota(ctx, 'ebay-chiavi', e instanceof ErroreFonte ? e.message : e);
      throw new ErroreRichiesta(e instanceof ErroreFonte && e.classe === 'autenticazione' ? 'eBay non accetta queste chiavi: servono quelle di produzione (non Sandbox), dopo aver risposto alla richiesta sulla cancellazione degli account.' : `Non sono riuscito a provare le chiavi: ${(e as Error).message}`);
    }
    await scriviImpostazione(ctx, 'ebay_id', id, true);
    await scriviImpostazione(ctx, 'ebay_segreto', segreto, true);
    if (verifica) await scriviImpostazione(ctx, 'ebay_verifica', verifica, true);
    ctx.scordaServizi();
    // Con chiavi nuove eBay riparte subito, se era fermo per l'accesso o perché le pagine del sito l'avevano rifiutato (403).
    if ((await statoFonte(ctx, 'ebay')).stato !== 'attiva') await riprendiFonte(ctx, 'ebay');
    await segna(c, 'servizi: chiavi eBay');
    return c.json({ ok: true });
  });
  // L'app Telegram per i gruppi: id e hash da my.telegram.org. L'hash resta cifrato. Telegram la controlla al primo accesso.
  api.put('/gestione/telegram-app', async (c) => {
    const b = await corpo(c);
    const id = testo(String(b.id ?? ''), 20).trim();
    const hash = testo(b.hash, 64).trim().toLowerCase();
    if (!/^\d{3,12}$/.test(id)) throw new ErroreRichiesta('L\'«App api_id» è un numero: copialo da my.telegram.org › API development tools.');
    if (!/^[0-9a-f]{32}$/.test(hash)) throw new ErroreRichiesta('L\'«App api_hash» sono 32 caratteri tra cifre e lettere a-f: copialo da my.telegram.org.');
    await scriviImpostazione(ctx, 'telegram_app_id', id);
    await scriviImpostazione(ctx, 'telegram_app_hash', hash, true);
    ctx.scordaServizi();
    await segna(c, 'servizi: app Telegram');
    return c.json({ ok: true });
  });
  api.put('/gestione/ebay/verifica', async (c) => {
    const verifica = testo((await corpo(c)).verifica, 80).trim();
    if (!/^[\w-]{32,80}$/.test(verifica)) throw new ErroreRichiesta('Il codice di verifica per eBay va da 32 a 80 caratteri: lettere, numeri, «_» e «-».');
    await scriviImpostazione(ctx, 'ebay_verifica', verifica, true);
    ctx.scordaServizi();
    return c.json({ ok: true });
  });
  const CHIAVI: Record<string, string[]> = {
    telegram: ['telegram_token'], gmail: ['gmail_indirizzo', 'gmail_password', 'gmail_solo_lettura'], ebay: ['ebay_id', 'ebay_segreto', 'ebay_verifica'], 'telegram-app': ['telegram_app_id', 'telegram_app_hash'],
    'email-web': ['email_web', 'email_web_mittente', 'email_web_chiave', 'gmail_api_errore'], whatsapp: ['whatsapp_token', 'whatsapp_numero_id', 'whatsapp_app_segreto', 'whatsapp_verifica'],
  };
  api.delete('/gestione/:servizio', async (c) => {
    const s = c.req.param('servizio');
    if (!Object.hasOwn(CHIAVI, s)) throw new ErroreRichiesta('Servizio sconosciuto.', 404);
    for (const k of CHIAVI[s]!) await scriviImpostazione(ctx, k, null);
    if (s === 'ebay') scordaToken();
    ctx.scordaServizi();
    await segna(c, 'servizi: scollegato', s);
    return c.json({ ok: true });
  });
  // L'indirizzo di prima, per chi ha ancora aperta una pagina della 0.6.0.
  api.post('/gestione/:fonte/riprendi', riprendi);
}
