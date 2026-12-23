// Chi aggiorna dalla 0.5.0 o dalla 0.6.0 non perde niente; e l'ordine delle ricerche. Si costruisce un database come lo lasciava la 0.5.0, con impostazioni,
// chiavi, codici, canali, posta, ricerche, preferiti e avvisi in fila; poi si applica la migrazione e si confronta riga per riga.

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { URGENZA_DI_SERIE, aggiornaSpec } from '../../src/condiviso/spec.ts';
import { casuale, Cassaforte, impronta } from '../../src/server/cifra.ts';
import { apriInterno, migra, type Db } from '../../src/server/db.ts';
import { apriCopia, migrazioneDi, ripristina } from '../../src/server/gestione/copie.ts';
import { allineaRuoli } from '../../src/server/http/accesso.ts';
import { creaApp } from '../../src/server/http/app.ts';
import { ordinaRicerche, salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { mondo, spec } from '../aiuti.ts';

const MIGRAZIONI = join(import.meta.dirname, '../../migrazioni');
const DELLA_050 = ['001_base.sql', '002_intervallo.sql', '003_mercati.sql'];

const tabelle = async (db: Db): Promise<string[]> => (await db.q<{ t: string }>(`select table_name as t from information_schema.tables where table_schema = current_schema() and table_type = 'BASE TABLE' order by 1`)).map((r) => r.t);
const colonne = async (db: Db, t: string): Promise<string[]> => (await db.q<{ c: string }>('select column_name as c from information_schema.columns where table_schema = current_schema() and table_name = $1 order by ordinal_position', [t])).map((r) => r.c);
/** Il contenuto di una tabella, solo con le colonne date, in un ordine che non dipende da come sono state scritte. */
const foto = async (db: Db, t: string, cc: string[]): Promise<string[]> => (await db.q<{ r: string }>(`select to_jsonb(x)::text as r from (select ${cc.map((c) => `"${c}"`).join(', ')} from ${t}) x order by 1`)).map((x) => x.r);

describe('aggiornamento dalla 0.5.0', () => {
  it('impostazioni, chiavi, canali, posta, ricerche, preferiti e avvisi restano uguali; le ricerche prendono un ordine e l\'urgenza spenta', async () => {
    const d = mkdtempSync(join(tmpdir(), 'scoutly-'));
    const db = await apriInterno();
    try {
      for (const f of DELLA_050) copyFileSync(join(MIGRAZIONI, f), join(d, f));
      assert.deepEqual(await migra(db, d), DELLA_050);

      // Come la 0.5.0 lasciava le cose sul server di Andrea: chiavi e codici cifrati, Gmail in sola lettura, eBay collegato.
      for (const [chiave, valore, cifrato] of [['ebay_id', 'cifrato:id', true], ['ebay_segreto', 'cifrato:segreto', true], ['ebay_verifica', 'cifrato:codice', true], ['gmail_indirizzo', 'scoutly.prova@gmail.com', false],
        ['gmail_password', 'cifrato:password', true], ['gmail_solo_lettura', 'si', false], ['telegram_token', 'cifrato:token', true], ['telegram_offset', '12345', false]] as const) {
        await db.q('insert into impostazioni (chiave, valore, cifrato) values ($1, $2, $3)', [chiave, valore, cifrato]);
      }
      await db.q(`update fonti set stato = 'ferma', motivo = 'Subito ha rifiutato la lettura (403)', fino_a = '2026-12-20T06:21:00Z', dati = '{"posta_ok_il": "2026-12-19T13:00:00Z"}' where id = 'subito'`);
      await db.q(`insert into stop_fonti (fonte, motivo) values ('subito', '403')`);
      const io = (await db.uno<{ id: string }>(`insert into utenti (google_sub, email, nome, ruolo, fuso, orari, silenzio_da, silenzio_a, fonti_spente, intervallo, notifiche_ferme_fino, riepilogo_ora, avvisa_ribassi)
        values ('g1', 'andrea@prova.it', 'Andrea', 'gestore', 'Europe/Rome', '{7,9,12,15,18,21}', 23, 7, '{wallapop}', 30, '2026-12-25T00:00:00Z', 20, false) returning id`))!.id;
      const altro = (await db.uno<{ id: string }>(`insert into utenti (google_sub, email, nome) values ('g2', 'luca@prova.it', 'Luca') returning id`))!.id;
      const gruppo = (await db.uno<{ id: string }>(`insert into gruppi (utente_id, nome) values ($1, 'Da regalare') returning id`, [io]))!.id;
      const s = (nome: string) => JSON.stringify({ schema: 2, nome, altriNomi: [], variante: '', obbligatorie: [], alternative: [], escluse: ['espansione'], esatta: false, tolleranza: true, varianti: true, ambito: 'entrambi',
        prezzoDa: null, prezzoA: 4000, condizioni: [], categoria: null, senzaAccessori: true, senzaEspansioni: false, modo: 'equilibrato', fonti: ['vinted', 'ebay', 'subito'], link: null, mercati: { ebay: { vendita: 'subito', paese: 'IT' } } });
      const ricerca = async (u: string, titolo: string, stato: string, creata: string, g: string | null = null): Promise<string> => (await db.uno<{ id: string }>(
        'insert into ricerche (utente_id, titolo, spec, stato, creata_il, gruppo_id, intervallo, notifiche) values ($1, $2, $3, $4, $5, $6, 15, true) returning id', [u, titolo, s(titolo), stato, creata, g]))!.id;
      const vecchia = await ricerca(io, 'Root', 'attiva', '2026-12-01T10:00:00Z');
      const nuova = await ricerca(io, 'Wingspan', 'attiva', '2026-12-10T10:00:00Z', gruppo);
      const ferma = await ricerca(io, 'Cascadia', 'pausa', '2026-12-18T10:00:00Z');
      const sua = await ricerca(altro, 'Catan', 'attiva', '2026-12-05T10:00:00Z');
      const canale = (await db.uno<{ id: string }>(`insert into canali (utente_id, tipo, etichetta, indirizzo, segreti, stato, confermato_il) values ($1, 'telegram', 'Telegram', '555', 'cifrato:chat', 'attivo', now()) returning id`, [io]))!.id;
      const email = (await db.uno<{ id: string }>(`insert into canali (utente_id, tipo, etichetta, indirizzo, stato, di_serie) values ($1, 'email', 'andrea@prova.it', 'andrea@prova.it', 'attivo', false) returning id`, [io]))!.id;
      await db.q('insert into ricerche_canali (ricerca_id, canale_id) values ($1, $2), ($1, $3)', [nuova, canale, email]);
      const piano = (await db.uno<{ id: string }>(`insert into piani (fonte, chiave, indirizzo) values ('vinted', 'k1', 'https://www.vinted.it/catalog?search_text=root') returning id`))!.id;
      await db.q('insert into ricerche_piani (ricerca_id, piano_id, avviata_il) values ($1, $2, now())', [vecchia, piano]);
      const annuncio = (await db.uno<{ id: string }>(`insert into annunci (fonte, id_esterno, url, titolo, prezzo, valuta, visto_il, ricontrollato_il, descrizione, descrizione_letta_il)
        values ('vinted', '42', 'https://www.vinted.it/items/42-root', 'Root ITA', 3500, 'EUR', now(), now(), 'Completo', now()) returning id`))!.id;
      await db.q(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, etichette, salvato_il, tag) values ($1, $2, $3, 'avviso', 'precisa', 100, '[]', '{}', now(), '{regalo}')`, [io, vecchia, annuncio]);
      await db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo) values ($1, $2, $3, array[$4]::uuid[], 'nuovo')`, [io, canale, annuncio, vecchia]);
      await db.q(`insert into posta (utente_id, id_messaggio, tipo, collegamento) values ($1, '<conferma@gmail>', 'conferma', 'https://mail-settings.google.com/mail/vf-x')`, [io]);
      await db.q(`insert into posta (utente_id, id_messaggio, tipo, quanti) values ($1, '<avviso@subito>', 'annunci', 2)`, [io]);
      await db.q(`insert into ricerche_modifiche (ricerca_id, quando, cosa) values ($1, now(), '{Creata}')`, [vecchia]);

      const prima = new Map<string, { cc: string[]; righe: string[] }>();
      for (const t of await tabelle(db)) {
        const cc = await colonne(db, t);
        prima.set(t, { cc, righe: await foto(db, t, cc) });
      }

      assert.deepEqual(await migra(db), readdirSync(MIGRAZIONI).sort().slice(3));
      for (const [t, { cc, righe }] of prima) {
        // Le migrazioni si segnano lì per definizione; le fonti si guardano qui sotto.
        if (t === 'fonti' || t === 'migrazioni') continue;
        assert.deepEqual(await foto(db, t, cc), righe, `la tabella «${t}» è rimasta uguale`);
      }
      // Le fonti di prima restano come erano; si aggiunge Telegram.
      const fonti = prima.get('fonti')!;
      const dopo = await foto(db, 'fonti', fonti.cc);
      assert.deepEqual(dopo.filter((r) => !r.includes('"id": "telegram"')), fonti.righe);
      assert.equal(dopo.length, fonti.righe.length + 1);

      // L'ordine nella pagina Ricerche: per ognuno, prima le attive dalla più recente, poi le altre.
      const ordine = await db.q<{ titolo: string; ordine: number }>('select titolo, ordine from ricerche order by utente_id = $1 desc, ordine', [io]);
      assert.deepEqual(ordine.map((r) => [r.titolo, r.ordine]), [['Wingspan', 1], ['Root', 2], ['Cascadia', 3], ['Catan', 1]]);
      assert.ok([vecchia, nuova, ferma, sua].every(Boolean));
      // Niente urgenze inventate: le ricerche di prima le leggono spente, gli avvisi in fila restano normali.
      for (const r of await db.q<{ spec: unknown }>('select spec from ricerche')) assert.deepEqual(aggiornaSpec(r.spec).urgenza, URGENZA_DI_SERIE);
      assert.deepEqual(await db.uno('select urgente, volta, volte, ogni_min, fissato from avvisi'), { urgente: false, volta: 1, volte: 1, ogni_min: 0, fissato: null });
      assert.deepEqual(await db.uno('select bool_or(urgente) as u from riscontri'), { u: false });
      assert.deepEqual(await db.uno('select (select count(*)::int from telegram_account) as account, (select count(*)::int from telegram_chat) as chat'), { account: 0, chat: 0 });
      assert.deepEqual(await migra(db), [], 'la seconda volta non c\'è niente da fare');
    } finally { await db.chiudi(); rmSync(d, { recursive: true, force: true }); }
  });
});

describe('aggiornamento dalla 0.6.0', () => {
  it('chi era dentro resta dentro e ritrova tutto; gli avvisi email mai partiti per colpa del server si archiviano; i marketplace fermi a mano riprovano da soli', async () => {
    const d = mkdtempSync(join(tmpdir(), 'scoutly-'));
    for (const f of [...DELLA_050, '004_ordine_urgenti_telegram.sql']) copyFileSync(join(MIGRAZIONI, f), join(d, f));
    const chiave = randomBytes(32).toString('base64');
    const c = new Cassaforte(chiave);
    const gettone = casuale(32);
    const prima = new Map<string, { cc: string[]; righe: string[] }>();
    const uno = async (db: Db, sql: string, v: unknown[] = []): Promise<string> => (await db.uno<{ id: string }>(`${sql} returning id`, v))!.id;
    const s = (nome: string): string => JSON.stringify({ ...spec({ nome, fonti: ['vinted', 'ebay', 'subito', 'telegram'], escluse: ['espansione'] }), urgenza: { ...URGENZA_DI_SERIE, attiva: true } });

    // Come la 0.6.0 lascia il server di Andrea: servizi collegati dalla pagina, un account Telegram, avvisi in fila, partiti e falliti.
    const prepara = async (db: Db): Promise<void> => {
      await migra(db, d);
      for (const [k, v, cifrato] of [['telegram_token', '111:segreto', true], ['ebay_id', 'App-Id-Prova', true], ['ebay_segreto', 'Cert-Id-Prova', true], ['gmail_indirizzo', 'scoutly.prova@gmail.com', false], ['gmail_password', 'abcdabcdabcdabcd', true], ['gmail_solo_lettura', 'si', false], ['telegram_app_id', '123456', false], ['telegram_app_hash', '0123456789abcdef0123456789abcdef', true]] as const)
        await db.q('insert into impostazioni (chiave, valore, cifrato) values ($1, $2, $3)', [k, cifrato ? c.chiudi(v) : v, cifrato]);
      const io = await uno(db, `insert into utenti (google_sub, email, nome, ruolo, orari, silenzio_da, silenzio_a, intervallo, riepilogo_ora) values ('g1', 'andrea@prova.it', 'Andrea', 'gestore', '{7,12,18,21}', 23, 7, 15, 20)`);
      const altro = await uno(db, `insert into utenti (google_sub, email, nome) values ('g2', 'luca@prova.it', 'Luca')`);
      await db.q(`insert into sessioni (impronta, utente_id, creata_il, usata_il, scade_il) values ($1, $2, '2026-12-14T08:00:00Z', '2026-12-14T08:00:00Z', '2027-02-12T08:00:00Z')`, [impronta(gettone), io]);
      const canale = await uno(db, `insert into canali (utente_id, tipo, etichetta, indirizzo, segreti, stato, di_serie) values ($1, 'telegram', 'Telegram', '555', $2, 'attivo', true)`, [io, c.chiudi('555')]);
      const email = await uno(db, `insert into canali (utente_id, tipo, etichetta, indirizzo, stato, di_serie) values ($1, 'email', 'andrea@prova.it', 'andrea@prova.it', 'attivo', true)`, [io]);
      await db.q(`insert into telegram_account (utente_id, sessione, nome) values ($1, $2, 'Andrea')`, [io, c.chiudi('sessione-di-telegram')]);
      await db.q(`insert into telegram_chat (utente_id, chat_id, tipo, titolo, ultimo) values ($1, '-1001', 'supergruppo', 'Giochi usati', 4242)`, [io]);
      const ricerche = [await uno(db, `insert into ricerche (utente_id, titolo, spec, stato, ordine) values ($1, 'Root', $2, 'attiva', 2)`, [io, s('Root')]), await uno(db, `insert into ricerche (utente_id, titolo, spec, stato, ordine) values ($1, 'Azul', $2, 'pausa', 1)`, [io, s('Azul')])];
      await uno(db, `insert into ricerche (utente_id, titolo, spec, stato, ordine) values ($1, 'Catan', $2, 'attiva', 1)`, [altro, s('Catan')]);
      await db.q('insert into ricerche_canali (ricerca_id, canale_id) values ($1, $2)', [ricerche[0], canale]);
      for (const [i, titolo] of ['Root ITA', 'Root espansione', 'Azul', 'Azul mini'].entries()) {
        const a = await uno(db, `insert into annunci (fonte, id_esterno, url, titolo, prezzo, valuta, visto_il, ricontrollato_il) values ('vinted', $1, $2, $3, 2000, 'EUR', '2026-12-14T07:00:00Z', '2026-12-15T06:00:00Z')`, [String(i), `https://www.vinted.it/items/${i}-x`, titolo]);
        await db.q(`insert into riscontri (utente_id, ricerca_id, annuncio_id, esito, corrispondenza, punti, motivi, etichette, trovato_il, salvato_il, tag, urgente) values ($1, $2, $3, 'avviso', 'precisa', 100, '[]', '{}', '2026-12-14T07:00:00Z', $4, $5, $6)`,
          [io, ricerche[i < 2 ? 0 : 1], a, i === 0 ? '2026-12-14T09:00:00Z' : null, i === 0 ? ['regalo'] : [], i === 1]);
        await db.q(`insert into avvisi (utente_id, canale_id, annuncio_id, ricerche, tipo, stato, errore, creato_il) values ($1, $2, $3, array[$4]::uuid[], 'nuovo', $5, $6, '2026-12-14T07:00:00Z')`, [io, i === 3 ? canale : email, a, ricerche[0], i === 2 ? 'inviato' : 'fallito',
          i < 2 ? 'Error: Su questo server l\'invio di email è chiuso: Scoutly legge la casella ma non può spedire.' : i === 3 ? 'Telegram ha risposto 500' : null]);
      }
      await db.q(`update fonti set stato = 'manuale', motivo = 'Tre stop in sette giorni', fino_a = null where id = 'subito'`);
      await db.q(`update fonti set stato = 'manuale', motivo = 'eBay non accetta le chiavi', dati = '{"autenticazione": true}' where id = 'ebay'`);
      for (const t of await tabelle(db)) { const cc = await colonne(db, t); prima.set(t, { cc, righe: await foto(db, t, cc) }); }
    };
    const cartella = mkdtempSync(join(tmpdir(), 'scoutly-copie-'));
    const m = await mondo({ prepara, env: { COPIE_CARTELLA: cartella, SCOUTLY_CHIAVE: chiave, TELEGRAM_TOKEN: '', GMAIL_INDIRIZZO: '', GMAIL_PASSWORD: '', EBAY_CLIENT_ID: '', EBAY_CLIENT_SECRET: '', EBAY_TOKEN_VERIFICA: '', TELEGRAM_APP_ID: '', TELEGRAM_APP_HASH: '' } });
    try {
      for (const [t, { cc, righe }] of prima) if (t !== 'fonti' && t !== 'migrazioni') assert.deepEqual(await foto(m.db, t, cc), righe, `la tabella «${t}» è rimasta uguale`);
      // Una richiesta con il cookie di prima dell'aggiornamento: nessuno deve rientrare.
      const app = creaApp(m.ctx);
      const leggi = async (percorso: string): Promise<Record<string, unknown>> => { const r = await app.request(percorso, { headers: { cookie: `__Host-scoutly=${gettone}`, host: 'scoutly.prova' } }); assert.equal(r.status, 200, percorso); return (await r.json()) as Record<string, unknown>; };
      const io = await leggi('/api/io');
      assert.deepEqual([io.email, io.ruolo], ['andrea@prova.it', 'gestore']);
      // Il primo avvio ricontrolla i ruoli: nelle variabili di questo server l'email non c'è, e il pannello deve restare lo stesso.
      assert.deepEqual(m.ctx.cfg.gestori, []);
      await allineaRuoli(m.ctx);
      assert.equal((await leggi('/api/io')).ruolo, 'gestore');
      assert.deepEqual(((await leggi('/api/ricerche')).voci as { titolo: string; stato: string }[]).map((r) => [r.titolo, r.stato]), [['Azul', 'pausa'], ['Root', 'attiva']]);
      assert.deepEqual(((await leggi('/api/trovati?vista=preferiti')).voci as { titolo: string; tag: string[] }[]).map((r) => [r.titolo, r.tag]), [['Root ITA', ['regalo']]]);
      assert.equal((await leggi('/api/dashboard')).avvisiFalliti, 1, 'resta solo quello fallito davvero');
      // Le chiavi scritte dalla pagina si aprono ancora.
      const servizi = await m.ctx.servizi();
      assert.deepEqual([servizi.telegram, servizi.ebay?.id, servizi.gmail?.indirizzo, servizi.gmailSoloLettura, servizi.telegramApp?.id], ['111:segreto', 'App-Id-Prova', 'scoutly.prova@gmail.com', true, 123456]);
      assert.equal(m.ctx.cassaforte.apri((await m.db.uno<{ x: string }>('select sessione as x from telegram_account'))!.x), 'sessione-di-telegram');
      const fonti = Object.fromEntries((await m.db.q<{ id: string; stato: string; circuito: string; dopo: boolean | null }>('select id, stato, circuito, fino_a > now() as dopo from fonti')).map((f) => [f.id, [f.stato, f.circuito, f.dopo]]));
      assert.deepEqual([fonti.subito, fonti.ebay, fonti.vinted], [['ferma', 'aperto', true], ['manuale', 'aperto', null], ['attiva', 'chiuso', null]]);
      // Prima di cambiare lo schema se n'è fatta una copia. Riaperta altrove è ancora la 0.6.0, con le stesse righe, e si aggiorna anche lei.
      const copie = await m.db.q<{ nome: string; motivo: string; errore: string | null }>('select nome, motivo, errore from copie');
      assert.deepEqual(copie.map((x) => [x.motivo, x.errore]), [['aggiornamento', null]]);
      const altrove = await apriInterno();
      try {
        const { testata } = await ripristina(altrove, apriCopia(chiave, readFileSync(join(cartella, copie[0]!.nome))), migrazioneDi);
        assert.deepEqual(testata.migrazioni, [...DELLA_050, '004_ordine_urgenti_telegram.sql']);
        for (const t of ['utenti', 'ricerche', 'canali', 'riscontri', 'annunci', 'impostazioni', 'telegram_account']) assert.deepEqual(await foto(altrove, t, prima.get(t)!.cc), prima.get(t)!.righe, `«${t}» nella copia`);
        assert.deepEqual(await migra(altrove), ['005_piattaforma.sql']);
      } finally { await altrove.chiudi(); }
      // Un secondo avvio (un deploy) non cambia più niente.
      assert.deepEqual(await migra(m.db), []);
    } finally { await m.chiudi(); rmSync(d, { recursive: true, force: true }); rmSync(cartella, { recursive: true, force: true }); }
  });
});

describe('ordine delle ricerche (0.6.0)', () => {
  it('una ricerca nuova va in cima; l\'ordine scelto vale solo per le proprie, quelle degli altri non si toccano', async () => {
    const m = await mondo();
    try {
      const io = await m.utente('Andrea');
      const altro = await m.utente('Luca');
      const a = await salvaRicerca(m.ctx, io, { spec: spec({ nome: 'Root' }) });
      const b = await salvaRicerca(m.ctx, io, { spec: spec({ nome: 'Wingspan' }) });
      const c = await salvaRicerca(m.ctx, io, { spec: spec({ nome: 'Cascadia' }) });
      const sua = await salvaRicerca(m.ctx, altro, { spec: spec({ nome: 'Catan' }) });
      const titoli = async (u: string): Promise<string[]> => (await m.db.q<{ titolo: string }>('select titolo from ricerche where utente_id = $1 order by ordine, creata_il desc', [u])).map((r) => r.titolo);
      assert.deepEqual(await titoli(io), ['Cascadia', 'Wingspan', 'Root'], 'l\'ultima creata in cima');
      await ordinaRicerche(m.ctx, io, [a, sua, c]);
      assert.deepEqual(await titoli(io), ['Root', 'Cascadia', 'Wingspan'], 'quelle indicate prima, le altre dopo come erano');
      assert.deepEqual(await titoli(altro), ['Catan']);
      const ordineSuo = (await m.db.uno<{ ordine: number }>('select ordine from ricerche where id = $1', [sua]))!.ordine;
      await assert.rejects(ordinaRicerche(m.ctx, altro, [a, b]), (e: { stato: number }) => e.stato === 404, 'le ricerche di un altro non esistono per te');
      assert.equal((await m.db.uno<{ ordine: number }>('select ordine from ricerche where id = $1', [sua]))!.ordine, ordineSuo);
      const d = await salvaRicerca(m.ctx, io, { spec: spec({ nome: 'Everdell' }) });
      assert.deepEqual(await titoli(io), ['Everdell', 'Root', 'Cascadia', 'Wingspan']);
      assert.ok(d && b);
    } finally { await m.chiudi(); }
  });
});
