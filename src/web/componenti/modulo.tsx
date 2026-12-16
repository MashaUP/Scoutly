// Nuova ricerca, o modifica di una che c'è. Prima le regole, poi l'anteprima, poi si attiva.

import { ChevronDown, Check, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { coperta, richiesteDi, titoloDi } from '../../condiviso/richieste.ts';
import { elenco } from '../../condiviso/testo.ts';
import { CATEGORIE_BASE, CONDIZIONI, SPEC_VUOTA, type Modo, type Spec } from '../../condiviso/tipi.ts';
import { leggiLinkVinted, riassumiLink } from '../../condiviso/vinted-url.ts';
import { aggiorna, api, useDati } from '../rete.ts';
import { Vai, vai } from '../percorso.tsx';
import type { Canale, Io, Ricerca } from '../tipi.ts';
import { Anteprima, useAnteprima } from './anteprima.tsx';
import { Bottone, Campo, Euro, Finestra, Interruttore, Linguette, Parole, Testo, useAzione } from './base.tsx';
import { ICONA_CANALE } from './canali.tsx';
import { Intervallo, Orari, Riepilogo } from './orari.tsx';

type Linguetta = 'prodotto' | 'categoria' | 'link';

const MODI: { id: Modo; nome: string; spiega: string }[] = [
  { id: 'stretto', nome: 'Solo sicuri', spiega: 'Pochi avvisi, quasi sempre giusti' },
  { id: 'equilibrato', nome: 'Equilibrato', spiega: 'Anche i titoli scritti in altro ordine o con un errore' },
  { id: 'ampio', nome: 'Anche i dubbi', spiega: 'Per le cose rare: qualche avviso in più' },
];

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

export function Modulo({ io, partenza = {}, ricerca, chiudi }: { io: Io; partenza?: Partial<Spec>; ricerca?: Ricerca; chiudi: () => void }) {
  const [spec, imposta] = useState<Spec>(() => ({ ...SPEC_VUOTA, ...partenza, ...(ricerca?.spec ?? {}) }));
  const [titolo, mettiTitolo] = useState(ricerca && ricerca.titolo !== titoloDi(ricerca.spec) ? ricerca.titolo : '');
  const [orari, mettiOrari] = useState<number[] | null>(ricerca?.orari ?? null);
  const [intervallo, mettiIntervallo] = useState<number | null>(ricerca?.intervallo ?? null);
  const [scelti, mettiScelti] = useState<string[] | null>(ricerca?.canali.length ? ricerca.canali : null);
  const [linguetta, mettiLinguetta] = useState<Linguetta>(spec.link ? 'link' : spec.categoria ? 'categoria' : 'prodotto');
  const [testoLink, mettiLink] = useState(spec.link ?? '');
  const [altre, mettiAltre] = useState(() => Boolean(spec.escluse.length || spec.obbligatorie.length || spec.variante || spec.condizioni.length || spec.prezzoDa !== null));
  const { stato, chiedi } = useAnteprima();
  const { occupato, fai } = useAzione();
  const { dati: canali } = useDati<{ voci: Canale[] }>('/canali');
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

  const completa = Boolean(spec.nome.trim() || elenco(spec.altriNomi).length || spec.link || spec.categoria) && (linguetta !== 'link' || letto?.ok === true) && spec.fonti.length > 0 && !Number.isNaN(intervallo);
  const conVinted = richiesteDi(spec).length > 0;
  const guardata = (stato.fase === 'pronta' && coperta(stato.spec, spec)) || stato.fase === 'fallita' || !conVinted;
  const attivi = (canali?.voci ?? []).filter((c) => c.stato === 'attivo');
  const accesi = scelti ?? attivi.filter((c) => c.diSerie).map((c) => c.id);

  const anteprima = (): void => { chiedi(spec); setTimeout(() => zona.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60); };
  const salva = (): void => void fai('salva', async () => {
    const corpo = { spec, titolo, orari, intervallo, canali: scelti };
    const { id } = ricerca ? await api<{ id: string }>(`/ricerche/${ricerca.id}`, 'PUT', corpo) : await api<{ id: string }>('/ricerche', 'POST', corpo);
    aggiorna();
    chiudi();
    vai(`/ricerche/${id}`);
  }, ricerca ? 'Ricerca aggiornata' : 'Ricerca attivata');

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
          <Linguette nome="Come cercare" voci={[{ id: 'prodotto', nome: 'Prodotto' }, { id: 'categoria', nome: 'Categoria' }, { id: 'link', nome: 'Link' }]} scelta={linguetta} cambia={cambiaLinguetta} />

          {linguetta === 'link' && (
            <Campo nome="Link di una ricerca Vinted" aiuto={letto?.ok ? `Letto: ${riassumiLink(letto.richiesta)}${letto.ignorati.length ? `. Non ho capito: ${letto.ignorati.join(', ')}` : ''}` : 'Su Vinted scegli marca, taglia e prezzo, poi copia l\'indirizzo della pagina e incollalo qui.'} errore={letto && !letto.ok ? letto.motivo : null}>
              {(id, d) => <Testo id={id} aria-describedby={d} inputMode="url" placeholder="https://www.vinted.it/catalog?…" value={testoLink} onChange={(e) => prendiLink(e.target.value)} />}
            </Campo>
          )}
          {linguetta === 'categoria' && <Campo nome="Categoria">{(id) => <Categorie id={id} scelta={spec.categoria} cambia={(categoria) => cambia({ categoria })} />}</Campo>}
          <Campo nome={linguetta === 'prodotto' ? 'Cosa cerchi' : 'Deve nominare'} aiuto={linguetta === 'prodotto' ? undefined : 'Facoltativo. Se lo lasci vuoto ti segnalo tutto quello che rispetta i filtri.'}>
            {(id, d) => <Testo ref={primo} id={id} aria-describedby={d} placeholder={linguetta === 'prodotto' ? 'Le Case della Follia' : ''} maxLength={120} value={spec.nome} onChange={(e) => cambia({ nome: e.target.value })} />}
          </Campo>
          {linguetta !== 'link' && <Campo nome="Altri nomi" aiuto="Per esempio il titolo in inglese. Premi Invio dopo ognuno.">
            {(id, d) => <Parole id={id} descritto={d} valori={spec.altriNomi} segnaposto="Mansions of Madness" cambia={(altriNomi) => cambia({ altriNomi: altriNomi.slice(0, 8) })} />}
          </Campo>}
          <Campo nome="Prezzo massimo">{(id) => <Euro id={id} valore={spec.prezzoA} segnaposto="Nessun limite" cambia={(prezzoA) => cambia({ prezzoA })} />}</Campo>

          <fieldset className="gruppo">
            <legend>Dove</legend>
            <label className="spunta"><input type="checkbox" checked={spec.fonti.includes('vinted')} onChange={(e) => cambia({ fonti: e.target.checked ? ['vinted', ...spec.fonti.filter((f) => f !== 'vinted')] : spec.fonti.filter((f) => f !== 'vinted') })} /><span>Vinted<small>Guarda da solo negli orari scelti</small></span></label>
            <label className="spunta"><input type="checkbox" disabled={linguetta === 'link' && !spec.nome} checked={spec.fonti.includes('subito')} onChange={(e) => cambia({ fonti: e.target.checked ? [...spec.fonti, 'subito'] : spec.fonti.filter((f) => f !== 'subito') })} /><span>Subito<small>Controlla gli avvisi email che gli inoltri. <Vai a="/impostazioni#subito" target="_blank">Come si collega</Vai></small></span></label>
            {!spec.fonti.length && <p className="campo-errore">Scegli almeno un marketplace.</p>}
          </fieldset>

          <button type="button" className="apri-chiudi" aria-expanded={altre} onClick={() => mettiAltre(!altre)}><ChevronDown size={18} aria-hidden="true" />Altre regole</button>
          {altre && (
            <div className="altre">
              <Campo nome="Parole da escludere" aiuto="Vale anche per le altre lingue più comuni: «espansione» toglie anche «extension».">
                {(id, d) => <Parole id={id} descritto={d} valori={spec.escluse} segnaposto="espansione, francese" cambia={(escluse) => cambia({ escluse })} />}
              </Campo>
              <Campo nome="Parole obbligatorie">{(id) => <Parole id={id} valori={spec.obbligatorie} segnaposto="ITA" cambia={(obbligatorie) => cambia({ obbligatorie: obbligatorie.slice(0, 10) })} />}</Campo>
              <Campo nome="Variante" aiuto="Edizione, capacità, colore. Chi non la scrive passa lo stesso, con un'etichetta.">
                {(id, d) => <Testo id={id} aria-describedby={d} maxLength={60} placeholder="seconda edizione" value={spec.variante} onChange={(e) => cambia({ variante: e.target.value })} />}
              </Campo>
              <Campo nome="Prezzo minimo">{(id) => <Euro id={id} valore={spec.prezzoDa} segnaposto="Nessun limite" cambia={(prezzoDa) => cambia({ prezzoDa })} />}</Campo>
              {linguetta !== 'link' && <fieldset className="gruppo"><legend>Condizioni</legend><div className="pillole">{CONDIZIONI.map((c) => <button key={c.id} type="button" aria-pressed={spec.condizioni.includes(c.id)} onClick={() => cambia({ condizioni: spec.condizioni.includes(c.id) ? spec.condizioni.filter((x) => x !== c.id) : [...spec.condizioni, c.id] })}>{c.nome}</button>)}</div><p className="campo-aiuto">{spec.condizioni.length ? 'Solo quelle scelte.' : 'Vanno bene tutte.'}</p></fieldset>}
              <div className="riga-interruttore"><span>Niente accessori, ricambi e scatole vuote</span><Interruttore nome="Niente accessori, ricambi e scatole vuote" acceso={spec.senzaAccessori} cambia={(senzaAccessori) => cambia({ senzaAccessori })} /></div>
              <div className="riga-interruttore"><span>Niente espansioni</span><Interruttore nome="Niente espansioni" acceso={spec.senzaEspansioni} cambia={(senzaEspansioni) => cambia({ senzaEspansioni })} /></div>
              <fieldset className="gruppo"><legend>Quando avvisarti</legend><div className="modi">{MODI.map((m) => <label key={m.id} className="modo"><input type="radio" name="modo" checked={spec.modo === m.id} onChange={() => cambia({ modo: m.id })} /><span><strong>{m.nome}</strong><small>{m.spiega}</small></span></label>)}</div></fieldset>
              <Campo nome="Nome della ricerca" aiuto="Come la vuoi leggere negli avvisi.">{(id, d) => <Testo id={id} aria-describedby={d} maxLength={120} placeholder={titoloDi(spec)} value={titolo} onChange={(e) => mettiTitolo(e.target.value)} />}</Campo>
            </div>
          )}

          <fieldset className="gruppo">
            <legend>Dove avvisarti</legend>
            {attivi.map((c) => { const I = ICONA_CANALE[c.tipo]; const si = accesi.includes(c.id); return (
              <div key={c.id} className="riga-interruttore"><span className="con-icona"><I size={18} aria-hidden="true" />{c.tipo === 'email' ? c.indirizzo : c.tipo === 'telegram' ? 'Telegram' : c.etichetta}</span>
                <Interruttore nome={`Avvisi su ${c.etichetta}`} acceso={si} cambia={() => mettiScelti(si ? accesi.filter((x) => x !== c.id) : [...accesi, c.id])} /></div>); })}
            {canali && !attivi.length && <p className="campo-aiuto">Per ora gli avvisi li vedi solo qui. <Vai a="/impostazioni#avvisi" target="_blank">Aggiungi Telegram, email o browser</Vai></p>}
            {attivi.length > 0 && !accesi.length && <p className="campo-aiuto">Nessun avviso: i nuovi annunci li trovi in Alert.</p>}
          </fieldset>
          {spec.fonti.includes('vinted') && <fieldset className="gruppo">
            <legend>Quando guardare</legend>
            <Intervallo valore={intervallo} cambia={mettiIntervallo} comeLeAltre={io.intervallo} />
            <div className="riga-interruttore"><span>Orari solo per questa ricerca</span><Interruttore nome="Orari solo per questa ricerca" acceso={orari !== null} cambia={(si) => mettiOrari(si ? io.orari : null)} /></div>
            {orari && <Orari scelti={orari} cambia={mettiOrari} />}
            <Riepilogo orari={orari ?? io.orari} intervallo={intervallo ?? io.intervallo} pagine={Math.max(1, richiesteDi(spec).length)} />
          </fieldset>}
          <button type="submit" hidden />
        </form>
        <div className="modulo-anteprima" ref={zona}>
          {conVinted || !completa ? <Anteprima stato={stato} spec={spec} rifai={anteprima} escludi={(p) => { cambia({ escluse: elenco([...spec.escluse, p]) }); mettiAltre(true); }} />
            : <div className="anteprima anteprima-vuota"><p><strong>Su Subito non c'è un'anteprima.</strong></p><p>Scoutly non apre quel sito: legge solo gli avvisi email che gli inoltri.</p></div>}
        </div>
      </div>
    </Finestra>
  );
}
