import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { conta, giudica, parolePerEscludere } from '../../src/condiviso/confronto.ts';
import { interpreta } from '../../src/condiviso/frase.ts';
import { famiglia } from '../../src/condiviso/lessico.ts';
import { centesimi, euro } from '../../src/condiviso/prezzi.ts';
import { contieneEspressione, elenco, parole, radice, trovaFrase } from '../../src/condiviso/testo.ts';
import { SPEC_VUOTA, type Giudizio, type Spec } from '../../src/condiviso/tipi.ts';

const spec = (c: Partial<Spec>): Spec => ({ ...SPEC_VUOTA, ...c });
const g = (s: Partial<Spec>, titolo: string, prezzo: number | null = 5000, condizione: string | null = 'Ottime'): Giudizio => giudica(spec(s), { titolo, prezzo, prezzoTotale: null, condizione, valuta: 'EUR' });

describe('testo', () => {
  it('riporta alla stessa forma accenti, punteggiatura, ordinali, edizioni e bandierine', () => {
    assert.deepEqual(parole('Jeu de SOCIÉTÉ, «Terrorscape»!'), ['jeu', 'de', 'societe', 'terrorscape']);
    for (const t of ['2ª edizione', '2° Edizione', 'seconda edizione', '2nd Edition', '2a ed.', 'Deuxième édition']) assert.equal(parole(t).join(' '), '2a edizione', t);
    assert.deepEqual(parole('Terrorscape 🇫🇷'), ['terrorscape', 'francese']);
    assert.deepEqual(parole('carta ed inchiostro'), ['carta', 'ed', 'inchiostro']);
    assert.deepEqual(parole('!!! 😀'), []);
  });
  it('singolare e plurale hanno la stessa radice', () => {
    for (const [a, b] of [['espansione', 'espansioni'], ['gioco', 'giochi'], ['expansion', 'expansions'], ['miniatura', 'miniature'], ['tasca', 'tasche']]) assert.equal(radice(a!), radice(b!), `${a}/${b}`);
    assert.notEqual(radice('gatto'), radice('gattaro'));
  });
  it('trova la frase anche attaccata o staccata, mai dentro un\'altra parola', () => {
    assert.ok(trovaFrase(parole('vendo Terror Scape nuovo'), parole('Terrorscape')));
    assert.ok(trovaFrase(parole('iPhone14 nero'), parole('iPhone 14')));
    assert.equal(trovaFrase(parole('quadro landscape'), parole('scape')), null);
    assert.equal(trovaFrase(parole('iPhone 140'), parole('iPhone 14')), null);
    assert.ok(contieneEspressione(parole('due espansioni'), 'espansione'));
  });
  it('un elenco toglie vuoti e doppioni', () => assert.deepEqual(elenco(' a, b ;A,, c\nB '), ['a', 'b', 'c']));
});

describe('prezzi', () => {
  it('legge le forme italiane e quelle dei dati', () => {
    for (const [t, c] of [['2.90', 290], ['2,90 €', 290], ['1.049,65 €', 104965], ['1049.65', 104965], ['1.049 €', 104900], ['€ 12,5', 1250], ['gratis', null], ['', null]] as const) assert.equal(centesimi(t), c, t);
    assert.equal(euro(4500).replace(/\s/g, ' '), '45 €');
    assert.equal(euro(null), 'prezzo non indicato');
  });
});

describe('confronto', () => {
  const t = { nome: 'Terrorscape' };
  it('nome nel titolo: corrispondenza precisa', () => {
    for (const x of ['Terrorscape gioco da tavolo (Nuovo - ITA)', 'Jeu de société terrorscape', 'TERROR SCAPE board game']) assert.deepEqual([g(t, x).corrispondenza, g(t, x).esito], ['precisa', 'avviso'], x);
  });
  it('annuncio che non nomina l\'oggetto: estraneo, non escluso', () => {
    const r = g(t, 'Miniatura zombie spettrale HeroQuest');
    assert.deepEqual([r.corrispondenza, r.punti], ['estranea', 0]);
  });
  it('gli esempi dell\'analisi danno i punteggi previsti', () => {
    const s = { nome: 'Mansions of Madness', altriNomi: ['Le Case della Follia'], variante: 'seconda edizione', prezzoA: 7000, senzaEspansioni: true };
    const attesi: [string, number, string][] = [
      ['Le Case della Follia seconda edizione ITA, completo', 100, 'avviso'], ['Mansions of Madness 2nd edition + 2 espansioni', 100, 'avviso'], ['Le Case della Follia, ottimo stato', 85, 'avviso'],
      ['Gioco case follia horror', 65, 'controllare'], ['Le Case della Follia prima edizione', 55, 'controllare'], ['Espansione per Le Case della Follia', 85, 'scartato'], ['Cerco Le Case della Follia', 85, 'scartato'],
    ];
    for (const [titolo, punti, esito] of attesi) { const r = g(s, titolo); assert.deepEqual([r.punti, r.esito], [punti, esito], titolo); }
    assert.ok(g(s, 'Mansions of Madness 2nd edition + 2 espansioni').etichette.includes('con espansioni'));
  });
  it('accessori: «per» è una certezza, «+» è un extra, da soli sono un dubbio', () => {
    assert.equal(g(t, 'Bustine per Terrorscape').esito, 'scartato');
    assert.equal(g(t, 'Terrorscape + bustine').esito, 'avviso');
    assert.equal(g(t, 'Terrorscape con custodia').esito, 'avviso');
    assert.equal(g(t, 'Kommand - terrorscape shirt death metal').esito, 'controllare');
    assert.equal(g(t, 'Terrorscape (Scatola vuota ITA)').esito, 'scartato');
    assert.equal(g({ ...t, senzaAccessori: false }, 'Terrorscape shirt').esito, 'avviso');
  });
  it('scatola e vuota anche lontane, e qualunque cosa «per» l\'oggetto', () => {
    const i = spec({ nome: 'iPhone 14' });
    assert.equal(g(i, 'Scatola iPhone 14 vuota').esito, 'scartato');
    assert.equal(g(i, 'iPhone 14 con scatola').corrispondenza, 'precisa');
    const a = spec({ nome: 'Air Force 1' });
    for (const t of ['Lacci per Air Force 1', 'Lacci per le Air Force 1', 'Suole for Air Force 1']) assert.deepEqual([g(a, t).corrispondenza, g(a, t).esito], ['parziale', 'controllare'], t);
    assert.equal(g(spec({ nome: 'Supreme' }), 'Nike x Supreme felpa').corrispondenza !== 'esclusa', true);
    assert.equal(g(spec({ nome: 'Nike Air Force 1' }), 'Scarpe Nike Air Force 1 per uomo').corrispondenza, 'precisa');
    assert.equal(g(spec({ nome: 'Air Force 1', senzaAccessori: false }), 'Lacci per Air Force 1').corrispondenza, 'precisa');
  });

  it('titoli veri per un telefono: accessori in ogni lingua, altri modelli, pezzi e rotti non fanno partire avvisi', () => {
    const i = spec({ nome: 'iPhone 14', prezzoA: 35000 });
    for (const t of ['iPhone 14 128 gb', 'iphone14 nero', 'Apple iPhone 14 (128 GB, Mitternachtsblau)', 'iPhone 14, cover e cavo', 'iPhone 14 + custodia']) assert.equal(g(i, t).esito, 'avviso', t);
    for (const t of ['Capa iPhone 14', 'Handyhülle iPhone 14', 'iPhone 14 hoesje', 'Película de vidro iPhone 14', 'Protector de pantalla iPhone 14', 'Cargador Apple iPhone 14', 'Protection téléphone iPhone 14', 'iPhone 14 Case', 'Displayschutz für iPhone 14',
      'iPhone 14 Pro 256 GB', 'iPhone 14 Plus', 'iPhone 14 Pro Max', 'iPhone 13/14', 'Coque iPhone 13-14-15', 'Pièce d’iPhone 14', 'Vetro posteriore iPhone 14', 'iPhone 14 cracked but working']) assert.notEqual(g(i, t).esito, 'avviso', t);
    assert.match(g(i, 'iPhone 14 Pro Max 256').motivi.find((m) => m.tipo === 'dubbio')!.testo, /altro modello: «iphone 14 pro max»/);
    assert.equal(g({ nome: 'iPhone 14 Pro' }, 'iPhone 14 Pro 256 GB').esito, 'avviso', 'se lo chiedo non è un altro modello');
    assert.equal(g({ nome: 'iPhone 14', variante: 'Pro' }, 'iPhone 14 Pro').esito, 'avviso');
    assert.equal(g({ nome: 'iPad' }, 'iPad Pro 2021').esito, 'avviso', 'senza numero il nome vale per tutta la famiglia');
    assert.equal(g({ nome: 'Air Force 1' }, 'Nike Air Force 1 taglia 41-42').esito, 'avviso', 'le taglie non sono modelli');
  });

  it('se cerco proprio un accessorio, la sua parola non è un indizio', () => {
    assert.equal(g({ nome: 'Custodia iPhone 14' }, 'Custodia iPhone 14 trasparente').esito, 'avviso');
    assert.equal(g({ nome: 'Espansione Terrorscape', senzaEspansioni: true }, 'Espansione Terrorscape nuova').esito, 'avviso');
  });
  it('prezzo, parole escluse in altre lingue, parole obbligatorie, condizione', () => {
    assert.match(g({ ...t, prezzoA: 4000 }, 'Terrorscape', 4500).motivi[0]!.testo, /oltre il tuo massimo/);
    assert.equal(g({ ...t, prezzoA: 4500 }, 'Terrorscape', 4500).esito, 'avviso');
    assert.equal(g({ ...t, prezzoDa: 1000 }, 'Terrorscape', 190).esito, 'scartato');
    assert.equal(g({ ...t, prezzoA: 4000 }, 'Terrorscape', null).esito, 'avviso', 'senza prezzo passa, con un\'etichetta');
    assert.match(g({ ...t, escluse: ['espansione'] }, 'Terrorscape extension française').motivi[0]!.testo, /«extension», come «espansione»/);
    assert.equal(g({ ...t, escluse: ['francese'] }, 'Terrorscape 🇫🇷').esito, 'scartato');
    assert.equal(g({ ...t, obbligatorie: ['ita'] }, 'Terrorscape').esito, 'scartato');
    assert.equal(g({ ...t, condizioni: [6, 1] }, 'Terrorscape', 5000, 'Ottime').esito, 'scartato');
    assert.equal(g({ ...t, condizioni: [6, 1] }, 'Terrorscape', 5000, 'Nuovo con cartellino').esito, 'avviso');
    assert.ok(g({ ...t, condizioni: [6] }, 'Terrorscape', 5000, null).etichette.includes('condizione non indicata'));
  });
  it('errori di battitura e modi', () => {
    assert.deepEqual([g(t, 'Terorscape gioco').punti, g(t, 'Terorscape gioco').esito], [80, 'avviso']);
    assert.equal(g({ ...t, modo: 'stretto' }, 'Terorscape gioco').esito, 'controllare');
    assert.equal(g({ nome: 'iPhone 14' }, 'iPhone 13').corrispondenza, 'estranea', 'un numero diverso non è un errore di battitura');
    assert.equal(g({ nome: 'iPhone 14', variante: '128 GB' }, 'iPhone 14 256GB').esito, 'controllare');
  });
  it('senza nome contano i filtri del link', () => {
    const r = g({ link: 'https://www.vinted.it/catalog?brand_ids[]=53', prezzoA: 2000 }, 'Felpa qualsiasi', 1500);
    assert.deepEqual([r.corrispondenza, r.esito], ['precisa', 'avviso']);
    assert.equal(g({ link: 'x', escluse: ['bambino'] }, 'Felpa bambina').esito, 'scartato');
  });
  it('i conteggi dell\'anteprima separano gli esclusi dagli estranei', () => {
    const n = conta(['Terrorscape', 'Terrorscape gioco', 'Terorscape', 'Terrorscape scatola vuota', 'HeroQuest', 'Puzzle'].map((x) => g(t, x)));
    assert.deepEqual(n, { letti: 6, individuati: 4, precise: 2, parziali: 1, escluse: 1, estranee: 2, avviserebbe: 3 });
  });
});

describe('parole da escludere', () => {
  it('mette prima gli accessori noti e mai una parola che toglierebbe gli annunci buoni', () => {
    const p = parolePerEscludere(spec({ nome: 'Terrorscape' }), 'Terrorscape gioco spilla smaltata', ['Terrorscape gioco', 'Terrorscape gioco ITA'], ['Terrorscape gioco spilla smaltata', 'Spilla Terrorscape']);
    assert.equal(p[0]!.parola, 'spilla');
    assert.equal(p[0]!.evita, 2);
    assert.ok(!p.some((x) => ['gioco', 'terrorscape'].includes(x.parola)));
  });
  it('conosce le altre lingue', () => { assert.ok(famiglia('Espansioni').includes('extension')); assert.deepEqual(famiglia('parola qualunque'), []); });
});

describe('ricerca scritta come messaggio', () => {
  it('riconosce prezzo, altri nomi, esclusioni e link', () => {
    const r = interpreta('Le Case della Follia / Mansions of Madness max 70€ -espansione -"scatola vuota"');
    assert.ok(r.ok);
    assert.deepEqual([r.spec.nome, r.spec.altriNomi, r.spec.prezzoA, r.spec.escluse], ['Le Case della Follia', ['Mansions of Madness'], 7000, ['scatola vuota', 'espansione']]);
    const l = interpreta('guarda https://www.vinted.it/catalog?search_text=felpa&price_to=20');
    assert.ok(l.ok && l.spec.link && l.spec.prezzoA === 2000);
    assert.equal(interpreta('https://www.vinted.it/items/12-x').ok, false);
    assert.equal(interpreta('  ').ok, false);
    const n = interpreta('lego 10294');
    assert.ok(n.ok && n.spec.nome === 'lego 10294' && n.spec.prezzoA === null, 'un numero di modello non è un prezzo');
  });
});
