// La ricerca della 0.7.0: condizioni AND/OR, nomi equivalenti, marche e tipi esclusi, prezzo flessibile, distanza, frasi in quattro lingue, qualità.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { affare, nomeAffare } from '../../src/condiviso/affare.ts';
import { conta, giudica, giudicaPer } from '../../src/condiviso/confronto.ts';
import { chilometri } from '../../src/condiviso/distanza.ts';
import { interpreta, interpretaLista } from '../../src/condiviso/frase.ts';
import { formulaDi, leggiFormula } from '../../src/condiviso/formula.ts';
import { daModello, MODELLI_RICERCA } from '../../src/condiviso/modelli-ricerca.ts';
import { nomeDaTitoli } from '../../src/condiviso/nome-da-titoli.ts';
import { qualita } from '../../src/condiviso/qualita.ts';
import { filtriEbay, nomiDaCercare, richiesteDi } from '../../src/condiviso/richieste.ts';
import { daCercareAnche, equivalenti } from '../../src/condiviso/sinonimi.ts';
import { aggiornaSpec } from '../../src/condiviso/spec.ts';
import { SPEC_VUOTA, type Spec } from '../../src/condiviso/tipi.ts';
import { cercaLuoghi, coordinate } from '../../src/server/luoghi.ts';

const s = (x: Partial<Spec>): Spec => ({ ...SPEC_VUOTA, ...x });
const a = (titolo: string, prezzo: number | null = 3000, altro: object = {}): Parameters<typeof giudica>[1] => ({ titolo, prezzo, prezzoTotale: null, condizione: null, valuta: 'EUR', ...altro });
const esito = (spec: Spec, titolo: string, prezzo = 3000, altro: object = {}): string => giudica(spec, a(titolo, prezzo, altro)).esito;

describe('condizioni AND/OR', () => {
  it('«Nintendo Switch AND (OLED OR versione bianca)»', () => {
    const f = leggiFormula('Nintendo Switch AND (OLED OR versione bianca)');
    assert.ok(f.ok);
    const spec = s(f.parti);
    assert.deepEqual([spec.nome, spec.clausole], ['Nintendo Switch', [['OLED', 'versione bianca']]]);
    assert.equal(esito(spec, 'Nintendo Switch OLED come nuova'), 'avviso');
    assert.equal(esito(spec, 'Nintendo Switch versione bianca'), 'avviso');
    assert.equal(esito(spec, 'Nintendo Switch grigia'), 'scartato');
    assert.match(giudica(spec, a('Nintendo Switch grigia')).motivi[0]!.testo, /Non c'è nessuna tra «OLED», «versione bianca»/);
  });
  it('più gruppi, parole obbligatorie, esclusioni; si riscrive uguale', () => {
    const f = leggiFormula('(PS5 OR "Xbox Series X") AND disco NOT rotto');
    assert.ok(f.ok);
    assert.deepEqual(f.parti, { nome: 'PS5', altriNomi: ['Xbox Series X'], obbligatorie: ['disco'], clausole: [], escluse: ['rotto'] });
    assert.equal(formulaDi(f.parti), '(PS5 OR Xbox Series X) AND disco NOT rotto');
    const g = leggiFormula('A AND (B OR (C AND D))');
    assert.ok(g.ok && g.parti.clausole.length === 2, 'si trasforma in gruppi equivalenti');
  });
  it('gli errori dicono cosa non va', () => {
    for (const [t, r] of [['a AND', /manca qualcosa/], ['(a', /parentesi chiusa/], ['a)', /di troppo/], ['a OR NOT b', /non può stare dentro un «oppure»/], ['NOT x', /almeno una cosa/], ['()', /di troppo/]] as const) { const f = leggiFormula(t); assert.ok(!f.ok); assert.match(f.motivo, r, t); }
    const f = leggiFormula('a AND (b OR c) AND (d OR e) AND (f OR g) AND (h OR i) AND (l OR m) AND (n OR o)');
    assert.ok(!f.ok && /Al massimo 5 gruppi/.test(f.motivo));
    // Un testo cattivo non blocca il programma.
    const t0 = performance.now(); leggiFormula(`${'(a OR b) AND '.repeat(80)}c`); leggiFormula('('.repeat(900)); assert.ok(performance.now() - t0 < 500);
  });
  it('gli operatori valgono solo in maiuscolo: i nomi restano nomi', () => {
    const f = interpreta('Dungeons and Dragons manuale');
    assert.ok(f.ok); assert.equal(f.spec.nome, 'Dungeons and Dragons manuale');
    const g = interpreta('Catan (edizione 2015) max 20');
    assert.ok(g.ok); assert.deepEqual([g.spec.nome, g.spec.prezzoA], ['Catan (edizione 2015)', 2000]);
  });
});

describe('nomi equivalenti', () => {
  it('PlayStation 5 = PS5 = Playstation cinque = Sony PS5', () => {
    const forme = ['PlayStation 5', 'PS5', 'Playstation cinque', 'Sony PS5'];
    for (const cercata of forme) for (const scritta of forme) assert.equal(esito(s({ nome: cercata }), `${scritta} con due controller`), 'avviso', `${cercata} → ${scritta}`);
    assert.equal(esito(s({ nome: 'PS5' }), 'PS4 con due controller'), 'scartato');
    assert.equal(esito(s({ nome: 'PS5 Slim' }), 'PlayStation 5 Slim 1TB'), 'avviso');
  });
  it('sul marketplace si cerca un nome in più, non dieci; spenti o con la frase esatta nessuno', () => {
    assert.deepEqual(nomiDaCercare(s({ nome: 'PlayStation 5' })), ['PlayStation 5', 'ps5']);
    assert.deepEqual(nomiDaCercare(s({ nome: 'PlayStation 5', sinonimi: false })), ['PlayStation 5']);
    assert.deepEqual(nomiDaCercare(s({ nome: 'PlayStation 5', esatta: true })), ['PlayStation 5']);
    assert.deepEqual(nomiDaCercare(s({ nome: 'PlayStation 5', altriNomi: ['PS5'] })), ['PlayStation 5', 'PS5'], 'già scritto: niente doppione');
    assert.deepEqual(nomiDaCercare(s({ nome: 'Terrorscape' })), ['Terrorscape']);
    assert.equal(daCercareAnche('RTX 3080 Ti'), null, '«geforce rtx 3080 ti» troverebbe di meno');
    assert.ok(equivalenti('RTX 3080 Ti').includes('geforce rtx 3080 ti'));
  });
  it('una ricerca di prima della 0.7.0 non cambia le sue letture', () => {
    const vecchia = aggiornaSpec({ schema: 2, nome: 'PlayStation 5', fonti: ['vinted', 'ebay'] });
    assert.equal(richiesteDi(vecchia).length, 2);
    assert.equal(richiesteDi(s({ nome: 'PlayStation 5', fonti: ['vinted', 'ebay'] })).length, 4);
  });
});

describe('esclusioni', () => {
  it('una marca si esclude dal campo marca, o dal titolo se il campo non c\'è', () => {
    const spec = s({ nome: 'giacca', marcheEscluse: ['Shein'] });
    assert.equal(esito(spec, 'Giacca nera', 3000, { marca: 'SHEIN' }), 'scartato');
    assert.equal(esito(spec, 'Giacca nera', 3000, { marca: 'Zara' }), 'avviso');
    assert.equal(esito(spec, 'Giacca Shein nera'), 'scartato');
  });
  it('tipi di annuncio: lotti, copie, rotti, altri modelli', () => {
    const t = (tipiEsclusi: Spec['tipiEsclusi'], nome: string, titolo: string): string => esito(s({ nome, tipiEsclusi }), titolo);
    assert.deepEqual([t([], 'Azul', 'Lotto Azul e altri giochi'), t(['lotti'], 'Azul', 'Lotto Azul e altri giochi')], ['avviso', 'scartato']);
    assert.equal(t(['copie'], 'Azul', 'Azul stampa 3D'), 'scartato');
    assert.equal(t(['rotti'], 'iPhone 14', 'iPhone 14 schermo rotto'), 'scartato');
    assert.equal(t(['modelli'], 'iPhone 14', 'iPhone 14 Pro 128GB'), 'scartato');
    assert.equal(t(['modelli'], 'iPhone 14', 'iPhone 14 128GB'), 'avviso');
  });
  it('i modelli di partenza non tolgono annunci buoni', () => {
    const buoni: Record<string, [string, string][]> = {
      console: [['Nintendo Switch OLED', 'Nintendo Switch OLED bianca completa di scatola'], ['PlayStation 5', 'PS5 con scatola originale e due giochi']], telefoni: [['iPhone 14', 'iPhone 14 128GB nero con scatola e cavo']],
      sneakers: [['Nike Dunk Low', 'Nike Dunk Low Panda 42 con scatola']], carte: [['Charizard 151', 'Charizard ex 151 mint in bustina']], giochi: [['Wingspan', 'Wingspan gioco da tavolo con scatola, completo']],
      informatica: [['RTX 4070', 'Scheda video RTX 4070 con scatola']], foto: [['Sony A7 III', 'Sony A7 III con scatola e batteria']], elettronica: [['Dyson V11', 'Dyson V11 completo di accessori']],
    };
    for (const m of MODELLI_RICERCA) for (const [nome, titolo] of buoni[m.id]!) assert.notEqual(giudica({ ...daModello(m), nome }, a(titolo)).esito, 'scartato', `${m.id}: ${titolo} → ${giudica({ ...daModello(m), nome }, a(titolo)).motivi[0]?.testo}`);
    assert.equal(giudica({ ...daModello(MODELLI_RICERCA[0]!), nome: 'Nintendo Switch OLED' }, a('Cerco Nintendo Switch OLED')).esito, 'scartato');
  });
});

describe('parole che si somigliano tra le lingue', () => {
  it('«scheda video con scatola» non è una scatola vuota; «casse» sono altoparlanti; quelle vuote davvero restano fuori', () => {
    // Nella 0.6.0 la prima veniva scartata: la radice di «video» è «vide», «vuoto» in francese.
    assert.equal(esito(s({ nome: 'RTX 4070' }), 'Scheda video RTX 4070 con scatola'), 'avviso');
    assert.equal(esito(s({ nome: 'JBL' }), 'Casse JBL bluetooth'), 'avviso');
    for (const t of ['Scatola iPhone 14 vuota', 'iPhone 14 boîte vide', 'Box iPhone 14 empty']) assert.equal(esito(s({ nome: 'iPhone 14' }), t), 'scartato', t);
  });
});

describe('prezzo flessibile', () => {
  it('poco sopra il massimo arriva e lo dice; oltre la tolleranza no; i marketplace si chiedono con il massimo largo', () => {
    const spec = s({ nome: 'Azul', prezzoA: 2000, prezzoFlessibile: 10, fonti: ['vinted', 'ebay'] });
    const g = giudica(spec, a('Azul', 2150));
    assert.deepEqual([g.esito, g.corrispondenza, g.etichette.includes('poco sopra il massimo')], ['avviso', 'parziale', true]);
    assert.match(g.motivi.find((m) => m.tipo === 'dubbio')!.testo, /poco sopra il tuo massimo di 20\s€/);
    assert.equal(esito(spec, 'Azul', 2201), 'scartato');
    assert.equal(giudica({ ...spec, modo: 'stretto' }, a('Azul', 2150)).esito, 'controllare');
    assert.match(richiesteDi(spec)[0]!.indirizzo, /price_to=22(?:\.00)?(?:&|$)/);
    assert.match(filtriEbay(spec)[0]!, /\.\.22\.00\]/);
  });
});

describe('distanza', () => {
  const roma = { luogo: 'Roma', lat: 41.89, lon: 12.51, km: 50, senza: true };
  it('le coordinate vengono dal nome del comune, con la provincia per non sbagliare', () => {
    assert.deepEqual(coordinate('Roma (RM)'), [41.89, 12.51]);
    assert.deepEqual(coordinate('Milano, IT'), coordinate('Milano (MI)'));
    assert.equal(coordinate('Paterno'), null, 'due comuni con lo stesso nome: non si tira a indovinare');
    assert.ok(coordinate('Una Frazione Qualsiasi (AQ)'), 'con la provincia si resta vicini');
    assert.equal(coordinate('Tokyo, JP'), null);
    assert.deepEqual(cercaLuoghi('avez').map((l) => l.nome), ['Avezzano']);
    assert.equal(cercaLuoghi('rom')[0]!.nome, 'Roma');
    assert.ok(Math.abs(chilometri([41.89, 12.51], [45.46, 9.19]) - 477) < 8, 'Roma-Milano in linea d\'aria');
  });
  it('dentro il raggio sì, fuori no; chi non dice dove si trova resta, se lo vuoi', () => {
    const spec = s({ nome: 'bici', distanza: roma });
    const da = (l: string | null, x: Partial<Spec> = {}): ReturnType<typeof giudica> => giudica({ ...spec, ...x }, a('Bici da corsa', 3000, { coord: coordinate(l) }));
    assert.equal(da('Tivoli (RM)').esito, 'avviso');
    assert.match(da('Tivoli (RM)').motivi.map((m) => m.testo).join(' '), /circa \d+ km da Roma/);
    assert.equal(da('Milano (MI)').esito, 'scartato');
    assert.equal(da(null).esito, 'avviso');
    assert.equal(da(null, { distanza: { ...roma, senza: false } }).esito, 'scartato');
  });
});

describe('frasi come si parlano', () => {
  const capito = (t: string): Partial<Spec> & { dove: string | null } => { const f = interpreta(t); assert.ok(f.ok, t); return { ...f.spec, dove: f.luogo ? `${f.luogo.nome} ${f.luogo.km}` : null }; };
  it('l\'esempio della richiesta', () => {
    const f = capito('Cerca una Nintendo Switch OLED sotto i 150 euro, in buone condizioni e preferibilmente vicino a Roma.');
    assert.deepEqual([f.nome, f.prezzoA, f.condizioni, f.dove], ['Nintendo Switch OLED', 15000, [6, 1, 2, 3], 'Roma 50']);
  });
  it('inglese, francese, tedesco', () => {
    assert.deepEqual([capito('Find me a PlayStation 5 for under €350 in very good condition near Milano')].map((f) => [f.nome, f.prezzoA, f.condizioni, f.dove]), [['PlayStation 5', 35000, [6, 1, 2], 'Milano 50']]);
    assert.deepEqual([capito('Je cherche une Nintendo Switch à moins de 150 €, en bon état')].map((f) => [f.nome, f.prezzoA, f.condizioni]), [['Nintendo Switch', 15000, [6, 1, 2, 3]]]);
    assert.deepEqual([capito('Ich suche eine PS5 zwischen 200 und 300 Euro auf eBay')].map((f) => [f.nome, f.prezzoDa, f.prezzoA, f.fonti]), [['PS5', 20000, 30000, ['ebay']]]);
  });
  it('intervalli, distanza, marketplace, esclusioni, migliaia', () => {
    const f = capito('Vorrei un iPhone 14 tra 300 e 450 euro, solo su Subito, entro 30 km da Avezzano');
    assert.deepEqual([f.nome, f.prezzoDa, f.prezzoA, f.fonti, f.dove], ['iPhone 14', 30000, 45000, ['subito'], 'Avezzano 30']);
    const g = capito('Avvisami quando esce un Bimby TM6 a meno di 1.200 euro, come nuovo, esclusi noleggio e ricambi');
    assert.deepEqual([g.nome, g.prezzoA, g.condizioni, g.escluse], ['Bimby TM6', 120000, [6, 1], ['noleggio', 'ricambi']]);
    assert.equal(capito('vicino a casa mia').dove, null);
  });
  it('«no …» e «niente …» escludono, ma non dentro un nome che comincia così', () => {
    const f = capito('Terrorscape sotto i 60 euro, vicino a Roma, no espansione, niente francese o ristampa');
    assert.deepEqual([f.nome, f.prezzoA, f.senzaEspansioni, f.escluse, f.dove], ['Terrorscape', 6000, true, ['francese', 'ristampa'], 'Roma 50']);
    assert.deepEqual([capito('Nintendo Switch no OLED max 150')].map((x) => [x.nome, x.escluse, x.prezzoA]), [['Nintendo Switch', ['OLED'], 15000]]);
    assert.deepEqual([capito('Sony WH-1000XM5, keine Kopie'), capito('Catan, pas d\'extension, pas de copie'), capito('Lego 10294, not broken')].map((x) => [x.nome, x.senzaEspansioni, x.escluse]), [['Sony WH-1000XM5', false, ['Kopie']], ['Catan', true, ['copie']], ['Lego 10294', false, ['broken']]]);
    assert.deepEqual([capito('No Man\'s Sky PS4 max 20'), capito('Cuffie senza fili'), capito('Cerco No Time To Die steelbook')].map((x) => [x.nome, x.escluse]), [['No Man\'s Sky PS4', []], ['Cuffie senza fili', []], ['No Time To Die steelbook', []]]);
  });
  it('una lista dei desideri: una riga, una ricerca', () => {
    const l = interpretaLista('- Wingspan max 30\n* Azul 20€\n\n1. Terraforming Mars\n[ ] Root sotto 50 euro\nmax 10');
    assert.deepEqual(l.map((x) => (x.frase.ok ? [x.frase.spec.nome, x.frase.spec.prezzoA] : 'no')), [['Wingspan', 3000], ['Azul', 2000], ['Terraforming Mars', null], ['Root', 5000], 'no']);
  });
});

describe('indicatore di qualità', () => {
  const m = (x: object): Parameters<typeof qualita>[1] => ({ letti: 96, totale: 400, individuati: 40, giusti: 20, motivi: [], prezzoTipico: null, ...x });
  it('usa solo quello che c\'è scritto e quello che l\'anteprima ha visto', () => {
    assert.deepEqual([qualita(s({ nome: 'ps5' }), null).livello, qualita(s({ nome: 'ps5' }), null).misurata], ['generica', false]);
    assert.equal(qualita(s({ nome: 'Terrorscape', prezzoA: 6000 }), null).livello, 'buona');
    assert.equal(qualita(s({ nome: 'Azul' }), m({ totale: 12_000 })).livello, 'generica');
    assert.equal(qualita(s({ nome: 'una cosa lunga davvero tanto strana', esatta: true }), m({ individuati: 0, giusti: 0 })).livello, 'specifica');
    assert.equal(qualita(s({ nome: 'Azul', prezzoA: 2000 }), m({})).livello, 'buona');
  });
  it('troppo restrittiva: dice quale regola e propone il cambio', () => {
    const q = qualita(s({ nome: 'Azul', prezzoA: 1000, obbligatorie: ['sigillato'] }), m({ giusti: 0, motivi: [{ testo: 'Costa 25 €, oltre il tuo massimo di 10 €', n: 30 }, { testo: 'Manca «sigillato»', n: 38 }], prezzoTipico: 2500 }));
    assert.equal(q.livello, 'restrittiva');
    assert.deepEqual(q.consigli.map((c) => c.cambia), [{ obbligatorie: [] }, { prezzoA: 2500 }, { prezzoFlessibile: 10 }]);
  });
  it('suggerisce i nomi equivalenti a chi non li ha', () => {
    const q = qualita(s({ nome: 'PlayStation 5', sinonimi: false, prezzoA: 40000 }), null);
    assert.deepEqual(q.consigli.map((c) => [c.valori, c.cambia]), [[['ps5'], { sinonimi: true }]]);
  });
});

describe('convenienza', () => {
  it('confronta con la mediana, mai per eBay, mai con pochi annunci', () => {
    const r = { mediana: 10_000, n: 20 };
    const v = (prezzo: number, x: object = {}): number | null => affare({ fonte: 'vinted', prezzo, punti: 100, riferimento: r, ...x })?.voto ?? null;
    assert.deepEqual([v(10_000), v(5_000), v(20_000), v(7_500)], [50, 100, 0, 75]);
    assert.deepEqual([v(5_000, { fonte: 'ebay' }), v(5_000, { riferimento: { mediana: 10_000, n: 7 } }), v(5_000, { riferimento: null })], [null, null, null]);
    assert.ok(v(5_000, { punti: 60 })! < 100, 'una corrispondenza incerta pesa meno');
    assert.equal(affare({ fonte: 'vinted', prezzo: 3_000, punti: 100, riferimento: r })!.sospetto, true);
    assert.deepEqual([90, 70, 50, 10].map(nomeAffare), ['Ottimo prezzo', 'Buon prezzo', 'Prezzo nella media', 'Sopra la media']);
  });
});

describe('nome da una foto', () => {
  it('le parole che tornano nei titoli, senza quelle di contorno', () => {
    assert.equal(nomeDaTitoli(['Nintendo Switch OLED weiß neu OVP', 'Nintendo Switch OLED Konsole', 'Nintendo Switch OLED Modell gebraucht', 'Hülle für Switch']), 'nintendo switch oled');
    assert.equal(nomeDaTitoli(['uno', 'due tre']), null);
    assert.equal(nomeDaTitoli([]), null);
  });
});

it('i conteggi dell\'anteprima restano coerenti con le regole nuove', () => {
  const spec = s({ nome: 'PS5', clausole: [['disco', 'digital']], tipiEsclusi: ['rotti'] });
  const n = conta(['PS5 disco', 'PlayStation 5 digital', 'PS5 slim', 'PS5 disco rotta', 'Xbox'].map((t) => giudicaPer(spec, 'vinted', a(t))));
  assert.deepEqual([n.letti, n.individuati, n.precise, n.escluse, n.estranee], [5, 4, 2, 2, 1]);
});
