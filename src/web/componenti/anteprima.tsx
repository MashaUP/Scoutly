// L'anteprima: cosa troverebbe la ricerca adesso, prima di attivarla. Le regole si possono ritoccare e i numeri cambiano subito.

import { Eye, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { conta, giudicaPer, nomiDi, parolePerEscludere } from '../../condiviso/confronto.ts';
import type { Misura } from '../../condiviso/qualita.ts';
import { famiglia } from '../../condiviso/lessico.ts';
import { coperta, richiesteDi } from '../../condiviso/richieste.ts';
import { NOME_FONTE, type AnnuncioLetto, type Corrispondenza, type Fonte, type Giudizio, type Spec } from '../../condiviso/tipi.ts';
import { quanti } from '../date.ts';
import { api, type Errore } from '../rete.ts';
import { Impara, RigaAnteprima } from './annuncio.tsx';
import { Bottone } from './base.tsx';
import { insieme, numero, ric, tr, tx } from '../lingua.ts';
import { regole } from '../riassunto.ts';
import { MarchioMercato } from './mercati.tsx';

type Letto = AnnuncioLetto & { fonte: Fonte };
type Saltata = { fonte: Fonte; motivo: string };
type Pagina = { fonte: Fonte; bene: boolean; annunci: number; totale: number | null; ms: number | null; errore: string | null };
type Letta = { annunci: Letto[]; letture: Pagina[]; durataMs: number; totale: number; filtri: { chiave: string; nome: string }[]; note: string[]; parziale: string | null; saltate: Saltata[] };
export type Fase =
  | { fase: 'nessuna' }
  | { fase: 'attesa'; spec: Spec; mancano: number }
  | ({ fase: 'pronta'; spec: Spec } & Letta)
  | { fase: 'fallita'; spec: Spec; errore: string };

/** Chiede l'anteprima e aspetta che il lettore arrivi al suo turno. */
export function useAnteprima(): { stato: Fase; chiedi: (s: Spec) => void; azzera: () => void } {
  const [stato, imposta] = useState<Fase>({ fase: 'nessuna' });
  const [richiesta, mettiRichiesta] = useState<{ spec: Spec } | null>(null);

  useEffect(() => {
    if (!richiesta) return undefined;
    const stop = new AbortController();
    const { spec } = richiesta;
    const partenza = performance.now();
    const pausa = (ms: number): Promise<void> => new Promise((r) => { const t = setTimeout(r, ms); stop.signal.addEventListener('abort', () => clearTimeout(t)); });
    const giro = async (): Promise<void> => {
      const { letture, attesa, saltate } = await api<{ letture: string[]; attesa: number; saltate: Saltata[] }>('/anteprima', 'POST', { spec }, stop.signal);
      if (!letture.length) { imposta({ fase: 'pronta', spec, annunci: [], letture: [], durataMs: 0, totale: 0, filtri: [], note: [], parziale: null, saltate }); return; }
      imposta({ fase: 'attesa', spec, mancano: attesa });
      for (;;) {
        const r = await api<{ stato: string; attesa?: number; errore?: string } & Partial<Letta>>(`/anteprima?ids=${letture.join(',')}`, 'GET', undefined, stop.signal);
        if (r.stato === 'pronta') { imposta({ fase: 'pronta', spec, annunci: r.annunci!, letture: r.letture ?? [], durataMs: performance.now() - partenza, totale: r.totale!, filtri: r.filtri!, note: r.note!, parziale: r.parziale ?? null, saltate }); return; }
        if (r.stato === 'fallita') { imposta({ fase: 'fallita', spec, errore: r.errore! }); return; }
        imposta({ fase: 'attesa', spec, mancano: r.attesa ?? 0 });
        await pausa(1500);
        if (stop.signal.aborted) return;
      }
    };
    giro().catch((e: Errore) => { if (e.name !== 'AbortError') imposta({ fase: 'fallita', spec, errore: e.message }); });
    return () => stop.abort();
  }, [richiesta]);

  return {
    stato,
    chiedi: (spec) => { imposta({ fase: 'attesa', spec, mancano: 0 }); mettiRichiesta({ spec }); },
    azzera: () => { mettiRichiesta(null); imposta({ fase: 'nessuna' }); },
  };
}

/** I numeri dell'anteprima che servono all'indicatore di qualità: contati sugli annunci letti, con le regole di adesso. */
export function misuraDi(spec: Spec, annunci: Letto[], totale: number): Misura {
  const g = annunci.map((a) => ({ a, g: giudicaPer(spec, a.fonte, a) }));
  const suoi = g.filter((x) => x.g.corrispondenza !== 'estranea');
  const motivi = new Map<string, number>();
  for (const x of suoi) for (const m of x.g.motivi) if (m.tipo === 'no') motivi.set(m.testo.replace(/^Costa .*?, /, ''), (motivi.get(m.testo.replace(/^Costa .*?, /, '')) ?? 0) + 1);
  // Mai prezzi di mezzo dagli annunci di eBay: la sua licenza non lo permette.
  const prezzi = suoi.filter((x) => x.a.fonte !== 'ebay' && x.a.prezzo !== null).map((x) => x.a.prezzo!).sort((p, q) => p - q);
  return { letti: annunci.length, totale, individuati: suoi.length, giusti: suoi.filter((x) => x.g.esito === 'avviso').length, motivi: [...motivi].map(([testo, n]) => ({ testo, n })).sort((p, q) => q.n - p.n), prezzoTipico: prezzi.length >= 5 ? prezzi[Math.floor(prezzi.length / 2)]! : null };
}

/** Cosa si è guardato davvero: pagine, annunci, tempi, errori, regole applicate. */
function Resoconto({ stato, spec }: { stato: Extract<Fase, { fase: 'pronta' }>; spec: Spec }) {
  const attive = regole(spec).length + spec.clausole.length + spec.tipiEsclusi.length + (spec.marcheEscluse.length ? 1 : 0) + (spec.distanza ? 1 : 0) + (spec.senzaAccessori ? 1 : 0) + (spec.senzaEspansioni ? 1 : 0);
  return (
    <details className="resoconto">
      <summary>{tx('Cosa ho guardato: {0} annunci in {1} secondi', numero(stato.annunci.length), numero(Math.max(1, Math.round(stato.durataMs / 1000))))}</summary>
      <ul>{stato.letture.map((l, i) => <li key={i}><MarchioMercato fonte={l.fonte} piccolo /><span>{l.bene ? tx('{0} annunci letti{1}', numero(l.annunci), l.totale !== null && l.totale > l.annunci ? tx(' su {0}', numero(l.totale)) : '') : <span className="testo-male">{tr(l.errore)}</span>}</span>{l.ms !== null && <small className="tenue">{tx('{0} ms', numero(l.ms))}</small>}</li>)}
        {stato.saltate.map((x) => <li key={x.fonte}><MarchioMercato fonte={x.fonte} piccolo /><span className="testo-male">{tr(x.motivo)}</span></li>)}</ul>
      <p>{tx('Regole applicate: {0}. {1}', numero(attive + 1), [`«${nomiDi(spec).join('», «')}»`, ...regole(spec)].join(', '))}</p>
      <p className="tenue">{tx('È una prova: non salva niente e non manda avvisi. Ha un limite suo, separato dai controlli delle ricerche attive.')}</p>
    </details>
  );
}

const ORDINE: Record<Corrispondenza, number> = { precisa: 0, parziale: 1, esclusa: 2, estranea: 3 };

export function Anteprima({ stato, spec, rifai, escludi }: { stato: Fase; spec: Spec; rifai: () => void; escludi: (parola: string) => void }) {
  const [vista, imposta] = useState<Corrispondenza | 'tutti'>('tutti');
  const [tocco, mettiTocco] = useState<string | null>(null);
  const annunci = stato.fase === 'pronta' ? stato.annunci : null;
  const giudizi = useMemo(() => (annunci ?? []).map((a): { a: Letto; g: Giudizio } => ({ a, g: giudicaPer(spec, a.fonte, a) })).sort((x, y) => ORDINE[x.g.corrispondenza] - ORDINE[y.g.corrispondenza] || y.g.punti - x.g.punti), [annunci, spec]);
  const n = useMemo(() => conta(giudizi.map((x) => x.g)), [giudizi]);
  const lette = [...new Set(richiesteDi(spec).map((r) => r.fonte))];
  const dove = insieme(lette.map((f) => NOME_FONTE[f])) || 'Vinted';

  if (stato.fase === 'nessuna') {
    return (
      <div className="anteprima anteprima-vuota">
        <Eye size={26} aria-hidden="true" />
        <p><strong>{tx('Prima guarda cosa troverebbe.')}</strong></p>
        <p>{ric('Scoutly guarda su {0} e ti mostra quali annunci ti avrebbe segnalato e quali avrebbe scartato, con il motivo.', dove)}</p>
      </div>
    );
  }
  if (stato.fase === 'attesa') {
    return (
      <div className="anteprima anteprima-vuota" role="status">
        <span className="rotella rotella-grande" aria-hidden="true" />
        <p><strong>{ric('Guardo su {0}{1}', dove, stato.mancano > 6 ? tx(', mancano circa {0} secondi', stato.mancano) : '…')}</strong></p>
        {stato.mancano > 12 && <p>{tx('Tra una pagina e l\'altra aspetto 30 secondi, per non disturbare il sito.')}</p>}
      </div>
    );
  }
  if (stato.fase === 'fallita') {
    return <div className="anteprima anteprima-vuota"><p role="alert"><strong>{tr(stato.errore)}</strong></p><Bottone icona={RefreshCw} onClick={rifai}>{tx('Riprova')}</Bottone></div>;
  }

  const buona = coperta(stato.spec, spec);
  const nome = nomiDi(spec)[0];
  const mostrati = giudizi.filter((x) => (vista === 'tutti' ? x.g.corrispondenza !== 'estranea' : x.g.corrispondenza === vista));
  const conte: { id: Corrispondenza | 'tutti'; nome: string; n: number }[] = [
    { id: 'tutti', nome: tx('Risultati individuati'), n: n.individuati }, { id: 'precisa', nome: tx('Corrispondenze precise'), n: n.precise },
    { id: 'parziale', nome: tx('Corrispondenze parziali'), n: n.parziali }, { id: 'esclusa', nome: tx('Risultati esclusi'), n: n.escluse },
  ];
  const filtri = stato.filtri.filter((f) => !['query', 'priceTo', 'priceFrom'].includes(f.chiave)).map((f) => f.nome);
  const perMercato = [...new Set(giudizi.map((x) => x.a.fonte))].map((f) => ({ f, n: giudizi.filter((x) => x.a.fonte === f && x.g.esito === 'avviso').length, tutti: giudizi.filter((x) => x.a.fonte === f && x.g.corrispondenza !== 'estranea').length }));
  const daLeggere = giudizi.filter((x) => x.g.serveDescrizione).length;
  return (
    <section className="anteprima" aria-label={tx('Anteprima')}>
      <div className="conte" role="group" aria-label={tx('Filtra l\'anteprima')}>
        {conte.map((c) => <button key={c.id} type="button" className={`conta conta-${c.id}`} aria-pressed={vista === c.id} onClick={() => imposta(vista === c.id ? 'tutti' : c.id)}><span>{c.nome}</span><strong>{c.n}</strong></button>)}
      </div>
      {!buona && <div className="nota"><p>{tx('Hai cambiato cosa cercare: questi numeri sono di prima.')}</p><Bottone piccolo icona={RefreshCw} onClick={rifai}>{tx('Aggiorna l\'anteprima')}</Bottone></div>}
      {stato.note.map((x) => <p key={x} className="nota nota-male">{ric('{0}. I risultati sono più larghi di quanto hai chiesto.', tr(x))}</p>)}
      {stato.parziale && <p className="nota nota-male">{ric('Una parte non è stata letta: {0}', tr(stato.parziale))}</p>}
      {stato.saltate.map((x) => <p key={x.fonte} className="nota">{tr(x.motivo)}</p>)}
      {filtri.length > 0 && <p className="tenue">{ric('Filtri letti da Vinted: {0}', filtri.join(', '))}</p>}
      {perMercato.length > 1 && <p className="tenue per-mercato">{perMercato.map((x) => tx('{0}: {1} da segnalare su {2}', NOME_FONTE[x.f], x.n, x.tutti)).join(' · ')}</p>}
      {daLeggere > 0 && <p className="nota">{ric('{0} «{1}» nel titolo: dopo l\'attivazione ne leggo la descrizione e decido. L\'anteprima guarda solo i titoli.', quanti(daLeggere, 'annuncio non nomina', 'annunci non nominano'), nome ?? tx('la ricerca'))}</p>}
      <p className="anteprima-frase">{ric('{0} Da quando la attivi ti avviso solo per quelli nuovi.', n.avviserebbe === 0 ? tx('Adesso non c\'è niente da segnalarti.') : n.avviserebbe === 1 ? tx('Uno di questi ti sarebbe stato segnalato.') : tx('{0} di questi ti sarebbero stati segnalati.', n.avviserebbe))}</p>
      <Resoconto stato={stato} spec={spec} />
      <ul className="lista-anteprima">
        {mostrati.slice(0, 60).map(({ a, g }) => (
          <li key={a.id}>
            <RigaAnteprima a={a} g={g} fonte={a.fonte}>{g.esito === 'avviso' && tocco !== a.id && <button type="button" className="collegamento non-centra" onClick={() => mettiTocco(a.id)}>{tx('Non c\'entra')}</button>}</RigaAnteprima>
            {tocco === a.id && <Impara occupato={null} solo={() => mettiTocco(null)} escludi={(p) => { escludi(p); mettiTocco(null); }}
              proposte={parolePerEscludere(spec, a.titolo, giudizi.filter((x) => x.g.corrispondenza === 'precisa' && x.a.id !== a.id).map((x) => x.a.titolo), [a.titolo]).map((p) => ({ ...p, anche: famiglia(p.parola) }))} />}
          </li>
        ))}
        {!mostrati.length && <li className="tenue lista-vuota">{vista === 'tutti' ? tx('Su {0} adesso nessun annuncio nomina «{1}». Puoi attivare la ricerca: ti avviso quando esce.', dove, nome ?? 'questo') : tx('Nessuno in questo gruppo.')}</li>}
      </ul>
      {n.estranee - daLeggere > 0 && nome && <p className="tenue">{ric('{0} {1} «{2}»: li ho ignorati. <3/>', lette.length === 1 ? tx('{0} ha mostrato anche', NOME_FONTE[lette[0]!]) : tx('I marketplace hanno mostrato anche'), quanti(n.estranee - daLeggere, 'annuncio che non nomina', 'annunci che non nominano'), nome, <button type="button" className="collegamento" onClick={() => imposta(vista === 'estranea' ? 'tutti' : 'estranea')}>{vista === 'estranea' ? tx('Nascondili') : tx('Guardali')}</button>)}</p>}
    </section>
  );
}
