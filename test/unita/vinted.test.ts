import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chiaveVinted, indirizzoVinted, leggiLinkVinted, riassumiLink, trovaLinkVinted } from '../../src/condiviso/vinted-url.ts';
import { ErroreFonte } from '../../src/server/fonti/errori.ts';
import { robotsPermette } from '../../src/server/fonti/robots.ts';
import { leggiEmailSubito } from '../../src/server/fonti/subito.ts';
import { categorieDellaPagina, datiDellaPagina, dividiSeconda, leggiPagina, valoreJson } from '../../src/server/fonti/vinted.ts';
import { CATEGORIE_FINTE, paginaFinta, ROBOTS_VERO, type AnnuncioFinto } from '../finti/vinted.ts';

const leggi = (l: string) => { const r = leggiLinkVinted(l); assert.ok(r.ok, r.ok ? '' : r.motivo); return r; };

describe('link di Vinted', () => {
  it('tiene i filtri, butta il resto, rimette l\'ordine dal più recente', () => {
    const r = leggi('https://www.vinted.it/catalog?search_text=felpa&brand_ids[]=53&size_ids[]=208&status_ids[]=6&status_ids[]=1&price_to=40&currency=EUR&search_id=1&time=9&order=relevance&page=3&new_since=5&search_type=saved&boh=1');
    assert.equal(indirizzoVinted(r.richiesta), 'https://www.vinted.it/catalog?search_text=felpa&brand_ids[]=53&size_ids[]=208&status_ids[]=1&status_ids[]=6&price_to=40&currency=EUR&order=newest_first');
    assert.deepEqual(r.ignorati, ['boh']);
    assert.equal(riassumiLink(r.richiesta).replace(/\s/g, ' '), '«felpa», marca, taglia, condizione, fino a 40 €');
  });
  it('la categoria nel percorso passa in catalog[]: nel percorso Vinted ignorerebbe gli altri filtri', () => {
    assert.match(indirizzoVinted(leggi('https://www.vinted.it/catalog/5-uomo?brand_ids[]=53').richiesta), /\/catalog\?catalog\[\]=5&brand_ids\[\]=53&/);
  });
  it('due scritture della stessa ricerca hanno la stessa chiave', () => {
    const [a, b] = ['https://vinted.it/catalog?search_text=Lego%20Star&status_ids[]=6&status_ids[]=1', 'https://www.vinted.it/catalog?status_ids[]=1&status_ids[]=6&search_text=lego+star&order=price_low_to_high'].map((l) => chiaveVinted(leggi(l).richiesta));
    assert.equal(a, b);
  });
  it('rifiuta con un motivo chiaro quello che non è una ricerca di Vinted', () => {
    const no = (l: string, re: RegExp): void => { const r = leggiLinkVinted(l); assert.ok(!r.ok && re.test(r.motivo), `${l} → ${r.ok ? 'accettato' : r.motivo}`); };
    no('https://www.vinted.it/items/123-x', /annuncio/);
    no('https://www.vinted.it/member/1-x', /profilo/);
    no('https://www.vinted.it/', /pagina di risultati/);
    no('https://www.vinted.it/catalog', /né parole né filtri/);
    for (const l of ['https://vinted.it.truffa.com/catalog?search_text=a', 'https://truffa.com/www.vinted.it/catalog?search_text=a', 'https://utente:pass@www.vinted.it/catalog?search_text=a', 'https://www.vinted.it:8443/catalog?search_text=a', 'http://169.254.169.254/catalog?search_text=a', 'ftp://www.vinted.it/catalog?search_text=a', 'ciao']) no(l, /Non è/);
  });
  it('trova il link dentro un messaggio', () => {
    assert.equal(trovaLinkVinted('ecco: https://www.vinted.it/catalog?search_text=a, ok'), 'https://www.vinted.it/catalog?search_text=a');
    assert.equal(trovaLinkVinted('niente link'), null);
  });
});

describe('pagina dei risultati', () => {
  const richiesta = leggi('https://www.vinted.it/catalog?search_text=terrorscape&status_ids[]=2&price_to=2000').richiesta;
  const p = new URLSearchParams('search_text=terrorscape&status_ids[]=2&price_to=2000');
  const annunci: AnnuncioFinto[] = [
    { id: 11213559947, titolo: 'Terrorscape "ITA" & co, gioco, 2 parti', prezzo: 45, marca: 'Hasbro' }, { id: 2, titolo: 'Felpa <b>terrorscape</b>', prezzo: 12.5, marca: 'Nike', taglia: 'M', condizione: 'Buone' }, { id: 3, titolo: 'Senza marca, brand: x', prezzo: 1049.65, promosso: true },
  ];
  it('legge i dati e dalle carte ricava gli stessi annunci', () => {
    const a = leggiPagina(paginaFinta(annunci, p), richiesta);
    const b = leggiPagina(paginaFinta(annunci, p, { senzaDati: true }), richiesta);
    assert.deepEqual([a.modo, b.modo, a.annunci.length], ['dati', 'carte', 3]);
    const senza = (x: typeof a): object[] => x.annunci.map(({ promosso: _, ...r }) => r);
    assert.deepEqual(senza(a), senza(b));
    assert.deepEqual(a.annunci[0], { id: '11213559947', titolo: 'Terrorscape "ITA" & co, gioco, 2 parti', url: 'https://www.vinted.it/items/11213559947-terrorscape-ita-co-gioco-2-parti', marca: 'Hasbro', taglia: null, condizione: 'Ottime', prezzo: 4500, prezzoTotale: 4795, valuta: 'EUR', foto: 'https://images1.vinted.net/t/05_014de_finta/310x430/abc.webp?s=0000', promosso: false });
    assert.equal(a.annunci[2]!.marca, null, 'senza marca Vinted ripete il titolo');
    assert.deepEqual(a.filtri.map((f) => f.nome), ['terrorscape', 'Massimo 2000,00 €', 'Ottime']);
  });
  it('non conserva niente di chi vende', () => assert.ok(!/999|user|owner/i.test(JSON.stringify(leggiPagina(paginaFinta(annunci, p), richiesta).annunci))));
  it('zero risultati è una risposta valida, una pagina sconosciuta no', () => {
    assert.deepEqual(leggiPagina(paginaFinta([], p), richiesta).annunci, []);
    assert.throws(() => leggiPagina('<html><title>Altro</title><main>nuova</main></html>', richiesta), (e: ErroreFonte) => e.classe === 'contratto' && e.diagnosi.titolo === 'Altro');
  });
  it('si accorge dei filtri che Vinted non applica', () => {
    assert.deepEqual(leggiPagina(paginaFinta(annunci, p), richiesta).note, []);
    assert.deepEqual(leggiPagina(paginaFinta(annunci, p, { senzaEco: true }), richiesta).note, ['Vinted non ha applicato il filtro «condizione»']);
  });
  it('foto da altri siti non passano', () => assert.equal(leggiPagina(paginaFinta([{ id: 1, titolo: 'x', prezzo: 1, foto: 'https://altro.com/vinted.net.jpg' }], p), richiesta).annunci[0]!.foto, null));
  it('taglia e condizione, anche da sole', () => {
    assert.deepEqual(dividiSeconda('M · Ottime'), { taglia: 'M', condizione: 'Ottime' });
    assert.deepEqual(dividiSeconda('Ottime'), { taglia: null, condizione: 'Ottime' });
    assert.deepEqual(dividiSeconda('XL'), { taglia: 'XL', condizione: null });
    assert.deepEqual(dividiSeconda(null), { taglia: null, condizione: null });
  });
  it('le categorie si leggono dalla stessa pagina', () => {
    const c = categorieDellaPagina(datiDellaPagina(paginaFinta([], p)))!;
    assert.equal(c.length, CATEGORIE_FINTE.length);
    assert.deepEqual(c.find((x) => x.id === 4881), { id: 4881, titolo: 'Giochi da tavolo', percorso: 'Hobby e collezionismo › Giochi da tavolo', livello: 1, ordine: 9 });
  });
  it('il JSON dentro il testo si chiude dove deve', () => {
    assert.deepEqual(valoreJson('x[{"a":"]}\\"[","b":[1]}]y', 1), [{ a: ']}"[', b: [1] }]);
    assert.equal(valoreJson('[1,2', 0), undefined);
  });
});

describe('robots.txt', () => {
  it('quello vero permette il catalogo e vieta altro', () => {
    assert.equal(robotsPermette(ROBOTS_VERO, 'Scoutly', '/catalog?search_text=a'), true);
    assert.equal(robotsPermette(ROBOTS_VERO, 'Scoutly', '/member/55'), false);
    assert.equal(robotsPermette(ROBOTS_VERO, 'Scoutly', '/inbox'), false);
    assert.equal(robotsPermette(ROBOTS_VERO, 'GPTBot', '/catalog'), false);
  });
  it('vale la regola più lunga e quella scritta per Scoutly', () => {
    assert.equal(robotsPermette('User-agent: *\nAllow: /\nDisallow: /*search_text=', 'Scoutly', '/catalog?search_text=a'), false);
    assert.equal(robotsPermette('User-agent: *\nDisallow: /\n\nUser-agent: scoutly\nAllow: /catalog', 'Scoutly', '/catalog'), true);
    assert.equal(robotsPermette('', 'Scoutly', '/catalog'), true);
    assert.equal(robotsPermette('User-agent: *\nDisallow:', 'Scoutly', '/catalog'), true);
  });
});

describe('email di Subito (forma dedotta)', () => {
  it('testo semplice e link diretti', () => {
    const r = leggiEmailSubito('', 'Nuovo annuncio https://www.subito.it/giochi/terrorscape-roma-123456789.htm?x=1 a 30 €\nhttps://www.subito.it/aiuto');
    assert.deepEqual(r.annunci.map((a) => [a.id, a.titolo, a.prezzo]), [['123456789', 'terrorscape roma', 3000]]);
  });
  it('un link che finge di essere Subito non passa', () => assert.equal(leggiEmailSubito('<a href="https://www.subito.it.truffa.com/a/x-123456789.htm">x</a>', '').annunci.length, 0));
});
