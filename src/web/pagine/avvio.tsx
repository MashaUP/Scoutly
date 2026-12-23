// L'avvio guidato: sette passi, ognuno con i comandi veri (non un disegno). Si fanno nell'ordine che si vuole.

import { Check, ChevronDown, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { NOME_PASSO, PASSI, type PassoAvvio } from '../../condiviso/avvio.ts';
import type { Spec } from '../../condiviso/tipi.ts';
import { SceltaLingua, SceltaTema } from '../componenti/aspetto.tsx';
import { Progresso, salvaAvvio, segnaPasso } from '../componenti/avvio.tsx';
import { Attesa, Bottone, Campo, Testo, useAzione } from '../componenti/base.tsx';
import { Canali } from '../componenti/canali.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { MarchioMercato, ConnessioneMercato } from '../componenti/mercati.tsx';
import { Modelli } from '../componenti/modelli.tsx';
import { Orari } from '../componenti/orari.tsx';
import { fa } from '../date.ts';
import { ric, tr, tx } from '../lingua.ts';
import { usePercorso, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Canale, Io, Marketplace, Ricerca } from '../tipi.ts';

function Profilo({ io, fatto }: { io: Io; fatto: () => void }) {
  const { occupato, fai } = useAzione();
  const [nome, scrivi] = useState(io.nome);
  const [fuso, mettiFuso] = useState(io.fuso);
  const [orari, mettiOrari] = useState(io.orari);
  const qui = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <form className="pila-stretta" onSubmit={(e) => { e.preventDefault(); void fai('p', async () => { await api('/io', 'PUT', { nome, fuso, orari }); aggiorna('/io', '/dashboard'); fatto(); }, tx('Salvato')); }}>
      <div className="due-colonne">
        <Campo nome={tx('Come ti chiamo')}>{(id) => <Testo id={id} maxLength={80} autoComplete="given-name" value={nome} onChange={(e) => scrivi(e.target.value)} />}</Campo>
        <Campo nome={tx('Fuso orario')} aiuto={fuso !== qui ? ric('Questo dispositivo dice {0}: <0>usa quello</0>.', <button type="button" className="collegamento" onClick={() => mettiFuso(qui)} />, qui) : tx('Orari, silenzi e riepiloghi seguono questo.')}>{(id, d) => <select id={id} aria-describedby={d} value={fuso} onChange={(e) => mettiFuso(e.target.value)}>{[...new Set([fuso, qui, ...Intl.supportedValuesOf('timeZone')])].map((f) => <option key={f} value={f}>{f.replace(/_/g, ' ')}</option>)}</select>}</Campo>
      </div>
      <p className="etichetta-campo">{tx('In quali ore guardo per te')}</p>
      <Orari scelti={orari} cambia={mettiOrari} />
      <span><Bottone tono="primo" type="submit" carica={occupato === 'p'}>{tx('Va bene così')}</Bottone></span>
    </form>
  );
}

function Mercati({ fatto }: { fatto: () => void }) {
  const { dati, ricarica, carica } = useDati<{ voci: Marketplace[] }>('/marketplace');
  return (
    <div className="pila-stretta">
      <p>{tx('Vinted, eBay e Subito si leggono senza un tuo account: non c\'è niente da collegare. Se un marketplace rifiuta la lettura, qui vedi perché e cosa puoi fare.')}</p>
      {!dati ? <Attesa righe={4} /> : <ul className="verifiche">{dati.voci.map((m) => <li key={m.id}><MarchioMercato fonte={m.id} /><ConnessioneMercato m={m} /><small className="tenue">{m.motivo ? tr(m.motivo) : m.ultima ? tx('Ultimo controllo {0}', fa(m.ultima)) : tr(m.nota)}</small></li>)}</ul>}
      <span className="in-riga-stretta"><Bottone tono="primo" onClick={fatto}>{tx('Ho capito')}</Bottone><Bottone icona={RefreshCw} carica={carica} onClick={ricarica}>{tx('Controlla di nuovo')}</Bottone><Vai a="/impostazioni#marketplace" className="bottone bottone-lieve"><span>{tx('Tutte le impostazioni')}</span></Vai></span>
    </div>
  );
}

function Prova() {
  const { dati } = useDati<{ voci: Canale[] }>('/canali');
  const attivi = (dati?.voci ?? []).filter((c) => c.stato === 'attivo');
  const { occupato, fai } = useAzione();
  const [arrivati, segna] = useState<Record<string, 'mandata' | 'si' | 'no'>>({});
  if (!attivi.length) return <p>{ric('Prima collega un canale qui sopra, nel passo «{0}».', tx(NOME_PASSO.avvisi.titolo))}</p>;
  return (
    <div className="pila-stretta">
      <p>{tx('Mando un messaggio vero su ogni canale. Il server mi dice se è partito; se è arrivato lo sai solo tu.')}</p>
      <ul className="verifiche">{attivi.map((c) => (
        <li key={c.id}><strong>{c.tipo === 'email' ? c.indirizzo : tr(c.etichetta)}</strong>
          {arrivati[c.id] === 'mandata' ? <span className="in-riga-stretta">{tx('Partito. È arrivato?')}<Bottone piccolo onClick={() => segna((v) => ({ ...v, [c.id]: 'si' }))}>{tx('Sì')}</Bottone><Bottone piccolo onClick={() => segna((v) => ({ ...v, [c.id]: 'no' }))}>{tx('No')}</Bottone></span>
            : arrivati[c.id] === 'si' ? <span className="bollo bollo-bene">{tx('Funziona')}</span>
              : <Bottone piccolo carica={occupato === c.id} onClick={() => void fai(c.id, async () => { await api(`/canali/${c.id}/prova`, 'POST', {}); segna((v) => ({ ...v, [c.id]: 'mandata' })); aggiorna('/io', '/canali'); })}>{tx('Manda una prova')}</Bottone>}
          {arrivati[c.id] === 'no' && <small className="testo-male">{c.tipo === 'email' ? tx('Guarda nello spam. Se non c\'è, controlla l\'indirizzo e riprova.') : c.tipo === 'browser' ? tx('Controlla che il sistema non sia in «Non disturbare» e che il browser possa mostrare notifiche.') : tx('Apri la chat con il bot: se l\'hai silenziata o bloccata il messaggio non si vede.')}</small>}
        </li>
      ))}</ul>
    </div>
  );
}

function Attiva() {
  const { dati } = useDati<{ voci: Ricerca[] }>('/ricerche');
  const { occupato, fai } = useAzione();
  const ferme = (dati?.voci ?? []).filter((r) => r.stato === 'pausa');
  const attive = (dati?.voci ?? []).filter((r) => r.stato === 'attiva');
  if (attive.length) return <p>{attive.length === 1 ? tx('«{0}» è attiva: controllo io, anche a pagina chiusa.', attive[0]!.titolo) : tx('{0} ricerche attive: controllo io, anche a pagina chiusa.', attive.length)}</p>;
  if (!ferme.length) return <p>{tx('Crea prima una ricerca: si attiva da sola quando la salvi.')}</p>;
  return <ul className="verifiche">{ferme.slice(0, 5).map((r) => <li key={r.id}><strong>{r.titolo}</strong><Bottone piccolo tono="primo" carica={occupato === r.id} onClick={() => void fai(r.id, async () => { await api(`/ricerche/${r.id}/stato`, 'POST', { stato: 'attiva' }); aggiorna(); }, tx('Ricerca attivata'))}>{tx('Attiva')}</Bottone></li>)}</ul>;
}

export function Avvio({ io, nuova }: { io: Io; nuova: (p?: Partial<Spec>) => void }) {
  const { ancora } = usePercorso();
  const fatti = io.avvio.passi;
  const primo = PASSI.find((p) => !fatti.includes(p)) ?? null;
  const aperto = (PASSI as readonly string[]).includes(ancora) ? (ancora as PassoAvvio) : primo;
  const { fai, occupato } = useAzione();
  const avanti = (p: PassoAvvio) => (): void => void segnaPasso(io, p).then(() => { const poi = PASSI.find((x) => x !== p && !fatti.includes(x)); vai(poi ? `/avvio#${poi}` : '/avvio', true); });
  useEffect(() => { if (ancora) document.getElementById(ancora)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [ancora]);
  const dentro: Record<PassoAvvio, ReactNode> = {
    profilo: <Profilo io={io} fatto={avanti('profilo')} />,
    lingua: <div className="pila-stretta"><div className="in-riga-stretta"><SceltaLingua /><SceltaTema tema={io.tema} /></div><span><Bottone tono="primo" onClick={avanti('lingua')}>{tx('Va bene così')}</Bottone></span></div>,
    marketplace: <Mercati fatto={avanti('marketplace')} />,
    avvisi: <Canali io={io} />,
    prova: <Prova />,
    ricerca: (
      <div className="pila-stretta">
        <p>{tx('Il nome è quello che scrive chi vende. Le parole da escludere tolgono quello che non c\'entra («cerco», «per ricambi»). Il prezzo massimo taglia il resto. Prima di attivarla guarda l\'anteprima: sono annunci veri.')}</p>
        <Modelli nuova={nuova} />
        <span><Bottone tono="primo" icona={Plus} onClick={() => nuova()}>{tx('Parto da zero')}</Bottone></span>
      </div>
    ),
    attiva: <Attiva />,
  };
  return (
    <>
      <Testata titolo={tx('Avvio guidato')} sotto={primo ? tx('{0} passi fatti su {1}. Puoi usare Scoutly anche senza finirli.', fatti.length, PASSI.length) : tx('Tutto fatto: gli avvisi arrivano dove hai scelto.')}>
        {!primo && <Vai a="/" className="bottone bottone-primo"><span>{tx('Vai alla dashboard')}</span></Vai>}
        <Bottone icona={RotateCcw} carica={occupato === 'capo'} onClick={() => void fai('capo', async () => { await salvaAvvio({ daCapo: true }); vai('/'); })}>{tx('Ricomincia dall\'inizio')}</Bottone>
      </Testata>
      <Progresso fatti={fatti.length} tutti={PASSI.length} nome={tx('Passi fatti')} />
      <ol className="avvio">
        {PASSI.map((p, i) => {
          const si = fatti.includes(p);
          const qui = p === aperto;
          return (
            <li key={p} id={p} className={`riquadro avvio-passo${si ? ' avvio-fatto' : ''}`}>
              <button type="button" aria-expanded={qui} onClick={() => vai(qui ? '/avvio#chiuso' : `/avvio#${p}`, true)}>
                <span className="avvio-numero">{si ? <Check size={18} aria-label={tx('Fatto')} /> : i + 1}</span>
                <span><strong>{tx(NOME_PASSO[p].titolo)}</strong><small>{tx(NOME_PASSO[p].spiega)}</small></span>
                <ChevronDown size={18} aria-hidden="true" />
              </button>
              {qui && <div className="avvio-dentro">{dentro[p]}</div>}
            </li>
          );
        })}
      </ol>
      {primo && <p className="tenue">{ric('Preferisci fare da solo? <0>Salta l\'avvio</0>: lo ritrovi in «Guide e aiuto».', <button type="button" className="collegamento" onClick={() => void salvaAvvio({ saltatoIl: new Date().toISOString() }).then(() => vai('/'))} />)}</p>}
    </>
  );
}
