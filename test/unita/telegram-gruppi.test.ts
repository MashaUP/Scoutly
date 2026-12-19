// 0.6.0: dai messaggi dei gruppi Telegram agli annunci. Le forme dei messaggi sono DEDOTTE: nessun gruppo vero è stato letto.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as E from 'teleproto/errors';
import { RPCError } from 'teleproto/errors';
import { traduci } from '../../src/server/fonti/telegram-gruppi.ts';
import { annunciDaMessaggio, linkMessaggio, prezzoDaTesto, pulisciRiga, type ChatLetta } from '../../src/server/fonti/telegram-messaggi.ts';

const gruppo: ChatLetta = { id: '1234567890', tipo: 'supergruppo', username: null, titolo: 'Mercatino giochi' };
const canale: ChatLetta = { id: '2233445566', tipo: 'canale', username: 'giochiusati', titolo: 'Giochi usati' };
const piccolo: ChatLetta = { id: '4455', tipo: 'gruppo', username: null, titolo: 'Amici' };
const messaggio = (testo: string, id = 77) => ({ id, testo, data: new Date('2026-12-19T10:00:00Z') });

describe('gruppi Telegram: i messaggi', () => {
  it('legge i prezzi in euro, in tutte le forme, e non i numeri qualsiasi', () => {
    assert.equal(prezzoDaTesto('Root 40€'), 4000);
    assert.equal(prezzoDaTesto('Root € 40, spedito'), 4000);
    assert.equal(prezzoDaTesto('Root 40,50 €'), 4050);
    assert.equal(prezzoDaTesto('Root 12.5€'), 1250);
    assert.equal(prezzoDaTesto('Collezione 1.200 €'), 120000);
    assert.equal(prezzoDaTesto('Collezione €1.200,50'), 120050);
    assert.equal(prezzoDaTesto('Root 40 euro trattabili'), 4000);
    assert.equal(prezzoDaTesto('Root 2-4 giocatori, 60 minuti'), null, 'senza euro non è un prezzo');
    assert.equal(prezzoDaTesto('Root 35/40€'), 4000);
  });

  it('un annuncio solo: titolo dalla prima riga senza «vendo» e prezzo, descrizione intera', () => {
    const [a, ...altri] = annunciDaMessaggio(messaggio('#Vendo Root edizione italiana 40€\nCompleto, imbustato.\nZona Pescara, spedizione 7€'), gruppo);
    assert.equal(altri.length, 0);
    assert.equal(a!.titolo, 'Root edizione italiana');
    assert.equal(a!.prezzo, 4000, 'il prezzo della spedizione non conta');
    assert.match(a!.descrizione!, /Zona Pescara/);
    assert.equal(a!.id, '1234567890:77');
    assert.equal(a!.url, 'https://t.me/c/1234567890/77');
    assert.equal(a!.pubblicatoIl, '2026-12-19T10:00:00.000Z');
    assert.equal(a!.foto, null);
  });

  it('una lista: un annuncio per riga con prezzo; spedizione e zona restano come descrizione, gli altri giochi no', () => {
    const lista = annunciDaMessaggio(messaggio('Vendo, zona Avezzano:\n- Root 40€\n• Wingspan + espansione europea 45 €\n3) Cascadia €25\nSpedizione 8€ con tracciamento'), gruppo);
    assert.deepEqual(lista.map((a) => [a.titolo, a.prezzo]), [['Root', 4000], ['Wingspan + espansione europea', 4500], ['Cascadia', 2500]]);
    assert.deepEqual(lista.map((a) => a.id), ['1234567890:77:1', '1234567890:77:2', '1234567890:77:3']);
    assert.match(lista[0]!.descrizione!, /zona Avezzano/);
    assert.match(lista[0]!.descrizione!, /Spedizione 8€/);
    assert.doesNotMatch(lista[0]!.descrizione!, /Wingspan/, 'la descrizione di Root non contiene gli altri giochi');
  });

  it('salta chi cerca e, nei gruppi, i messaggi senza un segno di vendita', () => {
    assert.deepEqual(annunciDaMessaggio(messaggio('Cerco Root, pago bene 40€'), gruppo), []);
    assert.deepEqual(annunciDaMessaggio(messaggio('#compro Wingspan'), gruppo), []);
    assert.deepEqual(annunciDaMessaggio(messaggio('Ieri ho giocato a Root, bellissimo'), gruppo), []);
    assert.deepEqual(annunciDaMessaggio(messaggio('Root: chi ha voglia stasera?'), piccolo), []);
    assert.equal(annunciDaMessaggio(messaggio('Root, scrivetemi in privato'), gruppo).length, 1, '«privato» basta');
    assert.equal(annunciDaMessaggio(messaggio('Nuovo arrivo: Root'), canale).length, 1, 'nei canali scrive solo chi vende');
    assert.deepEqual(annunciDaMessaggio(messaggio('   '), canale), []);
  });

  it('i link: con il nome pubblico, nei supergruppi e nei canali privati, e per i gruppi piccoli la chat sul web', () => {
    assert.equal(linkMessaggio(canale, 5), 'https://t.me/giochiusati/5');
    assert.equal(linkMessaggio({ ...canale, username: null }, 5), 'https://t.me/c/2233445566/5');
    assert.equal(linkMessaggio(piccolo, 5), 'https://web.telegram.org/a/#-4455');
  });

  it('pulisce le righe da elenchi, emoji e prezzi; nei titoli toglie la coda sulla spedizione', () => {
    assert.equal(pulisciRiga('🎲 Root (40€)'), 'Root');
    assert.equal(pulisciRiga('[VENDO] Cascadia - 25 €'), 'Cascadia');
    assert.equal(pulisciRiga('2. Wingspan: 30€'), 'Wingspan');
    const [a] = annunciDaMessaggio(messaggio('Vendo Root 40€ + spedizione 7€'), gruppo);
    assert.deepEqual([a!.titolo, a!.prezzo], ['Root', 4000]);
    const lista = annunciDaMessaggio(messaggio('Root 40€ + sped\nCascadia, spedizione compresa, 25€\nTot. 60€'), gruppo);
    assert.deepEqual(lista.map((x) => [x.titolo, x.prezzo]), [['Root', 4000], ['Cascadia', 2500]]);
  });
});

describe('gruppi Telegram: gli errori in parole', () => {
  const rpc = (m: string) => new RPCError(m, {} as never, 400);
  it('dà a ogni errore il suo tipo, che decide se riprovare, aspettare o rifare l\'accesso', () => {
    assert.equal(traduci(rpc('PHONE_CODE_INVALID')).tipo, 'codice');
    assert.equal(traduci(rpc('PHONE_CODE_EXPIRED')).message, 'Il codice è scaduto: chiedine uno nuovo.');
    assert.equal(traduci(rpc('PHONE_NUMBER_INVALID')).tipo, 'telefono');
    assert.equal(traduci(rpc('PASSWORD_HASH_INVALID')).tipo, 'password');
    assert.equal(traduci(rpc('AUTH_KEY_UNREGISTERED')).tipo, 'sessione');
    assert.equal(traduci(rpc('SESSION_REVOKED')).tipo, 'sessione');
    assert.equal(traduci(rpc('CHANNEL_PRIVATE')).tipo, 'chat');
    assert.equal(traduci(new Error('connect ETIMEDOUT 1.2.3.4:443')).tipo, 'rete');
    assert.equal(traduci(rpc('QUALCOSA_DI_NUOVO')).tipo, 'altro');
  });

  it('riconosce anche le classi di errore della libreria, con l\'attesa in secondi', () => {
    const di = (C: new (a: never) => Error) => traduci(new C({ request: {}, capture: 42 } as never));
    assert.deepEqual([di(E.PhoneCodeInvalidError).tipo, di(E.PasswordHashInvalidError).tipo, di(E.AuthKeyUnregisteredError).tipo, di(E.SessionRevokedError).tipo, di(E.UserDeactivatedBanError).tipo],
      ['codice', 'password', 'sessione', 'sessione', 'sessione']);
    assert.deepEqual([di(E.ChannelPrivateError).tipo, di(E.ApiIdInvalidError).tipo, di(E.PhoneNumberInvalidError).tipo], ['chat', 'app', 'telefono']);
    const attesa = di(E.FloodWaitError);
    assert.deepEqual([attesa.tipo, attesa.secondi, attesa.message], ['attesa', 42, 'Telegram chiede di aspettare 42 secondi.']);
  });
});
