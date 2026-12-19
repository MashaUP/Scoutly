// Le richieste dell'interfaccia. Ogni rotta qui sotto ha già un utente, tranne quelle pubbliche in fondo.

import { Hono, type Context } from 'hono';
import { fusoValido } from '../../condiviso/orari.ts';
import { createHash } from 'node:crypto';
import { FONTI, type AnnuncioLetto, type Fonte } from '../../condiviso/tipi.ts';
import { aggiungiBrowser, aggiungiEmail, canaleDiSerie, codiceTelegram, confermaCodice, confermaLink, disiscrivi, mandaConferma, provaCanale, togliCanale } from '../avvisi/canali.ts';
import { provaPosta } from '../avvisi/email.ts';
import { chiaviPush } from '../avvisi/push.ts';
import { nomeDelBot, telegram } from '../avvisi/telegram.ts';
import { annota, scriviImpostazione, type Contesto } from '../contesto.ts';
import { CONNETTORI, FONTI_LETTE, connettore } from '../fonti/connettori.ts';
import { scordaToken, tokenEbay } from '../fonti/ebay.ts';
import { ErroreFonte } from '../fonti/errori.ts';
import type { FiltroLetto } from '../fonti/vinted.ts';
import { acquistato, annullaNonCentra, escludiParola, etichetta, etichetteUsate, ignora, nonCentra, salva, trovato } from '../motore/azioni.ts';
import { FUSO_SERVER, riprendiFonte, statoFonte, usoOggi } from '../motore/fonti.ts';
import { accedi, annullaAccesso, cercaInTutte, chiediCodice, elencoChat, password, scegliChat, scollega, statoGruppi } from '../motore/gruppi.ts';
import { attesa } from '../motore/lettore.ts';
import { indirizzoPersonale, provaImap } from '../motore/posta.ts';
import {
  ErroreRichiesta, aggiornaRicerca, azioneMultipla, cambiaStato, chiediAnteprima, controllaIntervallo, controllaOrari, controllaSpec, creaGruppo, duplicaRicerca, eAzioneMultipla, ordinaRicerche,
  eliminaGruppo, eliminaRicerca, fontiPronte, pagineRicerche, rinominaGruppo, ripianifica, ritmo, salvaRicerca,
} from '../motore/ricerche.ts';
import type { PaginaSalvata } from '../motore/valuta.ts';
import { esci, serveUtente, soloGestore, type Utente, type Variabili } from './accesso.ts';
import { analytics, dashboard, eOrdine, eVista, leggiSegno, marketplace, ricerche, trovati, unTrovato, type Filtri } from './dati.ts';
import { csv, righeDa, xlsx } from './esporta.ts';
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
    const n = await ctx.db.uno<{ nuovi: number; urgenti: number }>(`select count(distinct annuncio_id)::int as nuovi,
      count(distinct annuncio_id) filter (where urgente and salvato_il is null and ignorato_il is null and acquistato_il is null)::int as urgenti
      from riscontri where utente_id = $1 and esito = 'avviso' and not iniziale and visto_il is null and non_centra_il is null`, [u.id]);
    return c.json({
      nome: u.nome, email: ctx.cfg.modo === 'casa' ? null : u.email, gestore: u.ruolo === 'gestore', modo: ctx.cfg.modo, versione: ctx.versione, fuso: u.fuso, orari: u.orari, intervallo: u.intervallo, silenzioDa: u.silenzio_da, silenzioA: u.silenzio_a, nuovi: n!.nuovi, urgenti: n!.urgenti,
      servizi: { telegram: s.telegram !== null, email: s.gmail !== null && !s.gmailSoloLettura, ebay: s.ebay !== null }, push: (await chiaviPush(ctx)).pubblica,
      notifiche: { fermeFino: u.notifiche_ferme_fino && u.notifiche_ferme_fino > ctx.ora() ? u.notifiche_ferme_fino.toISOString() : null, riepilogoOra: u.riepilogo_ora, avvisaRibassi: u.avvisa_ribassi },
    });
  });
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
    const ribassi = typeof b.avvisaRibassi === 'boolean' ? b.avvisaRibassi : u.avvisa_ribassi;
    await ctx.db.q('update utenti set nome = $2, orari = $3, fuso = $4, silenzio_da = $5, silenzio_a = $6, intervallo = $7, notifiche_ferme_fino = $8, riepilogo_ora = $9, avvisa_ribassi = $10 where id = $1',
      [u.id, 'nome' in b ? testo(b.nome, 80).trim() : u.nome, orari, fuso, ora(b.silenzioDa, u.silenzio_da), ora(b.silenzioA, u.silenzio_a), intervallo, ferme, ora(b.riepilogoOra, u.riepilogo_ora), ribassi]);
    await ripianifica(ctx, u.id);
    return c.json({ ok: true });
  });
  api.get('/io/esporta', async (c) => {
    const id = c.get('utente').id;
    const q = (sql: string): Promise<object[]> => ctx.db.q(sql, [id]);
    const dati = {
      formato: 'scoutly-dati', schema: 2, quando: ctx.ora().toISOString(),
      utente: (await q('select email, nome, fuso, orari, intervallo, silenzio_da, silenzio_a, riepilogo_ora, avvisa_ribassi, creato_il from utenti where id = $1'))[0],
      gruppi: await q('select nome, ordine from gruppi where utente_id = $1 order by ordine, nome'),
      ricerche: await q('select r.titolo, r.spec, r.stato, r.orari, r.intervallo, r.notifiche, g.nome as gruppo, r.creata_il, r.scade_il from ricerche r left join gruppi g on g.id = r.gruppo_id where r.utente_id = $1 order by r.creata_il'),
      canali: await q(`select tipo, etichetta, case when tipo = 'email' then indirizzo end as indirizzo, stato, creato_il from canali where utente_id = $1`),
      // eBay escluso: la sua licenza non permette di esportarne i dati.
      trovati: await q(`select a.fonte, a.titolo, a.url, a.prezzo, a.valuta, r.esito, r.punti, r.motivi, r.trovato_il, r.salvato_il, r.non_centra_il, r.ignorato_il, r.acquistato_il, r.tag from riscontri r join annunci a on a.id = r.annuncio_id where r.utente_id = $1 and not a.svuotato and a.fonte <> 'ebay' order by r.trovato_il`),
    };
    c.header('content-disposition', 'attachment; filename="scoutly-dati.json"');
    return c.json(dati);
  });
  api.delete('/io', async (c) => {
    if ((await corpo(c)).conferma !== 'cancella') throw new ErroreRichiesta('Conferma mancante.');
    const u = c.get('utente');
    const piani = await ctx.db.q<{ piano_id: string }>('select distinct rp.piano_id from ricerche_piani rp join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1', [u.id]);
    // L'accesso ai gruppi Telegram si chiude anche su Telegram: cancellare la riga non basterebbe.
    await scollega(ctx, u.id);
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
    const diario = await ctx.db.q(`select distinct l.id, l.fonte, l.finita_il as quando, l.stato, l.quanti, l.nuovi, l.errore, l.durata_ms as durata, (select string_agg(distinct s.titolo, ', ') from ricerche_piani x join ricerche s on s.id = x.ricerca_id where x.piano_id = l.piano_id and s.utente_id = $1) as ricerca
      from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche r on r.id = rp.ricerca_id where r.utente_id = $1 and l.finita_il is not null and l.stato in ('riuscita', 'fallita') order by l.finita_il desc limit 20`, [u.id]);
    const s = await ctx.servizi();
    const ritmi: Record<string, object> = {};
    for (const f of FONTI_LETTE) {
      const k = CONNETTORI[f];
      ritmi[f] = { intervalloSec: k.intervalloSec(ctx), pagineGiorno: k.pagineGiorno(ctx), dettagliGiorno: k.dettagliGiorno(ctx), ...(await usoOggi(ctx, f)), oggi: (await usoOggi(ctx, f)).pagine, ...(await ritmo(ctx.db, f, pagineRicerche(ctx, f))) };
    }
    return c.json({
      voci: await marketplace(ctx, u), diario, ritmo: ritmi.vinted, ritmi,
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
    const { pronte, saltate } = await fontiPronte(ctx, spec);
    if (!pronte.length) {
      if (!saltate.length) return c.json({ letture: [], attesa: 0, saltate });
      throw new ErroreRichiesta(`Adesso non posso guardare: ${saltate.map((x) => x.motivo).join(' ')} Puoi attivare la ricerca lo stesso, la controllo appena riprendo.`, 503);
    }
    const letture = await chiediAnteprima(ctx, c.get('utente').id, spec, 'anteprima', pronte);
    return c.json({ letture: letture.map((l) => l.id), attesa: await tempoDi(ctx, letture.map((l) => l.id)), saltate });
  });
  api.get('/anteprima', async (c) => {
    const ids = testo(c.req.query('ids'), 600).split(',').filter(Boolean).slice(0, 10).map(uuid);
    const l = await ctx.db.q<{ id: string; fonte: Fonte; stato: string; errore: string | null; totale: number | null; risultati: PaginaSalvata | null }>('select id, fonte, stato, errore, totale, risultati from letture where id = any($1::uuid[]) and (utente_id = $2 or stato = \'riuscita\')', [ids, c.get('utente').id]);
    if (!l.length) throw new ErroreRichiesta('L\'anteprima è scaduta: rifalla.', 410);
    if (l.some((x) => ['in_coda', 'in_corso'].includes(x.stato))) return c.json({ stato: 'attesa', attesa: await tempoDi(ctx, ids) });
    const buone = l.filter((x) => x.risultati);
    if (!buone.length) return c.json({ stato: 'fallita', errore: l[0]!.errore ?? 'L\'anteprima è scaduta: rifalla.' });
    const annunci = new Map<string, AnnuncioLetto & { fonte: Fonte }>();
    const filtri = new Map<string, FiltroLetto>();
    for (const x of buone) {
      for (const a of x.risultati!.annunci) annunci.set(`${x.fonte}:${a.id}`, { ...a, fonte: x.fonte });
      for (const f of x.risultati!.filtri) filtri.set(`${f.chiave}:${f.valore}`, f);
    }
    const totali: Partial<Record<Fonte, number>> = {};
    for (const x of buone) totali[x.fonte] = Math.max(totali[x.fonte] ?? 0, x.totale ?? 0);
    return c.json({ stato: 'pronta', annunci: [...annunci.values()], totali, totale: Math.max(...buone.map((x) => x.totale ?? 0)), filtri: [...filtri.values()], note: [...new Set(buone.flatMap((x) => x.risultati!.note))], parziale: buone.length < l.length ? l.find((x) => !x.risultati)?.errore ?? null : null });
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
      gruppo: b.gruppo === undefined ? undefined : b.gruppo === null ? null : uuid(testo(b.gruppo, 40)), notifiche: typeof b.notifiche === 'boolean' ? b.notifiche : undefined,
    };
  };
  api.post('/ricerche', async (c) => c.json({ id: await salvaRicerca(ctx, c.get('utente').id, await datiRicerca(c)) }, 201));
  // Prima di «/ricerche/:id»: «ordine» non è un id.
  api.put('/ricerche/ordine', async (c) => {
    const b = await corpo(c);
    const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === 'string').slice(0, 500).map(uuid) : [];
    if (!ids.length) throw new ErroreRichiesta('Manca l\'ordine delle ricerche.');
    await ordinaRicerche(ctx, c.get('utente').id, ids);
    return c.json({ ok: true });
  });
  api.put('/ricerche/:id', async (c) => c.json({ id: await salvaRicerca(ctx, c.get('utente').id, await datiRicerca(c), uuid(c.req.param('id'))) }));
  api.delete('/ricerche/:id', async (c) => { await eliminaRicerca(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  // Rinominare, spostare in un gruppo, accendere o spegnere gli avvisi, senza toccare le regole.
  api.patch('/ricerche/:id', async (c) => {
    const b = await corpo(c);
    await aggiornaRicerca(ctx, c.get('utente').id, uuid(c.req.param('id')), {
      titolo: typeof b.titolo === 'string' ? testo(b.titolo, 120) : undefined,
      gruppo: b.gruppo === undefined ? undefined : b.gruppo === null ? null : uuid(testo(b.gruppo, 40)),
      notifiche: typeof b.notifiche === 'boolean' ? b.notifiche : undefined,
    });
    return c.json({ ok: true });
  });
  api.post('/ricerche/:id/duplica', async (c) => c.json({ id: await duplicaRicerca(ctx, c.get('utente').id, uuid(c.req.param('id'))) }, 201));
  api.get('/ricerche/:id/modifiche', async (c) => {
    const id = uuid(c.req.param('id'));
    const mia = await ctx.db.uno('select 1 from ricerche where id = $1 and utente_id = $2', [id, c.get('utente').id]);
    if (!mia) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    return c.json({ voci: await ctx.db.q('select quando, cosa from ricerche_modifiche where ricerca_id = $1 order by quando desc, id desc limit 100', [id]) });
  });
  api.post('/ricerche/azioni', async (c) => {
    const b = await corpo(c);
    if (!eAzioneMultipla(b.azione)) throw new ErroreRichiesta('Azione sconosciuta.');
    const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === 'string').slice(0, 200).map(uuid) : [];
    if (!ids.length) throw new ErroreRichiesta('Scegli almeno una ricerca.');
    const gruppo = b.azione === 'gruppo' && b.gruppo ? uuid(testo(b.gruppo, 40)) : null;
    return c.json({ fatte: await azioneMultipla(ctx, c.get('utente').id, ids, b.azione, gruppo) });
  });

  // ── Gruppi di ricerche ────────────────────────────────────────────────────────────────────────────────────
  api.get('/gruppi', async (c) => c.json({ voci: await ctx.db.q(`select g.id, g.nome, (select count(*)::int from ricerche r where r.gruppo_id = g.id) as ricerche from gruppi g where g.utente_id = $1 order by g.ordine, g.nome`, [c.get('utente').id]) }));
  api.post('/gruppi', async (c) => c.json({ id: await creaGruppo(ctx, c.get('utente').id, (await corpo(c)).nome) }, 201));
  api.put('/gruppi/:id', async (c) => { await rinominaGruppo(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).nome); return c.json({ ok: true }); });
  api.delete('/gruppi/:id', async (c) => { await eliminaGruppo(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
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
  const filtri = (c: C): Filtri => {
    const q = (k: string): string | undefined => c.req.query(k) || undefined;
    const vista = q('vista') ?? 'avvisi';
    if (!eVista(vista)) throw new ErroreRichiesta('Vista sconosciuta.');
    const ordine = q('ordine') ?? 'recenti';
    if (!eOrdine(ordine)) throw new ErroreRichiesta('Ordine sconosciuto.');
    const cent = (k: string): number | null => { const v = q(k); return v !== undefined && /^\d{1,9}$/.test(v) ? Number(v) : null; };
    const fonte = q('fonte');
    if (fonte && !FONTI.includes(fonte as Fonte)) throw new ErroreRichiesta('Marketplace sconosciuto.');
    const stato = q('stato');
    if (stato && !['nuovo', 'visto', 'preferito', 'ignorato', 'acquistato', 'non_disponibile'].includes(stato)) throw new ErroreRichiesta('Stato sconosciuto.');
    const priorita = q('priorita');
    if (priorita && !['alta', 'media', 'bassa'].includes(priorita)) throw new ErroreRichiesta('Priorità sconosciuta.');
    const prima = q('prima');
    return {
      vista, ordine, ricerca: q('ricerca') ? uuid(q('ricerca')) : null, gruppo: q('gruppo') ? uuid(q('gruppo')) : null, fonte: fonte ?? null,
      testo: q('testo') ? testo(q('testo'), 80) : null, prezzoDa: cent('prezzoDa'), prezzoA: cent('prezzoA'), tag: q('tag') ? testo(q('tag'), 30) : null,
      priorita: (priorita as Filtri['priorita']) ?? null, stato: (stato as Filtri['stato']) ?? null, soloOccasioni: q('occasioni') === '1',
      prima: leggiSegno(prima), offset: prima?.startsWith('o:') ? Number(prima.slice(2)) || 0 : ordine === 'recenti' ? undefined : 0, n: Number(q('n')) || 30,
    };
  };
  api.get('/trovati', async (c) => c.json(await trovati(ctx, c.get('utente'), filtri(c))));
  // Gli stessi filtri dell'elenco, fino a 5.000 annunci. eBay non c'è: lo chiede la sua licenza.
  api.get('/trovati/esporta', async (c) => {
    const u = c.get('utente');
    const formato = c.req.query('formato') === 'xlsx' ? 'xlsx' : 'csv';
    const f = { ...filtri(c), senzaEbay: true, offset: 0, n: 200 };
    const voci: Awaited<ReturnType<typeof trovati>>['voci'] = [];
    for (let giro = 0; giro < 25; giro++) {
      const p = await trovati(ctx, u, { ...f, offset: giro * 200 });
      voci.push(...p.voci);
      if (!p.altri) break;
    }
    const righe = righeDa(voci);
    const nome = `scoutly-annunci-${ctx.ora().toISOString().slice(0, 10)}.${formato}`;
    c.header('content-disposition', `attachment; filename="${nome}"`);
    c.header('cache-control', 'no-store');
    if (formato === 'xlsx') {
      c.header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      return c.body(new Uint8Array(xlsx(righe, u.fuso, ctx.ora())));
    }
    c.header('content-type', 'text/csv; charset=utf-8');
    return c.body(csv(righe, u.fuso));
  });
  api.get('/etichette', async (c) => c.json({ voci: await etichetteUsate(ctx, c.get('utente').id) }));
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
  api.post('/trovati/:id/ignora', async (c) => { await ignora(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).si !== false); return c.json({ ok: true }); });
  api.post('/trovati/:id/acquistato', async (c) => { await acquistato(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).si !== false); return c.json({ ok: true }); });
  api.put('/trovati/:id/tag', async (c) => c.json({ tag: await etichetta(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).tag) }));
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

  // ── Gruppi Telegram (0.6.0): accesso con l'account della persona, poi la scelta dei gruppi ──────────────────────
  api.get('/telegram-gruppi', async (c) => c.json(await statoGruppi(ctx, c.get('utente').id)));
  api.post('/telegram-gruppi/codice', async (c) => { await chiediCodice(ctx, c.get('utente').id, testo((await corpo(c)).telefono, 40)); return c.json(await statoGruppi(ctx, c.get('utente').id)); });
  api.post('/telegram-gruppi/accedi', async (c) => c.json(await accedi(ctx, c.get('utente').id, testo((await corpo(c)).codice, 20))));
  api.post('/telegram-gruppi/password', async (c) => c.json(await password(ctx, c.get('utente').id, testo((await corpo(c)).password, 200))));
  api.post('/telegram-gruppi/annulla', (c) => { annullaAccesso(ctx, c.get('utente').id); return c.json({ ok: true }); });
  api.get('/telegram-gruppi/chat', async (c) => c.json({ voci: await elencoChat(ctx, c.get('utente').id) }));
  api.put('/telegram-gruppi/chat', async (c) => {
    const b = await corpo(c);
    const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === 'string' && /^\d{1,20}$/.test(x)).slice(0, 200) : [];
    return c.json({ scelte: await scegliChat(ctx, c.get('utente').id, ids) });
  });
  api.post('/telegram-gruppi/ricerche', async (c) => c.json({ fatte: await cercaInTutte(ctx, c.get('utente').id) }));
  api.delete('/telegram-gruppi', async (c) => { await scollega(ctx, c.get('utente').id); return c.json({ ok: true }); });

  api.get('/diagnostica', async (c) => c.json(await diagnostica(ctx, c.get('utente'))));
  gestione(ctx, api);
  return api;
}

/** Quanti secondi mancano a un'anteprima, contando chi è in fila prima. */
async function tempoDi(ctx: Contesto, ids: string[]): Promise<number> {
  let piu = 0;
  for (const f of FONTI_LETTE) {
    const c = CONNETTORI[f];
    const r = await ctx.db.uno<{ davanti: number }>(`select count(*)::int as davanti from letture where fonte = $2 and stato in ('in_coda', 'in_corso') and creata_il <= (select max(creata_il) from letture where id = any($1::uuid[]) and fonte = $2 and stato in ('in_coda', 'in_corso'))`, [ids, f]);
    if (r!.davanti) piu = Math.max(piu, (await attesa(ctx, c)) + (r!.davanti - 1) * c.intervalloSec(ctx) + 3);
  }
  return piu;
}

// ── Solo per chi gestisce Scoutly ────────────────────────────────────────────────────────────────────────────

function gestione(ctx: Contesto, api: Hono<Variabili>): void {
  api.use('/gestione/*', soloGestore);
  api.get('/gestione/stato', async (c) => {
    const s = await ctx.servizi();
    const f = await statoFonte(ctx, 'vinted');
    const e = await statoFonte(ctx, 'ebay');
    const n = await ctx.db.uno('select (select count(*)::int from utenti) as utenti, (select count(*)::int from ricerche where stato = \'attiva\') as ricerche, (select count(*)::int from letture where stato = \'riuscita\' and finita_il > $1) as riuscite, (select count(*)::int from letture where stato = \'fallita\' and finita_il > $1) as fallite', [new Date(ctx.ora().getTime() - 7 * 86_400_000)]);
    return c.json({
      telegram: { pronto: s.telegram !== null, daAmbiente: ctx.cfg.telegram.token !== null, bot: s.telegram ? await nomeDelBot(ctx).catch(() => null) : null },
      gmail: { pronto: s.gmail !== null, daAmbiente: ctx.cfg.gmail.indirizzo !== null, indirizzo: s.gmail?.indirizzo ?? null, soloLettura: s.gmailSoloLettura },
      vinted: { stato: f.stato, motivo: f.motivo, finoA: f.fino_a, ...(await usoOggi(ctx, 'vinted')), oggi: (await usoOggi(ctx, 'vinted')).pagine, massimo: ctx.cfg.vinted.pagineGiorno, dettagliMassimo: CONNETTORI.vinted.dettagliGiorno(ctx), stop: await ctx.db.q(`select quando, motivo from stop_fonti where fonte = 'vinted' order by quando desc limit 5`), fuso: FUSO_SERVER },
      ebay: {
        pronto: s.ebay !== null, daAmbiente: ctx.cfg.ebay.id !== null, idCliente: s.ebay ? `${s.ebay.id.slice(0, 6)}…` : null, verifica: s.ebayVerifica !== null, verificaDaAmbiente: ctx.cfg.ebay.tokenVerifica !== null,
        endpoint: `${ctx.cfg.url}/api/ebay/notifiche`, stato: e.stato, motivo: e.motivo, finoA: e.fino_a, ...(await usoOggi(ctx, 'ebay')), massimo: ctx.cfg.ebay.chiamateGiorno,
      },
      telegramApp: {
        pronta: s.telegramApp !== null, daAmbiente: ctx.cfg.gruppiTelegram.id !== null, id: s.telegramApp ? `${String(s.telegramApp.id).slice(0, 3)}…` : null,
        account: (await ctx.db.uno<{ n: number }>('select count(*)::int as n from telegram_account'))!.n,
      },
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
    return c.json({ ok: true, soloLettura });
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
    return c.json({ ok: true });
  });
  api.put('/gestione/ebay/verifica', async (c) => {
    const verifica = testo((await corpo(c)).verifica, 80).trim();
    if (!/^[\w-]{32,80}$/.test(verifica)) throw new ErroreRichiesta('Il codice di verifica per eBay va da 32 a 80 caratteri: lettere, numeri, «_» e «-».');
    await scriviImpostazione(ctx, 'ebay_verifica', verifica, true);
    ctx.scordaServizi();
    return c.json({ ok: true });
  });
  api.delete('/gestione/:servizio', async (c) => {
    const s = c.req.param('servizio');
    if (s === 'telegram') await scriviImpostazione(ctx, 'telegram_token', null);
    else if (s === 'gmail') { await scriviImpostazione(ctx, 'gmail_indirizzo', null); await scriviImpostazione(ctx, 'gmail_password', null); await scriviImpostazione(ctx, 'gmail_solo_lettura', null); }
    else if (s === 'ebay') { for (const k of ['ebay_id', 'ebay_segreto', 'ebay_verifica']) await scriviImpostazione(ctx, k, null); scordaToken(); }
    else if (s === 'telegram-app') { await scriviImpostazione(ctx, 'telegram_app_id', null); await scriviImpostazione(ctx, 'telegram_app_hash', null); }
    else throw new ErroreRichiesta('Servizio sconosciuto.', 404);
    ctx.scordaServizi();
    return c.json({ ok: true });
  });
  api.post('/gestione/:fonte/riprendi', async (c) => {
    const f = c.req.param('fonte');
    if (!connettore(f as Fonte)) throw new ErroreRichiesta('Marketplace sconosciuto.', 404);
    await ctx.db.q(`update fonti set dati = dati - 'autenticazione' - 'dettagli_fermi_fino' - 'dettagli_motivo' where id = $1`, [f]);
    await riprendiFonte(ctx, f as Fonte);
    return c.json({ ok: true });
  });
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
  // Cancellazione degli account eBay (obbligatoria per avere le chiavi). Scoutly non conserva dati degli utenti di eBay:
  // alla notifica risponde che l'ha ricevuta e non deve cancellare niente. La verifica: SHA-256 di codice + token + indirizzo.
  const endpointEbay = `${ctx.cfg.url}/api/ebay/notifiche`;
  api.get('/ebay/notifiche', async (c) => {
    const codice = testo(c.req.query('challenge_code'), 200);
    const token = (await ctx.servizi()).ebayVerifica;
    if (!codice || !token) throw new ErroreRichiesta(token ? 'Manca challenge_code.' : 'Il codice di verifica per eBay non è ancora impostato.', token ? 400 : 503);
    return c.json({ challengeResponse: createHash('sha256').update(codice).update(token).update(endpointEbay).digest('hex') });
  });
  api.post('/ebay/notifiche', async (c) => {
    await c.req.text().catch(() => '');
    return c.body(null, 204);
  });
  api.post('/pubblico/conferma', async (c) => c.json({ indirizzo: await confermaLink(ctx, testo((await corpo(c)).biglietto, 600)) }));
  api.post('/pubblico/disiscrivi', async (c) => c.json({ indirizzo: await disiscrivi(ctx, testo((await corpo(c)).biglietto, 600)) }));
  api.post('/pubblico/annuncio', async (c) => { const r = await trovato(ctx, null, (await biglietto(c)).dati.r!); return c.json({ titolo: r.titolo, ricerca: r.ricerca, segnato: r.non_centra_il !== null }); });
  api.post('/pubblico/non-centra', async (c) => c.json(await nonCentra(ctx, null, (await biglietto(c)).dati.r!)));
  api.post('/pubblico/escludi', async (c) => { const { b, dati } = await biglietto(c); return c.json(await escludiParola(ctx, null, dati.r!, testo(b.parola, 60))); });
}

export type { Utente };
