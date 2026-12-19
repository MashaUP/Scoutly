// 0.6.0: chi aggiorna dalla 0.5.0 non perde niente, e l'ordine delle ricerche. Si costruisce un database come lo lasciava la 0.5.0, con impostazioni,
// chiavi, codici, canali, posta, ricerche, preferiti e avvisi in fila; poi si applica la migrazione e si confronta riga per riga.

import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { URGENZA_DI_SERIE, aggiornaSpec } from '../../src/condiviso/spec.ts';
import { apriInterno, migra, type Db } from '../../src/server/db.ts';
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
