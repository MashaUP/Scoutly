import { lazy, Suspense, useEffect, useState } from 'react';
import { LogOut, SearchX, ShieldCheck } from 'lucide-react';
import type { Spec } from '../condiviso/tipi.ts';
import { Visita } from './componenti/avvio.tsx';
import { Attesa, Bottone, Guasto, Vuoto } from './componenti/base.tsx';
import { Confine } from './componenti/confine.tsx';
import { Cornice, esci } from './componenti/cornice.tsx';
import { Dettaglio } from './componenti/dettaglio.tsx';
import { SenzaCollegamento } from './componenti/fasce.tsx';
import { Marchio } from './componenti/logo.tsx';
import { Modulo } from './componenti/modulo.tsx';
import { Piede, useVersioneNuova } from './componenti/piede.tsx';
import { mettiFuso } from './date.ts';
import { k, mettiLingua, ric, tr, tx, useLingua } from './lingua.ts';
import { Alert, Watchlist } from './pagine/alert.tsx';
import { Benvenuto } from './pagine/benvenuto.tsx';
import { Dashboard } from './pagine/dashboard.tsx';
import { ContoFermo, InManutenzione } from './pagine/fermo.tsx';
import { PaginaRicerca, Ricerche } from './pagine/ricerche.tsx';
import { conParametri, usePercorso, Vai, vai } from './percorso.tsx';
import { useDati } from './rete.ts';
import { mettiTema } from './tema.ts';
import type { Io, Ricerca, Trovato } from './tipi.ts';

// Le pagine meno frequenti si scaricano solo quando si aprono.
const Analytics = lazy(async () => ({ default: (await import('./pagine/analytics.tsx')).Analytics }));
const Impostazioni = lazy(async () => ({ default: (await import('./pagine/impostazioni.tsx')).Impostazioni }));
const CentroNotifiche = lazy(async () => ({ default: (await import('./pagine/notifiche.tsx')).CentroNotifiche }));
const Avvio = lazy(async () => ({ default: (await import('./pagine/avvio.tsx')).Avvio }));
const Guide = lazy(async () => ({ default: (await import('./pagine/guide.tsx')).Guide }));
const Supporto = lazy(async () => ({ default: (await import('./pagine/supporto.tsx')).Supporto }));
const Diagnostica = lazy(async () => ({ default: (await import('./pagine/supporto.tsx')).Diagnostica }));
const Novita = lazy(async () => ({ default: (await import('./pagine/novita.tsx')).Novita }));
const Condiviso = lazy(async () => ({ default: (await import('./pagine/condiviso.tsx')).Condiviso }));
const Gestione = lazy(async () => ({ default: (await import('./pagine/gestione.tsx')).Gestione }));
const Pubblica = lazy(async () => ({ default: (await import('./pagine/pubbliche.tsx')).Pubblica }));

const TITOLI: Record<string, string> = {
  '': k('Dashboard'), ricerche: k('Ricerche'), alert: k('Alert'), preferiti: k('Watchlist'), analytics: k('Analytics'), impostazioni: k('Impostazioni'), notifiche: k('Notifiche'), avvio: k('Avvio guidato'), guide: k('Guide e aiuto'),
  supporto: k('Segnala un problema'), diagnostica: k('Diagnostica account'), novita: k('Novità'), condiviso: k('Link condiviso'), gestione: k('Gestione'), privacy: k('Privacy'), cookie: k('Cookie'), termini: k('Condizioni d\'uso'),
};
/** Chi apre il pannello senza gestirlo: di solito è chi gestisce davvero, entrato con un'altra email. */
const NonGestisci = ({ io }: { io: Io }) => (
  <Vuoto icona={ShieldCheck} titolo={tx('Questa pagina è di chi gestisce Scoutly')}>
    <p>{ric('Sei entrato con {0}, che non è tra i gestori.', <strong>{io.email}</strong>)}</p>
    <p>{ric('Se lo gestisci tu, entra con l\'altra email. Oppure aggiungi questa alla variabile <0>SCOUTLY_GESTORI</0> del server, dopo una virgola, e riavvialo.', <code />)}</p>
    <span className="vuoto-azioni"><Bottone tono="primo" icona={LogOut} onClick={esci}>{tx('Entra con un\'altra email')}</Bottone><Vai a="/" className="bottone bottone-secondo"><span>{tx('Torna alla dashboard')}</span></Vai></span>
  </Vuoto>
);
/** Si aprono anche senza conto. */
const PUBBLICHE = ['conferma', 'disiscrivi', 'a', 'privacy', 'cookie', 'termini'];

function Dentro({ io }: { io: Io }) {
  const { percorso, cerca } = usePercorso();
  const [modulo, apriModulo] = useState<{ partenza?: Partial<Spec>; ricerca?: Ricerca } | null>(() => (new URLSearchParams(location.search).has('nuova') ? {} : null));
  const nuova = (partenza?: Partial<Spec>): void => apriModulo(partenza ? { partenza } : {});
  const versione = useVersioneNuova();
  const [, sezione = '', id] = percorso.split('/');

  useEffect(() => {
    if (cerca.has('nuova')) vai(conParametri({ nuova: null }), true);
  }, [cerca]);
  useEffect(() => { if (sezione === 'admin') vai(percorso.replace('/admin', '/gestione') + location.hash, true); }, [sezione, percorso]);
  useEffect(() => {
    // Con un urgente da guardare la scheda del browser lo dice per prima.
    document.title = `${io.urgenti ? '🚨 ' : ''}${io.nuovi ? `(${io.nuovi}) ` : ''}${tx(TITOLI[sezione] ?? 'Pagina')} | Scoutly`;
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
  else if (sezione === 'ricerche' && id) pagina = <PaginaRicerca key={id} io={io} id={id} apri={apri} modifica={(ricerca) => apriModulo({ ricerca })} />;
  else if (sezione === 'ricerche') pagina = <Ricerche io={io} nuova={nuova} />;
  else if (sezione === 'alert') pagina = <Alert io={io} apri={apri} />;
  else if (sezione === 'preferiti' || sezione === 'watchlist') pagina = <Watchlist io={io} apri={apri} />;
  else if (sezione === 'analytics') pagina = <Analytics />;
  else if (sezione === 'impostazioni') pagina = <Impostazioni io={io} />;
  else if (sezione === 'notifiche') pagina = <CentroNotifiche />;
  else if (sezione === 'avvio') pagina = <Avvio io={io} nuova={nuova} />;
  else if (sezione === 'guide') pagina = <Guide io={io} id={id ?? null} />;
  else if (sezione === 'supporto') pagina = <Supporto io={io} id={id ?? null} />;
  else if (sezione === 'novita') pagina = <Novita />;
  else if (sezione === 'diagnostica') pagina = <Diagnostica io={io} />;
  else if (sezione === 'condiviso' && id) pagina = <Condiviso codice={id} />;
  else if (sezione === 'gestione' && io.ruolo !== 'utente') pagina = <Gestione io={io} parte={id ?? null} />;
  else if (sezione === 'gestione') pagina = <NonGestisci io={io} />;
  else pagina = <Vuoto icona={SearchX} titolo={tx('Pagina non trovata')}><p><Vai a="/">{tx('Torna alla dashboard')}</Vai></p></Vuoto>;

  return (
    <Cornice io={io} nuova={nuova} versione={versione}>
      <Confine dove={sezione || 'dashboard'} chiave={percorso}><Suspense fallback={<Attesa righe={4} alta />}>{pagina}</Suspense></Confine>
      <Piede io={io} />
      {modulo && <Confine dove="modulo"><Modulo io={io} {...modulo} chiudi={() => apriModulo(null)} /></Confine>}
      {aperto && !modulo && <Dettaglio key={aperto} id={aperto} subitoNo={cerca.has('non-centra')} chiudi={chiudiDettaglio} apri={(t) => vai(sezione === 'alert' && id ? `/alert/${t.id}` : conParametri({ annuncio: t.id }), true)} />}
      {io.avvio.visita !== null && sezione === '' && !modulo && !aperto && <Visita io={io} />}
    </Cornice>
  );
}

export function App() {
  const { percorso } = usePercorso();
  const l = useLingua();
  const [, sezione = '', biglietto] = percorso.split('/');
  const pubblica = PUBBLICHE.includes(sezione);
  const { dati: io, errore, ricarica } = useDati<Io>(pubblica ? null : '/io', 60_000);
  const [fuori, esce] = useState(false);
  const [chiuso, mettiChiuso] = useState<{ messaggio: string | null; finoA: string | null } | null>(null);
  useEffect(() => {
    const f = (): void => esce(true);
    const m = (e: Event): void => mettiChiuso((e as CustomEvent<{ messaggio: string | null; finoA: string | null }>).detail);
    window.addEventListener('scoutly:fuori', f);
    window.addEventListener('scoutly:manutenzione', m);
    return () => { window.removeEventListener('scoutly:fuori', f); window.removeEventListener('scoutly:manutenzione', m); };
  }, []);
  useEffect(() => { if (pubblica) document.title = `${tx(TITOLI[sezione] ?? 'Scoutly')} | Scoutly`; }, [pubblica, sezione, l]);
  // Lingua, tema e fuso sono del conto: aprendo Scoutly da un altro dispositivo si ritrovano.
  const [linguaConto, temaConto, fuso] = [io?.lingua, io?.tema, io?.fuso];
  mettiFuso(fuso);
  useEffect(() => { if (linguaConto) mettiLingua(linguaConto).catch(() => undefined); }, [linguaConto]);
  useEffect(() => { if (temaConto) mettiTema(temaConto); }, [temaConto]);

  let dentro;
  if (pubblica) dentro = <Pubblica sezione={sezione} biglietto={biglietto ?? null} />;
  // Le novità si leggono anche senza conto.
  else if (fuori || errore?.stato === 401) dentro = sezione === 'novita' ? <Novita dentro={false} /> : <Benvenuto />;
  else if (io?.fermo) dentro = <ContoFermo io={io} esci={esci} />;
  else if (io?.servizio.stato === 'chiuso' && io.ruolo === 'utente') dentro = <InManutenzione messaggio={tr(io.servizio.messaggio)} finoA={io.servizio.finoA} riprova={ricarica} />;
  else if (chiuso && (!io || io.ruolo === 'utente')) dentro = <InManutenzione messaggio={tr(chiuso.messaggio)} finoA={chiuso.finoA} riprova={() => { mettiChiuso(null); ricarica(); }} />;
  else if (io) dentro = <Dentro io={io} />;
  else dentro = <div className="partenza"><Marchio lato={44} /><SenzaCollegamento />{errore ? <><Guasto errore={errore} riprova={ricarica} /><Bottone tono="lieve" onClick={() => location.reload()}>{tx('Ricarica la pagina')}</Bottone></> : <Attesa righe={2} />}</div>;
  // Cambiando lingua si ridisegna tutto: ogni frase passa dal dizionario mentre si disegna.
  return <Confine dove="app" chiave={`${l}${pubblica}`}><Suspense key={l} fallback={<div className="partenza"><Marchio lato={44} /><Attesa righe={2} /></div>}>{dentro}</Suspense></Confine>;
}
