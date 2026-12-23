// Le richieste dell'interfaccia. Ogni rotta qui sotto ha già un utente, tranne quelle pubbliche in fondo.

import { Hono, type MiddlewareHandler } from 'hono';
import { limitiDi } from '../../condiviso/piani.ts';
import { interpretaLista, type Frase } from '../../condiviso/frase.ts';
import { nomeDaTitoli } from '../../condiviso/nome-da-titoli.ts';
import { FONTI, type AnnuncioLetto, type Fonte, type Spec } from '../../condiviso/tipi.ts';
import { aggiungiBrowser, aggiungiEmail, aggiungiWhatsApp, canaleDiSerie, codiceTelegram, confermaCodice, mandaConferma, provaCanale, togliCanale } from '../avvisi/canali.ts';
import type { Contesto } from '../contesto.ts';
import { CONNETTORI, FONTI_LETTE } from '../fonti/connettori.ts';
import { assistentePronto, interpretaCon } from '../fonti/assistente.ts';
import { cercaPerImmagine } from '../fonti/ebay.ts';
import { ErroreFonte } from '../fonti/errori.ts';
import type { FiltroLetto } from '../fonti/vinted.ts';
import { accesa, servizio } from '../gestione/bandiere.ts';
import { aggiungiMessaggio, apriSegnalazione, immagineDi, leggiImmagine, mieSegnalazioni, unaSegnalazione } from '../gestione/segnalazioni.ts';
import { acquistato, annotaAnnuncio, annullaNonCentra, azioneAnnunci, cambiaPasso, eAzioneAnnunci, ePasso, escludiParola, etichetta, etichetteUsate, ignora, nonCentra, salva } from '../motore/azioni.ts';
import { accettaCondivisione, conChi, condividi, esciDaComune, guardaCondivisione, mieCondivisioni, revoca } from '../motore/condivisioni.ts';
import { parla } from '../lingua.ts';
import { cercaLuoghi, conCoord } from '../luoghi.ts';
import { contaPagina, statoFonte, usoOggi } from '../motore/fonti.ts';
import { accedi, annullaAccesso, cercaInTutte, chiediCodice, elencoChat, password, scegliChat, scollega, statoGruppi } from '../motore/gruppi.ts';
import { attesa } from '../motore/lettore.ts';
import { indirizzoPersonale } from '../motore/posta.ts';
import {
  ErroreRichiesta, aggiornaRicerca, archiviaRicerca, azioneMultipla, cambiaStato, chiediAnteprima, controllaIntervallo, controllaOrari, controllaSpec, creaGruppo, duplicaRicerca, eAzioneMultipla, ordinaRicerche,
  eliminaGruppo, eliminaRicerca, fontiPronte, pagineRicerche, rinominaGruppo, ripianifica, ritmo, salvaRicerca,
} from '../motore/ricerche.ts';
import { seguiDaLink } from '../motore/seguiti.ts';
import type { PaginaSalvata } from '../motore/valuta.ts';
import { serveUtente, type Utente, type Variabili } from './accesso.ts';
import { corpo, elencoId, giorni, tetto, testo, uuid, type C } from './aiuti.ts';
import { rotteConto } from './conto.ts';
import { analytics, dashboard, eOrdine, eVista, leggiSegno, marketplace, ricerche, trovati, unTrovato, type Filtri } from './dati.ts';
import { csv, json, righeDa, xlsx } from './esporta.ts';
import { diagnostica } from './diagnostica.ts';
import { rotteGestione } from './gestione.ts';
import { diagnosi } from './prove.ts';
import { rottePubbliche } from './pubbliche.ts';

const ORA_MS = 3600_000;
/** In manutenzione entra solo chi gestisce; in sola lettura gli altri guardano e basta. Lo decide il server, non la pagina. */
const controllaServizio = (ctx: Contesto): MiddlewareHandler<Variabili> => async (c, avanti) => {
  if (c.get('utente').ruolo === 'gestore' || c.req.path === '/api/esci') return avanti();
  const s = await servizio(ctx);
  if (s.stato === 'chiuso') { if (s.finoA) c.header('retry-after', String(Math.max(60, Math.ceil((Date.parse(s.finoA) - ctx.ora().getTime()) / 1000)))); return c.json({ errore: 'Scoutly è in manutenzione: torna tra poco.', manutenzione: s }, 503); }
  if (s.stato === 'sola_lettura' && !['GET', 'HEAD'].includes(c.req.method)) return c.json({ errore: 'Adesso Scoutly è in sola lettura: puoi guardare, ma non modificare.', solaLettura: true }, 503);
  return avanti();
};

export function creaApi(ctx: Contesto): Hono<Variabili> {
  const api = new Hono<Variabili>();
  rottePubbliche(ctx, api);
  api.use('*', serveUtente(ctx), controllaServizio(ctx));
  rotteConto(ctx, api);

  // ── Dashboard e numeri ─────────────────────────────────────────────────────────────────────────────────────
  api.get('/dashboard', async (c) => c.json(await dashboard(ctx, c.get('utente'), giorni(c, 7))));
  api.get('/analytics', async (c) => c.json(await analytics(ctx, c.get('utente'), giorni(c, 30))));
  api.get('/marketplace', async (c) => {
    const u = c.get('utente');
    const diario = await ctx.db.q(`select distinct l.id, l.fonte, l.finita_il as quando, l.stato, l.quanti, l.nuovi, l.errore, l.durata_ms as durata, (select string_agg(distinct s.titolo, ', ') from ricerche_piani x join ricerche_vive s on s.id = x.ricerca_id where x.piano_id = l.piano_id and s.utente_id = $1) as ricerca
      from letture l join ricerche_piani rp on rp.piano_id = l.piano_id join ricerche_vive r on r.id = rp.ricerca_id where r.utente_id = $1 and l.finita_il is not null and l.stato in ('riuscita', 'fallita') order by l.finita_il desc limit 40`, [u.id]);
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
    const u = c.get('utente');
    const spec = controllaSpec((await corpo(c)).spec);
    const massimo = limitiDi(u, ctx.ora()).anteprimeOra;
    tetto(ctx, 'anteprima', u.id, massimo, ORA_MS, `Hai già fatto ${massimo} anteprime nell'ultima ora: aspetta un po'. La ricerca si può attivare anche senza.`);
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
    const l = await ctx.db.q<{ id: string; fonte: Fonte; stato: string; errore: string | null; totale: number | null; durata_ms: number | null; risultati: PaginaSalvata | null }>('select id, fonte, stato, errore, totale, durata_ms, risultati from letture where id = any($1::uuid[]) and (utente_id = $2 or stato = \'riuscita\')', [ids, c.get('utente').id]);
    if (!l.length) throw new ErroreRichiesta('L\'anteprima è scaduta: rifalla.', 410);
    if (l.some((x) => ['in_coda', 'in_corso'].includes(x.stato))) return c.json({ stato: 'attesa', attesa: await tempoDi(ctx, ids) });
    const buone = l.filter((x) => x.risultati);
    if (!buone.length) return c.json({ stato: 'fallita', errore: l[0]!.errore ?? 'L\'anteprima è scaduta: rifalla.' });
    const annunci = new Map<string, AnnuncioLetto & { fonte: Fonte }>();
    const filtri = new Map<string, FiltroLetto>();
    for (const x of buone) {
      for (const a of x.risultati!.annunci) annunci.set(`${x.fonte}:${a.id}`, { ...conCoord(a), fonte: x.fonte });
      for (const f of x.risultati!.filtri) filtri.set(`${f.chiave}:${f.valore}`, f);
    }
    const totali: Partial<Record<Fonte, number>> = {};
    for (const x of buone) totali[x.fonte] = Math.max(totali[x.fonte] ?? 0, x.totale ?? 0);
    // Cosa si è guardato davvero: per ogni pagina il marketplace, com'è andata, quanti annunci e quanto ci ha messo.
    const letture = l.map((x) => ({ fonte: x.fonte, bene: x.risultati !== null, annunci: x.risultati?.annunci.length ?? 0, totale: x.totale, ms: x.durata_ms, errore: x.risultati ? null : x.errore }));
    return c.json({ stato: 'pronta', letture, annunci: [...annunci.values()], totali, totale: Math.max(...buone.map((x) => x.totale ?? 0)), filtri: [...filtri.values()], note: [...new Set(buone.flatMap((x) => x.risultati!.note))], parziale: buone.length < l.length ? l.find((x) => !x.risultati)?.errore ?? null : null });
  });

  // ── Capire cosa si cerca: una frase, una lista, una foto, un luogo ─────────────────────────────────────────
  api.get('/luoghi', (c) => c.json({ voci: cercaLuoghi(testo(c.req.query('q'), 80)) }));
  /** Alla frase capita si aggiungono le coordinate del luogo, che conosce solo il server. */
  const conLuogo = (f: Extract<Frase, { ok: true }>): { spec: Spec; luogo: string | null } => {
    const l = f.luogo ? cercaLuoghi(f.luogo.nome, 1)[0] : undefined;
    return { spec: { ...f.spec, sinonimi: true, distanza: l && f.luogo ? { luogo: l.nome, lat: l.lat, lon: l.lon, km: f.luogo.km, senza: true } : null }, luogo: f.luogo && !l ? f.luogo.nome : null };
  };
  api.post('/interpreta', async (c) => {
    const t = testo((await corpo(c)).testo, 600).trim();
    if (!t) throw new ErroreRichiesta('Scrivi cosa cerchi.');
    if (await assistentePronto(ctx)) tetto(ctx, 'assistente', c.get('utente').id, 30, ORA_MS, 'Hai già usato l\'assistente trenta volte nell\'ultima ora: riprova più tardi.');
    const { frase, come } = await interpretaCon(ctx, t);
    if (!frase.ok) throw new ErroreRichiesta(frase.motivo);
    const { spec, luogo } = conLuogo(frase);
    return c.json({ spec, come, luogoSconosciuto: luogo });
  });
  api.post('/interpreta-lista', async (c) => c.json({ voci: interpretaLista(testo((await corpo(c)).testo, 10_000)).map(({ riga, frase }) => (frase.ok ? { riga, spec: conLuogo(frase).spec, errore: null } : { riga, spec: null, errore: frase.motivo })) }));
  api.post('/ricerche/lista', async (c) => {
    const u = c.get('utente');
    tetto(ctx, 'liste', u.id, 6, ORA_MS, 'Hai già creato molte ricerche in poco tempo: riprova tra un\'ora.');
    const b = await corpo(c);
    const voci = Array.isArray(b.voci) ? b.voci.slice(0, 50) : [];
    if (!voci.length) throw new ErroreRichiesta('Scegli almeno una riga.');
    const nome = testo(b.gruppo, 60).trim();
    const gruppo = nome ? (await ctx.db.uno<{ id: string }>('select id from gruppi where utente_id = $1 and lower(nome) = lower($2)', [u.id, nome]))?.id ?? await creaGruppo(ctx, u.id, nome) : null;
    const ids: string[] = [];
    const rifiutate: { riga: number; motivo: string }[] = [];
    for (const [i, v] of voci.entries()) {
      try { ids.push(await salvaRicerca(ctx, u.id, { spec: controllaSpec((v as { spec?: unknown })?.spec), titolo: testo((v as { titolo?: unknown })?.titolo, 120), orari: null, intervallo: null, canali: null, scadeIl: null, gruppo, stato: b.inPausa === true ? 'pausa' : 'attiva', nota: 'Creata da una lista' })); } catch (e) {
        if (!(e instanceof ErroreRichiesta)) throw e;
        rifiutate.push({ riga: i, motivo: e.message });
      }
    }
    return c.json({ ids, rifiutate }, 201);
  });
  api.post('/ricerca-immagine', async (c) => {
    if (!(await accesa(ctx, 'IMAGE_SEARCH_ENABLED'))) throw new ErroreRichiesta('La ricerca per immagine è spenta su questo Scoutly.', 409);
    const chiavi = (await ctx.servizi()).ebay;
    if (!chiavi) throw new ErroreRichiesta('La ricerca per immagine usa eBay: servono le sue chiavi, che collega chi gestisce Scoutly.', 409);
    const immagine = leggiImmagine((await corpo(c)).immagine);
    if (!immagine) throw new ErroreRichiesta('Scegli un\'immagine.');
    tetto(ctx, 'immagini', c.get('utente').id, 20, ORA_MS, 'Hai già cercato venti immagini nell\'ultima ora: riprova più tardi.');
    // Conta come una lettura di eBay: con il circuito aperto, o finite le chiamate del giorno, non si insiste.
    const f = await statoFonte(ctx, 'ebay');
    if (f.stato !== 'attiva') throw new ErroreRichiesta(f.motivo ?? 'eBay adesso non si può leggere.', 503);
    if ((await usoOggi(ctx, 'ebay')).pagine >= ctx.cfg.ebay.chiamateGiorno) throw new ErroreRichiesta('Le chiamate a eBay di oggi sono finite: riprova domani.', 429);
    await contaPagina(ctx, 'ebay');
    try {
      const p = await cercaPerImmagine(immagine.dati, { base: ctx.cfg.ebay.base, chiavi, attesaMs: ctx.cfg.ebay.attesaMs });
      return c.json({ nome: nomeDaTitoli(p.annunci.map((a) => a.titolo)), annunci: p.annunci.slice(0, 20) });
    } catch (e) { if (e instanceof ErroreFonte) throw new ErroreRichiesta(e.message, 502); throw e; }
  });

  api.get('/ricerche', async (c) => c.json({ voci: await ricerche(ctx, c.get('utente')) }));
  api.get('/ricerche/:id', async (c) => {
    const [r] = await ricerche(ctx, c.get('utente'), uuid(c.req.param('id')));
    if (!r) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    return c.json(r);
  });
  const prioritaDi = (v: unknown): number => { if (v !== -1 && v !== 0 && v !== 1) throw new ErroreRichiesta('Priorità sconosciuta.'); return v; };
  const datiRicerca = async (c: C): Promise<Parameters<typeof salvaRicerca>[2]> => {
    const b = await corpo(c);
    const scade = typeof b.scadeIl === 'string' && !Number.isNaN(Date.parse(b.scadeIl)) ? new Date(b.scadeIl) : null;
    return {
      spec: controllaSpec(b.spec), titolo: testo(b.titolo, 120), orari: b.orari === null || b.orari === undefined ? null : controllaOrari(b.orari),
      intervallo: b.intervallo === null || b.intervallo === undefined ? null : controllaIntervallo(b.intervallo),
      canali: Array.isArray(b.canali) ? b.canali.filter((x): x is string => typeof x === 'string').slice(0, 50).map(uuid) : null, scadeIl: scade,
      gruppo: b.gruppo === undefined ? undefined : b.gruppo === null ? null : uuid(testo(b.gruppo, 40)), notifiche: typeof b.notifiche === 'boolean' ? b.notifiche : undefined,
      priorita: b.priorita === undefined ? undefined : prioritaDi(b.priorita), avvisaSe: b.avvisaSe === undefined ? undefined : b.avvisaSe === 'tutti' || b.avvisaSe === 'occasioni' ? b.avvisaSe : null,
    };
  };
  api.post('/ricerche', async (c) => {
    tetto(ctx, 'ricerche', c.get('utente').id, 60, ORA_MS, 'Hai creato molte ricerche in poco tempo: riprova tra un\'ora.');
    return c.json({ id: await salvaRicerca(ctx, c.get('utente').id, await datiRicerca(c)) }, 201);
  });
  // Prima di «/ricerche/:id»: «ordine» non è un id.
  api.put('/ricerche/ordine', async (c) => {
    const b = await corpo(c);
    const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === 'string').slice(0, 500).map(uuid) : [];
    if (!ids.length) throw new ErroreRichiesta('Manca l\'ordine delle ricerche.');
    await ordinaRicerche(ctx, c.get('utente').id, ids);
    return c.json({ ok: true });
  });
  api.put('/ricerche/:id', async (c) => c.json({ id: await salvaRicerca(ctx, c.get('utente').id, await datiRicerca(c), uuid(c.req.param('id'))) }));
  api.delete('/ricerche/:id', async (c) => { const e = await eliminaRicerca(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true, ...e }); });
  // Rinominare, spostare in un gruppo, accendere o spegnere gli avvisi, senza toccare le regole.
  api.patch('/ricerche/:id', async (c) => {
    const b = await corpo(c);
    await aggiornaRicerca(ctx, c.get('utente').id, uuid(c.req.param('id')), {
      titolo: typeof b.titolo === 'string' ? testo(b.titolo, 120) : undefined,
      gruppo: b.gruppo === undefined ? undefined : b.gruppo === null ? null : uuid(testo(b.gruppo, 40)),
      notifiche: typeof b.notifiche === 'boolean' ? b.notifiche : undefined, preferita: typeof b.preferita === 'boolean' ? b.preferita : undefined, priorita: b.priorita === undefined ? undefined : prioritaDi(b.priorita),
    });
    return c.json({ ok: true });
  });
  api.post('/ricerche/:id/archivio', async (c) => { await archiviaRicerca(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).si !== false); return c.json({ ok: true }); });
  api.get('/ricerche/:id/comune', async (c) => c.json({ voci: await conChi(ctx, c.get('utente').id, uuid(c.req.param('id'))) }));
  api.delete('/ricerche/:id/comune', async (c) => { await esciDaComune(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.post('/ricerche/:id/duplica', async (c) => c.json({ id: await duplicaRicerca(ctx, c.get('utente').id, uuid(c.req.param('id'))) }, 201));
  api.get('/ricerche/:id/modifiche', async (c) => {
    const id = uuid(c.req.param('id'));
    const mia = await ctx.db.uno('select 1 as c from ricerche_vive where id = $1 and utente_id = $2', [id, c.get('utente').id]);
    if (!mia) throw new ErroreRichiesta('Questa ricerca non esiste più.', 404);
    return c.json({ voci: await ctx.db.q('select quando, cosa, chi from ricerche_modifiche where ricerca_id = $1 order by quando desc, id desc limit 100', [id]) });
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
  api.get('/gruppi', async (c) => c.json({ voci: await ctx.db.q(`select g.id, g.nome, (select count(*)::int from ricerche_vive r where r.gruppo_id = g.id) as ricerche from gruppi g where g.utente_id = $1 order by g.ordine, g.nome`, [c.get('utente').id]) }));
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
    if (stato && !['nuovo', 'visto', 'preferito', 'ignorato', 'acquistato', 'non_disponibile', 'da_valutare', 'contattato', 'ribassato'].includes(stato)) throw new ErroreRichiesta('Stato sconosciuto.');
    const priorita = q('priorita');
    if (priorita && !['alta', 'media', 'bassa'].includes(priorita)) throw new ErroreRichiesta('Priorità sconosciuta.');
    const prima = q('prima');
    return {
      vista, ordine, ids: q('ids') ? elencoId(q('ids')!.split(','), 200) : null, ricerca: q('ricerca') ? uuid(q('ricerca')) : null, gruppo: q('gruppo') ? uuid(q('gruppo')) : null, fonte: fonte ?? null,
      testo: q('testo') ? testo(q('testo'), 80) : null, prezzoDa: cent('prezzoDa'), prezzoA: cent('prezzoA'), tag: q('tag') ? testo(q('tag'), 30) : null,
      priorita: (priorita as Filtri['priorita']) ?? null, stato: (stato as Filtri['stato']) ?? null, soloOccasioni: q('occasioni') === '1',
      prima: leggiSegno(prima), offset: prima?.startsWith('o:') ? Number(prima.slice(2)) || 0 : ordine === 'recenti' ? undefined : 0, n: Number(q('n')) || 30,
    };
  };
  api.get('/trovati', async (c) => c.json(await trovati(ctx, c.get('utente'), filtri(c))));
  // Gli stessi filtri dell'elenco, fino a 5.000 annunci. eBay non c'è: lo chiede la sua licenza.
  api.get('/trovati/esporta', async (c) => {
    const u = c.get('utente');
    tetto(ctx, 'esporta-annunci', u.id, 30, ORA_MS, 'Hai già esportato gli annunci trenta volte nell\'ultima ora: riprova più tardi.');
    const chiesto = c.req.query('formato');
    const formato = chiesto === 'xlsx' || chiesto === 'json' ? chiesto : 'csv';
    const f = { ...filtri(c), senzaEbay: true, offset: 0, n: 200 };
    const voci: Awaited<ReturnType<typeof trovati>>['voci'] = [];
    for (let giro = 0; giro < 25; giro++) {
      const p = await trovati(ctx, u, { ...f, offset: giro * 200 });
      voci.push(...p.voci);
      if (!p.altri) break;
    }
    const T = parla(u.lingua);
    const righe = righeDa(voci, T);
    const nome = `scoutly-annunci-${ctx.ora().toISOString().slice(0, 10)}.${formato}`;
    c.header('content-disposition', `attachment; filename="${nome}"`);
    c.header('cache-control', 'no-store');
    if (formato === 'xlsx') {
      c.header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      return c.body(new Uint8Array(xlsx(righe, u.fuso, ctx.ora(), T)));
    }
    if (formato === 'json') { c.header('content-type', 'application/json; charset=utf-8'); return c.body(json(voci, ctx.ora())); }
    c.header('content-type', 'text/csv; charset=utf-8');
    return c.body(csv(righe, u.fuso, T));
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
  // Più annunci insieme: archivio, watchlist, scarta, togli dagli elenchi, stato personale.
  api.post('/trovati/azioni', async (c) => {
    const b = await corpo(c);
    const ids = elencoId(b.ids, 500);
    if (!ids.length) throw new ErroreRichiesta('Scegli almeno un annuncio.');
    if (b.azione === 'passo') {
      if (!ePasso(b.passo)) throw new ErroreRichiesta('Stato sconosciuto.');
      return c.json({ fatte: await cambiaPasso(ctx, c.get('utente').id, ids, b.passo) });
    }
    if (!eAzioneAnnunci(b.azione)) throw new ErroreRichiesta('Azione sconosciuta.');
    return c.json({ fatte: await azioneAnnunci(ctx, c.get('utente').id, ids, b.azione) });
  });
  // La watchlist da un link: nessuna ricerca, solo quell'annuncio.
  api.post('/seguiti', async (c) => {
    tetto(ctx, 'seguiti', c.get('utente').id, 60, ORA_MS, 'Hai aggiunto molti annunci in poco tempo: riprova tra un\'ora.');
    return c.json(await seguiDaLink(ctx, c.get('utente'), testo((await corpo(c)).link, 1000)), 201);
  });
  api.put('/trovati/:id/nota', async (c) => c.json({ nota: await annotaAnnuncio(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).nota) }));
  api.post('/trovati/:id/salva', async (c) => { await salva(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).si !== false); return c.json({ ok: true }); });
  api.post('/trovati/:id/non-centra', async (c) => c.json(await nonCentra(ctx, c.get('utente').id, uuid(c.req.param('id')))));
  api.delete('/trovati/:id/non-centra', async (c) => { await annullaNonCentra(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.post('/trovati/:id/ignora', async (c) => { await ignora(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).si !== false); return c.json({ ok: true }); });
  api.post('/trovati/:id/acquistato', async (c) => { await acquistato(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).si !== false); return c.json({ ok: true }); });
  api.put('/trovati/:id/tag', async (c) => c.json({ tag: await etichetta(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).tag) }));
  api.post('/trovati/:id/escludi', async (c) => c.json(await escludiParola(ctx, c.get('utente').id, uuid(c.req.param('id')), testo((await corpo(c)).parola, 60))));

  // ── Canali ─────────────────────────────────────────────────────────────────────────────────────────────────
  api.get('/canali', async (c) => c.json({ voci: await ctx.db.q(`select id, tipo, etichetta, case when tipo = 'email' then indirizzo else '' end as indirizzo, (select count(*)::int from invii i where i.canale_id = c.id and not i.bene and i.quando > now() - interval '7 days') as falliti, stato, motivo, di_serie as "diSerie", conferma_inviata_il as "confermaIl",
    (select max(inviato_il) from avvisi a where a.canale_id = c.id and a.stato = 'inviato') as ultimo from canali c where utente_id = $1 order by array_position(array['telegram','gruppo','browser','whatsapp','email'], tipo), creato_il`, [c.get('utente').id]) }));
  api.post('/canali/email', async (c) => c.json({ id: await aggiungiEmail(ctx, c.get('utente').id, testo((await corpo(c)).indirizzo, 254)) }, 201));
  api.post('/canali/whatsapp', async (c) => c.json({ id: await aggiungiWhatsApp(ctx, c.get('utente').id, testo((await corpo(c)).numero, 40)) }, 201));
  api.post('/canali/telegram', async (c) => c.json(await codiceTelegram(ctx, c.get('utente').id, (await corpo(c)).gruppo === true)));
  api.post('/canali/browser', async (c) => { const b = await corpo(c); return c.json({ id: await aggiungiBrowser(ctx, c.get('utente').id, b.iscrizione, testo(b.etichetta, 80)) }, 201); });
  api.post('/canali/:id/conferma', async (c) => { await confermaCodice(ctx, c.get('utente').id, uuid(c.req.param('id')), testo((await corpo(c)).codice, 12)); return c.json({ ok: true }); });
  api.post('/canali/:id/rimanda', async (c) => { await mandaConferma(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.post('/canali/:id/prova', async (c) => { tetto(ctx, 'prove', c.get('utente').id, 20, ORA_MS, 'Hai già mandato venti prove nell\'ultima ora: aspetta un po\'.'); await provaCanale(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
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

  // ── Condivisioni ───────────────────────────────────────────────────────────────────────────────────────────
  const condivisioniAccese = async (): Promise<void> => { if (!(await accesa(ctx, 'SHARING_ENABLED'))) throw new ErroreRichiesta('Le condivisioni sono spente su questo Scoutly.', 409); };
  api.get('/condivisioni', async (c) => c.json({ voci: await mieCondivisioni(ctx, c.get('utente').id) }));
  api.post('/condivisioni', async (c) => {
    await condivisioniAccese();
    const b = await corpo(c);
    if (b.tipo !== 'ricerca' && b.tipo !== 'collabora' && b.tipo !== 'annuncio') throw new ErroreRichiesta('Non so cosa condividere.');
    tetto(ctx, 'condivisioni', c.get('utente').id, 30, ORA_MS, 'Hai creato molti link in poco tempo: riprova tra un\'ora.');
    return c.json(await condividi(ctx, c.get('utente').id, { tipo: b.tipo, id: uuid(testo(b.id, 40)), ruolo: b.ruolo === 'editore' ? 'editore' : 'lettore', nota: testo(b.nota, 300).trim() || null }), 201);
  });
  api.delete('/condivisioni/:id', async (c) => { await revoca(ctx, c.get('utente').id, uuid(c.req.param('id'))); return c.json({ ok: true }); });
  api.get('/condiviso/:codice', async (c) => { await condivisioniAccese(); return c.json(await guardaCondivisione(ctx, c.get('utente').id, c.req.param('codice'))); });
  api.post('/condiviso/:codice', async (c) => { await condivisioniAccese(); return c.json(await accettaCondivisione(ctx, c.get('utente'), c.req.param('codice'))); });

  // ── Supporto ───────────────────────────────────────────────────────────────────────────────────────────────
  api.get('/segnalazioni', async (c) => c.json({ voci: await mieSegnalazioni(ctx, c.get('utente').id) }));
  api.post('/segnalazioni', async (c) => {
    tetto(ctx, 'segnalazioni', c.get('utente').id, 10, 24 * ORA_MS, 'Hai già mandato dieci segnalazioni oggi: aggiungi un messaggio a una di quelle.');
    return c.json(await apriSegnalazione(ctx, c.get('utente').id, await corpo(c)), 201);
  });
  api.get('/segnalazioni/:id', async (c) => c.json(await unaSegnalazione(ctx, c.get('utente').id, uuid(c.req.param('id')))));
  api.get('/segnalazioni/:id/immagine', async (c) => {
    const i = await immagineDi(ctx, c.get('utente').id, uuid(c.req.param('id')));
    if (!i) throw new ErroreRichiesta('Non c\'è nessuna immagine.', 404);
    return c.body(new Uint8Array(i.immagine), 200, { 'content-type': i.tipo, 'cache-control': 'private, no-store' });
  });
  api.post('/segnalazioni/:id/messaggi', async (c) => { await aggiungiMessaggio(ctx, c.get('utente').id, uuid(c.req.param('id')), (await corpo(c)).testo); return c.json({ ok: true }); });

  // Le prove vere del conto: toccano Telegram, quindi non a raffica.
  api.post('/diagnostica/prove', async (c) => {
    tetto(ctx, 'diagnosi', c.get('utente').id, 12, ORA_MS, 'Hai già fatto dodici controlli nell\'ultima ora: aspetta un po\'.');
    return c.json(await diagnosi(ctx, c.get('utente')));
  });
  api.get('/diagnostica', async (c) => c.json(await diagnostica(ctx, c.get('utente'))));
  rotteGestione(ctx, api);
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

export type { Utente };
