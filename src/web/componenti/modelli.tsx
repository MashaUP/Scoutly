// I modelli di ricerca come schede: nell'avvio guidato e quando non c'è ancora nessuna ricerca.

import { daModello, MODELLI_RICERCA } from '../../condiviso/modelli-ricerca.ts';
import type { Spec } from '../../condiviso/tipi.ts';
import { tx } from '../lingua.ts';

/** I modelli: si parte da una categoria con le esclusioni già pensate, e si cambia tutto prima di attivare. */
export function Modelli({ nuova }: { nuova: (p?: Partial<Spec>) => void }) {
  return (
    <ul className="modelli">{MODELLI_RICERCA.map((m) => (
      <li key={m.id}><button type="button" onClick={() => nuova(daModello(m))}><strong>{tx(m.nome)}</strong><small>{tx(m.spiega)}</small><small className="tenue">{tx('Per esempio: {0}', m.esempi.join(', '))}</small></button></li>
    ))}</ul>
  );
}
