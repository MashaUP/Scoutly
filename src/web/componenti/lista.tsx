// Tante ricerche insieme: una lista dei desideri incollata, una riga per ricerca. Si vede cosa si è capito prima di crearle.

import { Check, ListPlus, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { titoloDi } from '../../condiviso/richieste.ts';
import type { Fonte, Spec } from '../../condiviso/tipi.ts';
import { quanti } from '../date.ts';
import { ric, tr, tx } from '../lingua.ts';
import { aggiorna, api } from '../rete.ts';
import { regole } from '../riassunto.ts';
import { Bottone, Campo, Finestra, Testo, useAzione } from './base.tsx';
import { MarchioMercato } from './mercati.tsx';

type Voce = { riga: string; spec: Spec | null; errore: string | null };
const DOVE: Fonte[] = ['vinted', 'ebay', 'subito'];

// lingue: esempio di lista, con titoli da cercare in Italia
const ESEMPIO = 'Wingspan max 30\nAzul 20 € -espansione\nTerraforming Mars / Terraformazione di Marte';

export function Lista({ chiudi }: { chiudi: () => void }) {
  const [testo, scrivi] = useState('');
  const [gruppo, mettiGruppo] = useState('');
  const [fonti, mettiFonti] = useState<Fonte[]>(['vinted']);
  const [voci, imposta] = useState<Voce[] | null>(null);
  const [tolte, togli] = useState<number[]>([]);
  const { occupato, fai } = useAzione();
  const buone = (voci ?? []).filter((v, i) => v.spec && !tolte.includes(i));
  const leggi = (): void => void fai('l', async () => { imposta((await api<{ voci: Voce[] }>('/interpreta-lista', 'POST', { testo })).voci); togli([]); });
  const crea = (): void => void fai('c', async () => {
    const r = await api<{ ids: string[]; rifiutate: { riga: number; motivo: string }[] }>('/ricerche/lista', 'POST', { gruppo, voci: buone.map((v) => ({ spec: { ...v.spec!, fonti: fonti.length ? fonti : ['vinted'] } })) });
    aggiorna();
    if (r.rifiutate.length) imposta(r.rifiutate.map((x) => ({ riga: buone[x.riga]!.riga, spec: null, errore: x.motivo }))); else chiudi();
  }, tx('Ricerche create e attive'));
  return (
    <Finestra titolo={tx('Ricerche da una lista')} chiudi={chiudi} piede={voci ? <><Bottone onClick={() => imposta(null)}>{tx('Modifica la lista')}</Bottone><Bottone tono="primo" icona={Check} disabled={!buone.length} carica={occupato === 'c'} onClick={crea}>{quanti(buone.length, 'Crea {0} ricerca', 'Crea {0} ricerche')}</Bottone></>
      : <><Bottone onClick={chiudi}>{tx('Annulla')}</Bottone><Bottone tono="primo" icona={ListPlus} disabled={!testo.trim()} carica={occupato === 'l'} onClick={leggi}>{tx('Leggi la lista')}</Bottone></>}>
      {!voci ? (
        <div className="pila-stretta">
          <Campo nome={tx('La tua lista')} aiuto={tx('Una riga, una ricerca. Puoi aggiungere il prezzo massimo e le parole da escludere. Al massimo 50 righe.')}>{(id, d) => <textarea id={id} aria-describedby={d} className="testo" rows={9} maxLength={10_000} placeholder={ESEMPIO} value={testo} onChange={(e) => scrivi(e.target.value)} />}</Campo>
          <Campo nome={tx('Gruppo')} aiuto={tx('Facoltativo: le ritrovi insieme.')}>{(id, d) => <Testo id={id} aria-describedby={d} maxLength={60} placeholder={tx('Lista dei desideri')} value={gruppo} onChange={(e) => mettiGruppo(e.target.value)} />}</Campo>
          <fieldset className="gruppo"><legend>{tx('Dove cercare')}</legend><div className="pillole">{DOVE.map((f) => <button key={f} type="button" aria-pressed={fonti.includes(f)} onClick={() => mettiFonti((v) => (v.includes(f) ? v.filter((x) => x !== f) : [...v, f]))}><MarchioMercato fonte={f} piccolo /></button>)}</div></fieldset>
        </div>
      ) : (
        <ul className="verifiche">{voci.map((v, i) => (
          <li key={`${i}${v.riga}`} className={tolte.includes(i) ? 'verifica-tolta' : ''}>
            {v.spec ? <><label className="spunta-piccola"><input type="checkbox" checked={!tolte.includes(i)} onChange={(e) => togli((t) => (e.target.checked ? t.filter((x) => x !== i) : [...t, i]))} /><strong>{titoloDi(v.spec)}</strong></label><small className="tenue">{regole(v.spec).join(', ') || tx('nessun limite')}</small></>
              : <><strong className="testo-male"><TriangleAlert size={15} aria-hidden="true" /> {v.riga}</strong><small className="testo-male">{ric('{0}', tr(v.errore))}</small></>}
          </li>
        ))}</ul>
      )}
    </Finestra>
  );
}
