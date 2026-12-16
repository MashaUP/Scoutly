import { ArrowLeft, Link2, Pause, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { descriviQuando } from '../../condiviso/orari.ts';
import { indirizzoVinted } from '../../condiviso/vinted-url.ts';
import { richiesteDi } from '../../condiviso/richieste.ts';
import type { Spec } from '../../condiviso/tipi.ts';
import { Foto } from '../componenti/annuncio.tsx';
import { Attesa, Bottone, Finestra, Guasto, Interruttore, Linguette, Vuoto, useAzione } from '../componenti/base.tsx';
import { ordinaPerNovita } from '../componenti/cerca.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { Elenco } from '../componenti/elenco.tsx';
import { fa, quanti, tra } from '../date.ts';
import { conParametri, usePercorso, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import { dove, regole } from '../riassunto.ts';
import type { Ricerca, Trovato } from '../tipi.ts';

/** Cosa sta succedendo a questa ricerca, in una riga. */
export function situazione(r: Ricerca): string {
  if (r.stato === 'pausa') return 'In pausa';
  if (r.problema) return r.problema;
  const soloSubito = !r.spec.fonti.includes('vinted');
  if (soloSubito) return 'Aspetta gli avvisi email di Subito';
  if (!r.ultimo) return 'Prima lettura tra poco';
  return `Ultimo sguardo ${fa(r.ultimo)}${r.prossimo ? `, prossimo ${tra(r.prossimo)}` : ''}`;
}

const cambia = async (r: Ricerca, stato: 'attiva' | 'pausa'): Promise<void> => { await api(`/ricerche/${r.id}/stato`, 'POST', { stato }); aggiorna('/ricerche', '/dashboard'); };

function Riga({ r }: { r: Ricerca }) {
  const { occupato, fai } = useAzione();
  return (
    <li className={`ricerca${r.stato === 'pausa' ? ' ricerca-ferma' : ''}`}>
      <Vai a={`/ricerche/${r.id}`} className="ricerca-link">
        <Foto src={r.foto} />
        <span className="ricerca-testi">
          <strong>{r.nuovi > 0 && <b className="piu">+{r.nuovi}<span className="solo-voce"> nuovi, </span></b>}{r.titolo}</strong>
          <span>{regole(r.spec, r.filtri).join(', ') || dove(r.spec)}</span>
          <small className={r.problema ? 'testo-male' : ''}>{situazione(r)}</small>
        </span>
        <span className="ricerca-numero"><strong>{r.trovati}</strong><small>{r.trovati === 1 ? 'trovato' : 'trovati'}</small></span>
      </Vai>
      <Interruttore nome={`${r.titolo} attiva`} acceso={r.stato === 'attiva'} disabled={occupato !== null} cambia={(si) => void fai('s', () => cambia(r, si ? 'attiva' : 'pausa'), si ? 'Ricerca riattivata' : 'Ricerca in pausa')} />
    </li>
  );
}

export function Ricerche({ nuova }: { nuova: (p?: Partial<Spec>) => void }) {
  const { dati, errore, ricarica } = useDati<{ voci: Ricerca[] }>('/ricerche', 30_000);
  const voci = ordinaPerNovita(dati?.voci ?? []);
  const attive = voci.filter((r) => r.stato === 'attiva').length;
  return (
    <>
      <Testata titolo="Ricerche" sotto={dati && voci.length ? `${quanti(attive, 'attiva', 'attive')}${voci.length > attive ? `, ${voci.length - attive} in pausa` : ''}` : undefined}><Bottone tono="primo" icona={Plus} onClick={() => nuova()}>Nuova ricerca</Bottone></Testata>
      {!dati ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} alta />)
        : voci.length ? <ul className="ricerche">{voci.map((r) => <Riga key={r.id} r={r} />)}</ul>
          : <Vuoto icona={Search} titolo="Ancora nessuna ricerca"><p>Scrivi cosa cerchi, guarda l'anteprima e attivala. Da quel momento controllo io.</p><Bottone tono="primo" icona={Plus} onClick={() => nuova()}>Nuova ricerca</Bottone></Vuoto>}
    </>
  );
}

const VISTE = [{ id: 'avvisi', nome: 'Trovati' }, { id: 'controllare', nome: 'Da controllare' }, { id: 'scartati', nome: 'Scartati' }] as const;

export function PaginaRicerca({ id, modifica, apri }: { id: string; modifica: (r: Ricerca) => void; apri: (t: Trovato) => void }) {
  const { dati: r, errore, ricarica } = useDati<Ricerca>(`/ricerche/${id}`, 15_000);
  const { cerca } = usePercorso();
  const vista = VISTE.find((v) => v.id === cerca.get('vista'))?.id ?? 'avvisi';
  const { occupato, fai } = useAzione();
  const [elimina, chiediElimina] = useState(false);
  // Quanti erano nuovi all'apertura: il numero resta a schermo anche dopo averli segnati come visti.
  const [erano, imposta] = useState<{ id: string; n: number } | null>(null);
  const nuovi = r?.nuovi ?? 0;
  if (r && (erano?.id !== id || nuovi > erano.n)) imposta({ id, n: nuovi });

  // Aprire una ricerca azzera il suo «+N»: ma solo dopo averla guardata un momento.
  useEffect(() => {
    if (!nuovi) return undefined;
    const t = setTimeout(() => { api(`/ricerche/${id}/vista`, 'POST', {}).then(() => aggiorna('/ricerche', '/io', '/dashboard'), () => {}); }, 2500);
    return () => clearTimeout(t);
  }, [id, nuovi]);

  if (!r) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} alta />;
  const link = richiesteDi(r.spec)[0];
  const voci = regole(r.spec, r.filtri);
  return (
    <>
      <Vai a="/ricerche" className="indietro"><ArrowLeft size={18} aria-hidden="true" />Ricerche</Vai>
      <Testata titolo={r.titolo} sotto={<>{erano && erano.id === id && erano.n > 0 && <b className="piu">+{erano.n} {erano.n === 1 ? 'nuovo' : 'nuovi'}</b>}<span className={r.problema ? 'testo-male' : ''}>{situazione(r)}</span></>}>
        <Bottone icona={Pencil} onClick={() => modifica(r)}>Modifica</Bottone>
        <Bottone icona={r.stato === 'attiva' ? Pause : Play} carica={occupato === 'stato'} onClick={() => void fai('stato', () => cambia(r, r.stato === 'attiva' ? 'pausa' : 'attiva'), r.stato === 'attiva' ? 'Ricerca in pausa' : 'Ricerca riattivata')}>{r.stato === 'attiva' ? 'Pausa' : 'Riattiva'}</Bottone>
        <Bottone icona={Trash2} onClick={() => chiediElimina(true)}>Elimina</Bottone>
      </Testata>
      <ul className="etichette">
        {[...r.spec.altriNomi.map((n) => `anche «${n}»`), ...voci, dove(r.spec), ...(link ? [descriviQuando(r.ore, r.ogni)] : [])].map((v) => <li key={v}>{v}</li>)}
        {link && <li><a href={indirizzoVinted(link.richiesta)} target="_blank" rel="noreferrer noopener"><Link2 size={15} aria-hidden="true" />Guarda su Vinted</a></li>}
      </ul>
      {r.giri !== null && r.stato === 'attiva' && <p className="nota">Le ricerche attive chiedono più letture del massimo: per ora questa si guarda fino a {quanti(r.giri, 'volta', 'volte')} al giorno.</p>}
      {r.forsePersi && <p className="nota">Sono usciti più annunci di quanti ne stanno in una pagina: qualcuno potrebbe essermi sfuggito. Guarda più spesso o rendi la ricerca più precisa.</p>}
      <Linguette nome="Annunci" voci={VISTE.map((v) => ({ ...v, ...(v.id === 'avvisi' ? { numero: r.trovati } : v.id === 'controllare' ? { numero: r.controllare } : {}) }))} scelta={vista} cambia={(v) => vai(conParametri({ vista: v === 'avvisi' ? null : v }), true)} />
      <Elenco filtro={{ vista, ricerca: id }} apri={apri} conRicerca={false} vuoto={
        <Vuoto icona={Search} titolo={vista === 'avvisi' ? 'Ancora niente' : 'Niente qui'}>
          <p>{vista === 'avvisi' ? (r.stato === 'pausa' ? 'La ricerca è in pausa: riattivala per continuare a guardare.' : 'Continuo a guardare negli orari scelti e ti avviso quando esce.') : vista === 'controllare' ? 'Gli annunci su cui ho un dubbio finiscono qui, senza avviso.' : 'Gli annunci scartati restano qui sette giorni, con il motivo.'}</p>
        </Vuoto>} />
      {elimina && <Finestra titolo="Elimina la ricerca" chiudi={() => chiediElimina(false)} piede={<><Bottone onClick={() => chiediElimina(false)}>Annulla</Bottone><Bottone tono="pericolo" icona={Trash2} carica={occupato === 'elimina'} onClick={() => void fai('elimina', async () => { await api(`/ricerche/${id}`, 'DELETE'); aggiorna(); vai('/ricerche', true); }, 'Ricerca eliminata')}>Elimina</Bottone></>}>
        <p>Elimino «{r.titolo}» e gli annunci trovati, compresi quelli salvati nei preferiti da questa ricerca. Non si può annullare.</p>
      </Finestra>}
    </>
  );
}
