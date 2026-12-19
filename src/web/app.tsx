import { useEffect, useState } from 'react';
import { SearchX } from 'lucide-react';
import type { Spec } from '../condiviso/tipi.ts';
import { Attesa, Bottone, Guasto, Vuoto } from './componenti/base.tsx';
import { Cornice } from './componenti/cornice.tsx';
import { Dettaglio } from './componenti/dettaglio.tsx';
import { Marchio } from './componenti/logo.tsx';
import { Modulo } from './componenti/modulo.tsx';
import { Piede, useVersioneNuova } from './componenti/piede.tsx';
import { Alert, Preferiti } from './pagine/alert.tsx';
import { Analytics } from './pagine/analytics.tsx';
import { Benvenuto } from './pagine/benvenuto.tsx';
import { Dashboard } from './pagine/dashboard.tsx';
import { Impostazioni } from './pagine/impostazioni.tsx';
import { Conferma, Disiscrivi, NonCentra, Privacy, Termini } from './pagine/pubbliche.tsx';
import { PaginaRicerca, Ricerche } from './pagine/ricerche.tsx';
import { conParametri, usePercorso, Vai, vai } from './percorso.tsx';
import { useDati } from './rete.ts';
import type { Io, Ricerca, Trovato } from './tipi.ts';

const TITOLI: Record<string, string> = { '': 'Dashboard', ricerche: 'Ricerche', alert: 'Alert', preferiti: 'Preferiti', analytics: 'Analytics', impostazioni: 'Impostazioni', privacy: 'Privacy', termini: 'Condizioni d\'uso' };

function Dentro({ io }: { io: Io }) {
  const { percorso, cerca } = usePercorso();
  const [modulo, apriModulo] = useState<{ partenza?: Partial<Spec>; ricerca?: Ricerca } | null>(() => (new URLSearchParams(location.search).has('nuova') ? {} : null));
  const nuova = (partenza?: Partial<Spec>): void => apriModulo(partenza ? { partenza } : {});
  const versione = useVersioneNuova();
  const [, sezione = '', id] = percorso.split('/');

  useEffect(() => {
    if (cerca.has('nuova')) vai(conParametri({ nuova: null }), true);
  }, [cerca]);
  useEffect(() => {
    // Con un urgente da guardare la scheda del browser lo dice per prima.
    document.title = `${io.urgenti ? '🚨 ' : ''}${io.nuovi ? `(${io.nuovi}) ` : ''}${TITOLI[sezione] ?? 'Pagina'} | Scoutly`;
  }, [sezione, io.nuovi, io.urgenti]);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const ascolta = (e: MessageEvent<{ vai?: string }>): void => { if (e.data?.vai?.startsWith('/')) vai(e.data.vai); };
    navigator.serviceWorker.addEventListener('message', ascolta);
    return () => navigator.serviceWorker.removeEventListener('message', ascolta);
  }, []);

  // Il dettaglio sta nell'indirizzo: il tasto Indietro lo chiude e il link si può riaprire.
  const aperto = sezione === 'alert' && id ? id : cerca.get('annuncio');
  const apri = (t: Trovato): void => vai(conParametri({ annuncio: t.id }));
  const chiudiDettaglio = (): void => vai(sezione === 'alert' && id ? '/alert' : conParametri({ annuncio: null }), true);

  let pagina;
  if (sezione === '') pagina = <Dashboard io={io} nuova={nuova} />;
  else if (sezione === 'ricerche' && id) pagina = <PaginaRicerca key={id} id={id} apri={apri} modifica={(ricerca) => apriModulo({ ricerca })} />;
  else if (sezione === 'ricerche') pagina = <Ricerche nuova={nuova} />;
  else if (sezione === 'alert') pagina = <Alert io={io} apri={apri} />;
  else if (sezione === 'preferiti') pagina = <Preferiti apri={apri} />;
  else if (sezione === 'analytics') pagina = <Analytics />;
  else if (sezione === 'impostazioni') pagina = <Impostazioni io={io} />;
  else pagina = <Vuoto icona={SearchX} titolo="Pagina non trovata"><p><Vai a="/">Torna alla dashboard</Vai></p></Vuoto>;

  return (
    <Cornice io={io} nuova={nuova}>
      {versione && <div className="nota nota-nuova" role="status"><p>È uscita la versione {versione.version} di Scoutly{versione.notes[0] ? `: ${versione.notes[0]}` : '.'}</p><Bottone piccolo tono="primo" onClick={() => location.reload()}>Ricarica</Bottone></div>}
      {pagina}
      <Piede io={io} />
      {modulo && <Modulo io={io} {...modulo} chiudi={() => apriModulo(null)} />}
      {aperto && !modulo && <Dettaglio key={aperto} id={aperto} subitoNo={cerca.has('non-centra')} chiudi={chiudiDettaglio} apri={(t) => vai(sezione === 'alert' && id ? `/alert/${t.id}` : conParametri({ annuncio: t.id }), true)} />}
    </Cornice>
  );
}

export function App() {
  const { percorso } = usePercorso();
  const [, sezione = '', biglietto] = percorso.split('/');
  const pubblica = ['conferma', 'disiscrivi', 'a', 'privacy', 'termini'].includes(sezione);
  const { dati: io, errore, ricarica } = useDati<Io>(pubblica ? null : '/io', 60_000);
  const [fuori, esce] = useState(false);
  useEffect(() => {
    const f = (): void => esce(true);
    window.addEventListener('scoutly:fuori', f);
    return () => window.removeEventListener('scoutly:fuori', f);
  }, []);
  useEffect(() => { if (pubblica) document.title = `${TITOLI[sezione] ?? 'Scoutly'} | Scoutly`; }, [pubblica, sezione]);

  if (sezione === 'conferma' && biglietto) return <Conferma biglietto={biglietto} />;
  if (sezione === 'disiscrivi' && biglietto) return <Disiscrivi biglietto={biglietto} />;
  if (sezione === 'a' && biglietto) return <NonCentra biglietto={biglietto} />;
  if (sezione === 'privacy') return <Privacy />;
  if (sezione === 'termini') return <Termini />;
  if (fuori || errore?.stato === 401) return <Benvenuto />;
  if (io) return <Dentro io={io} />;
  return <div className="partenza"><Marchio lato={44} />{errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={2} />}</div>;
}
