// Le richieste dell'interfaccia. Ogni rotta qui sotto ha già un utente, tranne quelle pubbliche in fondo.

import { Hono, type Context } from 'hono';
import { fusoValido } from '../../condiviso/orari.ts';
import { FONTI, type AnnuncioLetto, type Fonte } from '../../condiviso/tipi.ts';
import { aggiungiBrowser, aggiungiEmail, canaleDiSerie, codiceTelegram, confermaCodice, confermaLink, disiscrivi, mandaConferma, provaCanale, togliCanale } from '../avvisi/canali.ts';
import { provaPosta } from '../avvisi/email.ts';
import { chiaviPush } from '../avvisi/push.ts';
import { nomeDelBot, telegram } from '../avvisi/telegram.ts';
import { annota, scriviImpostazione, type Contesto } from '../contesto.ts';
import type { FiltroLetto } from '../fonti/vinted.ts';
import { annullaNonCentra, escludiParola, nonCentra, salva, trovato } from '../motore/azioni.ts';
import { FUSO_SERVER, pagineOggi, riprendiFonte, statoFonte } from '../motore/fonti.ts';
import { attesa } from '../motore/lettore.ts';
import { indirizzoPersonale } from '../motore/posta.ts';
import { ErroreRichiesta, cambiaStato, chiediAnteprima, controllaIntervallo, controllaOrari, controllaSpec, eliminaRicerca, ripianifica, ritmo, salvaRicerca } from '../motore/ricerche.ts';
import type { PaginaSalvata } from '../motore/valuta.ts';
import { esci, serveUtente, soloGestore, type Utente, type Variabili } from './accesso.ts';
import { analytics, dashboard, eVista, leggiSegno, marketplace, ricerche, trovati, unTrovato } from './dati.ts';
import { diagnostica } from './diagnostica.ts';

type C = Context<Variabili>;
const corpo = async (c: Context): Promise<Record<string, unknown>> => {
  const j: unknown = await c.req.json().catch(() => null);
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new ErroreRichiesta('Richiesta illeggibile.');
  return j as Record<string, unknown>;
};
const testo = (v: unknown, massimo = 500): string => (typeof v === 'string' ? v.slice(0, massimo) : '');
const uuid = (v: string | undefined): string => {
  if (!v || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)) throw new ErroreRichiesta('Non trovato.', 404);
  return v;
};
const giorni = (c: Context, serie: number): number => Math.min(90, Math.max(7, Number(c.req.query('giorni')) || serie));

export function creaApi(ctx: Contesto): Hono<Variabili> {
  const api = new Hono<Variabili>();
  pubbliche(ctx, api);
  api.use('*', serveUtente(ctx));

  // ── Chi sono ───────────────────────────────────────────────────────────────────────────────────────────────
  api.get('/io', async (c) => {
    const u = c.get('utente');
    const s = await ctx.servizi();
    const n = await ctx.db.uno<{ nuovi: number }>(`select count(distinct annuncio_id)::int as nuovi from riscontri where utente_id = $1 and esito = 'avviso' and not iniziale and visto_il is null and non_centra_il is null`, [u.id]);
    return c.json({
      nome: u.nome, email: ctx.cfg.modo === 'casa' ? null : u.email, gestore: u.ruolo === 'gestore', modo: ctx.cfg.modo, versione: ctx.versione, fuso: u.fuso, orari: u.orari, intervallo: u.intervallo, silenzioDa: u.silenzio_da, silenzioA: u.silenzio_a, nuovi: n!.nuovi,
      servizi: { telegram: s.telegram !== null, email: s.gmail !== null }, push: (await chiaviPush(ctx)).pubblica,
    });
  });
  api.put('/io', async (c) => {
    const u = c.get('utente');
    const b = await corpo(c);
    const orari = 'orari' in b ? controllaOrari(b.orari) : u.orari;
    const intervallo = 'intervallo' in b ? controllaIntervallo(b.intervallo) : u.intervallo;
    const fuso = typeof b.fuso === 'string' && fusoValido(b.fuso) ? b.fuso : u.fuso;
    const ora = (v: unknown, prima: number | null): number | null => (v === undefined ? prima : v === null ? null : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23 ? (v as number) : prima);
    await ctx.db.q('update utenti set nome = $2, orari = $3, fuso = $4, silenzio_da = $5, silenzio_a = $6, intervallo = $7 where id = $1', [u.id, 'nome' in b ? testo(b.nome, 80).trim() : u.nome, orari, fuso, ora(b.silenzioDa, u.silenzio_da), ora(b.silenzioA, u.silenzio_a), intervallo]);
    await ripianifica(ctx, u.id);
    return c.json({ ok: true });
  });
  api.get('/io/esporta', async (c) => {
    const id = c.get('utente').id;
    const q = (sql: string): Promise<object[]> => ctx.db.q(sql, [id]);
    const dati = {
      formato: 'scoutly-dati', schema: 1, quando: ctx.ora().toISOString(),
      utente: (await q('select email, nome, fuso, orari, intervallo, silenzio_da, silenzio_a, creato_il from utenti where id = $1'))[0],
      ricerche: await q('select titolo, spec, stato, orari, intervallo, creata_il, scade_il from ricerche where utente_id = $1 order by creata_il'),
      canali: await q(`select tipo, etichetta, case when tipo = 'email' then indirizzo end as indirizzo, stato, creato_il from canali where utente_id = $1`),
      trovati: await q(`select a.fonte, a.titolo, a.url, a.prezzo, a.valuta, r.esito, r.punti, r.motivi, r.trovato_il, r.salvato_il, r.non_centra_il from riscontri r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and not a.svuotato order by r.trovato_il`),
    };
    c.header('content-disposition', 'attachment; filename="scoutly-dati.json"');
    return c.json(dati);
  });
  api.delete('/io', async (c) => {
    if ((await corpo(c)).conferma !== 'cancella') throw new ErroreRichiesta('Conferma mancante.');
    const u = c.get('utente');
    const piani = await ctx.db.q<{ piano_id: string }>('select distinct rp.piano_id from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1', [u.id]);
    await esci(ctx, c);
    await ctx.db.q('delete from utenti where id = $1', [u.id]);
    await ctx.db.q('update piani p set prossimo_il = null where id = any($1::uuid[]) and not exists (select 1 from ricerche_piani rp where rp.piano_id = p.id)', [piani.map((p) => p.piano_id)]);
    return c.json({ ok: true });
  });
  api.post('/esci', async (c) => { await esci(ctx, c); return c.json({ ok: true }); });

  // ── Dashboard e numeri ─────────────────────────────────────────────────────────────────────────────────────
  api.get('/dashboard', async (c) => c.json(await dashboard(ctx, c.get('utente'), giorni(c, 7))));
  api.get('/analytics', async (c) => c.json(await analytics(ctx, c.get('utente'), giorni(c, 30))));
  api.get('/marketplace', async (c) => {
    const u = c.get('utente');
    const diario = await ctx.db.q(`select distinct l.id, l.finita_il as quando, l.stato, l.quanti, l.nuovi, l.errore, l.durata_ms as durata, (select string_agg(distinct s.titolo, ', ') from ricerche_piani x join ricerche s on s.id = x.ricerca_id where x.piano_id = l.piano_id and s.utente_id = $1) as ricerca
      from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1 and l.finita_il is not null and l.stato in ('riuscita', 'fallita') order by l.finita_il desc limit 20`, [u.id]);
    const s = await ctx.servizi();
    return c.json({
      voci: await marketplace(ctx, u), diario, ritmo: { intervalloSec: ctx.cfg.vinted.intervalloSec, pagineGiorno: ctx.cfg.vinted.pagineGiorno, oggi: await pagineOggi(ctx, 'vinted'), ...(await ritmo(ctx.db, ctx.cfg.vinted.pagineGiorno)) },
      subito: {
        indirizzo: s.gmail ? indirizzoPersonale(s.gmail.indirizzo, u.indirizzo_subito) : null,
        posta: await ctx.db.q(`select ricevuta_il as quando, tipo, quanti, codice, collegamento, diagnosi from posta where utente_id = $1 order by ricevuta_il desc limit 10`, [u.id]),
      },
    });
  });
  api.put('/marketplace/:id', async (c) => {
    const id = c.req.param('id') as Fonte;
    if (!FONTI.includes(id)) throw new ErroreRichiesta('Marketplace sconosciuto.', 404);
    const u = c.get('utente');
    const accesa = (await corpo(c)).accesa === true;
    await ctx.db.q(accesa ? 'update utenti set fonti_spente = array_remove(fonti_spente, $2) where id = $1' : 'update utenti set fonti_spente = array_append(array_remove(fonti_spente, $2), $2) where id = $1', [u.id, id]);
    // Alla riaccensione quello che è uscito nel frattempo si vede, senza una raffica di avvisi.
    if (accesa) await ctx.db.q(`update ricerche_piani rp set avviata_il = null from ricerche r, piani p where r.id = rp.ricerca_id and p.id = rp.piano_id and r.utente_id = $1 and p.fonte = $2`, [u.id, id]);
    await ripianifica(ctx, u.id);
    return c.json({ ok: true });
  });
  api.get('/categorie', async (c) => {
    const q = testo(c.req.query('q'), 60).trim();
    const voci = await ctx.db.q(`select id, titolo, percorso from categorie where fonte = 'vinted' and ($1 = '' and livello = 0 or $1 <> '' and percorso ilike '%' || $1 || '%') order by (titolo ilike $1 || '%') desc, livello, ordine limit 40`, [q.replace(/[%_\\]/g, '')]);
    return c.json({ voci, complete: (await ctx.db.uno<{ n: number }>('select count(*)::int as n from categorie'))!.n > 20 });
  });

  // ── Anteprima e ricerche ───────────────────────────────────────────────────────────────────────────────────
  api.post('/anteprima', async (c) => {
    const spec = controllaSpec((await corpo(c)).spec);
    if (!spec.fonti.includes('vinted')) return c.json({ letture: [], attesa: 0 });
    const f = await statoFonte(ctx, 'vinted');
    if (f.stato !== 'attiva') throw new ErroreRichiesta(`Adesso non posso guardare su Vinted: ${f.motivo ?? 'la lettura è ferma'}. Puoi attivare la ricerca lo stesso, la controllo appena riprendo.`, 503);
    const letture = await chiediAnteprima(ctx, c.get('utente').id, spec);
    return c.json({ letture: letture.map((l) => l.id), attesa: await tempoDi(ctx, letture.map((l) => l.id)) });
  });
  api.get('/anteprima', async (c) => {
    const ids = testo(c.req.query('ids'), 600).split(',').filter(Boolean).slice(0, 10).map(uuid);
    const l = await ctx.db.q<{ id: string; stato: string; errore: string | null; totale: number | null; risultati: PaginaSalvata | null }>('select id, stato, errore, totale, risultati from letture where id = any($1::uuid[]) and (utente_id = $2 or stato = \'riuscita\')', [ids, c.get('utente').id]);
    if (!l.length) throw new ErroreRichiesta('L\'anteprima è scaduta: rifalla.', 410);
    if (l.some((x) => ['in_coda', 'in_corso'].includes(x.stato))) return c.json({ stato: 'attesa', attesa: await tempoDi(ctx, ids) });
    const buone = l.filter((x) => x.risultati);
    if (!buone.length) return c.json({ stato: 'fallita', errore: l[0]!.errore ?? 'L\'anteprima è scaduta: rifalla.' });
    const annunci = new Map<string, AnnuncioLetto>();
    const filtri = new Map<string, FiltroLetto>();
    for (const x of buone) {
      for (const a of x.risultati!.annunci) annunci.set(a.id, a);
      for (const f of x.risultati!.filtri) filtri.set(`${f.chiave}:${f.valore}`, f);
    }
    return c.json({ stato: 'pronta', annunci: [...annunci.values()], totale: Math.max(...buone.map((x) => x.totale ?? 0)), filtri: [...filtri.values()], note: [...new Set(buone.flatMap((x) => x.risultati!.note))], parziale: buone.length < l.length ? l.find((x) => !x.risultati)?.errore ?? null : null });
  });

  api.get('/ricerche', async (c) => c.json({ voci: await ricerche(ctx, c.get('utente')) }));
  api.get('/ricerche/:id', async (c) => {
    const [r] = await ricerche(ctx, c.get('utente'), uuid(c.req.param('id')));
    if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    return c.json(r);
  });
  const datiRicerca = async (c: C): Promise<Parameters<typeof salvaRicerca>[2]> => {
    const b = await corpo(c);
    const scade = typeof b.scadeIl === 'string' && !Number.isNaN(Date.parse(b.scadeIl)) ? new Date(b.scadeIl) : null;
    return {
      spec: controllaSpec(b.spec), titolo: testo(b.titolo, 120), orari: b.orari === null || b.orari === undefined ? null : controllaOrari(b.orari),
      intervallo: b.intervallo === null || b.intervallo === undefined ? null : controllaIntervallo(b.intervallo),
      canali: Array.isArray(b.canali) ? b.canali.filter((x): x is string => typeof x === 'string').slice(0, 50).map(uuid) : null, scadeIl: scade,
    };
  };
  api.post('/ricerche', async (c) => c.json({ id: await salvaRicerca(ctx, c.get('utente').id, await datiRicerca(c)) }, 201));
  api.put('/ricerche/:id', async (c) => c.json({ id: await salvaRicerca(ctx, c.get('utente').id, await datiRicerca(c), uuid(c.req.param('id'))) }));
  api.delete('/ricerche/:id', async (c) => { await eliminaRicerca(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.post('/ricerche/:id/stato', async (c) => {
    const s = (await corpo(c)).stato;
    if (s !== 'attiva' && s !== 'pausa') throw new ErroreRichiesta('Stato sconosciuto.');
    await cambiaStato(ctx, c.get('utente').id, uuid(c.req.param('id')), s);
    return c.json({ ok: true });
  });
  // Aprire una ricerca azzera il suo «+N», come su Vinted.
  api.post('/ricerche/:id/vista', async (c) => {
    const u = c.get('utente').id;
    const id = uuid(c.req.param('id'));
    await ctx.db.q('update riscontri set visto_il = $3 where ricerca_id = $1 and utente_id = $2 and visto_il is null', [id, u, ctx.ora()]);
    return c.json({ ok: true });
  });

  // ── Annunci trovati ────────────────────────────────────────────────────────────────────────────────────────
  api.get('/trovati', async (c) => {
    const vista = c.req.query('vista') ?? 'avvisi';
    if (!eVista(vista)) throw new ErroreRichiesta('Vista sconosciuta.');
    const r = c.req.query('ricerca');
    return c.json(await trovati(ctx, c.get('utente'), { vista, ricerca: r ? uuid(r) : null, fonte: c.req.query('fonte') ?? null, prima: leggiSegno(c.req.query('prima')), n: Number(c.req.query('n')) || 30 }));
  });
  api.get('/trovati/:id', async (c) => {
    const id = uuid(c.req.param('id'));
    const r = await unTrovato(ctx, c.get('utente'), id);
    if (!r) throw new ErroreRichiesta('Questo annuncio non è più nell\'elenco.', 404);
    await ctx.db.q('update riscontri set visto_il = coalesce(visto_il, $3) where annuncio_id = (select annuncio_id from riscontri where id = $1) and utente_id = $2', [id, c.get('utente').id, ctx.ora()]);
    return c.json(r);
  });
  api.post('/trovati/visti', async (c) => {
    await ctx.db.q('update riscontri set visto_il = $2 where utente_id = $1 and visto_il is null', [c.get('utente').id, ctx.ora()]);
    return c.json({ ok: true });
  });
  api.post('/trovati/:id/salva', async (c) => { await salva(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).si !== false); return c.json({ ok: true }); });
  api.post('/trovati/:id/non-centra', async (c) => c.json(await nonCentra(ctx, c.get('utente').id, uuid(c.req.param('id')))));
  api.delete('/trovati/:id/non-centra', async (c) => { await annullaNonCentra(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.post('/trovati/:id/escludi', async (c) => c.json(await escludiParola(ctx, c.get('utente').id, uuid(c.req.param('id')), testo((await corpo(c)).parola, 60))));

  // ── Canali ─────────────────────────────────────────────────────────────────────────────────────────────────
  api.get('/canali', async (c) => c.json({ voci: await ctx.db.q(`select id, tipo, etichetta, case when tipo = 'email' then indirizzo else '' end as indirizzo, stato, motivo, di_serie as "diSerie", conferma_inviata_il as "confermaIl",
    (select max(inviato_il) from avvisi a where a.canale_id = c.id and a.stato = 'inviato') as ultimo from canali c where utente_id = $1 order by array_position(array['telegram','gruppo','browser','email'], tipo), creato_il`, [c.get('utente').id]) }));
  api.post('/canali/email', async (c) => c.json({ id: await aggiungiEmail(ctx, c.get('utente').id, testo((await corpo(c)).indirizzo, 254)) }, 201));
  api.post('/canali/telegram', async (c) => c.json(await codiceTelegram(ctx, c.get('utente').id, (await corpo(c)).gruppo === true)));
  api.post('/canali/browser', async (c) => { const b = await corpo(c); return c.json({ id: await aggiungiBrowser(ctx, c.get('utente').id, b.iscrizione, testo(b.etichetta, 80)) }, 201); });
  api.post('/canali/:id/conferma', async (c) => { await confermaCodice(ctx, c.get('utente').id, uuid(c.req.param('id')), testo((await corpo(c)).codice, 12)); return c.json({ ok: true }); });
  api.post('/canali/:id/rimanda', async (c) => { await mandaConferma(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.post('/canali/:id/prova', async (c) => { await provaCanale(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.put('/canali/:id', async (c) => { await canaleDiSerie(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).diSerie === true); return c.json({ ok: true }); });
  api.delete('/canali/:id', async (c) => { await togliCanale(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });

  api.get('/diagnostica', async (c) => c.json(await diagnostica(ctx, c.get('utente'))));
  gestione(ctx, api);
  return api;
}

/** Quanti secondi mancano a un'anteprima, contando chi è in fila prima. */
async function tempoDi(ctx: Contesto, ids: string[]): Promise<number> {
  const r = await ctx.db.uno<{ davanti: number }>(`select count(*)::int as davanti from letture where fonte = 'vinted' and stato in ('in_coda', 'in_corso') and creata_il <= (select max(creata_il) from letture where id = any($1::uuid[]) and stato in ('in_coda', 'in_corso'))`, [ids]);
  return r!.davanti ? (await attesa(ctx)) + (r!.davanti - 1) * ctx.cfg.vinted.intervalloSec + 3 : 0;
}

// ── Solo per chi gestisce Scoutly ────────────────────────────────────────────────────────────────────────────

function gestione(ctx: Contesto, api: Hono<Variabili>): void {
  api.use('/gestione/*', soloGestore);
  api.get('/gestione/stato', async (c) => {
    const s = await ctx.servizi();
    const f = await statoFonte(ctx, 'vinted');
    const n = await ctx.db.uno('select (select count(*)::int from utenti) as utenti, (select count(*)::int from ricerche where stato = \'attiva\') as ricerche, (select count(*)::int from letture where stato = \'riuscita\' and finita_il > $1) as riuscite, (select count(*)::int from letture where stato = \'fallita\' and finita_il > $1) as fallite', [new Date(ctx.ora().getTime() - 7 * 86_400_000)]);
    return c.json({
      telegram: { pronto: s.telegram !== null, daAmbiente: ctx.cfg.telegram.token !== null, bot: s.telegram ? await nomeDelBot(ctx).catch(() => null) : null },
      gmail: { pronto: s.gmail !== null, daAmbiente: ctx.cfg.gmail.indirizzo !== null, indirizzo: s.gmail?.indirizzo ?? null },
      vinted: { stato: f.stato, motivo: f.motivo, finoA: f.fino_a, oggi: await pagineOggi(ctx, 'vinted'), massimo: ctx.cfg.vinted.pagineGiorno, stop: await ctx.db.q(`select quando, motivo from stop_fonti where fonte = 'vinted' order by quando desc limit 5`), fuso: FUSO_SERVER }, numeri: n,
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
    return c.json({ bot: bot.username });
  });
  api.put('/gestione/gmail', async (c) => {
    const b = await corpo(c);
    const indirizzo = testo(b.indirizzo, 254).trim().toLowerCase();
    const password = testo(b.password, 60).replace(/\s+/g, '');
    if (!/^[^\s@+]+@(?:gmail|googlemail)\.com$/.test(indirizzo)) throw new ErroreRichiesta('Serve un indirizzo Gmail, meglio se creato apposta per Scoutly.');
    if (!/^[a-z]{16}$/i.test(password)) throw new ErroreRichiesta('Serve la «password per le app» di Google: sono 16 lettere. Quella normale non funziona.');
    try { await provaPosta(ctx, indirizzo, password); } catch (e) {
      await annota(ctx, 'gmail', e);
      throw new ErroreRichiesta('Gmail non ha accettato l\'accesso. Controlla l\'indirizzo e crea una nuova password per le app.');
    }
    await scriviImpostazione(ctx, 'gmail_indirizzo', indirizzo);
    await scriviImpostazione(ctx, 'gmail_password', password, true);
    ctx.scordaServizi();
    return c.json({ ok: true });
  });
  api.delete('/gestione/:servizio', async (c) => {
    const s = c.req.param('servizio');
    if (s === 'telegram') await scriviImpostazione(ctx, 'telegram_token', null);
    else if (s === 'gmail') { await scriviImpostazione(ctx, 'gmail_indirizzo', null); await scriviImpostazione(ctx, 'gmail_password', null); } else throw new ErroreRichiesta('Servizio sconosciuto.', 404);
    ctx.scordaServizi();
    return c.json({ ok: true });
  });
  api.post('/gestione/vinted/riprendi', async (c) => { await riprendiFonte(ctx, 'vinted'); return c.json({ ok: true }); });
}

// ── Senza accesso: i link nelle email ────────────────────────────────────────────────────────────────────────

function pubbliche(ctx: Contesto, api: Hono<Variabili>): void {
  const biglietto = async (c: Context): Promise<{ b: Record<string, unknown>; dati: Record<string, string> }> => {
    const b = await corpo(c);
    const dati = ctx.cassaforte.verifica(testo(b.biglietto, 600));
    if (dati?.t !== 'r' || !dati.r) throw new ErroreRichiesta('Questo link è scaduto o non è completo.', 410);
    return { b, dati };
  };
  api.get('/pubblico/info', (c) => c.json({ modo: ctx.cfg.modo, contatto: ctx.cfg.contatto, versione: ctx.versione }));
  api.post('/pubblico/conferma', async (c) => c.json({ indirizzo: await confermaLink(ctx, testo((await corpo(c)).biglietto, 600)) }));
  api.post('/pubblico/disiscrivi', async (c) => c.json({ indirizzo: await disiscrivi(ctx, testo((await corpo(c)).biglietto, 600)) }));
  api.post('/pubblico/annuncio', async (c) => { const r = await trovato(ctx, null, (await biglietto(c)).dati.r!); return c.json({ titolo: r.titolo, ricerca: r.ricerca, segnato: r.non_centra_il !== null }); });
  api.post('/pubblico/non-centra', async (c) => c.json(await nonCentra(ctx, null, (await biglietto(c)).dati.r!)));
  api.post('/pubblico/escludi', async (c) => { const { b, dati } = await biglietto(c); return c.json(await escludiParola(ctx, null, dati.r!, testo(b.parola, 60))); });
}

export type { Utente };
