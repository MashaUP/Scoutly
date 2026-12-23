// Il confronto tra una ricerca e un annuncio: regole leggibili, un punteggio su 100 e il motivo di ogni decisione.
// Gira uguale sul server (durante i giri) e nel browser (nell'anteprima, che si aggiorna mentre si cambiano le regole).

import { ACCESSORI, CONTENITORI, ESPANSIONI, LOTTI, MODELLI, RICAMBI, RICHIESTE, RIPRODUZIONI, ROTTI, SCATOLE_VUOTE, VUOTI, eAggiunta, eDestinazione, ePreposizione, famiglia } from './lessico.ts';
import { euro } from './prezzi.ts';
import { confrontaParola, contieneEspressione, negata, parolaPrima, parole, radice, senzaArticolo, significative, trovaFrase, tutteLeVolte, type Larghezza } from './testo.ts';
import { chilometri } from './distanza.ts';
import { equivalenti } from './sinonimi.ts';
import { mercatoDi, prezzoMassimo, specPer } from './spec.ts';
import { CONDIZIONI, SOGLIA, type AnnuncioLetto, type Corrispondenza, type Esito, type Fonte, type Giudizio, type Motivo, type Spec } from './tipi.ts';

export const PUNTI = { frase: 60, sparse: 40, descrizione: 40, inParte: 15, variante: 15, categoria: 15, condizione: 10, varianteDiversa: -30, dubbio: -40, pocoSopra: -15 } as const;

type Posizione = { da: number; a: number };
/** «descrizione»: il nome è solo nella descrizione. «attesa»: potrebbe esserci, ma la descrizione non è ancora letta. */
type Livello = 'frase' | 'sparse' | 'simile' | 'parte' | 'descrizione' | 'filtri' | 'attesa' | 'nessuno';
type Trovato = { livello: Livello; nome: string; dove: Posizione | null };

/** Il punto migliore in cui il titolo nomina l'oggetto, tra nome e altri nomi. */
function trovaNome(titolo: string[], nomi: string[], esatta: boolean, l: Larghezza): Trovato {
  let migliore: Trovato = { livello: 'nessuno', nome: '', dove: null };
  const valore: Record<Livello, number> = { filtri: 5, frase: 4, sparse: 3, descrizione: 3, simile: 2, parte: 1, attesa: 0, nessuno: 0 };
  for (const nome of nomi) {
    const p = parole(nome);
    if (!p.length) continue;
    const dove = trovaFrase(titolo, p) ?? (esatta ? null : trovaFrase(titolo, senzaArticolo(p)));
    let livello: Livello;
    if (dove) livello = 'frase';
    else {
      const cercate = significative(p);
      let trovate = 0;
      let somiglianze = 0;
      for (const c of cercate) {
        const esiti = titolo.map((t) => confrontaParola(c, t, l));
        if (esiti.includes('uguale')) trovate++;
        else if (esiti.includes('simile')) { trovate++; somiglianze++; }
      }
      if (trovate === cercate.length) livello = somiglianze ? 'simile' : 'sparse';
      else if (cercate.length >= 3 && trovate / cercate.length >= 0.6) livello = 'parte';
      else livello = 'nessuno';
    }
    if (valore[livello] > valore[migliore.livello]) migliore = { livello, nome, dove };
    if (livello === 'frase') break;
  }
  return migliore;
}

const trovaVoce = (titolo: string[], voci: string[], l: Larghezza = {}): { voce: string; dove: Posizione } | null => {
  for (const voce of voci) {
    const dove = contieneEspressione(titolo, voce, l);
    if (dove) return { voce, dove };
  }
  return null;
};

/** Una variante dello stesso tipo ma diversa da quella chiesta: «2ª edizione» contro «1ª edizione», «128 GB» contro «64 GB». */
function varianteDiversa(titolo: string[], chiesta: string[]): string | null {
  const t = titolo.join(' ');
  const c = chiesta.join(' ');
  const forme = [/\b(\d+)a (?:edizione|generazione|serie)\b/, /\b(\d+) ?(?:gb|tb|go|to)\b/, /\b(\d+) ?(?:mm|cm|ml|inch|pollici)\b/];
  for (const f of forme) {
    const mia = c.match(f);
    if (!mia) continue;
    const sua = t.match(f);
    if (sua && sua[1] !== mia[1]) return sua[0];
  }
  return null;
}

/** «iPhone 14 Pro Max» o «iPhone 13/14» quando si cerca «iPhone 14»: un altro modello, o una cosa che va bene per tanti. */
function altroModello(titolo: string[], originale: string, nome: string, dove: Posizione | null, mie: Set<string>): string | null {
  const ultima = parole(nome).at(-1) ?? '';
  if (!/\d$/.test(ultima)) return null;
  if (dove) {
    let a = dove.a + 1;
    while (a < titolo.length && MODELLI.has(titolo[a]!) && !mie.has(titolo[a]!)) a++;
    if (a > dove.a + 1) return `Sembra un altro modello: «${titolo.slice(dove.da, a).join(' ')}»`;
  }
  const numero = ultima.match(/\d+$/)![0];
  const insieme = [...originale.matchAll(/\b\d{1,4}(?:\s*[/-]\s*\d{1,4})+(?!\d)/g)].find((m) => m[0].split(/[/-]/).some((n) => n.trim() === numero));
  return insieme ? `Nomina più modelli insieme: «${insieme[0]}»` : null;
}

/** Un'aggiunta («+ bustine», «con custodia») non trasforma l'oggetto in un accessorio. */
const eExtra = (titolo: string[], originale: string, dove: Posizione, nome: Posizione | null): boolean => {
  if (!nome || dove.da < nome.da) return false;
  for (let i = nome.a + 1; i < dove.da; i++) if (eAggiunta(titolo[i])) return true;
  return /[+&]/.test(originale) || parole(originale.slice(0, originale.indexOf(',') + 1)).length > nome.a;
};

export function nomiDi(spec: Spec): string[] {
  return [spec.nome, ...spec.altriNomi].filter((n) => parole(n).length > 0);
}

/** Quello che serve per giudicare un annuncio. La descrizione: `undefined` o `null` se non è stata letta. */
export type DaGiudicare = Pick<AnnuncioLetto, 'titolo' | 'prezzo' | 'prezzoTotale' | 'condizione' | 'valuta'> & { descrizione?: string | null; marca?: string | null; coord?: [number, number] | null };

/**
 * Confronta un annuncio con le regole di una ricerca, già quelle del suo marketplace (`specPer`).
 * Le parole si cercano dove dice `ambito`; le escluse valgono sempre nel titolo, e nella descrizione se si cerca anche lì.
 * Accessori, copie e altri modelli si riconoscono solo dal titolo: la descrizione ne parla troppo spesso per dire che mancano.
 */
export function giudica(spec: Spec, annuncio: DaGiudicare): Giudizio {
  const titolo = parole(annuncio.titolo);
  const nomi = nomiDi(spec);
  const motivi: Motivo[] = [];
  const etichette: string[] = [];
  const ok = (testo: string): void => void motivi.push({ tipo: 'ok', testo });
  const dubbio = (testo: string): void => void motivi.push({ tipo: 'dubbio', testo });
  const blocchi: string[] = [];
  const ambito = spec.ambito ?? 'titolo';
  const nelTitolo = ambito !== 'descrizione';
  const nellaDescrizione = ambito !== 'titolo';
  const descrizione = nellaDescrizione && typeof annuncio.descrizione === 'string' ? parole(annuncio.descrizione) : null;
  // La descrizione servirebbe ma non è stata letta: quello che manca nel titolo potrebbe essere lì.
  const daLeggere = nellaDescrizione && descrizione === null;
  const l: Larghezza = { radici: spec.varianti !== false, simili: spec.tolleranza !== false };
  const forme = (v: string): string[] => (spec.varianti !== false ? [v, ...famiglia(v)] : [v]);
  const c = (testo: string[] | null, v: string): boolean => testo !== null && forme(v).some((f) => contieneEspressione(testo, f, l) !== null);
  const attese: string[] = [];

  // 1. L'oggetto
  let nome: Trovato = { livello: 'filtri', nome: '', dove: null };
  // Gli altri nomi dello stesso oggetto contano solo come frase intera: «PS5» sì, una parola in comune no.
  const altri = spec.sinonimi && !spec.esatta ? nomi.flatMap((n) => equivalenti(n)) : [];
  if (nomi.length) {
    let t = nelTitolo ? trovaNome(titolo, nomi, spec.esatta === true, l) : { livello: 'nessuno' as Livello, nome: '', dove: null };
    if (nelTitolo && t.livello !== 'frase' && altri.length) { const x = trovaNome(titolo, altri, true, l); if (x.livello === 'frase') t = x; }
    const inDescrizione = descrizione === null ? undefined : [...nomi, ...altri].find((n) => (spec.esatta ? trovaFrase(descrizione, parole(n)) : contieneEspressione(descrizione, n, l)) !== null);
    if (ambito === 'titolo' || (ambito === 'entrambi' && t.livello !== 'nessuno')) nome = t;
    else if (ambito === 'entrambi') nome = inDescrizione ? { livello: 'descrizione', nome: inDescrizione, dove: null } : { livello: daLeggere ? 'attesa' : 'nessuno', nome: '', dove: null };
    else if (inDescrizione) {
      // Solo nella descrizione: deve esserci lì. Se c'è anche nel titolo, come frase, vale per intero.
      const anche = trovaNome(titolo, [inDescrizione], true, l);
      nome = anche.livello === 'frase' ? anche : { livello: 'descrizione', nome: inDescrizione, dove: null };
    } else nome = { livello: daLeggere ? 'attesa' : 'nessuno', nome: '', dove: null };
  }
  let punti: number = PUNTI.categoria;
  switch (nome.livello) {
    case 'frase': punti += PUNTI.frase; ok(`«${nome.nome}» è nel titolo`); break;
    case 'sparse': punti += PUNTI.sparse; dubbio(`Nel titolo ci sono tutte le parole di «${nome.nome}», ma non in fila`); break;
    case 'simile': punti += PUNTI.sparse; dubbio(`Somiglia a «${nome.nome}», forse scritto male`); break;
    case 'parte': punti += PUNTI.inParte; dubbio(`Nel titolo c'è solo una parte di «${nome.nome}»`); break;
    case 'descrizione': punti += PUNTI.descrizione; dubbio(`«${nome.nome}» è nella descrizione, non nel titolo`); break;
    case 'filtri': punti += PUNTI.frase; ok(spec.link ? 'Rispetta i filtri del link' : 'È nella categoria scelta'); break;
    case 'attesa': break;
    case 'nessuno':
      return {
        corrispondenza: 'estranea', esito: 'scartato', punti: 0, etichette,
        motivi: [{ tipo: 'no', testo: ambito === 'descrizione' ? `Nella descrizione non c'è «${nomi[0] ?? ''}»` : ambito === 'entrambi' ? `Né il titolo né la descrizione nominano «${nomi[0] ?? ''}»` : `Nel titolo non c'è «${nomi[0] ?? ''}»` }],
      };
  }
  if (spec.esatta && nomi.length && ['sparse', 'simile', 'parte'].includes(nome.livello)) blocchi.push(`Non c'è la frase esatta «${nome.nome}»`);

  // 2. I blocchi: basta uno
  const richiesta = RICHIESTE.find((r) => titolo.join(' ').startsWith(`${r} `));
  if (richiesta) blocchi.push(`È una richiesta d'acquisto: inizia con «${richiesta}»`);
  for (const e of spec.escluse) {
    const forma = forme(e).find((f) => contieneEspressione(titolo, f, l));
    if (forma) { blocchi.push(forma === e ? `Contiene «${e}», che hai escluso` : `Contiene «${forma}», come «${e}» che hai escluso`); continue; }
    // Nella descrizione «senza espansioni» non vuol dire che è un'espansione.
    const nellaDescr = descrizione === null ? undefined : forme(e).find((f) => tutteLeVolte(descrizione, f, l).some((d) => !negata(descrizione, d)));
    if (nellaDescr) blocchi.push(nellaDescr === e ? `La descrizione contiene «${e}», che hai escluso` : `La descrizione contiene «${nellaDescr}», come «${e}» che hai escluso`);
  }
  for (const o of spec.obbligatorie) {
    if (nelTitolo && c(titolo, o)) continue;
    if (c(descrizione, o)) { ok(`«${o}» è nella descrizione`); continue; }
    if (daLeggere) attese.push(o);
    else blocchi.push(ambito === 'descrizione' ? `Nella descrizione manca «${o}»` : `Manca «${o}»`);
  }
  if (spec.alternative?.length) {
    const una = spec.alternative.find((a) => (nelTitolo && c(titolo, a)) || c(descrizione, a));
    if (una) ok(`C'è «${una}»`);
    else if (daLeggere) attese.push(spec.alternative[0]!);
    else blocchi.push(spec.alternative.length === 1 ? `Manca «${spec.alternative[0]}»` : `Non c'è nessuna tra ${spec.alternative.map((a) => `«${a}»`).join(', ')}`);
  }
  for (const gruppo of spec.clausole ?? []) {
    const una = gruppo.find((a) => (nelTitolo && c(titolo, a)) || c(descrizione, a));
    if (una) ok(`C'è «${una}»`);
    else if (daLeggere) attese.push(gruppo[0]!);
    else blocchi.push(gruppo.length === 1 ? `Manca «${gruppo[0]}»` : `Non c'è nessuna tra ${gruppo.map((a) => `«${a}»`).join(', ')}`);
  }
  for (const m of spec.marcheEscluse ?? []) {
    const marca = parole(annuncio.marca ?? '');
    if (marca.length ? contieneEspressione(marca, m, { radici: false }) : contieneEspressione(titolo, m, { radici: false })) blocchi.push(`È di «${m}», una marca che hai escluso`);
  }
  if (spec.distanza) {
    if (annuncio.coord) {
      const km = Math.round(chilometri([spec.distanza.lat, spec.distanza.lon], annuncio.coord));
      if (km > spec.distanza.km) blocchi.push(`È a ${km} km da ${spec.distanza.luogo}, oltre i tuoi ${spec.distanza.km}`);
      else ok(`È a circa ${km} km da ${spec.distanza.luogo}`);
    } else if (!spec.distanza.senza) blocchi.push('Non dice dove si trova');
    else etichette.push('luogo non indicato');
  }
  if (annuncio.prezzo !== null) {
    const p = euro(annuncio.prezzo, annuncio.valuta);
    const massimo = prezzoMassimo(spec);
    if (spec.prezzoA !== null && massimo !== null && annuncio.prezzo > spec.prezzoA && annuncio.prezzo <= massimo) {
      punti += PUNTI.pocoSopra;
      dubbio(`Costa ${p}, poco sopra il tuo massimo di ${euro(spec.prezzoA, annuncio.valuta)}`);
      etichette.push('poco sopra il massimo');
    } else if (spec.prezzoA !== null && annuncio.prezzo > spec.prezzoA) blocchi.push(`Costa ${p}, oltre il tuo massimo di ${euro(spec.prezzoA, annuncio.valuta)}`);
    else if (spec.prezzoDa !== null && annuncio.prezzo < spec.prezzoDa) blocchi.push(`Costa ${p}, sotto il tuo minimo di ${euro(spec.prezzoDa, annuncio.valuta)}`);
    else if (spec.prezzoA !== null) ok(`${p}, entro il tuo massimo di ${euro(spec.prezzoA, annuncio.valuta)}`);
  } else if (spec.prezzoA !== null || spec.prezzoDa !== null) {
    dubbio('Prezzo non indicato');
    etichette.push('prezzo non indicato');
  }

  // 3. Condizione
  if (!spec.condizioni.length) punti += PUNTI.condizione;
  else {
    const nota = CONDIZIONI.find((c) => c.nome.toLowerCase() === (annuncio.condizione ?? '').trim().toLowerCase());
    if (!nota) { dubbio('Condizione non indicata'); etichette.push('condizione non indicata'); }
    else if (spec.condizioni.includes(nota.id)) { punti += PUNTI.condizione; ok(`Condizione: ${nota.nome.toLowerCase()}`); }
    else blocchi.push(`Condizione «${nota.nome.toLowerCase()}», che non hai scelto`);
  }

  // 4. Variante
  const variante = parole(spec.variante);
  if (!variante.length) punti += PUNTI.variante;
  else if (contieneEspressione(titolo, spec.variante, l) ?? trovaFrase(titolo, variante)) { punti += PUNTI.variante; ok(`È «${spec.variante}»`); }
  else if (descrizione !== null && (contieneEspressione(descrizione, spec.variante, l) ?? trovaFrase(descrizione, variante))) { punti += PUNTI.variante; ok(`È «${spec.variante}», lo dice la descrizione`); }
  else {
    const diversa = varianteDiversa(titolo, variante);
    if (diversa) { punti += PUNTI.varianteDiversa; dubbio(`È «${diversa}», non «${spec.variante}»`); }
    else { dubbio(`Non dice se è «${spec.variante}»`); etichette.push('variante non indicata'); }
  }

  // 5. È l'oggetto intero? Le parole che l'utente cerca non contano come indizi.
  const mie = new Set([...nomi, ...altri, spec.variante, ...spec.obbligatorie, ...(spec.clausole ?? []).flat()].flatMap((n) => parole(n)).map(radice));
  const senza = new Set(spec.tipiEsclusi ?? []);
  const estranee = (voci: string[]): string[] => voci.filter((v) => !parole(v).every((p) => mie.has(radice(p))));
  const esp = trovaVoce(titolo, estranee(ESPANSIONI));
  if (spec.senzaAccessori) {
    const certo = trovaVoce(titolo, estranee(SCATOLE_VUOTE)) ?? trovaVoce(titolo, estranee(RICAMBI));
    const scatola = trovaVoce(titolo, estranee(CONTENITORI));
    // Parola per parola: la radice di «video» è «vide», che in francese vuol dire vuoto. «Scheda video con scatola» non è una scatola vuota.
    const vuota = scatola && trovaVoce(titolo, estranee(VUOTI), { radici: false });
    if (certo) blocchi.push(`Non è l'oggetto intero: «${certo.voce}»`);
    else if (scatola && vuota) blocchi.push(`Non è l'oggetto intero: «${scatola.voce}» «${vuota.voce}»`);
    else if (nome.livello !== 'filtri') {
      // Con un link o una categoria, senza nome, una «felpa» è proprio quello che si cerca.
      const acc = trovaVoce(titolo, estranee(ACCESSORI));
      if (acc && !eExtra(titolo, annuncio.titolo, acc.dove, nome.dove)) {
        const per = nome.dove !== null && acc.dove.da < nome.dove.da ? parolaPrima(titolo, nome.dove.da) : undefined;
        if (ePreposizione(per)) blocchi.push(`È un accessorio: «${acc.voce} ${per}…»`);
        else { punti += PUNTI.dubbio; dubbio(`Potrebbe essere un accessorio: «${acc.voce}»`); etichette.push('forse accessorio'); }
      } else if (acc) etichette.push(`con ${acc.voce}`);
      else if (!esp && nome.dove && eDestinazione(parolaPrima(titolo, nome.dove.da))) {
        punti += PUNTI.dubbio;
        dubbio(`Sembra qualcosa per «${nome.nome}», non l'oggetto`);
        etichette.push('forse accessorio');
      }
    }
  }
  if (esp) {
    const insieme = eExtra(titolo, annuncio.titolo, esp.dove, nome.dove);
    etichette.push(insieme ? 'con espansioni' : 'espansione');
    if (spec.senzaEspansioni && !insieme) blocchi.push(`È un'espansione: «${esp.voce}»`);
  }
  const copia = trovaVoce(titolo, estranee(RIPRODUZIONI));
  if (copia && senza.has('copie')) blocchi.push(`È una copia: «${copia.voce}»`);
  else if (copia) { punti += PUNTI.dubbio; dubbio(`Forse non è originale: «${copia.voce}»`); etichette.push('forse non originale'); }
  const lotto = trovaVoce(titolo, estranee(LOTTI));
  if (lotto && senza.has('lotti')) blocchi.push(`È un lotto: «${lotto.voce}»`);
  else if (lotto) etichette.push('lotto');
  const modello = nome.livello === 'frase' || nome.livello === 'sparse' ? altroModello(titolo, annuncio.titolo, nome.nome, nome.dove, mie) : null;
  if (modello && senza.has('modelli')) blocchi.push(modello);
  else if (modello) { punti += PUNTI.dubbio; dubbio(modello); etichette.push('altro modello'); }
  const rotto = spec.senzaAccessori || senza.has('rotti') ? trovaVoce(titolo, estranee(ROTTI)) : null;
  if (rotto && senza.has('rotti') && !negata(titolo, rotto.dove)) blocchi.push(`Non è integro: «${rotto.voce}»`);
  else if (rotto) { punti += PUNTI.dubbio; dubbio(`Forse non è integro: «${rotto.voce}»`); etichette.push('forse rotto'); }

  punti = Math.max(0, Math.min(100, punti));

  // Il titolo non basta e niente lo esclude già: prima di decidere va letta la descrizione.
  if (nome.livello === 'attesa' || attese.length) {
    const cosa = nome.livello === 'attesa' ? `«${nomi[0] ?? ''}»` : attese.map((a) => `«${a}»`).join(', ');
    if (blocchi.length) return { corrispondenza: 'estranea', esito: 'scartato', punti: 0, etichette, motivi: [...blocchi.map((testo): Motivo => ({ tipo: 'no', testo })), ...motivi] };
    return { corrispondenza: 'estranea', esito: 'scartato', punti: 0, etichette, serveDescrizione: true, motivi: [{ tipo: 'dubbio', testo: `Nel titolo non c'è ${cosa}: serve la descrizione` }, ...motivi] };
  }

  let corrispondenza: Corrispondenza;
  let esito: Esito;
  if (blocchi.length || punti < SOGLIA.ampio) {
    corrispondenza = 'esclusa';
    esito = 'scartato';
    if (!blocchi.length) {
      const perche = motivi.find((m) => m.tipo === 'dubbio')?.testo;
      blocchi.push(perche ? `Troppo incerto. ${perche}` : `Troppo incerto: ${punti} punti su 100`);
    }
  } else {
    corrispondenza = punti >= SOGLIA.stretto ? 'precisa' : 'parziale';
    esito = punti >= SOGLIA[spec.modo] ? 'avviso' : 'controllare';
  }
  return { corrispondenza, esito, punti, etichette, motivi: [...blocchi.map((testo): Motivo => ({ tipo: 'no', testo })), ...motivi] };
}

export type Conteggi = { letti: number; individuati: number; precise: number; parziali: number; escluse: number; estranee: number; avviserebbe: number };

/** I numeri dell'anteprima. «Individuati» sono gli annunci che nominano l'oggetto; gli altri li ha aggiunti il marketplace. */
export function conta(giudizi: Giudizio[]): Conteggi {
  const n = (c: Corrispondenza): number => giudizi.filter((g) => g.corrispondenza === c).length;
  const estranee = n('estranea');
  return {
    letti: giudizi.length, individuati: giudizi.length - estranee,
    precise: n('precisa'), parziali: n('parziale'), escluse: n('esclusa'), estranee,
    avviserebbe: giudizi.filter((g) => g.esito === 'avviso').length,
  };
}

/**
 * «Non c'entra»: le parole che, escluse, avrebbero evitato questo annuncio senza toccare quelli buoni.
 * Prima le parole già note come accessori o espansioni, poi quelle più frequenti tra i rifiutati.
 */
export function parolePerEscludere(spec: Spec, titolo: string, buoni: string[], rifiutati: string[], massimo = 4): { parola: string; evita: number }[] {
  const mie = new Set([...nomiDi(spec), spec.variante, ...spec.obbligatorie, ...spec.escluse].flatMap((n) => parole(n)));
  const t = parole(titolo);
  const note = [...SCATOLE_VUOTE, ...RICAMBI, ...ESPANSIONI, ...RIPRODUZIONI, ...ACCESSORI].filter((v) => contieneEspressione(t, v) && !parole(v).every((p) => mie.has(p)));
  const singole = significative(t).filter((p) => p.length >= 3 && !/^\d+$/.test(p) && !mie.has(p));
  const viste = new Set<string>();
  const candidate = [...note, ...singole].filter((v) => {
    const k = parole(v).join(' ');
    if (viste.has(k)) return false;
    viste.add(k);
    return true;
  });
  return candidate
    .map((parola) => {
      const colpisce = (x: string): boolean => contieneEspressione(parole(x), parola) !== null;
      return { parola, evita: rifiutati.filter(colpisce).length, danni: buoni.filter(colpisce).length, nota: note.includes(parola) };
    })
    // Una parola che toglierebbe più annunci buoni che sbagliati non si propone.
    .filter((c) => c.danni <= c.evita)
    .sort((a, b) => Number(b.nota) - Number(a.nota) || (b.evita - b.danni * 2) - (a.evita - a.danni * 2) || b.parola.length - a.parola.length)
    .slice(0, massimo)
    .map(({ parola, evita }) => ({ parola, evita }));
}

/**
 * Giudica con le regole che valgono per il marketplace dell'annuncio, più quelle che esistono solo lì
 * (su eBay: asta o «Compralo subito», che il filtro di eBay non garantisce fuori dalle categorie foglia).
 */
export function giudicaPer(spec: Spec, fonte: Fonte, annuncio: DaGiudicare & { vendita?: 'asta' | 'subito' | null }): Giudizio {
  const g = giudica(specPer(spec, fonte), annuncio);
  const vendita = mercatoDi(spec, fonte).vendita;
  if (fonte !== 'ebay' || !vendita || vendita === 'tutte' || !annuncio.vendita || annuncio.vendita === vendita || g.corrispondenza === 'estranea') return g;
  const testo = annuncio.vendita === 'asta' ? 'È un\'asta: cerchi solo «Compralo subito»' : 'È a prezzo fisso: cerchi solo le aste';
  return { ...g, corrispondenza: 'esclusa', esito: 'scartato', motivi: [{ tipo: 'no', testo }, ...g.motivi] };
}
