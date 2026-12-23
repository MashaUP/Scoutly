// Ricerca avanzata (0.3.0): dove cercare, OR, frase esatta, interruttori, regole per marketplace, schema 2.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { giudica, giudicaPer } from '../../src/condiviso/confronto.ts';
import { URGENZA_DI_SERIE, aggiornaSpec, specPer, notificaPer, pulisciMercato } from '../../src/condiviso/spec.ts';
import { negata, parole, tutteLeVolte } from '../../src/condiviso/testo.ts';
import { SPEC_VUOTA, priorita, type Giudizio, type Spec } from '../../src/condiviso/tipi.ts';
import { controllaSpec } from '../../src/server/motore/ricerche.ts';
import { linkMercato, nomeDaLink, richiesteSubito } from '../../src/condiviso/richieste.ts';

const spec = (c: Partial<Spec>): Spec => ({ ...SPEC_VUOTA, ...c });
const g = (s: Partial<Spec>, titolo: string, descrizione?: string | null, prezzo: number | null = 3000): Giudizio =>
  giudica(spec(s), { titolo, descrizione, prezzo, prezzoTotale: null, condizione: 'Ottime', valuta: 'EUR' });

describe('dove cercare', () => {
  const base = { nome: 'Eldritch Horror' };
  it('solo titolo: la descrizione non conta, come nella 0.2.0', () => {
    assert.equal(g(base, 'Gioco da tavolo horror', 'Eldritch Horror completo').corrispondenza, 'estranea');
    assert.equal(g(base, 'Eldritch Horror', 'con espansione').esito, 'avviso');
  });
  it('titolo e descrizione: senza descrizione letta chiede di leggerla, poi decide', () => {
    const prima = g({ ...base, ambito: 'entrambi' }, 'Gioco da tavolo horror', undefined);
    assert.equal(prima.serveDescrizione, true);
    assert.equal(prima.corrispondenza, 'estranea');
    const dopo = g({ ...base, ambito: 'entrambi' }, 'Gioco da tavolo horror', 'Vendo Eldritch Horror completo, giocato due volte');
    assert.equal(dopo.serveDescrizione, undefined);
    assert.equal(dopo.corrispondenza, 'parziale', 'il nome solo nella descrizione non basta per «preciso»');
    assert.equal(dopo.esito, 'avviso');
    assert.match(dopo.motivi.map((m) => m.testo).join(' '), /nella descrizione, non nel titolo/);
    assert.equal(g({ ...base, ambito: 'entrambi' }, 'Gioco da tavolo horror', 'Un gioco di carte').corrispondenza, 'estranea');
    // Con il nome nel titolo non serve leggere niente.
    assert.equal(g({ ...base, ambito: 'entrambi' }, 'Eldritch Horror', undefined).serveDescrizione, undefined);
  });
  it('solo descrizione: il nome deve essere lì', () => {
    assert.equal(g({ ...base, ambito: 'descrizione' }, 'Eldritch Horror', undefined).serveDescrizione, true);
    assert.equal(g({ ...base, ambito: 'descrizione' }, 'Eldritch Horror', 'Gioco completo').corrispondenza, 'estranea');
    assert.equal(g({ ...base, ambito: 'descrizione' }, 'Eldritch Horror', 'Eldritch Horror completo').corrispondenza, 'precisa');
    assert.equal(g({ ...base, ambito: 'descrizione' }, 'Gioco horror', 'Eldritch Horror completo').corrispondenza, 'parziale');
  });
  it('le parole obbligatorie possono stare nella descrizione; se manca la lettura, si aspetta', () => {
    const s = { ...base, ambito: 'entrambi' as const, obbligatorie: ['italiano'] };
    assert.equal(g(s, 'Eldritch Horror', undefined).serveDescrizione, true);
    assert.equal(g(s, 'Eldritch Horror', 'Edizione in italiano').esito, 'avviso');
    assert.match(g(s, 'Eldritch Horror', 'Edizione inglese').motivi[0]!.testo, /Manca «italiano»/);
  });
  it('le escluse valgono nel titolo sempre e nella descrizione se si cerca lì, ma «senza X» non conta', () => {
    const s = { ...base, ambito: 'entrambi' as const, escluse: ['espansione'] };
    assert.equal(g(s, 'Eldritch Horror', 'Solo espansione, manca il base').esito, 'scartato');
    assert.match(g(s, 'Eldritch Horror', 'Solo espansione').motivi[0]!.testo, /La descrizione contiene «espansione»/);
    assert.equal(g(s, 'Eldritch Horror', 'Base completo, senza espansioni').esito, 'avviso');
    assert.equal(g({ ...base, escluse: ['espansione'] }, 'Eldritch Horror', 'Solo espansione').esito, 'avviso', 'solo titolo: la descrizione non si guarda');
  });
  it('un annuncio già escluso dal titolo non chiede la descrizione', () => {
    const r = g({ ...base, ambito: 'entrambi', prezzoA: 4000 }, 'Gioco da tavolo horror', undefined, 99_000);
    assert.equal(r.serveDescrizione, undefined);
    const prezzo = g({ ...base, ambito: 'entrambi', obbligatorie: ['italiano'], prezzoA: 4000 }, 'Eldritch Horror', undefined, 9000);
    assert.equal(prezzo.serveDescrizione, undefined);
    assert.equal(prezzo.esito, 'scartato');
  });
});

describe('operatori e interruttori', () => {
  it('OR: basta una delle parole', () => {
    const s = { nome: 'Eldritch Horror', alternative: ['italiano', 'inglese'] };
    assert.equal(g(s, 'Eldritch Horror inglese').esito, 'avviso');
    assert.equal(g(s, 'Eldritch Horror italiano').esito, 'avviso');
    assert.match(g(s, 'Eldritch Horror francese').motivi[0]!.testo, /Non c'è nessuna tra «italiano», «inglese»/);
    // Le traduzioni note valgono anche qui.
    assert.equal(g(s, 'Eldritch Horror english').esito, 'avviso');
    assert.equal(g({ ...s, varianti: false }, 'Eldritch Horror english').esito, 'scartato');
  });
  it('frase esatta: le parole sparse non bastano, l\'articolo in testa sì solo se scritto', () => {
    assert.equal(g({ nome: 'Case della Follia' }, 'Follia: le case della notte').corrispondenza !== 'estranea', true);
    const r = g({ nome: 'Case della Follia', esatta: true }, 'Follia della notte nelle case');
    assert.equal(r.esito, 'scartato');
    assert.match(r.motivi[0]!.testo, /Non c'è la frase esatta/);
    assert.equal(g({ nome: 'Case della Follia', esatta: true }, 'Le Case della Follia seconda edizione').esito, 'avviso');
    assert.equal(g({ nome: 'Le Case della Follia', esatta: true }, 'Case della Follia').esito, 'scartato');
  });
  it('tolleranza spenta: niente errori di battitura', () => {
    assert.notEqual(g({ nome: 'Terrorscape' }, 'Terrorsacpe gioco').corrispondenza, 'estranea');
    assert.equal(g({ nome: 'Terrorscape', tolleranza: false }, 'Terrorsacpe gioco').corrispondenza, 'estranea');
  });
  it('varianti spente: niente plurali né traduzioni nelle escluse', () => {
    assert.equal(g({ nome: 'Eldritch Horror', escluse: ['espansione'] }, 'Eldritch Horror espansioni').esito, 'scartato');
    assert.equal(g({ nome: 'Eldritch Horror', escluse: ['espansione'], varianti: false }, 'Eldritch Horror espansioni').esito, 'avviso');
    assert.doesNotMatch(g({ nome: 'Eldritch Horror', escluse: ['espansione'], varianti: false }, 'Eldritch Horror espansioni').motivi.map((m) => m.testo).join(' '), /che hai escluso/);
    assert.match(g({ nome: 'Eldritch Horror', escluse: ['espansione'] }, 'Eldritch Horror expansion').motivi[0]!.testo, /come «espansione»/);
  });
  it('trova tutte le volte e riconosce la negazione', () => {
    const t = parole('senza espansioni, ma con una espansione extra');
    assert.equal(tutteLeVolte(t, 'espansione').length, 2);
    assert.equal(negata(t, tutteLeVolte(t, 'espansione')[0]!), true);
    assert.equal(negata(t, tutteLeVolte(t, 'espansione')[1]!), false);
  });
  it('priorità: alta, media, bassa', () => {
    assert.equal(priorita({ esito: 'avviso', punti: 100 }), 'alta');
    assert.equal(priorita({ esito: 'avviso', punti: 75 }), 'media');
    assert.equal(priorita({ esito: 'avviso', punti: 55 }), 'bassa', 'col modo «ampio» avvisa anche per la bassa');
    assert.equal(priorita({ esito: 'controllare', punti: 60 }), 'bassa');
    assert.equal(priorita({ esito: 'scartato', punti: 0 }), null);
  });
});

describe('regole per marketplace', () => {
  const s = spec({ nome: 'Eldritch Horror', prezzoA: 4000, fonti: ['vinted', 'ebay', 'subito', 'wallapop'], condizioni: [6],
    mercati: { subito: { prezzoA: 5000 }, ebay: { prezzoA: 6000, ambito: 'titolo', vendita: 'subito', notifiche: false }, wallapop: { prezzoA: null } } });
  it('ogni marketplace ha il suo massimo; senza regole vale quello comune', () => {
    assert.equal(specPer(s, 'vinted').prezzoA, 4000);
    assert.equal(specPer(s, 'subito').prezzoA, 5000);
    assert.equal(specPer(s, 'ebay').prezzoA, 6000);
    assert.equal(specPer(s, 'wallapop').prezzoA, null, 'null vuol dire senza limite');
    assert.deepEqual(specPer(s, 'ebay').condizioni, [], 'le condizioni sono di Vinted');
    assert.deepEqual(specPer(s, 'vinted').condizioni, [6]);
  });
  it('lo stesso annuncio a 45 € va bene su Subito e non su Vinted', () => {
    const a = { titolo: 'Eldritch Horror', prezzo: 4500, prezzoTotale: null, condizione: null, valuta: 'EUR' };
    assert.equal(giudicaPer(s, 'subito', a).esito, 'avviso');
    assert.equal(giudicaPer(s, 'vinted', a).esito, 'scartato');
  });
  it('notifiche spente per un marketplace', () => {
    assert.equal(notificaPer(s, 'ebay'), false);
    assert.equal(notificaPer(s, 'vinted'), true);
  });
  it('dove la descrizione non arriva si cerca nel titolo; su Subito arriva con i risultati', () => {
    const x = spec({ nome: 'X', ambito: 'entrambi' });
    assert.equal(specPer(x, 'wallapop').ambito, 'titolo');
    assert.equal(specPer(x, 'vinted').ambito, 'entrambi');
    assert.equal(specPer(x, 'subito').ambito, 'entrambi');
    assert.equal(pulisciMercato({ ambito: 'descrizione' }, 'wallapop').ambito, undefined);
    assert.equal(pulisciMercato({ ambito: 'descrizione' }, 'subito').ambito, 'descrizione');
  });
  it('pulisce i campi strani delle regole per marketplace', () => {
    assert.deepEqual(pulisciMercato({ prezzoA: -3, vendita: 'baratto', paese: 'italia', intervallo: 2, notifiche: true, x: 1 }, 'ebay'), {});
    assert.deepEqual(pulisciMercato({ prezzoA: 100, vendita: 'asta', paese: 'IT', spedizioneGratis: true, stato: 'usato', intervallo: 15 }, 'ebay'),
      { prezzoA: 100, vendita: 'asta', paese: 'IT', spedizioneGratis: true, stato: 'usato', intervallo: 15 });
    assert.deepEqual(pulisciMercato({ vendita: 'asta', stato: 'nuovo' }, 'wallapop'), { stato: 'nuovo' });
  });
});

describe('schema della ricerca', () => {
  const vecchia = { schema: 1, nome: 'Terrorscape', altriNomi: [], variante: '', obbligatorie: [], escluse: ['espansione'], prezzoDa: null, prezzoA: 6000,
    condizioni: [6, 1], categoria: null, senzaAccessori: true, senzaEspansioni: false, modo: 'equilibrato', fonti: ['vinted', 'subito'], link: null };
  it('una ricerca della 0.2.0 si legge uguale, con i valori nuovi di serie', () => {
    const s = aggiornaSpec(vecchia);
    assert.equal(s.schema, 2);
    // I campi della 0.7.0: vuoti o spenti, così una ricerca di prima non cambia da sola.
    const { clausole, marcheEscluse, tipiEsclusi, sinonimi, prezzoFlessibile, distanza, ...resto } = s;
    assert.deepEqual([clausole, marcheEscluse, tipiEsclusi, sinonimi, prezzoFlessibile, distanza], [[], [], [], false, 0, null]);
    assert.deepEqual({ ...resto, schema: 1, alternative: undefined, esatta: undefined, tolleranza: undefined, varianti: undefined, ambito: undefined, mercati: undefined, urgenza: undefined },
      { ...vecchia, alternative: undefined, esatta: undefined, tolleranza: undefined, varianti: undefined, ambito: undefined, mercati: undefined, urgenza: undefined });
    assert.deepEqual([s.alternative, s.esatta, s.tolleranza, s.varianti, s.ambito, s.mercati], [[], false, true, true, 'titolo', {}]);
    assert.deepEqual(s.urgenza, URGENZA_DI_SERIE, 'le ricerche di prima della 0.6.0 hanno l\'urgenza spenta');
    assert.equal(s.urgenza.attiva, false);
    // E dà gli stessi giudizi.
    const a = { titolo: 'Terrorscape espansioni', prezzo: 3000, prezzoTotale: null, condizione: 'Nuovo con cartellino', valuta: 'EUR' };
    assert.equal(giudica(s, a).esito, 'scartato');
  });
  it('quello che arriva dalle persone si controlla: prezzi e intervalli sbagliati non passano', () => {
    assert.throws(() => controllaSpec({ ...vecchia, mercati: { ebay: { prezzoA: 'tanto' } } }), /Il prezzo di eBay non è valido/);
    assert.throws(() => controllaSpec({ ...vecchia, mercati: { subito: { intervallo: 1 } } }), /L'intervallo di Subito/);
    assert.throws(() => controllaSpec({ ...vecchia, mercati: { subito: { prezzoDa: 9000 } } }), /Su Subito il prezzo minimo è più alto del massimo/);
    assert.throws(() => controllaSpec({ ...vecchia, nome: '', link: 'https://www.vinted.it/catalog?search_text=x', fonti: ['vinted', 'ebay'] }), /Per eBay serve il nome/);
    const ok = controllaSpec({ ...vecchia, fonti: ['vinted', 'ebay', 'wallapop'], ambito: 'entrambi', alternative: ['ita, eng'], mercati: { ebay: { prezzoA: 7000, vendita: 'asta' } } });
    assert.deepEqual(ok.fonti, ['vinted', 'ebay', 'wallapop']);
    assert.deepEqual(ok.mercati, { ebay: { prezzoA: 7000, vendita: 'asta' } });
    assert.equal(ok.ambito, 'entrambi');
  });
});

describe('ricerca dal link di un annuncio', () => {
  it('il nome dall\'indirizzo, senza aprire la pagina', () => {
    assert.deepEqual(nomeDaLink('https://www.vinted.it/items/7781234567-eldritch-horror-gioco-da-tavolo?referrer=catalog'), { fonte: 'vinted', nome: 'eldritch horror gioco da tavolo' });
    assert.deepEqual(nomeDaLink('www.subito.it/giochi-da-tavolo/eldritch-horror-ita-pescara-581234567.htm'), { fonte: 'subito', nome: 'eldritch horror ita pescara' });
    assert.deepEqual(nomeDaLink('https://it.wallapop.com/item/eldritch-horror-completo-1098765432'), { fonte: 'wallapop', nome: 'eldritch horror completo' });
    assert.deepEqual(nomeDaLink('https://www.ebay.it/itm/Eldritch-Horror-Fantasy-Flight/110551234567'), { fonte: 'ebay', nome: 'Eldritch Horror Fantasy Flight' });
  });

  it('eBay senza nome nell\'indirizzo: il nome lo scrive la persona', () => {
    assert.deepEqual(nomeDaLink('https://www.ebay.it/itm/110551234567'), { fonte: 'ebay', nome: null });
  });

  it('siti che imitano un marketplace o testo qualunque: niente', () => {
    for (const t of ['https://vinted.it.truffa.com/items/1-eldritch', 'https://ebay.it.altro.net/itm/x/1', 'https://wallapop.com.evil.io/item/x-1', 'eldritch horror', '']) {
      assert.equal(nomeDaLink(t), null, t);
    }
  });
});

describe('link pronti per chi apre la ricerca da sé', () => {
  it('Wallapop con nome, prezzo e più recenti prima; Subito con il nome', () => {
    const s = spec({ nome: 'Eldritch Horror', prezzoDa: 1000, prezzoA: 4000, fonti: ['vinted', 'subito', 'wallapop'] });
    assert.equal(linkMercato(s, 'wallapop'), 'https://it.wallapop.com/search?keywords=Eldritch+Horror&min_sale_price=10&max_sale_price=40&order_by=newest');
    assert.equal(linkMercato(s, 'subito'), 'https://www.subito.it/annunci-italia/vendita/usato/?q=Eldritch+Horror');
  });
});

describe('Subito: le richieste della pagina dei risultati', () => {
  it('una per nome, i più recenti prima; solo nel titolo aggiunge qso=true', () => {
    assert.deepEqual(richiesteSubito(spec({ nome: 'Eldritch Horror', altriNomi: ['Arkham Horror'], fonti: ['subito'] })).map((r) => r.indirizzo), [
      'https://www.subito.it/annunci-italia/vendita/usato/?q=eldritch+horror&qso=true&order=datedesc',
      'https://www.subito.it/annunci-italia/vendita/usato/?q=arkham+horror&qso=true&order=datedesc',
    ]);
    assert.deepEqual(richiesteSubito(spec({ nome: 'Root', fonti: ['subito'], ambito: 'entrambi' })).map((r) => r.indirizzo), ['https://www.subito.it/annunci-italia/vendita/usato/?q=root&order=datedesc']);
    assert.deepEqual(richiesteSubito(spec({ nome: 'Root', fonti: ['vinted'] })), []);
  });
});
