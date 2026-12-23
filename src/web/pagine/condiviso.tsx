// La pagina che si apre da un link condiviso: cosa c'è dentro, di chi è, e un clic per prenderlo.

import { Check, ExternalLink, Link2Off, Users } from 'lucide-react';
import type { Spec } from '../../condiviso/tipi.ts';
import { Foto } from '../componenti/annuncio.tsx';
import { Attesa, Bottone, Vuoto, useAzione } from '../componenti/base.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { MarchioMercato } from '../componenti/mercati.tsx';
import { dataIntera } from '../date.ts';
import { euro, tr, tx } from '../lingua.ts';
import { Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import { regole } from '../riassunto.ts';
import type { Trovato } from '../tipi.ts';

type Dati = {
  tipo: 'ricerca' | 'collabora' | 'annuncio'; da: string; nota: string | null; ruolo: 'editore' | 'lettore' | null; scadeIl: string; mia: boolean; gia?: string | null;
  ricerca?: { titolo: string; spec: Spec }; annuncio?: Pick<Trovato, 'fonte' | 'titolo' | 'url' | 'prezzo' | 'valuta' | 'foto'>;
};

export function Condiviso({ codice }: { codice: string }) {
  const { dati: d, errore } = useDati<Dati>(`/condiviso/${codice}`);
  const { occupato, fai } = useAzione();
  if (errore) return <Vuoto icona={Link2Off} titolo={tx('Questo link non si apre')}><p>{tr(errore.message)}</p><Vai a="/" className="bottone bottone-primo"><span>{tx('Vai alla dashboard')}</span></Vai></Vuoto>;
  if (!d) return <Attesa righe={3} alta />;
  const chi = d.da || tx('Qualcuno');
  const prendi = (): void => void fai('p', async () => { const { dove } = await api<{ dove: string }>(`/condiviso/${codice}`, 'POST', {}); aggiorna(); vai(dove, true); }, d.tipo === 'annuncio' ? tx('Nella tua watchlist') : tx('Ricerca aggiunta e attiva'));
  return (
    <>
      <Testata titolo={d.tipo === 'annuncio' ? tx('{0} ti ha mandato un annuncio', chi) : d.tipo === 'collabora' ? tx('{0} ti invita a seguire una ricerca insieme', chi) : tx('{0} ti ha mandato una ricerca', chi)} sotto={tx('Il link vale fino al {0}', dataIntera(d.scadeIl))} />
      <section className="riquadro">
        {d.nota && <blockquote>{d.nota}</blockquote>}
        {d.annuncio && <div className="riga-anteprima"><Foto src={d.annuncio.foto} /><div><strong>{d.annuncio.titolo}</strong><p className="tenue"><MarchioMercato fonte={d.annuncio.fonte} piccolo /> {euro(d.annuncio.prezzo, d.annuncio.valuta)}</p></div></div>}
        {d.ricerca && <><h2>{d.ricerca.titolo}</h2><p className="ricerca-mercati">{d.ricerca.spec.fonti.map((f) => <MarchioMercato key={f} fonte={f} piccolo />)}</p><p>{[d.ricerca.spec.nome && `«${d.ricerca.spec.nome}»`, ...regole(d.ricerca.spec)].filter(Boolean).join(', ')}</p></>}
        <p className="tenue">{d.tipo === 'annuncio' ? tx('Entra nella tua watchlist: ti avviso se scende di prezzo o se viene venduto.') : d.tipo === 'ricerca' ? tx('Diventa una ricerca tua: la modifichi quando vuoi, senza toccare la sua.') : d.ruolo === 'editore' ? tx('Le regole sono in comune e puoi cambiarle anche tu. Annunci, preferiti e avvisi restano di ognuno.') : tx('Le regole le cambia chi l\'ha creata. Annunci, preferiti e avvisi sono tuoi.')}</p>
        {d.mia ? <p className="nota">{tx('È un link tuo: mandalo a qualcun altro.')}</p> : d.gia ? <span><Vai a={`/ricerche/${d.gia}`} className="bottone bottone-primo"><span>{tx('La segui già: aprila')}</span></Vai></span> : (
          <span className="in-riga-stretta"><Bottone tono="primo" icona={d.tipo === 'collabora' ? Users : Check} carica={occupato === 'p'} onClick={prendi}>{d.tipo === 'annuncio' ? tx('Aggiungi alla watchlist') : d.tipo === 'collabora' ? tx('Seguiamola insieme') : tx('Prendi la ricerca')}</Bottone>
            {d.annuncio && <a className="bottone bottone-secondo" href={d.annuncio.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={18} aria-hidden="true" /><span>{tx('Apri l\'annuncio')}</span></a>}</span>
        )}
      </section>
    </>
  );
}
