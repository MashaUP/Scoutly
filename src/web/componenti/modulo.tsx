// Nuova ricerca, o modifica di una che c'è. A sezioni: cosa cerchi, parole, filtri comuni, marketplace con le loro regole,
// avvisi, quando guardare. A destra il riepilogo e l'anteprima; si attiva solo dopo averla vista (o scegliendo di saltarla).

import { Check, ChevronDown, Link2, Search } from 'lucide-react';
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
import type { Canale, Gruppo, Io, Marketplace, Ricerca } from '../tipi.ts';
import { Anteprima, useAnteprima } from './anteprima.tsx';
import { Bottone, Campo, Euro, Finestra, Interruttore, Linguette, Parole, Testo, useAzione } from './base.tsx';
import { ICONA_CANALE } from './canali.tsx';
import { COME, MarchioMercato, StatoMercatoEtichetta, linkPer, regoleMercato } from './mercati.tsx';
import { Intervallo, Orari, Riepilogo } from './orari.tsx';

type Linguetta = 'prodotto' | 'categoria' | 'link';

const MODI: { id: Modo; nome: string; spiega: string }[] = [
  { id: 'stretto', nome: 'Solo sicuri', spiega: 'Solo priorità alta: pochi avvisi, quasi sempre giusti' },
  { id: 'equilibrato', nome: 'Equilibrato', spiega: 'Anche la priorità media: titoli in altro ordine o con un errore' },
  { id: 'ampio', nome: 'Anche i dubbi', spiega: 'Anche la priorità bassa: per le cose rare, qualche avviso in più' },
];
const AMBITI: Ambito[] = ['titolo', 'entrambi', 'descrizione'];

function Categorie({ id, scelta, cambia }: { id: string; scelta: Spec['categoria']; cambia: (c: Spec['categoria']) => void }) {
  const [q, imposta] = useState('');
  const cerca = useDeferredValue(q.trim());
  const { dati } = useDati<{ voci: { id: number; titolo: string; percorso: string }[]; complete: boolean }>(`/categorie?q=${encodeURIComponent(cerca)}`);
  const voci = dati?.voci.length ? dati.voci : cerca && dati?.complete ? [] : CATEGORIE_BASE.map((c) => ({ ...c, percorso: c.titolo }));
  if (scelta) return <p className="scelta"><Check size={18} aria-hidden="true" /><span>{scelta.titolo}</span><Bottone piccolo tono="lieve" onClick={() => cambia(null)}>Cambia</Bottone></p>;
  return (
    <div className="categorie">
      <Testo id={id} value={q} placeholder="Giochi da tavolo, felpe, cuffie…" onChange={(e) => imposta(e.target.value)} />
      <ul>{voci.slice(0, 12).map((c) => <li key={c.id}><button type="button" onClick={() => cambia({ id: c.id, titolo: c.percorso })}><strong>{c.titolo}</strong>{c.percorso !== c.titolo && <small>{c.percorso}</small>}</button></li>)}</ul>
      {dati && !dati.complete && <p className="tenue">L'elenco completo arriva con la prima lettura di Vinted.</p>}
      {!voci.length && <p className="tenue">Nessuna categoria con questo nome.</p>}
    </div>
  );
}

/** Il prezzo di un marketplace: vuoto = come le altre, oppure un numero, oppure «nessun limite» anche se le altre ne hanno uno. */
function PrezzoMercato({ nome, valore, comune, cambia }: { nome: string; valore: number | null | undefined; comune: number | null; cambia: (v: number | null | undefined) => void }) {
  const libero = valore === null && comune !== null;
  return (
    <Campo nome={nome} aiuto={valore === undefined ? (comune === null ? 'Come le altre: nessun limite' : `Come le altre: ${(comune / 100).toLocaleString('it-IT')} €`) : undefined}>
      {(id, d) => (
        <span className="prezzo-mercato">
          {libero ? <span className="tenue">Nessun limite qui</span> : <Euro id={id} descritto={d} valore={valore ?? null} segnaposto="Come le altre" cambia={(c) => cambia(c === null ? undefined : c)} />}
          {comune !== null && <label className="spunta-piccola"><input type="checkbox" checked={libero} onChange={(e) => cambia(e.target.checked ? null : undefined)} />Nessun limite qui</label>}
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
        <span className="scelta-mercato-nome"><MarchioMercato fonte={fonte} /><small>{bloccato ? 'Serve il nome di quello che cerchi' : COME[fonte]}</small></span>
        {stato && <StatoMercatoEtichetta stato={stato.statoMercato} />}
      </label>
      {dentro && (
        <div className="regole-mercato">
          <button type="button" className="apri-chiudi" aria-expanded={aperto} onClick={() => apri(!aperto)}>
            <ChevronDown size={16} aria-hidden="true" /><span>Regole per {NOME_FONTE[fonte]}: <span className="tenue">{regoleMercato(spec, fonte).join(', ')}</span></span>
          </button>
          {aperto && (
            <div className="regole-mercato-campi">
              <div className="due-colonne">
                <PrezzoMercato nome="Prezzo minimo" valore={m.prezzoDa} comune={spec.prezzoDa} cambia={(prezzoDa) => metti({ prezzoDa })} />
                <PrezzoMercato nome="Prezzo massimo" valore={m.prezzoA} comune={spec.prezzoA} cambia={(prezzoA) => metti({ prezzoA })} />
              </div>
              {CON_DESCRIZIONE.includes(fonte) && <Campo nome="Dove cercare le parole">{(id) => (
                <select id={id} value={m.ambito ?? ''} onChange={(e) => metti({ ambito: (e.target.value || undefined) as Ambito | undefined })}>
                  <option value="">Come le altre ({NOME_AMBITO[spec.ambito].toLowerCase()})</option>
                  {AMBITI.map((a) => <option key={a} value={a}>{NOME_AMBITO[a]}</option>)}
                </select>
              )}</Campo>}
              {fonte === 'ebay' && <>
                <div className="due-colonne">
                  <Campo nome="Tipo di vendita">{(id) => (
                    <select id={id} value={m.vendita ?? 'tutte'} onChange={(e) => metti({ vendita: e.target.value === 'tutte' ? undefined : e.target.value as 'asta' | 'subito' })}>
                      <option value="tutte">Aste e «Compralo subito»</option><option value="subito">Solo «Compralo subito»</option><option value="asta">Solo aste</option>
                    </select>
                  )}</Campo>
                  <Campo nome="Condizione">{(id) => (
                    <select id={id} value={m.stato ?? 'tutti'} onChange={(e) => metti({ stato: e.target.value === 'tutti' ? undefined : e.target.value as 'nuovo' | 'usato' })}>
                      <option value="tutti">Nuovo e usato</option><option value="nuovo">Solo nuovo</option><option value="usato">Solo usato</option>
                    </select>
                  )}</Campo>
                </div>
                <div className="riga-interruttore"><span>Solo oggetti che si trovano in Italia</span><Interruttore nome="Solo oggetti in Italia" acceso={m.paese === 'IT'} cambia={(si) => metti({ paese: si ? 'IT' : undefined })} /></div>
                <div className="riga-interruttore"><span>Solo con spedizione gratuita</span><Interruttore nome="Solo con spedizione gratuita" acceso={m.spedizioneGratis === true} cambia={(si) => metti({ spedizioneGratis: si || undefined })} /></div>
              </>}
              {legge && <Intervallo valore={m.intervallo ?? null} comeLeAltre={io.intervallo} cambia={(n, definitivo) => { if (definitivo || !Number.isNaN(n)) metti({ intervallo: n === null || Number.isNaN(n) ? undefined : n }); }} />}
              <div className="riga-interruttore"><span>Avvisi per gli annunci di {NOME_FONTE[fonte]}</span><Interruttore nome={`Avvisi da ${NOME_FONTE[fonte]}`} acceso={m.notifiche !== false} cambia={(si) => metti({ notifiche: si ? undefined : false })} /></div>
              {fonte === 'wallapop' && <p className="campo-aiuto">Le condizioni di Wallapop vietano di leggere il sito con programmi: Scoutly non lo apre. Prepara il link con i filtri e te lo ricorda nel riepilogo del giorno.</p>}
            </div>
          )}
          {link && fonte === 'wallapop' && <a className="link-mercato" href={link} target="_blank" rel="noreferrer noopener"><Link2 size={15} aria-hidden="true" />Apri la ricerca su Wallapop</a>}
          {fonte === 'telegram' && stato && !['attivo', 'in_esecuzione', 'in_pausa'].includes(stato.statoMercato) && <p className="campo-aiuto">{stato.motivo ?? 'I gruppi Telegram non sono pronti.'} Si fa in Impostazioni › Marketplace › Gruppi Telegram: la ricerca intanto si salva così.</p>}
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
      <div className="riga-interruttore"><span>Avvisi urgenti<small>Passano anche le ore di silenzio e la pausa, vanno prima degli altri e si ripetono finché non li vedi</small></span><Interruttore nome="Avvisi urgenti" acceso={u.attiva} cambia={(attiva) => cambia({ attiva })} /></div>
      {u.attiva && (
        <fieldset className="urgenza-dettagli">
          <legend>Quando è urgente</legend>
          <label className="scelta-radio"><input type="radio" name={`${id}-quando`} checked={u.sempre} onChange={() => cambia({ sempre: true })} />Ogni annuncio di questa ricerca</label>
          <label className="scelta-radio"><input type="radio" name={`${id}-quando`} checked={!u.sempre} onChange={() => cambia({ sempre: false })} />Solo se…</label>
          {!u.sempre && (
            <div className="urgenza-condizioni">
              <Campo nome="Contiene una di queste parole" aiuto="Nel titolo o nella descrizione letta. «Senza …» non conta.">{(i, d) => <Parole id={i} descritto={d} valori={u.parole} segnaposto="jaws of the lion, prima edizione" cambia={(parole) => cambia({ parole: parole.slice(0, 10) })} />}</Campo>
              <Campo nome="Costa al massimo">{(i) => <Euro id={i} valore={u.prezzoSotto} segnaposto="Nessun limite" cambia={(prezzoSotto) => cambia({ prezzoSotto })} />}</Campo>
              <label className="spunta-piccola"><input type="checkbox" checked={u.prezzoBasso} onChange={(e) => cambia({ prezzoBasso: e.target.checked })} />È un prezzo basso per questa ricerca{conEbay ? ' (mai su eBay)' : ''}</label>
              {condizioni >= 2 && <label className="campo-in-riga">Con più condizioni
                <select value={u.tutte ? 'tutte' : 'una'} onChange={(e) => cambia({ tutte: e.target.value === 'tutte' })}><option value="tutte">servono tutte</option><option value="una">ne basta una</option></select></label>}
              {condizioni === 0 && <p className="campo-errore">Scegli almeno una condizione, oppure «Ogni annuncio».</p>}
            </div>
          )}
          <div className="urgenza-ripeti">
            <label>Invia <input type="number" inputMode="numeric" min={LIMITI_URGENZA.volte[0]} max={LIMITI_URGENZA.volte[1]} value={u.volte} onChange={(e) => cambia({ volte: numero(e.target.value, LIMITI_URGENZA.volte, u.volte) })} aria-describedby={`${id}-ripeti`} /> volte</label>
            <label>ogni <input type="number" inputMode="numeric" min={LIMITI_URGENZA.ogniMin[0]} max={LIMITI_URGENZA.ogniMin[1]} value={u.ogniMin} onChange={(e) => cambia({ ogniMin: numero(e.target.value, LIMITI_URGENZA.ogniMin, u.ogniMin) })} aria-describedby={`${id}-ripeti`} /> minuti</label>
          </div>
          <p className="campo-aiuto" id={`${id}-ripeti`}>Su Telegram e nel browser, in tutto da 1 a 10 volte. Smette quando premi «Visto», apri l'annuncio in Scoutly, lo salvi o lo segni «Non c'entra». L'email parte una volta sola, subito.</p>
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
  const guardata = (stato.fase === 'pronta' && coperta(stato.spec, spec)) || stato.fase === 'fallita' || !leggibili.length;
  const attivi = (canali?.voci ?? []).filter((c) => c.stato === 'attivo');
  const accesi = scelti ?? attivi.filter((c) => c.diSerie).map((c) => c.id);
  const statoDi = (f: Fonte): Marketplace | undefined => mercati?.voci.find((x) => x.id === f);

  const anteprima = (): void => { chiedi(spec); setTimeout(() => zona.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60); };
  const salva = (): void => void fai('salva', async () => {
    const corpo = { spec, titolo, orari, intervallo, canali: scelti, gruppo, notifiche };
    const { id } = ricerca ? await api<{ id: string }>(`/ricerche/${ricerca.id}`, 'PUT', corpo) : await api<{ id: string }>('/ricerche', 'POST', corpo);
    aggiorna();
    chiudi();
    vai(`/ricerche/${id}`);
  }, ricerca ? 'Ricerca aggiornata' : 'Ricerca attivata');
  const [nomeGruppo, mettiNomeGruppo] = useState<string | null>(null);
  const creaGruppo = (): void => {
    const nome = nomeGruppo?.trim();
    if (nome) void fai('gruppo', async () => { const { id } = await api<{ id: string }>('/gruppi', 'POST', { nome }); aggiorna('/gruppi'); mettiGruppo(id); mettiNomeGruppo(null); }, 'Gruppo creato');
  };

  return (
    <Finestra titolo={ricerca ? 'Modifica la ricerca' : 'Nuova ricerca'} chiudi={chiudi} larga piede={
      <>
        {!guardata && completa && <Bottone tono="lieve" carica={occupato === 'salva'} onClick={salva}>{ricerca ? 'Salva senza anteprima' : 'Attiva senza anteprima'}</Bottone>}
        {guardata ? <Bottone tono="primo" icona={Check} disabled={!completa} carica={occupato === 'salva'} onClick={salva}>{ricerca ? 'Salva le modifiche' : 'Attiva la ricerca'}</Bottone>
          : <Bottone tono="primo" icona={Search} disabled={!completa} carica={stato.fase === 'attesa'} onClick={anteprima}>{stato.fase === 'pronta' ? 'Aggiorna l\'anteprima' : 'Mostra l\'anteprima'}</Bottone>}
      </>
    }>
      <div className="modulo">
        <form className="modulo-campi" onSubmit={(e) => { e.preventDefault(); if (!completa) return; if (guardata) salva(); else anteprima(); }}>
          <section className="sezione-modulo" aria-labelledby="s1">
            <SezioneTitolo n={1} titolo="Cosa cerchi" />
            <Linguette nome="Come cercare" voci={[{ id: 'prodotto', nome: 'Prodotto' }, { id: 'categoria', nome: 'Categoria' }, { id: 'link', nome: 'Link Vinted' }]} scelta={linguetta} cambia={cambiaLinguetta} />
            {linguetta === 'link' && (
              <Campo nome="Link di una ricerca Vinted" aiuto={letto?.ok ? `Letto: ${riassumiLink(letto.richiesta)}${letto.ignorati.length ? `. Non ho capito: ${letto.ignorati.join(', ')}` : ''}` : 'Su Vinted scegli marca, taglia e prezzo, poi copia l\'indirizzo della pagina e incollalo qui.'} errore={letto && !letto.ok ? letto.motivo : null}>
                {(id, d) => <Testo id={id} aria-describedby={d} inputMode="url" placeholder="https://www.vinted.it/catalog?…" value={testoLink} onChange={(e) => prendiLink(e.target.value)} />}
              </Campo>
            )}
            {linguetta === 'categoria' && <Campo nome="Categoria di Vinted">{(id) => <Categorie id={id} scelta={spec.categoria} cambia={(categoria) => cambia({ categoria })} />}</Campo>}
            <Campo nome={linguetta === 'prodotto' ? 'Cosa cerchi' : 'Deve nominare'} aiuto={linguetta === 'prodotto' ? undefined : 'Facoltativo su Vinted. Per eBay, Subito e Wallapop serve.'}>
              {(id, d) => <Testo ref={primo} id={id} aria-describedby={d} placeholder={linguetta === 'prodotto' ? 'Le Case della Follia' : ''} maxLength={120} value={spec.nome} onChange={(e) => cambia({ nome: e.target.value })} />}
            </Campo>
            {linguetta === 'prodotto' && (daAnnuncio === null
              ? <button type="button" className="collegamento piccolo" onClick={() => mettiDaAnnuncio('')}>Hai il link di un annuncio? Parti da quello</button>
              : <Campo nome="Link di un annuncio" errore={daAnnuncio.trim() && !annuncio ? 'Non riconosco il link: va bene un annuncio di Vinted, eBay, Subito o Wallapop.' : annuncio && !annuncio.nome ? 'Questo link non contiene il nome dell\'oggetto: scrivilo tu qui sopra.' : null}
                aiuto={annuncio?.nome ? `Nome preso dal link di ${NOME_FONTE[annuncio.fonte]}: correggilo se serve.` : 'Il nome si prende dall\'indirizzo, senza aprire il sito.'}>
                {(id, d) => <Testo id={id} aria-describedby={d} inputMode="url" placeholder="https://www.vinted.it/items/…" value={daAnnuncio} onChange={(e) => usaAnnuncio(e.target.value)} />}
              </Campo>)}
            {linguetta !== 'link' && <Campo nome="Altri nomi" aiuto="Per esempio il titolo in inglese: basta uno dei nomi. Premi Invio dopo ognuno.">
              {(id, d) => <Parole id={id} descritto={d} valori={spec.altriNomi} segnaposto="Mansions of Madness" cambia={(altriNomi) => cambia({ altriNomi: altriNomi.slice(0, 8) })} />}
            </Campo>}
            <div className="due-colonne">
              <Campo nome="Nome della ricerca" aiuto="Come la vuoi leggere negli avvisi.">{(id, d) => <Testo id={id} aria-describedby={d} maxLength={120} placeholder={titoloDi(spec)} value={titolo} onChange={(e) => mettiTitolo(e.target.value)} />}</Campo>
              <Campo nome={nomeGruppo === null ? 'Gruppo' : 'Nuovo gruppo'}>{(id) => (nomeGruppo === null
                ? <span className="con-azione">
                    <select id={id} value={gruppo ?? ''} onChange={(e) => mettiGruppo(e.target.value || null)}>
                      <option value="">Nessun gruppo</option>
                      {gruppi?.voci.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                    </select>
                    <Bottone piccolo tono="lieve" onClick={() => mettiNomeGruppo('')}>Nuovo</Bottone>
                  </span>
                : <span className="con-azione">
                    <Testo id={id} autoFocus maxLength={60} placeholder="Giochi da tavolo" value={nomeGruppo} onChange={(e) => mettiNomeGruppo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); creaGruppo(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); mettiNomeGruppo(null); } }} />
                    <Bottone piccolo tono="secondo" disabled={!nomeGruppo.trim()} carica={occupato === 'gruppo'} onClick={creaGruppo}>Crea</Bottone>
                    <Bottone piccolo tono="lieve" onClick={() => mettiNomeGruppo(null)}>Annulla</Bottone>
                  </span>)}</Campo>
            </div>
          </section>

          <section className="sezione-modulo">
            <SezioneTitolo n={2} titolo="Parole" sotto="Tutte le obbligatorie, almeno una delle alternative, nessuna delle escluse." />
            <Campo nome="Parole obbligatorie" aiuto="Devono esserci tutte.">{(id, d) => <Parole id={id} descritto={d} valori={spec.obbligatorie} segnaposto="ITA" cambia={(obbligatorie) => cambia({ obbligatorie: obbligatorie.slice(0, 10) })} />}</Campo>
            <Campo nome="Parole alternative" aiuto="Basta una: «italiano», «ita».">{(id, d) => <Parole id={id} descritto={d} valori={spec.alternative} segnaposto="italiano, ita" cambia={(alternative) => cambia({ alternative: alternative.slice(0, 10) })} />}</Campo>
            <Campo nome="Parole da escludere" aiuto="Valgono anche le altre lingue più comuni: «espansione» toglie anche «extension». Nella descrizione «senza espansioni» non conta.">
              {(id, d) => <Parole id={id} descritto={d} valori={spec.escluse} segnaposto="espansione, francese" cambia={(escluse) => cambia({ escluse })} />}
            </Campo>
            <Campo nome="Variante" aiuto="Edizione, capacità, colore. Chi non la scrive passa lo stesso, con un'etichetta.">
              {(id, d) => <Testo id={id} aria-describedby={d} maxLength={60} placeholder="seconda edizione" value={spec.variante} onChange={(e) => cambia({ variante: e.target.value })} />}
            </Campo>
            <fieldset className="gruppo">
              <legend>Dove cercare le parole</legend>
              <div className="pillole" role="radiogroup" aria-label="Dove cercare le parole">
                {AMBITI.map((a) => <button key={a} type="button" role="radio" aria-checked={spec.ambito === a} aria-pressed={spec.ambito === a} onClick={() => cambia({ ambito: a })}>{NOME_AMBITO[a]}</button>)}
              </div>
              <p className="campo-aiuto">{spec.ambito === 'titolo' ? 'Come sempre: si guarda il titolo.' : 'Su Vinted per la descrizione serve aprire l\'annuncio: lo faccio solo quando il titolo non basta e c\'è tempo libero, al massimo qualche pagina per giro. Su eBay la cerca eBay stesso. Su Subito arriva insieme ai risultati. Su Wallapop solo il titolo.'}</p>
            </fieldset>
            <div className="riga-interruttore"><span>Solo la frase esatta<small>Le parole del nome, in quest'ordine</small></span><Interruttore nome="Solo la frase esatta" acceso={spec.esatta} cambia={(esatta) => cambia({ esatta })} /></div>
            <div className="riga-interruttore"><span>Accetta errori di battitura<small>«Terrorsacpe» vale come «Terrorscape»</small></span><Interruttore nome="Accetta errori di battitura" acceso={spec.tolleranza} cambia={(tolleranza) => cambia({ tolleranza })} /></div>
            <div className="riga-interruttore"><span>Singolare, plurale e traduzioni<small>«espansioni», «expansion»</small></span><Interruttore nome="Singolare, plurale e traduzioni" acceso={spec.varianti} cambia={(varianti) => cambia({ varianti })} /></div>
          </section>

          <section className="sezione-modulo">
            <SezioneTitolo n={3} titolo="Filtri comuni" sotto="Valgono per tutti i marketplace, se non li cambi qui sotto per uno solo." />
            <div className="due-colonne">
              <Campo nome="Prezzo minimo">{(id) => <Euro id={id} valore={spec.prezzoDa} segnaposto="Nessun limite" cambia={(prezzoDa) => cambia({ prezzoDa })} />}</Campo>
              <Campo nome="Prezzo massimo">{(id) => <Euro id={id} valore={spec.prezzoA} segnaposto="Nessun limite" cambia={(prezzoA) => cambia({ prezzoA })} />}</Campo>
            </div>
            {linguetta !== 'link' && spec.fonti.includes('vinted') && <fieldset className="gruppo"><legend>Condizioni su Vinted</legend><div className="pillole">{CONDIZIONI.map((c) => <button key={c.id} type="button" aria-pressed={spec.condizioni.includes(c.id)} onClick={() => cambia({ condizioni: spec.condizioni.includes(c.id) ? spec.condizioni.filter((x) => x !== c.id) : [...spec.condizioni, c.id] })}>{c.nome}</button>)}</div><p className="campo-aiuto">{spec.condizioni.length ? 'Solo quelle scelte.' : 'Vanno bene tutte.'}</p></fieldset>}
            <div className="riga-interruttore"><span>Niente accessori, ricambi e scatole vuote</span><Interruttore nome="Niente accessori, ricambi e scatole vuote" acceso={spec.senzaAccessori} cambia={(senzaAccessori) => cambia({ senzaAccessori })} /></div>
            <div className="riga-interruttore"><span>Niente espansioni</span><Interruttore nome="Niente espansioni" acceso={spec.senzaEspansioni} cambia={(senzaEspansioni) => cambia({ senzaEspansioni })} /></div>
            <fieldset className="gruppo"><legend>Per quali annunci avvisarti</legend><div className="modi">{MODI.map((m) => <label key={m.id} className="modo"><input type="radio" name="modo" checked={spec.modo === m.id} onChange={() => cambia({ modo: m.id })} /><span><strong>{m.nome}</strong><small>{m.spiega}</small></span></label>)}</div></fieldset>
          </section>

          <section className="sezione-modulo">
            <SezioneTitolo n={4} titolo="Marketplace" sotto="Scegli dove cercare. Ognuno può avere prezzi e regole sue." />
            <div className="scelte-mercato">{FONTI.map((f) => <SceltaMercato key={f} fonte={f} spec={spec} cambia={cambia} stato={statoDi(f)} io={io} serveNome={serveNome} />)}</div>
            {!spec.fonti.length && <p className="campo-errore">Scegli almeno un marketplace.</p>}
          </section>

          <section className="sezione-modulo">
            <SezioneTitolo n={5} titolo="Avvisi" />
            <div className="riga-interruttore"><span>Avvisi per questa ricerca<small>Spenti: gli annunci li trovi in Scoutly, senza messaggi</small></span><Interruttore nome="Avvisi per questa ricerca" acceso={notifiche} cambia={mettiNotifiche} /></div>
            {notifiche && attivi.map((c) => { const I = ICONA_CANALE[c.tipo]; const si = accesi.includes(c.id); return (
              <div key={c.id} className="riga-interruttore"><span className="con-icona"><I size={18} aria-hidden="true" />{c.tipo === 'email' ? c.indirizzo : c.tipo === 'telegram' ? 'Telegram' : c.etichetta}</span>
                <Interruttore nome={`Avvisi su ${c.etichetta}`} acceso={si} cambia={() => mettiScelti(si ? accesi.filter((x) => x !== c.id) : [...accesi, c.id])} /></div>); })}
            {notifiche && canali && !attivi.length && <p className="campo-aiuto">Per ora gli avvisi li vedi solo qui. <Vai a="/impostazioni#avvisi" target="_blank">Aggiungi Telegram, email o browser</Vai></p>}
            {notifiche && attivi.length > 0 && !accesi.length && <p className="campo-aiuto">Nessun canale scelto: i nuovi annunci li trovi in Alert.</p>}
            {notifiche && <SceltaUrgenza u={spec.urgenza} conEbay={spec.fonti.includes('ebay')} cambia={(u) => cambia({ urgenza: { ...spec.urgenza, ...u } })} />}
          </section>

          {leggibili.length > 0 && <section className="sezione-modulo">
            <SezioneTitolo n={6} titolo="Quando guardare" sotto={spec.fonti.includes('ebay') && spec.fonti.includes('vinted') ? 'Vale per Vinted ed eBay; ognuno può avere un intervallo suo nelle sue regole.' : undefined} />
            <Intervallo valore={intervallo} cambia={mettiIntervallo} comeLeAltre={io.intervallo} />
            <div className="riga-interruttore"><span>Orari solo per questa ricerca</span><Interruttore nome="Orari solo per questa ricerca" acceso={orari !== null} cambia={(si) => mettiOrari(si ? io.orari : null)} /></div>
            {orari && <Orari scelti={orari} cambia={mettiOrari} />}
            <Riepilogo orari={orari ?? io.orari} intervallo={intervallo ?? io.intervallo} pagine={Math.max(1, leggibili.filter((r) => r.fonte === 'vinted').length)} />
          </section>}
          <button type="submit" hidden />
        </form>
        <div className="modulo-anteprima" ref={zona}>
          <div className="riepilogo-ricerca" aria-label="Riepilogo">
            <h3>Riepilogo</h3>
            {spec.fonti.length ? <ul>{spec.fonti.map((f) => <li key={f}><MarchioMercato fonte={f} piccolo /><span>{regoleMercato(spec, f).join(', ')}</span></li>)}</ul> : <p className="tenue">Nessun marketplace scelto.</p>}
            {notifiche && descriviUrgenza(spec.urgenza) && <p className="riepilogo-urgenza">🚨 {descriviUrgenza(spec.urgenza)}</p>}
          </div>
          {leggibili.length || !completa ? <Anteprima stato={stato} spec={spec} rifai={anteprima} escludi={(p) => cambia({ escluse: elenco([...spec.escluse, p]) })} />
            : <div className="anteprima anteprima-vuota"><p><strong>Qui non c'è un'anteprima.</strong></p><p>Scoutly non apre Wallapop: le sue condizioni lo vietano. La ricerca si guarda dal link.</p></div>}
        </div>
      </div>
    </Finestra>
  );
}
