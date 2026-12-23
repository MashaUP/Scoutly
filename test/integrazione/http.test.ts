// Le porte di Scoutly: chi entra, cosa può vedere, cosa succede con richieste sbagliate o cattive.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Hono } from 'hono';
import { creaApp } from '../../src/server/http/app.ts';
import { versoSicuro } from '../../src/server/http/accesso.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { mondo, spec, type Mondo } from '../aiuti.ts';
import { GoogleFinto } from '../finti/google.ts';

const BASE = 'http://localhost:3999';
let m: Mondo;
let app: Hono;
let google: GoogleFinto;

type Risposta = { stato: number; j: Record<string, unknown>; r: Response };
const chiama = async (biscotto: string | null, metodo: string, percorso: string, corpo?: unknown, altre: Record<string, string> = {}): Promise<Risposta> => {
  const r = await app.request(`${BASE}${percorso}`, { method: metodo, headers: { ...(biscotto ? { cookie: biscotto } : {}), ...(metodo === 'GET' ? {} : { origin: BASE, 'content-type': 'application/json' }), ...altre }, ...(corpo === undefined ? {} : { body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }) });
  return { stato: r.status, j: (await r.clone().json().catch(() => ({}))) as Record<string, unknown>, r };
};
const biscottiDi = (r: Response): string => r.headers.getSetCookie().map((c) => c.split(';')[0]!).filter((c) => !c.endsWith('=')).join('; ');

/** Il giro vero: Scoutly → Google → Scoutly. Restituisce il biscotto della sessione, o dove si finisce se va male. */
let persone = 0;
async function entra(verso = '/', cambia: (u: URL) => void = () => {}): Promise<{ biscotto: string; dove: string; sessione: string[] }> {
  // Ogni giro da un indirizzo diverso: il limite di tentativi è per indirizzo, e ha la sua prova.
  const da = { 'x-forwarded-for': `198.51.100.${++persone}` };
  const via = await app.request(`${BASE}/accesso/google?verso=${encodeURIComponent(verso)}`, { headers: da });
  const daGoogle = await fetch(via.headers.get('location')!, { redirect: 'manual' });
  const ritorno = new URL(daGoogle.headers.get('location')!);
  cambia(ritorno);
  const r = await app.request(ritorno.href, { headers: { cookie: biscottiDi(via), ...da } });
  return { biscotto: biscottiDi(r), dove: r.headers.get('location')!, sessione: r.headers.getSetCookie() };
}

describe('HTTP', () => {
  before(async () => {
    google = await new GoogleFinto().apri();
    m = await mondo({ env: { SCOUTLY_URL: BASE, GOOGLE_EMITTENTE: google.base, SCOUTLY_GESTORI: 'capo@prova.it' } });
    app = creaApp(m.ctx) as unknown as Hono;
  });
  after(async () => { await google.chiudi(); await m.chiudi(); });

  describe('accesso con Google', () => {
    it('chi entra la prima volta ha già la sua email pronta; chi torna ritrova il suo', async () => {
      google.persona = { sub: 'a1', email: 'Anna@Prova.it', nome: 'Anna' };
      const uno = await entra('/preferiti');
      assert.equal(uno.dove, '/preferiti');
      assert.match(uno.sessione.at(-1)!, /^scoutly=[\w-]{40,}; Max-Age=5184000; Path=\/; HttpOnly; SameSite=Lax$/);
      const io = await chiama(uno.biscotto, 'GET', '/api/io');
      assert.deepEqual([io.stato, io.j.nome, io.j.email, io.j.gestore], [200, 'Anna', 'anna@prova.it', false]);
      assert.deepEqual((await chiama(uno.biscotto, 'GET', '/api/canali')).j.voci instanceof Array, true);
      await entra();
      assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from utenti where google_sub = 'a1'`))!.n, 1);
      assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from canali'))!.n, 1);
    });

    it('chi gestiva da solo resta gestore anche rientrando, finché non arriva l\'account dell\'elenco', async () => {
      const rientra = async (sub: string, email: string): Promise<unknown> => { google.persona = { sub, email, nome: sub }; return (await chiama((await entra()).biscotto, 'GET', '/api/io')).j.ruolo; };
      assert.equal(await rientra('unica', 'unica@prova.it'), 'utente');
      await m.db.q(`update utenti set ruolo = 'gestore' where google_sub = 'unica'`);
      assert.equal(await rientra('unica', 'unica@prova.it'), 'gestore');
      assert.equal(await rientra('dell-elenco', 'capo@prova.it'), 'gestore');
      assert.equal(await rientra('unica', 'unica@prova.it'), 'utente');
      await m.db.q(`delete from utenti where google_sub in ('unica', 'dell-elenco')`);
    });

    it('una risposta di Google che non torna non fa entrare nessuno', async () => {
      const prima = (await m.db.uno<{ n: number }>('select count(*)::int as n from sessioni'))!.n;
      google.persona = { sub: 'x', email: 'x@prova.it', nome: 'X' };
      const casi: [string, () => Promise<{ dove: string }>][] = [
        ['stato cambiato', () => entra('/', (u) => u.searchParams.set('state', 'altro'))],
        ['codice inventato', () => entra('/', (u) => u.searchParams.set('code', 'inventato'))],
        ['senza codice', () => entra('/', (u) => u.searchParams.delete('code'))],
        ...(['nonce', 'aud', 'iss', 'sub'] as const).map((k): [string, () => Promise<{ dove: string }>] => [`${k} sbagliato`, async () => { google.trucca = (t) => ({ ...t, [k]: k === 'sub' ? '' : 'altro' }); const r = await entra(); google.trucca = (t) => t; return r; }]),
        ['scaduto', async () => { google.trucca = (t) => ({ ...t, exp: 1000 }); const r = await entra(); google.trucca = (t) => t; return r; }],
        ['email non verificata', async () => { google.persona.verificata = false; const r = await entra(); google.persona.verificata = true; return r; }],
      ];
      for (const [nome, f] of casi) assert.equal((await f()).dove, '/?accesso=no', nome);
      // Il ritorno senza il biscotto del giro: qualcuno ha mandato il link a un altro.
      const via = await app.request(`${BASE}/accesso/google`);
      const daGoogle = await fetch(via.headers.get('location')!, { redirect: 'manual' });
      assert.equal((await app.request(daGoogle.headers.get('location')!)).headers.get('location'), '/?accesso=no');
      assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from sessioni'))!.n, prima);
    });

    it('dopo l\'accesso si va solo dentro Scoutly', () => {
      for (const v of ['//cattivo.it', 'https://cattivo.it', '/\\cattivo.it', 'javascript:alert(1)', '', undefined]) assert.equal(versoSicuro(v), '/', String(v));
      assert.equal(versoSicuro('/alert?vista=nuovi'), '/alert?vista=nuovi');
    });

    it('una sessione scade, e uscendo non vale più', async () => {
      google.persona = { sub: 'a1', email: 'anna@prova.it', nome: 'Anna' };
      const { biscotto } = await entra();
      assert.equal((await chiama(biscotto, 'POST', '/api/esci', {})).stato, 200);
      assert.equal((await chiama(biscotto, 'GET', '/api/io')).stato, 401);
      const altro = (await entra()).biscotto;
      m.orologio.avanti(61 * 24 * 60);
      assert.equal((await chiama(altro, 'GET', '/api/io')).stato, 401);
    });
  });

  describe('ognuno vede solo il suo', () => {
    let anna: string;
    let bruno: string;
    let capo: string;
    let cose: { ricerca: string; trovato: string; canale: string; lettura: string };

    before(async () => {
      google.persona = { sub: 'a1', email: 'anna@prova.it', nome: 'Anna' };
      anna = (await entra()).biscotto;
      google.persona = { sub: 'b1', email: 'bruno@prova.it', nome: 'Bruno' };
      bruno = (await entra()).biscotto;
      google.persona = { sub: 'c1', email: 'capo@prova.it', nome: 'Capo' };
      capo = (await entra()).biscotto;
      m.vinted.annunci = [{ id: 1, titolo: 'Terrorscape', prezzo: 40 }, { id: 2, titolo: 'Terrorscape ITA', prezzo: 45 }];
      const r = await chiama(anna, 'POST', '/api/ricerche', { spec: spec({ nome: 'Terrorscape' }), titolo: 'Il segreto di Anna' });
      assert.equal(r.stato, 201);
      const a = await chiama(anna, 'POST', '/api/anteprima', { spec: spec({ nome: 'HeroQuest' }) });
      await m.leggi();
      cose = {
        ricerca: r.j.id as string, lettura: (a.j.letture as string[])[0]!,
        trovato: (await m.db.uno<{ id: string }>('select id from riscontri limit 1'))!.id, canale: (await m.db.uno<{ id: string }>(`select id from canali where indirizzo = 'anna@prova.it'`))!.id,
      };
    });

    it('con gli id di Anna, Bruno trova sempre «non esiste»', async () => {
      const { ricerca, trovato, canale } = cose;
      const porte: [string, string, unknown?][] = [
        ['GET', `/api/ricerche/${ricerca}`], ['PUT', `/api/ricerche/${ricerca}`, { spec: spec({ nome: 'Mia' }) }], ['DELETE', `/api/ricerche/${ricerca}`, {}], ['POST', `/api/ricerche/${ricerca}/stato`, { stato: 'pausa' }],
        ['GET', `/api/trovati/${trovato}`], ['POST', `/api/trovati/${trovato}/salva`, { si: true }], ['POST', `/api/trovati/${trovato}/non-centra`, {}], ['DELETE', `/api/trovati/${trovato}/non-centra`, {}], ['POST', `/api/trovati/${trovato}/escludi`, { parola: 'terrorscape' }],
        ['POST', `/api/canali/${canale}/prova`, {}], ['POST', `/api/canali/${canale}/conferma`, { codice: '123456' }], ['POST', `/api/canali/${canale}/rimanda`, {}], ['PUT', `/api/canali/${canale}`, { diSerie: false }], ['DELETE', `/api/canali/${canale}`, {}],
      ];
      for (const [metodo, dove, corpo] of porte) assert.equal((await chiama(bruno, metodo, dove, corpo)).stato, 404, `${metodo} ${dove}`);
      await chiama(bruno, 'POST', `/api/ricerche/${ricerca}/vista`, {});
      const r = await chiama(anna, 'GET', `/api/ricerche/${ricerca}`);
      assert.deepEqual([r.j.stato, r.j.titolo, r.j.trovati], ['attiva', 'Il segreto di Anna', 2]);
      assert.equal((await m.db.uno<{ d: boolean }>('select di_serie as d from canali where id = $1', [canale]))!.d, true);
    });

    it('negli elenchi di Bruno non c\'è niente di Anna', async () => {
      for (const dove of ['/api/ricerche', '/api/trovati?vista=tutti', `/api/trovati?vista=tutti&ricerca=${cose.ricerca}`, '/api/dashboard', '/api/analytics', '/api/marketplace', '/api/canali', '/api/io/esporta', '/api/diagnostica']) {
        const r = await chiama(bruno, 'GET', dove);
        assert.equal(r.stato, 200, dove);
        assert.doesNotMatch(JSON.stringify(r.j), /Anna|anna@|segreto|Terrorscape/i, dove);
      }
      // Anche creando una ricerca con il canale di un altro, quel canale non viene preso.
      const r = await chiama(bruno, 'POST', '/api/ricerche', { spec: spec({ nome: 'Monopoly' }), canali: [cose.canale] });
      assert.deepEqual((await chiama(bruno, 'GET', `/api/ricerche/${r.j.id as string}`)).j.canali, []);
      await chiama(bruno, 'DELETE', `/api/ricerche/${r.j.id as string}`, {});
    });

    it('le pagine di gestione sono solo di chi gestisce', async () => {
      for (const [metodo, dove] of [['GET', '/api/gestione/stato'], ['PUT', '/api/gestione/telegram'], ['PUT', '/api/gestione/gmail'], ['DELETE', '/api/gestione/telegram'], ['POST', '/api/gestione/vinted/riprendi']] as const) assert.equal((await chiama(anna, metodo, dove, metodo === 'GET' ? undefined : {})).stato, 403, dove);
      const s = await chiama(capo, 'GET', '/api/gestione/stato');
      assert.deepEqual([s.stato, (s.j.telegram as { bot: string }).bot], [200, 'ScoutlyProvaBot']);
      assert.doesNotMatch(JSON.stringify(s.j), /AAFinto|abcdabcd/);
    });

    it('senza accesso non si entra da nessuna parte', async () => {
      for (const dove of ['/api/io', '/api/ricerche', '/api/trovati', '/api/canali', '/api/diagnostica', '/api/gestione/stato']) {
        assert.equal((await chiama(null, 'GET', dove)).stato, 401, dove);
        assert.equal((await chiama('scoutly=inventato', 'GET', dove)).stato, 401, dove);
      }
      assert.equal((await chiama(null, 'GET', '/api/pubblico/info')).stato, 200);
    });

    it('cancellarsi toglie tutto di sé e niente degli altri, anche se cercano la stessa cosa', async () => {
      const r = await chiama(bruno, 'POST', '/api/ricerche', { spec: spec({ nome: 'Terrorscape' }) });
      await m.leggi();
      assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from piani where chiave like '%terrorscape%'`))!.n, 1, 'una lettura sola per tutti e due');
      assert.equal((await chiama(anna, 'DELETE', '/api/io', {})).stato, 400);
      assert.equal((await chiama(anna, 'DELETE', '/api/io', { conferma: 'cancella' })).stato, 200);
      assert.equal((await chiama(anna, 'GET', '/api/io')).stato, 401);
      for (const t of ['ricerche', 'riscontri', 'canali', 'sessioni', 'avvisi']) assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from ${t} where utente_id not in (select id from utenti)`))!.n, 0, t);
      const dopo = await chiama(bruno, 'GET', `/api/ricerche/${r.j.id as string}`);
      assert.deepEqual([dopo.j.trovati, dopo.j.prossimo !== null], [2, true]);
    });
  });

  describe('richieste sbagliate o cattive', () => {
    let io: string;
    before(async () => { google.persona = { sub: 'd1', email: 'dora@prova.it', nome: 'Dora' }; io = (await entra()).biscotto; });

    it('le modifiche si accettano solo dalle pagine di Scoutly', async () => {
      for (const origin of ['https://cattivo.it', 'null', `${BASE}.cattivo.it`]) assert.equal((await chiama(io, 'PUT', '/api/io', { nome: 'X' }, { origin })).stato, 403, origin);
      const r = await app.request(`${BASE}/api/io`, { method: 'PUT', headers: { cookie: io, 'content-type': 'application/json' }, body: '{"nome":"X"}' });
      assert.equal(r.status, 403);
      assert.equal((await chiama(io, 'GET', '/api/io')).j.nome, 'Dora');
    });

    it('dati malfatti: un messaggio chiaro, mai un errore interno', async () => {
      const s = (c: object): object => ({ spec: { ...spec({ nome: 'X1' }), ...c } });
      const casi: [string, string, unknown][] = [
        ['POST', '/api/ricerche', 'non è json'], ['POST', '/api/ricerche', '[]'], ['POST', '/api/ricerche', {}], ['POST', '/api/ricerche', { spec: null }], ['POST', '/api/ricerche', s({ nome: '' })], ['POST', '/api/ricerche', s({ nome: 42 })],
        ['POST', '/api/ricerche', s({ fonti: [] })], ['POST', '/api/ricerche', s({ fonti: ['amazon'] })], ['POST', '/api/ricerche', s({ mercati: { ebay: { prezzoA: 'tanto' } }, fonti: ['ebay'] })], ['POST', '/api/ricerche', s({ link: 'https://cattivo.it/catalog' })], ['POST', '/api/ricerche', s({ link: 'https://www.vinted.it@cattivo.it/catalog' })],
        ['POST', '/api/ricerche', s({ prezzoA: -5 })], ['POST', '/api/ricerche', s({ prezzoDa: 9000, prezzoA: 100 })], ['POST', '/api/ricerche', { ...s({}), orari: [25] }], ['POST', '/api/ricerche', { ...s({}), orari: [] }], ['POST', '/api/ricerche', { ...s({}), canali: ['x'] }],
        ['POST', '/api/anteprima', { spec: 'ciao' }], ['GET', '/api/anteprima?ids=1,2', undefined], ['GET', '/api/ricerche/1%27%20or%20true', undefined], ['GET', '/api/trovati?vista=__proto__', undefined], ['GET', '/api/trovati/../io', undefined],
        ['POST', '/api/canali/email', { indirizzo: 'a@b' }], ['POST', '/api/canali/email', { indirizzo: 'uno@x.it, due@x.it' }], ['POST', '/api/canali/email', { indirizzo: 'x@x.it\nBcc: y@y.it' }], ['POST', '/api/canali/browser', { iscrizione: { endpoint: 'https://cattivo.it/x', keys: { p256dh: 'x', auth: 'y' } } }],
        ['PUT', '/api/marketplace/amazon', { accesa: true }], ['PUT', '/api/io', { orari: 'sempre' }], ...[4, 241, 7.5, '10', null, NaN].map((intervallo): [string, string, object] => ['PUT', '/api/io', { intervallo }]), ['POST', '/api/ricerche', { ...s({}), intervallo: 1 }],
      ];
      for (const [metodo, dove, corpo] of casi) {
        const r = await chiama(io, metodo, dove, corpo);
        assert.ok(r.stato >= 400 && r.stato < 500 || dove.includes('../'), `${metodo} ${dove} ${JSON.stringify(corpo)} → ${r.stato}`);
        if (!dove.includes('../')) assert.equal(typeof r.j.errore, 'string', dove);
      }
      assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from ricerche r join utenti u on u.id = r.utente_id where u.nome = \'Dora\''))!.n, 0);
      assert.equal((await m.db.uno<{ n: number }>('select count(*)::int as n from errori where dove = \'web\''))!.n, 0);
    });

    it('fuori dalle cartelle del sito non si legge niente', async () => {
      for (const d of ['/..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd', '/assets/..%2f..%2fpackage.json', '/..\\package.json', '/.env', '/dati/chiave', '/%', '/assets/%E0%A4%A']) {
        const r = await app.request(`${BASE}${d}`);
        assert.doesNotMatch(await r.text(), /"dependencies"|root:|SCOUTLY_CHIAVE/, d);
        assert.ok(r.status < 500 || r.status === 503, `${d} → ${r.status}`);
      }
    });

    it('intestazioni di sicurezza su ogni risposta, niente copie delle risposte private', async () => {
      for (const d of ['/', '/api/io', '/version.json']) {
        const h = (await app.request(`${BASE}${d}`)).headers;
        assert.match(h.get('content-security-policy')!, /default-src 'self'.*frame-ancestors 'none'/, d);
        assert.doesNotMatch(h.get('content-security-policy')!, /unsafe/);
        assert.deepEqual([h.get('x-content-type-options'), h.get('referrer-policy')], ['nosniff', 'no-referrer']);
      }
      assert.equal((await chiama(io, 'GET', '/api/io')).r.headers.get('cache-control'), 'no-store');
    });

    it('un biglietto vale solo per la sua cosa, e non si può ritoccare', async () => {
      const b = m.ctx.cassaforte.firma({ t: 'd', c: '00000000-0000-4000-8000-000000000000' }, 2);
      assert.equal((await chiama(null, 'POST', '/api/pubblico/conferma', { biglietto: b })).stato, 410, 'quello per disiscriversi non conferma');
      assert.equal((await chiama(null, 'POST', '/api/pubblico/non-centra', { biglietto: b })).stato, 410);
      assert.equal((await chiama(null, 'POST', '/api/pubblico/disiscrivi', { biglietto: `${b.slice(0, -2)}xx` })).stato, 410);
      const vecchio = m.ctx.cassaforte.firma({ t: 'r', r: 'x' }, -1);
      assert.equal((await chiama(null, 'POST', '/api/pubblico/annuncio', { biglietto: vecchio })).stato, 410, 'scaduto');
    });

    it('le raffiche si fermano, l\'uso normale no', async () => {
      const da = { 'x-forwarded-for': '203.0.113.9' };
      const stati = await Promise.all(Array.from({ length: 125 }, () => chiama(io, 'POST', '/api/trovati/visti', {}, da).then((r) => r.stato)));
      assert.deepEqual([stati.filter((s) => s === 200).length, stati.filter((s) => s === 429).length], [120, 5]);
      assert.equal((await chiama(io, 'POST', '/api/trovati/visti', {}, { 'x-forwarded-for': '203.0.113.10' })).stato, 200);
      const accessi = await Promise.all(Array.from({ length: 35 }, async () => (await app.request(`${BASE}/accesso/google`, { headers: da })).status));
      assert.deepEqual([accessi.filter((s) => s === 302).length, accessi.filter((s) => s === 429).length], [30, 5]);
    });
  });

  describe('elenchi', () => {
    it('«Mostra altri» non salta e non ripete, anche con annunci usciti insieme', async () => {
      const u = await m.utente('Elena');
      m.vinted.annunci = Array.from({ length: 70 }, (_, i) => ({ id: 5000 + i, titolo: `Carcassonne ${i % 3 ? '' : 'edizione '}numero ${i}`, prezzo: 10 + i }));
      await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Carcassonne' }), titolo: '', orari: null, canali: null, scadeIl: null });
      await m.leggi();
      google.persona = { sub: (await m.db.uno<{ g: string }>('select google_sub as g from utenti where id = $1', [u]))!.g, email: 'elena@prova.it', nome: 'Elena' };
      const { biscotto } = await entra();
      const visti: string[] = [];
      let segno: string | null = '';
      for (let i = 0; segno !== null && i < 10; i++) {
        const r: Risposta = await chiama(biscotto, 'GET', `/api/trovati?vista=tutti&n=24${segno ? `&prima=${encodeURIComponent(segno)}` : ''}`);
        visti.push(...(r.j.voci as { id: string }[]).map((v) => v.id));
        segno = r.j.altri as string | null;
      }
      assert.deepEqual([visti.length, new Set(visti).size], [70, 70]);
      assert.equal((await chiama(biscotto, 'GET', '/api/trovati?vista=tutti&prima=robaccia')).stato, 200);
    });

    it('il file dei propri dati è completo e non contiene chiavi', async () => {
      google.persona = { sub: (await m.db.uno<{ g: string }>(`select google_sub as g from utenti where nome = 'Elena'`))!.g, email: 'elena@prova.it', nome: 'Elena' };
      const { biscotto } = await entra();
      const r = await chiama(biscotto, 'GET', '/api/io/esporta');
      assert.match(r.r.headers.get('content-disposition')!, /scoutly-dati\.json/);
      assert.deepEqual([r.j.formato, r.j.schema, (r.j.ricerche as []).length, (r.j.trovati as []).length, (r.j.utente as { email: string }).email], ['scoutly-dati', 3, 1, 70, 'elena@prova.it']);
      assert.doesNotMatch(JSON.stringify(r.j), /segreti|impronta|google_sub|indirizzo_subito/);
    });

    it('il report non contiene niente di personale', async () => {
      google.persona = { sub: 'c1', email: 'capo@prova.it', nome: 'Capo' };
      const { biscotto } = await entra();
      const r = await chiama(biscotto, 'GET', '/api/diagnostica');
      assert.deepEqual([r.stato, r.j.ruolo, r.j.modo], [200, 'gestore', 'server']);
      assert.doesNotMatch(JSON.stringify(r.j), /@|Carcassonne|Capo|AAFinto|abcdabcd|postgres:|verifica_finta|id-finto/);
      // Dalla 0.6.0 ogni fonte ha il suo stato; per eBay si sa solo se chiavi e codice ci sono.
      const fonti = r.j.fonti as Record<string, Record<string, unknown>>;
      assert.deepEqual(Object.keys(fonti).sort(), ['ebay', 'subito', 'telegram', 'vinted']);
      assert.deepEqual([fonti.ebay!.accesso, fonti.ebay!.chiavi, fonti.ebay!.codiceVerifica], ['api', true, true]);
      assert.equal((fonti.subito!.posta as { collegata: boolean }).collegata, true);
      assert.ok(Array.isArray(r.j.letture) && 'stato' in fonti.vinted!);
    });
  });
});
