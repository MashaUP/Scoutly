// Il messaggio su Discord delle GitHub Actions: cosa dice, cosa non dice mai, e come reagisce agli errori.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
// @ts-expect-error lo script è JavaScript semplice, senza tipi: gira nelle Actions senza installare niente.
import * as discord from '../../scripts/discord.mjs';

type Messaggio = { username: string; allowed_mentions: { parse: string[] }; embeds: { title: string; description?: string; color: number }[] };
const { messaggio, manda, eWebhook } = discord as { messaggio: (tipo: string, d: object) => Messaggio | null; manda: (url: string, corpo: object, chiama?: typeof fetch) => Promise<void>; eWebhook: (u: string) => boolean };
const URL_FINTO = ['https://discord.com/api', 'webhooks', '123456789', 'Finto-segreto_abc'].join('/');

describe('Discord dalle GitHub Actions', () => {
  it('la release, un deployment fallito e un workflow fallito: un messaggio per ognuno, mai una menzione', () => {
    const casi: [string, object, RegExp][] = [
      ['release', { tag: 'v0.7.0', nome: 'Scoutly 0.7.0', testo: 'Pannello, lingue, temi.' }, /^Scoutly 0\.7\.0$/],
      ['deployment', { stato: 'failure' }, /non è riuscito/], ['errore', { workflow: 'CI', conclusione: 'failure', ramo: 'main', titolo: 'Sistema il lettore' }, /«CI» non è riuscito/],
    ];
    for (const [tipo, d, titolo] of casi) { const m = messaggio(tipo, d)!; assert.match(m.embeds[0]!.title, titolo); assert.deepEqual(m.allowed_mentions, { parse: [] }); }
    assert.equal(messaggio('release', { tag: 'v0.7.0', nome: '', testo: 'Pannello.' })!.embeds[0]!.title, 'Scoutly v0.7.0');
  });
  it('l\'annuncio parte alla pubblicazione della release e mai al caricamento dei file', () => {
    const letto = (f: string): string => readFileSync(join(import.meta.dirname, '../../.github/workflows', f), 'utf8');
    // Quando parte ogni workflow: le righe tra «on:» e il blocco dopo.
    const quando = (f: string): string => /^on:\n((?:[ #].*\n|\n)*)/m.exec(letto(f))![1]!;
    assert.doesNotMatch(quando('discord.yml'), /^ {2}(?:push|release|schedule):/m);
    assert.match(quando('release.yml'), /^ {2}release:\n {4}types: \[published\]/m);
    assert.match(letto('release.yml'), /discord\.mjs release/);
    for (const f of ['ci.yml', 'server.yml', 'discord.yml']) assert.doesNotMatch(letto(f), /discord\.mjs (?:release|versione)/, f);
    // Con un deployment riuscito il workflow non parte proprio.
    assert.match(letto('discord.yml'), /fromJSON\('\["failure","error"\]'\), github\.event\.deployment_status\.state/);
  });
  it('tace quando non c\'è niente da dire', () => {
    assert.equal(messaggio('deployment', { stato: 'success' }), null);
    assert.equal(messaggio('deployment', { stato: 'in_progress' }), null);
    assert.equal(messaggio('errore', { workflow: 'CI', conclusione: 'success', ramo: 'main' }), null);
    assert.equal(messaggio('errore', { workflow: 'CI', conclusione: 'cancelled', ramo: 'main' }), null);
    assert.throws(() => messaggio('versione', { versione: '0.7.0' }), /sconosciuto/);
  });
  it('rami e titoli scritti da fuori non diventano link o menzioni, e i testi lunghi si tagliano', () => {
    const d = messaggio('errore', { workflow: 'CI', conclusione: 'failure', ramo: '[qui](https://male.it)', titolo: '@everyone <@&1> **ciao**\nriga' })!.embeds[0]!.description!;
    assert.doesNotMatch(d, /[@<>*[\]]|\(https/);
    assert.ok(messaggio('release', { nome: 'x'.repeat(400), testo: 'y'.repeat(9000) })!.embeds.every((e) => e.title.length <= 250 && e.description!.length <= 3500));
  });
  it('accetta solo webhook di Discord e non ripete l\'indirizzo negli errori', async () => {
    assert.deepEqual([eWebhook(URL_FINTO), eWebhook('https://discord.com.male.it/api/webhooks/1/Finto'), eWebhook('http://discord.com/api/webhooks/1/Finto'), eWebhook('https://example.com')], [true, false, false, false]);
    const risposte = [new Response('{"retry_after": 0.01}', { status: 429 }), new Response('{}', { status: 200 })];
    const chieste: string[] = [];
    await manda(URL_FINTO, {}, (async (u: string) => { chieste.push(u); return risposte.shift()!; }) as unknown as typeof fetch);
    assert.deepEqual(chieste, [`${URL_FINTO}?wait=true`, `${URL_FINTO}?wait=true`]);
    await assert.rejects(manda(URL_FINTO, {}, (async () => new Response('no', { status: 404 })) as unknown as typeof fetch), (e: Error) => /404/.test(e.message) && !e.message.includes('Finto-segreto'));
    await assert.rejects(manda(URL_FINTO, {}, (async () => { throw new TypeError(`fetch failed ${URL_FINTO}`); }) as unknown as typeof fetch), (e: Error) => !e.message.includes('Finto-segreto'));
  });
});
