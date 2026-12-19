// 0.6.0: quando un annuncio è urgente per una ricerca, e come lo si racconta.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cosaCambia } from '../../src/condiviso/modifiche.ts';
import { URGENZA_DI_SERIE, aggiornaSpec, pulisciUrgenza } from '../../src/condiviso/spec.ts';
import { SPEC_VUOTA, type Urgenza } from '../../src/condiviso/tipi.ts';
import { descriviUrgenza, eUrgente } from '../../src/condiviso/urgenza.ts';
import { controllaSpec } from '../../src/server/motore/ricerche.ts';

const u = (c: Partial<Urgenza>): Urgenza => ({ ...URGENZA_DI_SERIE, attiva: true, ...c });
const annuncio = (titolo: string, prezzo: number | null = 3000, descrizione: string | null = null, fonte: 'vinted' | 'ebay' = 'vinted') => ({ fonte, titolo, descrizione, prezzo });

describe('urgenza', () => {
  it('spenta non scatta mai; «ogni annuncio» scatta sempre', () => {
    assert.equal(eUrgente(URGENZA_DI_SERIE, annuncio('Gloomhaven'), true), false);
    assert.equal(eUrgente(u({ sempre: true }), annuncio('Gloomhaven'), false), true);
  });

  it('parole: nel titolo o nella descrizione, plurali e accenti, ma non quando sono negate', () => {
    const x = u({ sempre: false, parole: ['jaws of the lion', 'prima edizione'] });
    assert.equal(eUrgente(x, annuncio('Gloomhaven Jaws of the Lion ITA'), false), true);
    assert.equal(eUrgente(x, annuncio('Gloomhaven', 3000, 'Vendo, è la PRIMA EDIZIONE italiana'), false), true);
    assert.equal(eUrgente(u({ sempre: false, parole: ['espansione'] }), annuncio('Root', 3000, 'Con due ESPANSIONI incluse'), false), true, 'il plurale vale');
    assert.equal(eUrgente(u({ sempre: false, parole: ['càrte promo'] }), annuncio('Root carte promo'), false), true, 'gli accenti non contano');
    assert.equal(eUrgente(x, annuncio('Gloomhaven senza Jaws of the Lion'), false), false, '«senza» la esclude');
    assert.equal(eUrgente(x, annuncio('Gloomhaven senza Jaws of the Lion, con prima edizione'), false), true, 'basta una non negata');
    assert.equal(eUrgente(x, annuncio('Gloomhaven Frosthaven'), false), false);
  });

  it('prezzo massimo, prezzo basso (mai su eBay), tutte o una', () => {
    assert.equal(eUrgente(u({ sempre: false, prezzoSotto: 3000 }), annuncio('Root', 3000), false), true, 'il massimo è compreso');
    assert.equal(eUrgente(u({ sempre: false, prezzoSotto: 3000 }), annuncio('Root', 3001), false), false);
    assert.equal(eUrgente(u({ sempre: false, prezzoSotto: 3000 }), annuncio('Root', null), false), false, 'senza prezzo non si sa');
    assert.equal(eUrgente(u({ sempre: false, prezzoBasso: true }), annuncio('Root'), true), true);
    assert.equal(eUrgente(u({ sempre: false, prezzoBasso: true }), annuncio('Root', 3000, null, 'ebay'), true), false, 'la licenza di eBay vieta il prezzo basso');
    const entrambe = u({ sempre: false, parole: ['ita'], prezzoSotto: 3000 });
    assert.equal(eUrgente(entrambe, annuncio('Root ITA', 4000), false), false, 'servono tutte');
    assert.equal(eUrgente({ ...entrambe, tutte: false }, annuncio('Root ITA', 4000), false), true, 'ne basta una');
    assert.equal(eUrgente(u({ sempre: false }), annuncio('Root'), true), false, 'nessuna condizione: mai');
  });

  it('si legge anche dalle ricerche vecchie, con limiti sensati', () => {
    assert.deepEqual(aggiornaSpec({ nome: 'Root' }).urgenza, URGENZA_DI_SERIE);
    assert.deepEqual(pulisciUrgenza({ attiva: true, sempre: false, volte: 99, ogniMin: 0, parole: Array.from({ length: 15 }, (_, i) => `p${i}`), prezzoSotto: -5 }),
      { ...URGENZA_DI_SERIE, attiva: true, sempre: false, parole: Array.from({ length: 10 }, (_, i) => `p${i}`) });
  });

  it('si racconta a parole, e lo storico dice quando cambia', () => {
    assert.equal(descriviUrgenza(URGENZA_DI_SERIE), null);
    assert.equal(descriviUrgenza(u({ volte: 1 })), 'Urgente: ogni annuncio');
    assert.equal(descriviUrgenza(u({ sempre: false, parole: ['ita'], prezzoSotto: 3000, prezzoBasso: true, tutte: false, volte: 5, ogniMin: 2 })), 'Urgente con «ita» oppure fino a 30\u00a0€ oppure a prezzo basso, 5 volte ogni 2 min');
    const prima = { titolo: 'Root', spec: { ...SPEC_VUOTA, nome: 'Root' }, orari: null, intervallo: null };
    assert.deepEqual(cosaCambia(prima, { ...prima, spec: { ...prima.spec, urgenza: u({}) } }), ['Urgente: ogni annuncio, 3 volte ogni 5 min']);
    assert.deepEqual(cosaCambia({ ...prima, spec: { ...prima.spec, urgenza: u({}) } }, prima), ['Urgenza: spenta']);
  });

  it('il server rifiuta un\'urgenza senza condizioni e numeri fuori misura', () => {
    const base = { nome: 'Root', fonti: ['vinted'] };
    assert.throws(() => controllaSpec({ ...base, urgenza: { attiva: true, sempre: false } }), /almeno una condizione/);
    assert.throws(() => controllaSpec({ ...base, urgenza: { attiva: true, volte: 11 } }), /da 1 a 10/);
    assert.throws(() => controllaSpec({ ...base, urgenza: { attiva: true, ogniMin: 0 } }), /da 1 a 60/);
    assert.throws(() => controllaSpec({ ...base, urgenza: { attiva: true, sempre: false, prezzoSotto: 'tanti' } }), /prezzo dell'urgenza/);
    assert.deepEqual(controllaSpec({ ...base, urgenza: { attiva: true, sempre: false, parole: ['ita'] } }).urgenza, u({ sempre: false, parole: ['ita'] }));
  });
});
