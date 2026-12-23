// Nuova ricerca, o modifica di una che c'è. A sezioni: cosa cerchi, parole, filtri comuni, marketplace con le loro regole,
// avvisi, quando guardare. A destra il riepilogo e l'anteprima; si attiva solo dopo averla vista (o scegliendo di saltarla).

import { Check, ChevronDown, Link2, Plus, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import { nomiDi } from '../../condiviso/confronto.ts';
import { coperta, nomeDaLink, richiesteDi, titoloDi } from '../../condiviso/richieste.ts';
import { LIMITI_URGENZA, mercatoDi, pulisciMercato } from '../../condiviso/spec.ts';
import { elenco } from '../../condiviso/testo.ts';
import { CATEGORIE_BASE, CONDIZIONI, CON_DESCRIZIONE, FONTI, NOME_AMBITO, NOME_FONTE, SPEC_VUOTA, type Ambito, type Fonte, type Mercato, type Modo, type Spec, type Urgenza } from '../../condiviso/tipi.ts';
import { descriviUrgenza } from '../../condiviso/urgenza.ts';
import { leggiLinkVinted, riassumiLink } from '../../condiviso/vinted-url.ts';
import { aggiorna, api, useDati } from '../rete.ts';
import { Vai, vai } from '../percorso.tsx';
import { regole } from '../riassunto.ts';
import type { Canale, Gruppo, Io, Marketplace, Ricerca } from '../tipi.ts';
import { Anteprima, useAnteprima } from './anteprima.tsx';
import { Bottone, Campo, Euro, Finestra, Interruttore, Linguette, Parole, Testo, useAzione } from './base.tsx';
import { ICONA_CANALE } from './canali.tsx';
import { COME, MarchioMercato, StatoMercatoEtichetta, linkPer, regoleMercato } from './mercati.tsx';
import { Intervallo, Orari, Riepilogo } from './orari.tsx';
import { euro, inFrase, k, ric, tr, tx } from '../lingua.ts';
import { misuraDi } from './anteprima.tsx';
import { PartiDa } from './modulo-aiuti.tsx';
import { Distanza, Equivalenti, Esclusioni, Flessibile, Gruppetti, IndicatoreQualita, PerEsteso } from './modulo-regole.tsx';
import { qualita } from '../../condiviso/qualita.ts';

type Linguetta = 'prodotto' | 'categoria' | 'link';

const MODI: { id: Modo; nome: string; spiega: string }[] = [
  { id: 'stretto', nome: k('Solo sicuri'), spiega: k('Solo priorità alta: pochi avvisi, quasi sempre giusti') },
  { id: 'equilibrato', nome: k('Equilibrato'), spiega: k('Anche la priorità media: titoli in altro ordine o con un errore') },
  { id: 'ampio', nome: k('Anche i dubbi'), spiega: k('Anche la priorità bassa: per le cose rare, qualche avviso in più') },
];
const AMBITI: Ambito[] = ['titolo', 'entrambi', 'descrizione'];

function Categorie({ id, scelta, cambia }: { id: string; scelta: Spec['categoria']; cambia: (c: Spec['categoria']) => void }) {
  const [q, imposta] = useState('');
  const cerca = useDeferredValue(q.trim());
  const { dati } = useDati<{ voci: { id: number; titolo: string; percorso: string }[]; complete: boolean }>(`/categorie?q=${encodeURIComponent(cerca)}`);
  const voci = dati?.voci.length ? dati.voci : cerca && dati?.complete ? [] : CATEGORIE_BASE.map((c) => ({ ...c, percorso: c.titolo }));
  if (scelta) return <p className="scelta"><Check size={18} aria-hidden="true" /><span>{scelta.titolo}</span><Bottone piccolo tono="lieve" onClick={() => cambia(null)}>{tx('Cambia')}</Bottone></p>;
  return (
    <div className="categorie">
      <Testo id={id} value={q} placeholder={tx('Giochi da tavolo, felpe, cuffie…')} onChange={(e) => imposta(e.target.value)} />
      <ul>{voci.slice(0, 12).map((c) => <li key={c.id}><button type="button" onClick={() => cambia({ id: c.id, titolo: c.percorso })}><strong>{c.titolo}</strong>{c.percorso !== c.titolo && <small>{c.percorso}</small>}</button></li>)}</ul>
      {dati && !dati.complete && <p className="tenue">{tx('L\'elenco completo arriva con la prima lettura di Vinted.')}</p>}
      {!voci.length && <p className="tenue">{tx('Nessuna categoria con questo nome.')}</p>}
    </div>
  );
}

/** Il prezzo di un marketplace: vuoto = come le altre, oppure un numero, oppure «nessun limite» anche se le altre ne hanno uno. */
function PrezzoMercato({ nome, valore, comune, cambia }: { nome: string; valore: number | null | undefined; comune: number | null; cambia: (v: number | null | undefined) => void }) {
  const libero = valore === null && comune !== null;
  return (
    <Campo nome={nome} aiuto={valore === undefined ? (comune === null ? tx('Come le altre: nessun limite') : tx('Come le altre: {0}', euro(comune))) : undefined}>
      {(id, d) => (
        <span className="prezzo-mercato">
          {libero ? <span className="tenue">{tx('Nessun limite qui')}</span> : <Euro id={id} descritto={d} valore={valore ?? null} segnaposto={tx('Come le altre')} cambia={(c) => cambia(c === null ? undefined : c)} />}
          {comune !== null && <label className="spunta-piccola">{ric('<0/>Nessun limite qui', <input type="checkbox" checked={libero} onChange={(e) => cambia(e.target.checked ? null : undefined)} />)}</label>}
        </span>
      )}
    </Campo>
  );
}

function SceltaMercato({ fonte, spec, cambia, stato, io, serveNome }: { fonte: Fonte; spec: Spec; cambia: (c: Partial<Spec>) => void; stato: Marketplace | undefined; io: Io; serveNome: boolean }) {
  const dentro = spec.fonti.includes(fonte);
  const m = mercatoDi(spec, fonte);
  const [aperto, apri] = useState(false);
  const metti = (c: Partial<Mercato>): void => {
    const nuovo = { ...m, ...c };
    for (const k of Object.keys(c) as (keyof Mercato)[]) if (c[k] === undefined) delete nuovo[k];
    const pulito = pulisciMercato(nuovo, fonte);
    const mercati = { ...spec.mercati };
    if (Object.keys(pulito).length) mercati[fonte] = pulito; else delete mercati[fonte];
    cambia({ mercati });
  };
  const legge = fonte === 'vinted' || fonte === 'ebay';
  const bloccato = serveNome && fonte !== 'vinted';
  const link = dentro && !bloccato ? linkPer(spec, fonte) : null;
  return (
    <div className={`scelta-mercato${dentro ? ' scelta-mercato-si' : ''}`}>
      <label className="scelta-mercato-testa">
        <input type="checkbox" checked={dentro} disabled={bloccato && !dentro} onChange={(e) => cambia({ fonti: e.target.checked ? FONTI.filter((f) => f === fonte || spec.fonti.includes(f)) : spec.fonti.filter((f) => f !== fonte) })} />
        <span className="scelta-mercato-nome"><MarchioMercato fonte={fonte} /><small>{bloccato ? tx('Serve il nome di quello che cerchi') : tx(COME[fonte])}</small></span>
        {stato && <StatoMercatoEtichetta stato={stato.statoMercato} />}
      </label>
      {dentro && (
        <div className="regole-mercato">
          <button type="button" className="apri-chiudi" aria-expanded={aperto} onClick={() => apri(!aperto)}>
            <ChevronDown size={16} aria-hidden="true" /><span>{ric('Regole per {0}: <1/>', NOME_FONTE[fonte], <span className="tenue">{regoleMercato(spec, fonte).join(', ')}</span>)}</span>
          </button>
          {aperto && (
            <div className="regole-mercato-campi">
              <div className="due-colonne">
                <PrezzoMercato nome={tx('Prezzo minimo')} valore={m.prezzoDa} comune={spec.prezzoDa} cambia={(prezzoDa) => metti({ prezzoDa })} />
                <PrezzoMercato nome={tx('Prezzo massimo')} valore={m.prezzoA} comune={spec.prezzoA} cambia={(prezzoA) => metti({ prezzoA })} />
              </div>
              {CON_DESCRIZIONE.includes(fonte) && <Campo nome={tx('Dove cercare le parole')}>{(id) => (
                <select id={id} value={m.ambito ?? ''} onChange={(e) => metti({ ambito: (e.target.value || undefined) as Ambito | undefined })}>
                  <option value="">{ric('Come le altre ({0})', inFrase(tx(NOME_AMBITO[spec.ambito])))}</option>
                  {AMBITI.map((a) => <option key={a} value={a}>{tx(NOME_AMBITO[a])}</option>)}
                </select>
              )}</Campo>}
              {fonte === 'ebay' && <>
                <div className="due-colonne">
                  <Campo nome={tx('Tipo di vendita')}>{(id) => (
                    <select id={id} value={m.vendita ?? 'tutte'} onChange={(e) => metti({ vendita: e.target.value === 'tutte' ? undefined : e.target.value as 'asta' | 'subito' })}>
                      <option value="tutte">{tx('Aste e «Compralo subito»')}</option><option value="subito">{tx('Solo «Compralo subito»')}</option><option value="asta">{tx('Solo aste')}</option>
                    </select>
                  )}</Campo>
                  <Campo nome={tx('Condizione')}>{(id) => (
                    <select id={id} value={m.stato ?? 'tutti'} onChange={(e) => metti({ stato: e.target.value === 'tutti' ? undefined : e.target.value as 'nuovo' | 'usato' })}>
                      <option value="tutti">{tx('Nuovo e usato')}</option><option value="nuovo">{tx('Solo nuovo')}</option><option value="usato">{tx('Solo usato')}</option>
                    </select>
                  )}</Campo>
                </div>
                <div className="riga-interruttore"><span>{tx('Solo oggetti che si trovano in Italia')}</span><Interruttore nome={tx('Solo oggetti in Italia')} acceso={m.paese === 'IT'} cambia={(si) => metti({ paese: si ? 'IT' : undefined })} /></div>
                <div className="riga-interruttore"><span>{tx('Solo con spedizione gratuita')}</span><Interruttore nome={tx('Solo con spedizione gratuita')} acceso={m.spedizioneGratis === true} cambia={(si) => metti({ spedizioneGratis: si || undefined })} /></div>
              </>}
              {legge && <Intervallo valore={m.intervallo ?? null} comeLeAltre={io.intervallo} cambia={(n, definitivo) => { if (definitivo || !Number.isNaN(n)) metti({ intervallo: n === null || Number.isNaN(n) ? undefined : n }); }} />}
              <div className="riga-interruttore"><span>{ric('Avvisi per gli annunci di {0}', NOME_FONTE[fonte])}</span><Interruttore nome={tx('Avvisi da {0}', NOME_FONTE[fonte])} acceso={m.notifiche !== false} cambia={(si) => metti({ notifiche: si ? undefined : false })} /></div>
              {fonte === 'wallapop' && <p className="campo-aiuto">{tx('Le condizioni di Wallapop vietano di leggere il sito con programmi: Scoutly non lo apre. Prepara il link con i filtri e te lo ricorda nel riepilogo del giorno.')}</p>}
            </div>
          )}
          {link && fonte === 'wallapop' && <a className="link-mercato" href={link} target="_blank" rel="noreferrer noopener">{ric('<0/>Apri la ricerca su Wallapop', <Link2 size={15} aria-hidden="true" />)}</a>}
          {fonte === 'telegram' && stato && !['attivo', 'in_esecuzione', 'in_pausa'].includes(stato.statoMercato) && <p className="campo-aiuto">{ric('{0} Si fa in Impostazioni › Marketplace › Gruppi Telegram: la ricerca intanto si salva così.', stato.motivo ? tr(stato.motivo) : tx('I gruppi Telegram non sono pronti.'))}</p>}
        </div>
      )}
    </div>
  );
}

/** Gli avvisi urgenti di una ricerca: quando scattano e quanto insistono. */
function SceltaUrgenza({ u, cambia, conEbay }: { u: Urgenza; cambia: (c: Partial<Urgenza>) => void; conEbay: boolean }) {
  const id = useId();
  const condizioni = (u.parole.length ? 1 : 0) + (u.prezzoSotto !== null ? 1 : 0) + (u.prezzoBasso ? 1 : 0);
  const numero = (v: string, [da, a]: readonly [number, number], serie: number): number => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= da && n <= a ? n : serie; };
  return (
    <div className="urgenza">
      <div className="riga-interruttore"><span>{ric('Avvisi urgenti<0>Passano anche le ore di silenzio e la pausa, vanno prima degli altri e si ripetono finché non li vedi</0>', <small />)}</span><Interruttore nome={tx('Avvisi urgenti')} acceso={u.attiva} cambia={(attiva) => cambia({ attiva })} /></div>
      {u.attiva && (
        <fieldset className="urgenza-dettagli">
          <legend>{tx('Quando è urgente')}</legend>
          <label className="scelta-radio">{ric('<0/>Ogni annuncio di questa ricerca', <input type="radio" name={`${id}-quando`} checked={u.sempre} onChange={() => cambia({ sempre: true })} />)}</label>
          <label className="scelta-radio">{ric('<0/>Solo se…', <input type="radio" name={`${id}-quando`} checked={!u.sempre} onChange={() => cambia({ sempre: false })} />)}</label>
          {!u.sempre && (
            <div className="urgenza-condizioni">
              <Campo nome={tx('Contiene una di queste parole')} aiuto={tx('Nel titolo o nella descrizione letta. «Senza …» non conta.')}>{(i, d) => <Parole id={i} descritto={d} valori={u.parole} segnaposto={tx('jaws of the lion, prima edizione')} cambia={(parole) => cambia({ parole: parole.slice(0, 10) })} />}</Campo>
              <Campo nome={tx('Costa al massimo')}>{(i) => <Euro id={i} valore={u.prezzoSotto} segnaposto={tx('Nessun limite')} cambia={(prezzoSotto) => cambia({ prezzoSotto })} />}</Campo>
              <label className="spunta-piccola">{ric('<0/>È un prezzo basso per questa ricerca{1}', <input type="checkbox" checked={u.prezzoBasso} onChange={(e) => cambia({ prezzoBasso: e.target.checked })} />, conEbay ? tx(' (mai su eBay)') : '')}</label>
              {condizioni >= 2 && <label className="campo-in-riga">{ric('Con più condizioni<0/>', <select value={u.tutte ? 'tutte' : 'una'} onChange={(e) => cambia({ tutte: e.target.value === 'tutte' })}><option value="tutte">{tx('servono tutte')}</option><option value="una">{tx('ne basta una')}</option></select>)}</label>}
              {condizioni === 0 && <p className="campo-errore">{tx('Scegli almeno una condizione, oppure «Ogni annuncio».')}</p>}
            </div>
          )}
          <div className="urgenza-ripeti">
            <label>{ric('Invia <0/> volte', <input type="number" inputMode="numeric" min={LIMITI_URGENZA.volte[0]} max={LIMITI_URGENZA.volte[1]} value={u.volte} onChange={(e) => cambia({ volte: numero(e.target.value, LIMITI_URGENZA.volte, u.volte) })} aria-describedby={`${id}-ripeti`} />)}</label>
            <label>{ric('ogni <0/> minuti', <input type="number" inputMode="numeric" min={LIMITI_URGENZA.ogniMin[0]} max={LIMITI_URGENZA.ogniMin[1]} value={u.ogniMin} onChange={(e) => cambia({ ogniMin: numero(e.target.value, LIMITI_URGENZA.ogniMin, u.ogniMin) })} aria-describedby={`${id}-ripeti`} />)}</label>
          </div>
          <p className="campo-aiuto" id={`${id}-ripeti`}>{tx('Su Telegram e nel browser, in tutto da 1 a 10 volte. Smette quando premi «Visto», apri l\'annuncio in Scoutly, lo salvi o lo segni «Non c\'entra». L\'email parte una volta sola, subito.')}</p>
        </fieldset>
      )}
    </div>
  );
}

function SezioneTitolo({ n, titolo, sotto }: { n: number; titolo: string; sotto?: string }) {
  return <div className="sezione-titolo"><span aria-hidden="true">{n}</span><div><h3>{titolo}</h3>{sotto && <p className="tenue">{sotto}</p>}</div></div>;
}

export function Modulo({ io, partenza = {}, ricerca, chiudi }: { io: Io; partenza?: Partial<Spec>; ricerca?: Ricerca; chiudi: () => void }) {
  const [spec, imposta] = useState<Spec>(() => ({ ...SPEC_VUOTA, ...partenza, ...(ricerca?.spec ?? {}) }));
  const [titolo, mettiTitolo] = useState(ricerca && ricerca.titolo !== titoloDi(ricerca.spec) ? ricerca.titolo : '');
  const [orari, mettiOrari] = useState<number[] | null>(ricerca?.orari ?? null);
  const [intervallo, mettiIntervallo] = useState<number | null>(ricerca?.intervallo ?? null);
  const [scelti, mettiScelti] = useState<string[] | null>(ricerca?.canali.length ? ricerca.canali : null);
  const [gruppo, mettiGruppo] = useState<string | null>(ricerca?.gruppo?.id ?? null);
  const [notifiche, mettiNotifiche] = useState(ricerca?.notifiche ?? true);
  const [priorita, mettiPriorita] = useState(ricerca?.priorita ?? 0);
  const [avvisaSe, mettiAvvisaSe] = useState(ricerca?.avvisaSe ?? null);
  const [linguetta, mettiLinguetta] = useState<Linguetta>(spec.link ? 'link' : spec.categoria ? 'categoria' : 'prodotto');
  const [testoLink, mettiLink] = useState(spec.link ?? '');
  const [daAnnuncio, mettiDaAnnuncio] = useState<string | null>(null);
  const { stato, chiedi } = useAnteprima();
  const { occupato, fai } = useAzione();
  const { dati: canali } = useDati<{ voci: Canale[] }>('/canali');
  const { dati: gruppi } = useDati<{ voci: Gruppo[] }>('/gruppi');
  const { dati: mercati } = useDati<{ voci: Marketplace[] }>('/marketplace');
  const zona = useRef<HTMLDivElement>(null);
  const primo = useRef<HTMLInputElement>(null);
  const cambia = (c: Partial<Spec>): void => imposta((s) => ({ ...s, ...c }));
  useEffect(() => { if (!ricerca) primo.current?.focus(); }, [ricerca]);

  const letto = testoLink.trim() ? leggiLinkVinted(testoLink) : null;
  const prendiLink = (t: string): void => {
    mettiLink(t);
    const l = t.trim() ? leggiLinkVinted(t) : null;
    // Il testo cercato su Vinted diventa il nome: senza, passerebbero anche gli annunci «simili» che Vinted aggiunge.
    if (l?.ok) cambia({ link: t.trim(), nome: l.richiesta.testo, altriNomi: [], prezzoA: l.richiesta.prezzoA, prezzoDa: l.richiesta.prezzoDa, categoria: null, condizioni: [] });
    else cambia({ link: null });
  };
  const cambiaLinguetta = (l: Linguetta): void => {
    mettiLinguetta(l);
    if (l !== 'link') cambia({ link: null }); else if (letto?.ok) cambia({ link: testoLink.trim(), categoria: null });
    if (l === 'prodotto') cambia({ categoria: null });
  };
  // Dal link di un annuncio: il nome è nell'indirizzo (Vinted, Subito, Wallapop). Il sito non si apre.
  const annuncio = daAnnuncio?.trim() ? nomeDaLink(daAnnuncio) : null;
  const usaAnnuncio = (t: string): void => {
    mettiDaAnnuncio(t);
    const n = t.trim() ? nomeDaLink(t) : null;
    if (n?.nome) cambia({ nome: n.nome });
  };

  const serveNome = !nomiDi(spec).length;
  const u = spec.urgenza;
  const urgenzaSenzaCondizioni = u.attiva && !u.sempre && !u.parole.length && u.prezzoSotto === null && !u.prezzoBasso;
  const completa = Boolean(spec.nome.trim() || elenco(spec.altriNomi).length || spec.link || spec.categoria) && (linguetta !== 'link' || letto?.ok === true) && spec.fonti.length > 0 && !urgenzaSenzaCondizioni
    && !Number.isNaN(intervallo) && !(serveNome && spec.fonti.some((f) => f !== 'vinted'));
  const leggibili = richiesteDi(spec);
  // Le regole che valgono ovunque; prezzo e il resto stanno nella riga di ogni marketplace.
  const comuni = [spec.nome.trim() && `«${spec.nome.trim()}»`, ...regole({ ...spec, prezzoDa: null, prezzoA: null })].filter(Boolean);
  const guardata = (stato.fase === 'pronta' && coperta(stato.spec, spec)) || stato.fase === 'fallita' || !leggibili.length;
  const attivi = (canali?.voci ?? []).filter((c) => c.stato === 'attivo');
  const accesi = scelti ?? attivi.filter((c) => c.diSerie).map((c) => c.id);
  const statoDi = (f: Fonte): Marketplace | undefined => mercati?.voci.find((x) => x.id === f);

  /** Da una frase, un modello o una foto. `tutto`: sostituisce le regole; altrimenti si aggiunge a quello che c'è, senza cambiare i marketplace già scelti. */
  const riempi = (s: Partial<Spec>, tutto: boolean): void => {
    mettiLinguetta('prodotto');
    if (tutto) { imposta({ ...SPEC_VUOTA, ...s }); return; }
    imposta((v) => ({ ...v, ...s, link: null, nome: s.nome === '' ? v.nome : s.nome ?? v.nome, escluse: s.escluse ? elenco([...v.escluse, ...s.escluse]) : v.escluse }));
  };
  const misura = stato.fase === 'pronta' && coperta(stato.spec, spec) ? misuraDi(spec, stato.annunci, stato.totale) : null;
  const giudizio = qualita(spec, misura);
  const anteprima = (): void => { chiedi(spec); setTimeout(() => zona.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  const salva = (): void => void fai('salva', async () => {
    const corpo = { spec: { ...spec, clausole: spec.clausole.filter((c) => c.length) }, titolo, orari, intervallo, canali: scelti, gruppo, notifiche, priorita, avvisaSe };
    const { id } = ricerca ? await api<{ id: string }>(`/ricerche/${ricerca.id}`, 'PUT', corpo) : await api<{ id: string }>('/ricerche', 'POST', corpo);
    aggiorna();
    chiudi();
    vai(`/ricerche/${id}`);
  }, ricerca ? tx('Ricerca aggiornata') : tx('Ricerca attivata'));
  const [nomeGruppo, mettiNomeGruppo] = useState<string | null>(null);
  const creaGruppo = (): void => {
    const nome = nomeGruppo?.trim();
    if (nome) void fai('gruppo', async () => { const { id } = await api<{ id: string }>('/gruppi', 'POST', { nome }); aggiorna('/gruppi'); mettiGruppo(id); mettiNomeGruppo(null); }, tx('Gruppo creato'));
  };

  return (
    <Finestra titolo={ricerca ? tx('Modifica la ricerca') : tx('Nuova ricerca')} chiudi={chiudi} larga piede={
      <>
        {!guardata && completa && <Bottone tono="lieve" carica={occupato === 'salva'} onClick={salva}>{ricerca ? tx('Salva senza anteprima') : tx('Attiva senza anteprima')}</Bottone>}
        {guardata ? <Bottone tono="primo" icona={Check} disabled={!completa} carica={occupato === 'salva'} onClick={salva}>{ricerca ? tx('Salva le modifiche') : tx('Attiva la ricerca')}</Bottone>
          : <Bottone tono="primo" icona={Search} disabled={!completa} carica={stato.fase === 'attesa'} onClick={anteprima}>{stato.fase === 'pronta' ? tx('Aggiorna l\'anteprima') : tx('Anteprima risultati')}</Bottone>}
      </>
    }>
      <div className="modulo">
        <form className="modulo-campi" onSubmit={(e) => { e.preventDefault(); if (!completa) return; if (guardata) salva(); else anteprima(); }}>
          {!ricerca && <PartiDa io={io} riempi={riempi} />}
          <section className="sezione-modulo" aria-labelledby="s1">
            <SezioneTitolo n={1} titolo={tx('Cosa cerchi')} />
            <Linguette nome={tx('Come cercare')} voci={[{ id: 'prodotto', nome: tx('Prodotto') }, { id: 'categoria', nome: tx('Categoria') }, { id: 'link', nome: tx('Link Vinted') }]} scelta={linguetta} cambia={cambiaLinguetta} />
            {linguetta === 'link' && (
              <Campo nome={tx('Link di una ricerca Vinted')} aiuto={letto?.ok ? tx('Letto: {0}{1}', tr(riassumiLink(letto.richiesta)), letto.ignorati.length ? tx('. Non ho capito: {0}', letto.ignorati.join(', ')) : '') : tx('Su Vinted scegli marca, taglia e prezzo, poi copia l\'indirizzo della pagina e incollalo qui.')} errore={letto && !letto.ok ? tr(letto.motivo) : null}>
                {(id, d) => <Testo id={id} aria-describedby={d} inputMode="url" placeholder={'https://www.vinted.it/catalog?…'} value={testoLink} onChange={(e) => prendiLink(e.target.value)} />}
              </Campo>
            )}
            {linguetta === 'categoria' && <Campo nome={tx('Categoria di Vinted')}>{(id) => <Categorie id={id} scelta={spec.categoria} cambia={(categoria) => cambia({ categoria })} />}</Campo>}
            <Campo nome={linguetta === 'prodotto' ? tx('Cosa cerchi') : tx('Deve nominare')} aiuto={linguetta === 'prodotto' ? undefined : tx('Facoltativo su Vinted. Per eBay, Subito e Wallapop serve.')}>
              {(id, d) => <Testo ref={primo} id={id} aria-describedby={d} placeholder={linguetta === 'prodotto' ? tx('Le Case della Follia') : ''} maxLength={120} value={spec.nome} onChange={(e) => cambia({ nome: e.target.value })} />}
            </Campo>
            {linguetta === 'prodotto' && (daAnnuncio === null
              ? <button type="button" className="collegamento piccolo" onClick={() => mettiDaAnnuncio('')}>{tx('Hai il link di un annuncio? Parti da quello')}</button>
              : <Campo nome={tx('Link di un annuncio')} errore={daAnnuncio.trim() && !annuncio ? tx('Non riconosco il link: va bene un annuncio di Vinted, eBay, Subito o Wallapop.') : annuncio && !annuncio.nome ? tx('Questo link non contiene il nome dell\'oggetto: scrivilo tu qui sopra.') : null}
                aiuto={annuncio?.nome ? tx('Nome preso dal link di {0}: correggilo se serve.', NOME_FONTE[annuncio.fonte]) : tx('Il nome si prende dall\'indirizzo, senza aprire il sito.')}>
                {(id, d) => <Testo id={id} aria-describedby={d} inputMode="url" placeholder={'https://www.vinted.it/items/…'} value={daAnnuncio} onChange={(e) => usaAnnuncio(e.target.value)} />}
              </Campo>)}
            {linguetta !== 'link' && <Campo nome={tx('Altri nomi')} aiuto={tx('Per esempio il titolo in inglese: basta uno dei nomi. Premi Invio dopo ognuno.')}>
              {(id, d) => <Parole id={id} descritto={d} valori={spec.altriNomi} segnaposto={tx('Mansions of Madness')} cambia={(altriNomi) => cambia({ altriNomi: altriNomi.slice(0, 8) })} />}
            </Campo>}
            <div className="due-colonne">
              <Campo nome={tx('Nome della ricerca')} aiuto={tx('Come la vuoi leggere negli avvisi.')}>{(id, d) => <Testo id={id} aria-describedby={d} maxLength={120} placeholder={spec.nome.trim() || spec.altriNomi.length || spec.categoria || spec.link ? titoloDi(spec) : ''} value={titolo} onChange={(e) => mettiTitolo(e.target.value)} />}</Campo>
              <Campo nome={nomeGruppo === null ? tx('Gruppo') : tx('Nuovo gruppo')}>{(id) => (nomeGruppo === null
                ? <span className="con-azione">
                    <select id={id} value={gruppo ?? ''} onChange={(e) => mettiGruppo(e.target.value || null)}>
                      <option value="">{tx('Nessuno')}</option>
                      {gruppi?.voci.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                    </select>
                    <button type="button" className="icona-sola" aria-label={tx('Nuovo gruppo')} title={tx('Nuovo gruppo')} onClick={() => mettiNomeGruppo('')}><Plus size={18} aria-hidden="true" /></button>
                  </span>
                : <span className="con-azione">
                    <Testo id={id} autoFocus maxLength={60} placeholder={tx('Giochi da tavolo')} value={nomeGruppo} onChange={(e) => mettiNomeGruppo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); creaGruppo(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); mettiNomeGruppo(null); } }} />
                    <Bottone piccolo tono="secondo" disabled={!nomeGruppo.trim()} carica={occupato === 'gruppo'} onClick={creaGruppo}>{tx('Crea')}</Bottone>
                    <Bottone piccolo tono="lieve" onClick={() => mettiNomeGruppo(null)}>{tx('Annulla')}</Bottone>
                  </span>)}</Campo>
            </div>
          </section>

          <section className="sezione-modulo">
            <SezioneTitolo n={2} titolo={tx('Parole')} sotto={tx('Tutte le obbligatorie, almeno una delle alternative, nessuna delle escluse.')} />
            <PerEsteso spec={spec} cambia={cambia} />
            <Campo nome={tx('Parole obbligatorie')} aiuto={tx('Devono esserci tutte.')}>{(id, d) => <Parole id={id} descritto={d} valori={spec.obbligatorie} segnaposto={tx('ITA')} cambia={(obbligatorie) => cambia({ obbligatorie: obbligatorie.slice(0, 10) })} />}</Campo>
            <Campo nome={tx('Parole alternative')} aiuto={tx('Basta una: «italiano», «ita».')}>{(id, d) => <Parole id={id} descritto={d} valori={spec.alternative} segnaposto={tx('italiano, ita')} cambia={(alternative) => cambia({ alternative: alternative.slice(0, 10) })} />}</Campo>
            <Gruppetti spec={spec} cambia={cambia} />
            <Campo nome={tx('Parole da escludere')} aiuto={tx('Valgono anche le altre lingue più comuni: «espansione» toglie anche «extension». Nella descrizione «senza espansioni» non conta.')}>
              {(id, d) => <Parole id={id} descritto={d} valori={spec.escluse} segnaposto={tx('espansione, francese')} cambia={(escluse) => cambia({ escluse })} />}
            </Campo>
            <Esclusioni spec={spec} cambia={cambia} />
            <Campo nome={tx('Variante')} aiuto={tx('Edizione, capacità, colore. Chi non la scrive passa lo stesso, con un\'etichetta.')}>
              {(id, d) => <Testo id={id} aria-describedby={d} maxLength={60} placeholder={tx('seconda edizione')} value={spec.variante} onChange={(e) => cambia({ variante: e.target.value })} />}
            </Campo>
            <fieldset className="gruppo">
              <legend>{tx('Dove cercare le parole')}</legend>
              <div className="pillole" role="radiogroup" aria-label={tx('Dove cercare le parole')}>
                {AMBITI.map((a) => <button key={a} type="button" role="radio" aria-checked={spec.ambito === a} aria-pressed={spec.ambito === a} onClick={() => cambia({ ambito: a })}>{tx(NOME_AMBITO[a])}</button>)}
              </div>
              <p className="campo-aiuto">{spec.ambito === 'titolo' ? tx('Come sempre: si guarda il titolo.') : tx('Su Vinted per la descrizione serve aprire l\'annuncio: lo faccio solo quando il titolo non basta e c\'è tempo libero, al massimo qualche pagina per giro. Su eBay la cerca eBay stesso. Su Subito arriva insieme ai risultati. Su Wallapop solo il titolo.')}</p>
            </fieldset>
            <div className="riga-interruttore"><span>{ric('Solo la frase esatta<0>Le parole del nome, in quest\'ordine</0>', <small />)}</span><Interruttore nome={tx('Solo la frase esatta')} acceso={spec.esatta} cambia={(esatta) => cambia({ esatta })} /></div>
            <Equivalenti spec={spec} cambia={cambia} />
            <div className="riga-interruttore"><span>{ric('Accetta errori di battitura<0>«Terrorsacpe» vale come «Terrorscape»</0>', <small />)}</span><Interruttore nome={tx('Accetta errori di battitura')} acceso={spec.tolleranza} cambia={(tolleranza) => cambia({ tolleranza })} /></div>
            <div className="riga-interruttore"><span>{ric('Singolare, plurale e traduzioni<0>«espansioni», «expansion»</0>', <small />)}</span><Interruttore nome={tx('Singolare, plurale e traduzioni')} acceso={spec.varianti} cambia={(varianti) => cambia({ varianti })} /></div>
          </section>

          <section className="sezione-modulo">
            <SezioneTitolo n={3} titolo={tx('Filtri comuni')} sotto={tx('Valgono per tutti i marketplace, se non li cambi qui sotto per uno solo.')} />
            <div className="due-colonne">
              <Campo nome={tx('Prezzo minimo')}>{(id) => <Euro id={id} valore={spec.prezzoDa} segnaposto={tx('Nessun limite')} cambia={(prezzoDa) => cambia({ prezzoDa })} />}</Campo>
              <Campo nome={tx('Prezzo massimo')}>{(id) => <Euro id={id} valore={spec.prezzoA} segnaposto={tx('Nessun limite')} cambia={(prezzoA) => cambia({ prezzoA })} />}</Campo>
            </div>
            <Flessibile spec={spec} cambia={cambia} />
            <Distanza spec={spec} cambia={cambia} />
            {linguetta !== 'link' && spec.fonti.includes('vinted') && <fieldset className="gruppo"><legend>{tx('Condizioni su Vinted')}</legend><div className="pillole">{CONDIZIONI.map((c) => <button key={c.id} type="button" aria-pressed={spec.condizioni.includes(c.id)} onClick={() => cambia({ condizioni: spec.condizioni.includes(c.id) ? spec.condizioni.filter((x) => x !== c.id) : [...spec.condizioni, c.id] })}>{tx(c.nome)}</button>)}</div><p className="campo-aiuto">{spec.condizioni.length ? tx('Solo quelle scelte.') : tx('Vanno bene tutte.')}</p></fieldset>}
            <div className="riga-interruttore"><span>{tx('Niente accessori, ricambi e scatole vuote')}</span><Interruttore nome={tx('Niente accessori, ricambi e scatole vuote')} acceso={spec.senzaAccessori} cambia={(senzaAccessori) => cambia({ senzaAccessori })} /></div>
            <div className="riga-interruttore"><span>{tx('Niente espansioni')}</span><Interruttore nome={tx('Niente espansioni')} acceso={spec.senzaEspansioni} cambia={(senzaEspansioni) => cambia({ senzaEspansioni })} /></div>
            <fieldset className="gruppo"><legend>{tx('Per quali annunci avvisarti')}</legend><div className="modi">{MODI.map((m) => <label key={m.id} className="modo"><input type="radio" name="modo" checked={spec.modo === m.id} onChange={() => cambia({ modo: m.id })} /><span><strong>{tx(m.nome)}</strong><small>{tx(m.spiega)}</small></span></label>)}</div></fieldset>
          </section>

          <section className="sezione-modulo">
            <SezioneTitolo n={4} titolo={tx('Marketplace')} sotto={tx('Scegli dove cercare. Ognuno può avere prezzi e regole sue.')} />
            <div className="scelte-mercato">{FONTI.map((f) => <SceltaMercato key={f} fonte={f} spec={spec} cambia={cambia} stato={statoDi(f)} io={io} serveNome={serveNome} />)}</div>
            {!spec.fonti.length && <p className="campo-errore">{tx('Scegli almeno un marketplace.')}</p>}
          </section>

          <section className="sezione-modulo">
            <SezioneTitolo n={5} titolo={tx('Avvisi')} />
            <div className="riga-interruttore"><span>{ric('Avvisi per questa ricerca<0>Spenti: gli annunci li trovi in Scoutly, senza messaggi</0>', <small />)}</span><Interruttore nome={tx('Avvisi per questa ricerca')} acceso={notifiche} cambia={mettiNotifiche} /></div>
            {notifiche && attivi.map((c) => { const I = ICONA_CANALE[c.tipo]; const si = accesi.includes(c.id); return (
              <div key={c.id} className="riga-interruttore"><span className="con-icona"><I size={18} aria-hidden="true" />{c.tipo === 'email' ? c.indirizzo : c.tipo === 'telegram' ? 'Telegram' : tr(c.etichetta)}</span>
                <Interruttore nome={tx('Avvisi su {0}', tr(c.etichetta))} acceso={si} cambia={() => mettiScelti(si ? accesi.filter((x) => x !== c.id) : [...accesi, c.id])} /></div>); })}
            {notifiche && canali && !attivi.length && <p className="campo-aiuto">{ric('Per ora gli avvisi li vedi solo qui. <0>Aggiungi Telegram, email o browser</0>', <Vai a="/impostazioni#avvisi" target="_blank" />)}</p>}
            {notifiche && attivi.length > 0 && !accesi.length && <p className="campo-aiuto">{tx('Nessun canale scelto: i nuovi annunci li trovi in Alert.')}</p>}
            {notifiche && <div className="due-colonne">
              <Campo nome={tx('Di quali annunci avvisarti')}>{(id) => <select id={id} value={avvisaSe ?? ''} onChange={(e) => mettiAvvisaSe((e.target.value || null) as typeof avvisaSe)}><option value="">{io.notifiche.soloOccasioni ? tx('Come nelle impostazioni: solo prezzi bassi') : tx('Come nelle impostazioni: tutti')}</option><option value="tutti">{tx('Tutti quelli giusti')}</option><option value="occasioni">{tx('Solo se il prezzo è basso')}</option></select>}</Campo>
              <Campo nome={tx('Importanza')}>{(id) => <select id={id} value={priorita} onChange={(e) => mettiPriorita(Number(e.target.value))}><option value={1}>{tx('Prima delle altre')}</option><option value={0}>{tx('Normale')}</option><option value={-1}>{tx('Dopo le altre')}</option></select>}</Campo>
            </div>}
            {notifiche && <SceltaUrgenza u={spec.urgenza} conEbay={spec.fonti.includes('ebay')} cambia={(u) => cambia({ urgenza: { ...spec.urgenza, ...u } })} />}
          </section>

          {leggibili.length > 0 && <section className="sezione-modulo">
            <SezioneTitolo n={6} titolo={tx('Quando guardare')} sotto={spec.fonti.includes('ebay') && spec.fonti.includes('vinted') ? tx('Vale per Vinted ed eBay; ognuno può avere un intervallo suo nelle sue regole.') : undefined} />
            <Intervallo valore={intervallo} cambia={mettiIntervallo} comeLeAltre={io.intervallo} />
            <div className="riga-interruttore"><span>{tx('Orari solo per questa ricerca')}</span><Interruttore nome={tx('Orari solo per questa ricerca')} acceso={orari !== null} cambia={(si) => mettiOrari(si ? io.orari : null)} /></div>
            {orari && <Orari scelti={orari} cambia={mettiOrari} />}
            <Riepilogo orari={orari ?? io.orari} intervallo={intervallo ?? io.intervallo} pagine={Math.max(1, leggibili.filter((r) => r.fonte === 'vinted').length)} />
          </section>}
          <button type="submit" hidden />
        </form>
        <div className="modulo-anteprima" ref={zona}>
          <div className="riepilogo-ricerca" aria-label={tx('Riepilogo')}>
            <h3>{tx('Riepilogo')}</h3>
            {comuni.length > 0 && <p>{comuni.join(', ')}</p>}
            {spec.fonti.length ? <ul>{spec.fonti.map((f) => <li key={f}><MarchioMercato fonte={f} piccolo /><span>{regoleMercato(spec, f).join(', ')}</span></li>)}</ul> : <p className="tenue">{tx('Nessun marketplace scelto.')}</p>}
            {notifiche && descriviUrgenza(spec.urgenza) && <p className="riepilogo-urgenza">🚨 {tr(descriviUrgenza(spec.urgenza))}</p>}
          </div>
          {completa && <IndicatoreQualita q={giudizio} applica={cambia} />}
          {leggibili.length || !completa ? <Anteprima stato={stato} spec={spec} rifai={anteprima} escludi={(p) => cambia({ escluse: elenco([...spec.escluse, p]) })} />
            : <div className="anteprima anteprima-vuota"><p><strong>{tx('Qui non c\'è un\'anteprima.')}</strong></p><p>{tx('Scoutly non apre Wallapop: le sue condizioni lo vietano. La ricerca si guarda dal link.')}</p></div>}
        </div>
      </div>
    </Finestra>
  );
}
