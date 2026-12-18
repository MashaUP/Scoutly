// L'anteprima: cosa troverebbe la ricerca adesso, prima di attivarla. Le regole si possono ritoccare e i numeri cambiano subito.

import { Eye, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { conta, giudicaPer, nomiDi, parolePerEscludere } from '../../condiviso/confronto.ts';
import { famiglia } from '../../condiviso/lessico.ts';
import { coperta, richiesteDi } from '../../condiviso/richieste.ts';
import { NOME_FONTE, type AnnuncioLetto, type Corrispondenza, type Fonte, type Giudizio, type Spec } from '../../condiviso/tipi.ts';
import { quanti } from '../date.ts';
import { api, type Errore } from '../rete.ts';
import { Impara, RigaAnteprima } from './annuncio.tsx';
import { Bottone } from './base.tsx';

type Letto = AnnuncioLetto & { fonte: Fonte };
type Saltata = { fonte: Fonte; motivo: string };
type Letta = { annunci: Letto[]; totale: number; filtri: { chiave: string; nome: string }[]; note: string[]; parziale: string | null; saltate: Saltata[] };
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
    const pausa = (ms: number): Promise<void> => new Promise((r) => { const t = setTimeout(r, ms); stop.signal.addEventListener('abort', () => clearTimeout(t)); });
    const giro = async (): Promise<void> => {
      const { letture, attesa, saltate } = await api<{ letture: string[]; attesa: number; saltate: Saltata[] }>('/anteprima', 'POST', { spec }, stop.signal);
      if (!letture.length) { imposta({ fase: 'pronta', spec, annunci: [], totale: 0, filtri: [], note: [], parziale: null, saltate }); return; }
      imposta({ fase: 'attesa', spec, mancano: attesa });
      for (;;) {
        const r = await api<{ stato: string; attesa?: number; errore?: string } & Partial<Letta>>(`/anteprima?ids=${letture.join(',')}`, 'GET', undefined, stop.signal);
        if (r.stato === 'pronta') { imposta({ fase: 'pronta', spec, annunci: r.annunci!, totale: r.totale!, filtri: r.filtri!, note: r.note!, parziale: r.parziale ?? null, saltate }); return; }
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

const ORDINE: Record<Corrispondenza, number> = { precisa: 0, parziale: 1, esclusa: 2, estranea: 3 };

export function Anteprima({ stato, spec, rifai, escludi }: { stato: Fase; spec: Spec; rifai: () => void; escludi: (parola: string) => void }) {
  const [vista, imposta] = useState<Corrispondenza | 'tutti'>('tutti');
  const [tocco, mettiTocco] = useState<string | null>(null);
  const annunci = stato.fase === 'pronta' ? stato.annunci : null;
  const giudizi = useMemo(() => (annunci ?? []).map((a): { a: Letto; g: Giudizio } => ({ a, g: giudicaPer(spec, a.fonte, a) })).sort((x, y) => ORDINE[x.g.corrispondenza] - ORDINE[y.g.corrispondenza] || y.g.punti - x.g.punti), [annunci, spec]);
  const n = useMemo(() => conta(giudizi.map((x) => x.g)), [giudizi]);
  const lette = [...new Set(richiesteDi(spec).map((r) => r.fonte))];
  const dove = lette.map((f) => NOME_FONTE[f]).join(' ed ') || 'Vinted';

  if (stato.fase === 'nessuna') {
    return (
      <div className="anteprima anteprima-vuota">
        <Eye size={26} aria-hidden="true" />
        <p><strong>Prima guarda cosa troverebbe.</strong></p>
        <p>Scoutly guarda su {dove} e ti mostra quali annunci ti avrebbe segnalato e quali avrebbe scartato, con il motivo.</p>
      </div>
    );
  }
  if (stato.fase === 'attesa') {
    return (
      <div className="anteprima anteprima-vuota" role="status">
        <span className="rotella rotella-grande" aria-hidden="true" />
        <p><strong>Guardo su {dove}{stato.mancano > 6 ? `, mancano circa ${stato.mancano} secondi` : '…'}</strong></p>
        {stato.mancano > 12 && <p>Tra una pagina e l'altra aspetto 30 secondi, per non disturbare il sito.</p>}
      </div>
    );
  }
  if (stato.fase === 'fallita') {
    return <div className="anteprima anteprima-vuota"><p role="alert"><strong>{stato.errore}</strong></p><Bottone icona={RefreshCw} onClick={rifai}>Riprova</Bottone></div>;
  }

  const buona = coperta(stato.spec, spec);
  const nome = nomiDi(spec)[0];
  const mostrati = giudizi.filter((x) => (vista === 'tutti' ? x.g.corrispondenza !== 'estranea' : x.g.corrispondenza === vista));
  const conte: { id: Corrispondenza | 'tutti'; nome: string; n: number }[] = [
    { id: 'tutti', nome: 'Risultati individuati', n: n.individuati }, { id: 'precisa', nome: 'Corrispondenze precise', n: n.precise },
    { id: 'parziale', nome: 'Corrispondenze parziali', n: n.parziali }, { id: 'esclusa', nome: 'Risultati esclusi', n: n.escluse },
  ];
  const filtri = stato.filtri.filter((f) => !['query', 'priceTo', 'priceFrom'].includes(f.chiave)).map((f) => f.nome);
  const perMercato = [...new Set(giudizi.map((x) => x.a.fonte))].map((f) => ({ f, n: giudizi.filter((x) => x.a.fonte === f && x.g.esito === 'avviso').length, tutti: giudizi.filter((x) => x.a.fonte === f && x.g.corrispondenza !== 'estranea').length }));
  const daLeggere = giudizi.filter((x) => x.g.serveDescrizione).length;
  return (
    <section className="anteprima" aria-label="Anteprima">
      <div className="conte" role="group" aria-label="Filtra l'anteprima">
        {conte.map((c) => <button key={c.id} type="button" className={`conta conta-${c.id}`} aria-pressed={vista === c.id} onClick={() => imposta(vista === c.id ? 'tutti' : c.id)}><span>{c.nome}</span><strong>{c.n}</strong></button>)}
      </div>
      {!buona && <div className="nota"><p>Hai cambiato cosa cercare: questi numeri sono di prima.</p><Bottone piccolo icona={RefreshCw} onClick={rifai}>Aggiorna l'anteprima</Bottone></div>}
      {stato.note.map((x) => <p key={x} className="nota nota-male">{x}. I risultati sono più larghi di quanto hai chiesto.</p>)}
      {stato.parziale && <p className="nota nota-male">Una parte non è stata letta: {stato.parziale}</p>}
      {stato.saltate.map((x) => <p key={x.fonte} className="nota">{x.motivo}</p>)}
      {filtri.length > 0 && <p className="tenue">Filtri letti da Vinted: {filtri.join(', ')}</p>}
      {perMercato.length > 1 && <p className="tenue per-mercato">{perMercato.map((x) => `${NOME_FONTE[x.f]}: ${x.n} da segnalare su ${x.tutti}`).join(' · ')}</p>}
      {daLeggere > 0 && <p className="nota">{quanti(daLeggere, 'annuncio non nomina', 'annunci non nominano')} «{nome ?? 'la ricerca'}» nel titolo: dopo l'attivazione ne leggo la descrizione e decido. L'anteprima guarda solo i titoli.</p>}
      <p className="anteprima-frase">
        {n.avviserebbe === 0 ? 'Adesso non c\'è niente da segnalarti.' : n.avviserebbe === 1 ? 'Uno di questi ti sarebbe stato segnalato.' : `${n.avviserebbe} di questi ti sarebbero stati segnalati.`} Da quando la attivi ti avviso solo per quelli nuovi.
      </p>
      <ul className="lista-anteprima">
        {mostrati.slice(0, 60).map(({ a, g }) => (
          <li key={a.id}>
            <RigaAnteprima a={a} g={g} fonte={a.fonte}>{g.esito === 'avviso' && tocco !== a.id && <button type="button" className="collegamento non-centra" onClick={() => mettiTocco(a.id)}>Non c'entra</button>}</RigaAnteprima>
            {tocco === a.id && <Impara occupato={null} solo={() => mettiTocco(null)} escludi={(p) => { escludi(p); mettiTocco(null); }}
              proposte={parolePerEscludere(spec, a.titolo, giudizi.filter((x) => x.g.corrispondenza === 'precisa' && x.a.id !== a.id).map((x) => x.a.titolo), [a.titolo]).map((p) => ({ ...p, anche: famiglia(p.parola) }))} />}
          </li>
        ))}
        {!mostrati.length && <li className="tenue lista-vuota">{vista === 'tutti' ? `Su ${dove} adesso nessun annuncio nomina «${nome ?? 'questo'}». Puoi attivare la ricerca: ti avviso quando esce.` : 'Nessuno in questo gruppo.'}</li>}
      </ul>
      {n.estranee - daLeggere > 0 && nome && <p className="tenue">{lette.length === 1 ? `${NOME_FONTE[lette[0]!]} ha mostrato anche` : 'I marketplace hanno mostrato anche'} {quanti(n.estranee - daLeggere, 'annuncio che non nomina', 'annunci che non nominano')} «{nome}»: li ho ignorati.{' '}
        <button type="button" className="collegamento" onClick={() => imposta(vista === 'estranea' ? 'tutti' : 'estranea')}>{vista === 'estranea' ? 'Nascondili' : 'Guardali'}</button></p>}
    </section>
  );
}
