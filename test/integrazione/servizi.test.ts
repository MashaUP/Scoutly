// Le strade per far arrivare un avviso quando l'SMTP è chiuso: Gmail, Resend, Brevo via HTTPS; WhatsApp ufficiale. Tutto con servizi finti.

import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import { simpleParser } from 'mailparser';
import { aggiungiEmail, aggiungiWhatsApp, confermaCodice, provaCanale } from '../../src/server/avvisi/canali.ts';
import { consegna } from '../../src/server/avvisi/coda.ts';
import { scordaGettone } from '../../src/server/avvisi/email-web.ts';
import { mandaRiepiloghi } from '../../src/server/avvisi/riepilogo.ts';
import { firmaValida, numeroValido } from '../../src/server/avvisi/whatsapp.ts';
import { scriviImpostazione } from '../../src/server/contesto.ts';
import { scordaBandiere } from '../../src/server/gestione/bandiere.ts';
import { salvaRicerca } from '../../src/server/motore/ricerche.ts';
import { daCapo, mondo, naviga, spec, type Mondo } from '../aiuti.ts';
import { ServiziFinti } from '../finti/servizi.ts';

let s: ServiziFinti;
let m: Mondo;
let u: string;
const CHIUSA = { SMTP_FINTO: '127.0.0.1:9' };
before(async () => {
  s = await new ServiziFinti().apri();
  m = await mondo({ env: { ...CHIUSA, GMAIL_SOLO_LETTURA: 'si', RESEND_FINTO: s.base, BREVO_FINTO: s.base, GMAIL_API_FINTA: s.base, GOOGLE_TOKEN_FINTO: s.base, WHATSAPP_FINTO: s.base } });
});
after(async () => { await m.chiudi(); await s.chiudi(); });
beforeEach(async () => {
  await daCapo(m);
  await m.db.q(`delete from impostazioni where chiave like 'email_web%' or chiave like 'whatsapp%' or chiave = 'gmail_api_errore'`);
  m.ctx.scordaServizi(); scordaGettone();
  s.richieste = []; s.rifiuta = null; s.permessoTolto = false;
  u = await m.utente('Anna');
});
const email = async (fornitore: 'gmail' | 'resend' | 'brevo'): Promise<void> => {
  await scriviImpostazione(m.ctx, 'email_web', fornitore); await scriviImpostazione(m.ctx, 'email_web_mittente', 'scoutly@prova.it'); await scriviImpostazione(m.ctx, 'email_web_chiave', 'chiave-finta-lunga-abbastanza', true);
  m.ctx.scordaServizi();
};
const nuovo = async (quanti = 1): Promise<void> => {
  await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Azul' }) });
  m.vinted.annunci = []; await m.leggi();
  m.vinted.annunci = Array.from({ length: quanti }, (_, i) => ({ id: 10 + i, titolo: `Azul "però" ${i}`, prezzo: 20 + i }));
  m.orologio.avanti(24 * 60); await m.leggi(); m.orologio.avanti(2);
};

describe('Email via HTTPS', () => {
  for (const f of ['resend', 'brevo', 'gmail'] as const) {
    it(`${f}: l'avviso parte dove l'SMTP è chiuso, con il link per non riceverne più`, async () => {
      await email(f);
      await m.canale(u, 'email', 'anna@prova.it');
      await nuovo();
      assert.equal(await consegna(m.ctx), 1);
      if (f === 'resend') {
        const r = s.di('/emails')[0]!;
        assert.deepEqual([r.intestazioni.authorization, r.j.from, r.j.to], ['Bearer chiave-finta-lunga-abbastanza', 'Scoutly <scoutly@prova.it>', ['anna@prova.it']]);
        assert.match(String((r.j.headers as Record<string, string>)['List-Unsubscribe']), /^<https:\/\/scoutly\.prova\/disiscrivi\//);
        assert.match(String(r.j.subject), /Azul "però" 0/);
      } else if (f === 'brevo') {
        const r = s.di('/v3/smtp/email')[0]!;
        assert.deepEqual([r.intestazioni['api-key'], r.j.sender, r.j.to], ['chiave-finta-lunga-abbastanza', { name: 'Scoutly', email: 'scoutly@prova.it' }, [{ email: 'anna@prova.it' }]]);
        assert.match(String(r.j.htmlContent), /Azul &quot;però&quot; 0/);
      } else {
        assert.match(s.di('/token')[0]!.corpo, /grant_type=refresh_token/);
        const p = await simpleParser(Buffer.from(String(s.di('/gmail/')[0]!.j.raw), 'base64url'));
        assert.deepEqual([p.from!.value[0]!.address, (p.to as { value: { address: string }[] }).value[0]!.address], ['scoutly@prova.it', 'anna@prova.it']);
        assert.match(p.subject!, /Azul "però" 0/);
      }
      assert.equal((await m.db.uno<{ stato: string }>('select stato from avvisi'))!.stato, 'inviato');
    });
  }

  it('senza un servizio di invio le email non si perdono nel nulla: la persona lo sa subito, e niente resta «fallito»', async () => {
    await assert.rejects(aggiungiEmail(m.ctx, u, 'altra@prova.it'), /le email non partono ancora/);
    await m.canale(u, 'email', 'anna@prova.it');
    await nuovo();
    assert.equal(await consegna(m.ctx), 0);
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from avvisi where stato = 'fallito'`))!.n, 0, 'è la causa dei «41 avvisi non partiti» della 0.6.0');
    const io = await naviga(m, u);
    assert.equal((await io('GET', '/api/dashboard')).j.avvisiFalliti, 0);
    const p = (await io('POST', '/api/diagnostica/prove')).j.prove as { nome: string; esito: string; testo: string }[];
    assert.deepEqual(p.filter((x) => x.nome === 'Email').map((x) => [x.esito, x.testo]), [['male', 'Su questo Scoutly le email non partono ancora.']]);
  });

  it('Google toglie il permesso: si smette, chi gestisce lo sa, e basta ricollegarlo', async () => {
    const g = await m.utente('Capo', { ruolo: 'gestore' });
    await m.canale(g, 'telegram', '777');
    await email('gmail');
    s.permessoTolto = true;
    await m.canale(u, 'email', 'anna@prova.it');
    await nuovo();
    await consegna(m.ctx);
    assert.match(m.telegram.di('sendMessage').map((c) => String(c.corpo.text)).join(' '), /Google ha tolto il permesso/);
    m.ctx.scordaServizi();
    assert.equal((await m.ctx.servizi()).emailWeb, null, 'non si insiste');
    const capo = await naviga(m, g);
    assert.equal(((await capo('GET', '/api/gestione/stato')).j.email as { permessoTolto: boolean }).permessoTolto, true);
  });

  it('un rifiuto temporaneo si riprova, uno definitivo no; la chiave sbagliata la sa chi gestisce, non chi riceve', async () => {
    await email('resend');
    await m.canale(u, 'email', 'anna@prova.it');
    await nuovo();
    s.rifiuta = { stato: 500, corpo: { message: 'boom' } };
    await consegna(m.ctx);
    assert.deepEqual(await m.db.q('select stato, tentativi from avvisi'), [{ stato: 'in_attesa', tentativi: 1 }]);
    s.rifiuta = { stato: 422, corpo: { message: 'Invalid `to` field' } };
    m.orologio.avanti(3);
    await consegna(m.ctx);
    assert.equal((await m.db.uno<{ stato: string }>('select stato from canali'))!.stato, 'guasto');
    assert.equal((await m.db.uno<{ n: number }>(`select count(*)::int as n from notifiche where utente_id = $1 and tipo = 'collegamento'`, [u]))!.n, 1);
  });

  it('dal pannello: la chiave si salva solo dopo un invio vero, cifrata, e non si rilegge più', async () => {
    const g = await m.utente('Capo', { ruolo: 'gestore' });
    const capo = await naviga(m, g);
    s.rifiuta = { stato: 401, corpo: { message: 'API key is invalid' } };
    const no = await capo('PUT', '/api/gestione/email-web', { fornitore: 'resend', chiave: 're_chiave_sbagliata_123', mittente: 'avvisi@prova.it' });
    assert.equal(no.stato, 502);
    s.rifiuta = null;
    assert.equal((await capo('PUT', '/api/gestione/email-web', { fornitore: 'resend', chiave: 're_chiave_segreta_123456', mittente: 'avvisi@prova.it' })).stato, 200);
    const stato = await capo('GET', '/api/gestione/stato');
    assert.deepEqual([(stato.j.email as { parte: boolean }).parte, /re_chiave/.test(stato.testo), /re_chiave/.test(JSON.stringify(await m.db.q('select * from impostazioni')))], [true, false, false]);
    assert.equal((await capo('DELETE', '/api/gestione/email-web')).stato, 200);
    assert.equal((await m.ctx.servizi()).emailWeb, null);
  });
});

describe('WhatsApp', () => {
  const accendi = async (): Promise<void> => {
    await scriviImpostazione(m.ctx, 'whatsapp_token', 'EAAfinto'.repeat(8), true); await scriviImpostazione(m.ctx, 'whatsapp_numero_id', '106540352242922');
    await scriviImpostazione(m.ctx, 'whatsapp_app_segreto', '0123456789abcdef0123456789abcdef', true); await scriviImpostazione(m.ctx, 'whatsapp_verifica', 'codice-scelto', true);
    await m.db.q(`insert into bandierine (nome, accesa) values ('WHATSAPP_ENABLED', true) on conflict (nome) do update set accesa = true`);
    m.ctx.scordaServizi(); scordaBandiere(m.ctx);
  };
  it('i numeri: solo in formato internazionale', () => {
    assert.deepEqual(['+39 333 1234567', '0039 333-1234567', '333 1234567', '+0 12', '+39 (333) 12.34.567'].map(numeroValido), ['393331234567', '393331234567', null, null, '393331234567']);
  });

  it('spento non si può usare; acceso, il numero si conferma con un codice e gli avvisi partono come modelli approvati', async () => {
    await assert.rejects(aggiungiWhatsApp(m.ctx, u, '+39 333 1234567'), /non è attivo/);
    await accendi();
    const id = await aggiungiWhatsApp(m.ctx, u, '+39 333 1234567');
    const t = s.di('/v26.0/106540352242922/messages')[0]!.j as { to: string; type: string; template: { name: string; language: { code: string }; components: { parameters: { text: string }[] }[] } };
    assert.deepEqual([t.to, t.type, t.template.name, t.template.language.code], ['393331234567', 'template', 'scoutly_conferma', 'it']);
    const codice = t.template.components[0]!.parameters[0]!.text;
    assert.match(codice, /^\d{6}$/);
    await assert.rejects(confermaCodice(m.ctx, u, id, '000000'), /non è giusto/);
    await confermaCodice(m.ctx, u, id, codice);
    await provaCanale(m.ctx, u, id);
    await nuovo();
    s.richieste = [];
    assert.equal(await consegna(m.ctx), 1);
    const a = (s.richieste[0]!.j as typeof t).template;
    assert.deepEqual([a.name, a.components[0]!.parameters.map((p) => p.text).slice(1, 3)], ['scoutly_annuncio', ['20 € (21,70 € con la protezione acquisti)', 'Azul']]);
    await m.db.q(`update piani set prossimo_il = $1`, [m.orologio.ora()]);
    m.vinted.annunci.unshift(...Array.from({ length: 6 }, (_, i) => ({ id: 60 + i, titolo: `Azul altro ${i}`, prezzo: 20 })));
    m.orologio.avanti(1); await m.leggi();
    assert.equal(await consegna(m.ctx), 6);
    assert.equal((s.richieste.at(-1)!.j as typeof t).template.name, 'scoutly_riepilogo', 'più di tre: un messaggio solo, si paga una volta');
  });

  it('le notifiche di Meta valgono solo firmate; STOP spegne il canale, una mancata consegna si vede', async () => {
    await accendi();
    await m.canale(u, 'whatsapp', '393331234567');
    await nuovo();
    await consegna(m.ctx);
    const rif = (await m.db.uno<{ riferimento: string }>('select riferimento from avvisi'))!.riferimento;
    const x = await naviga(m, null);
    const manda = (corpo: unknown, segreto = '0123456789abcdef0123456789abcdef'): Promise<{ stato: number }> => { const t = JSON.stringify(corpo); return x('POST', '/api/whatsapp', t, { origin: 'https://facebook.com', 'x-hub-signature-256': `sha256=${createHmac('sha256', segreto).update(t).digest('hex')}` }); };
    const esito = { entry: [{ changes: [{ value: { statuses: [{ id: rif, status: 'failed', errors: [{ code: 131049 }] }] } }] }] };
    assert.equal((await manda(esito, 'altro')).stato, 403);
    assert.equal((await manda(esito)).stato, 200);
    assert.equal((await m.db.uno<{ stato: string }>('select stato from avvisi'))!.stato, 'fallito');
    await manda({ entry: [{ changes: [{ value: { messages: [{ from: '393331234567', text: { body: 'Stop, grazie' } }] } }] }] });
    assert.equal((await m.db.uno<{ stato: string }>('select stato from canali'))!.stato, 'rifiutato');
    assert.equal((await x('GET', '/api/whatsapp?hub.mode=subscribe&hub.verify_token=codice-scelto&hub.challenge=42')).testo, '42');
    assert.equal((await x('GET', '/api/whatsapp?hub.mode=subscribe&hub.verify_token=sbagliato&hub.challenge=42')).stato, 403);
    assert.equal(firmaValida('a', 'b', undefined), false);
  });
});

describe('Nella lingua di chi riceve', () => {
  it('avvisi, riepiloghi ed email parlano la lingua del conto, con i prezzi scritti come si usa lì', async () => {
    await email('resend');
    await m.db.q(`update utenti set lingua = 'en', riepilogo_ora = 9 where id = $1`, [u]);
    await m.canale(u, 'telegram', '555');
    await m.canale(u, 'email', 'anna@prova.it');
    m.vinted.annunci = [];
    await salvaRicerca(m.ctx, u, { spec: spec({ nome: 'Azul' }) });
    await m.leggi();
    m.vinted.annunci = [{ id: 10, titolo: 'Azul', prezzo: 1200.5 }];
    m.orologio.vai('2026-12-16T06:30:00Z'); await m.leggi(); m.orologio.avanti(2);
    await consegna(m.ctx);
    const testo = String(m.telegram.ultimo('sendPhoto').caption);
    assert.match(testo, /€1,200\.50/);
    assert.deepEqual(m.telegram.pulsanti(m.telegram.ultimo('sendPhoto')).map((p) => p.text), ['Open on Vinted', '☆ Save', 'Not relevant']);
    assert.doesNotMatch(testo, /Ricerca:|protezione/);
    assert.match(String(s.di('/emails')[0]!.j.html), /<html lang="en">/);
    m.orologio.vai('2026-12-16T08:05:00Z');
    m.telegram.chiamate = [];
    await mandaRiepiloghi(m.ctx);
    assert.match(String(m.telegram.ultimo('sendMessage').text), /1 new listing in the last 24 hours/);
  });
});
