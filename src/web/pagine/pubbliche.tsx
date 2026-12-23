// Pagine che si aprono senza entrare: i link delle email, privacy e condizioni.

import { useEffect, useState, type ReactNode } from 'react';
import { SceltaLingua, SceltaTema } from '../componenti/aspetto.tsx';
import { Attesa, Bottone, Guasto, useAzione } from '../componenti/base.tsx';
import { Impara } from '../componenti/annuncio.tsx';
import { Marchio } from '../componenti/logo.tsx';
import { Piede } from '../componenti/piede.tsx';
import { Vai } from '../percorso.tsx';
import { api, useDati, type Errore } from '../rete.ts';
import { dataIntera } from '../date.ts';
import { AGGIORNATE, caricaLegali, type Info, type Pagine } from '../legali/indice.ts';
import { k, lingua, ric, tr, tx } from '../lingua.ts';
import { conSpaziFissi } from '../../condiviso/lingua.ts';

const Foglio = ({ children, testo = false }: { children: ReactNode; testo?: boolean }) => (
  <div className="pubblica">
    <header className="pubblica-alto"><Vai a="/" aria-label="Scoutly"><Marchio lato={38} /></Vai><span className="in-riga-stretta"><SceltaTema conto={false} /><SceltaLingua conto={false} /></span></header>
    <main className={testo ? 'testo-lungo' : 'foglio'}>{children}</main>
    <Piede io={null} />
  </div>
);

/** Un pulsante e il suo esito. Serve un clic vero: i programmi che controllano la posta aprono i link da soli. */
function UnClic({ titolo, testo, bottone, percorso, biglietto, fatto }: { titolo: string; testo: string; bottone: string; percorso: string; biglietto: string; fatto: (indirizzo: string) => { titolo: string; testo: string } }) {
  const [esito, imposta] = useState<{ titolo: string; testo: string } | null>(null);
  const { occupato, fai } = useAzione();
  return (
    <Foglio>
      <h1>{esito?.titolo ?? titolo}</h1>
      <p role={esito ? 'status' : undefined}>{esito?.testo ?? testo}</p>
      {!esito && <Bottone tono="primo" carica={occupato !== null} onClick={() => void fai('si', async () => imposta(fatto((await api<{ indirizzo: string }>(percorso, 'POST', { biglietto })).indirizzo)))}>{bottone}</Bottone>}
    </Foglio>
  );
}

const Conferma = ({ biglietto }: { biglietto: string }) => <UnClic biglietto={biglietto} percorso="/pubblico/conferma" titolo={tx('Vuoi ricevere questi avvisi?')} testo={tx('Qualcuno ti ha aggiunto alle sue ricerche su Scoutly. Se dici di sì, ti arriva un\'email quando esce un annuncio giusto.')} bottone={tx('Sì, mandatemi gli avvisi')}
  fatto={(i) => ({ titolo: tx('Fatto'), testo: tx('Gli avvisi arriveranno a {0}. In ogni email c\'è il link per smettere.', i) })} />;

const Disiscrivi = ({ biglietto }: { biglietto: string }) => <UnClic biglietto={biglietto} percorso="/pubblico/disiscrivi" titolo={tx('Vuoi smettere di ricevere email?')} testo={tx('Vale per tutte le persone che avevano aggiunto il tuo indirizzo, anche in futuro.')} bottone={tx('Non mandatemi più email')}
  fatto={(i) => ({ titolo: tx('Fatto'), testo: i ? tx('A {0} non arriverà più niente da Scoutly.', i) : tx('Non riceverai più email da Scoutly.') })} />;

type Proposta = { parola: string; evita: number; anche: string[] };

function NonCentra({ biglietto }: { biglietto: string }) {
  const [a, imposta] = useState<{ titolo: string; ricerca: string; segnato: boolean } | null>(null);
  const [errore, mettiErrore] = useState<string | null>(null);
  const [proposte, mettiProposte] = useState<Proposta[] | null>(null);
  const [fine, concludi] = useState<string | null>(null);
  const { occupato, fai } = useAzione();
  useEffect(() => { api<{ titolo: string; ricerca: string; segnato: boolean }>('/pubblico/annuncio', 'POST', { biglietto }).then(imposta, (e: Errore) => mettiErrore(e.message)); }, [biglietto]);
  if (errore) return <Foglio><h1>{tx('Link non valido')}</h1><p>{tr(errore)}</p></Foglio>;
  if (!a) return <Foglio><p role="status">{tx('Un attimo…')}</p></Foglio>;
  return (
    <Foglio>
      <h1>{fine ? tx('Fatto') : proposte ? tx('Capito') : tx('Questo annuncio non c\'entra?')}</h1>
      {fine ? <p role="status">{fine}</p> : <p>{ric('<0/><1/>Ricerca: {2}', <strong>{a.titolo}</strong>, <br />, a.ricerca)}</p>}
      {!fine && !proposte && <Bottone tono="primo" carica={occupato !== null} onClick={() => void fai('no', async () => mettiProposte((await api<{ proposte: Proposta[] }>('/pubblico/non-centra', 'POST', { biglietto })).proposte))}>{tx('Non c\'entra')}</Bottone>}
      {!fine && proposte && <Impara proposte={proposte} occupato={occupato} solo={() => concludi(tx('Ho segnato solo questo annuncio.'))} escludi={(parola) => void fai('escludi', async () => { const r = await api<{ tolti: number; parola: string }>('/pubblico/escludi', 'POST', { biglietto, parola }); concludi(tx('D\'ora in poi «{0}» ignora gli annunci con «{1}».', a.ricerca, r.parola)); })} />}
    </Foglio>
  );
}

type Pagina = 'privacy' | 'cookie' | 'termini';
const TITOLO: Record<Pagina, string> = { privacy: k('Privacy'), cookie: k('Cookie'), termini: k('Condizioni d\'uso') };

function Legale({ pagina }: { pagina: Pagina }) {
  const { dati, errore, ricarica } = useDati<Info>('/pubblico/info');
  const [testi, imposta] = useState<Pagine | null>(null);
  const riga = lingua() === 'fr' ? conSpaziFissi : (s: string): string => s;
  useEffect(() => { let vivo = true; caricaLegali[lingua()]().then((m) => { if (vivo) imposta(m.default); }, () => undefined); return () => { vivo = false; }; }, []);
  return (
    <Foglio testo>
      <h1>{tx(TITOLO[pagina])}</h1>
      <p className="tenue">{tx('Ultimo aggiornamento: {0}', dataIntera(`${AGGIORNATE}T12:00:00Z`))}</p>
      {!dati || !testi ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={6} />) : testi[pagina](dati).map((s, i) => (
        <section key={i}>{s.titolo && <h2>{s.titolo}</h2>}{s.testo.map((p, n) => (Array.isArray(p) ? <ul key={n}>{p.map((v) => <li key={v}>{riga(v)}</li>)}</ul> : p && <p key={n}>{riga(p)}</p>))}</section>
      ))}
    </Foglio>
  );
}

export function Pubblica({ sezione, biglietto }: { sezione: string; biglietto: string | null }) {
  if (biglietto && sezione === 'conferma') return <Conferma biglietto={biglietto} />;
  if (biglietto && sezione === 'disiscrivi') return <Disiscrivi biglietto={biglietto} />;
  if (biglietto && sezione === 'a') return <NonCentra biglietto={biglietto} />;
  if (sezione === 'privacy' || sezione === 'cookie' || sezione === 'termini') return <Legale pagina={sezione} />;
  return <Foglio><h1>{tx('Link non valido')}</h1><p>{tx('Questo indirizzo non porta a niente. Se arriva da un\'email, copialo tutto.')}</p></Foglio>;
}
