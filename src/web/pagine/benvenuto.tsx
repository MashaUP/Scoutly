// La pagina per chi non è ancora entrato. La prova qui dentro usa le stesse regole dell'app, su annunci inventati.

import { BellRing, EyeOff, ListChecks, LogIn, Mail, Send, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { conta, giudica } from '../../condiviso/confronto.ts';
import { SPEC_VUOTA, type AnnuncioLetto, type Spec } from '../../condiviso/tipi.ts';
import { Interruttore } from '../componenti/base.tsx';
import { Marchio } from '../componenti/logo.tsx';
import { Piede } from '../componenti/piede.tsx';
import { Onda } from '../componenti/onda.tsx';
import { motivoPrincipale } from '../componenti/annuncio.tsx';
import { SceltaLingua, SceltaTema } from '../componenti/aspetto.tsx';
import { SenzaCollegamento } from '../componenti/fasce.tsx';
import { usePercorso } from '../percorso.tsx';
import { useDati } from '../rete.ts';
import { euro, k, ric, tr, tx } from '../lingua.ts';

// lingue: titoli inventati di annunci italiani, come quelli veri dei marketplace
const ESEMPI: { nome: string; max: number; tetto: number; voci: [string, number][] }[] = [
  { nome: 'Terrorscape', max: 60, tetto: 120, voci: [['Terrorscape gioco da tavolo ITA, come nuovo', 48], ['Terrorscape + bustine protettive', 55], ['Terorscape gioco in scatola', 40], ['Espansione Terrorscape', 30], ['Terrorscape seconda edizione, sigillato', 75], ['Terrorscape scatola vuota', 5], ['Cerco Terrorscape in italiano', 50]] },
  { nome: 'iPhone 14', max: 350, tetto: 600, voci: [['iPhone 14 128 GB blu, batteria 89%', 340], ['Apple iPhone 14 nero con caricatore', 330], ['14 iPhone nuovo mai aperto', 345], ['iPhone 14 Pro 256 GB', 480], ['Cover per iPhone 14', 6], ['iPhone 14 per pezzi di ricambio', 90], ['Scatola iPhone 14 vuota', 10]] },
  { nome: 'Air Force 1', max: 70, tetto: 250, voci: [['Nike Air Force 1 bianche, 42', 45], ['Scarpe Nike Air Force 1 nere', 60], ['Force 1 Air Nike bianche', 50], ['Lacci per Air Force 1', 4], ['Nike Air Force 1 replica', 35], ['Nike Air Force 1 edizione limitata', 220], ['Cerco Air Force 1 numero 41', 50]] },
];
const SEGNI = { avviso: k('Ti avviso'), controllare: k('Da controllare'), scartato: k('Scartato') } as const;

function Prova() {
  const [i, scegli] = useState(0);
  const e = ESEMPI[i]!;
  const [max, imposta] = useState(e.max);
  const [senza, cambia] = useState(false);
  const spec = useMemo<Spec>(() => ({ ...SPEC_VUOTA, nome: e.nome, prezzoA: max * 100, senzaEspansioni: senza }), [e, max, senza]);
  const giudizi = e.voci.map(([titolo, prezzo]) => ({ titolo, prezzo, g: giudica(spec, { titolo, prezzo: prezzo * 100, prezzoTotale: null, condizione: null, valuta: 'EUR' } satisfies Pick<AnnuncioLetto, 'titolo' | 'prezzo' | 'prezzoTotale' | 'condizione' | 'valuta'>) }));
  const n = conta(giudizi.map((x) => x.g));
  return (
    <section className="prova" aria-label={tx('Prova le regole')}>
      <div className="pillole" role="group" aria-label={tx('Esempio')}>{ESEMPI.map((x, k) => <button key={x.nome} type="button" aria-pressed={k === i} onClick={() => { scegli(k); imposta(x.max); cambia(false); }}>{x.nome}</button>)}</div>
      <label className="prova-prezzo"><span>{ric('Fino a <0/>', <strong>{euro(max * 100)}</strong>)}</span><input type="range" min={5} max={e.tetto} step={5} value={max} onChange={(x) => imposta(Number(x.target.value))} /></label>
      {i === 0 && <div className="riga-interruttore"><span>{tx('Niente espansioni')}</span><Interruttore nome={tx('Niente espansioni')} acceso={senza} cambia={cambia} /></div>}
      <p className="prova-conta" role="status">{ric('<0/> su {1} ti sarebbero arrivati', <strong>{n.avviserebbe}</strong>, n.letti)}</p>
      <ul>{giudizi.map(({ titolo, prezzo, g }) => <li key={titolo} className={`prova-${g.esito}`}><span><strong>{titolo}</strong><small>{tr(motivoPrincipale(g.motivi)?.testo)}</small></span><span className="prova-esito">{euro(prezzo * 100)}<em className={`esito esito-${g.esito}`}>{tx(SEGNI[g.esito])}</em></span></li>)}</ul>
      <p className="tenue">{tx('Annunci inventati, regole vere: sono le stesse che Scoutly usa per te.')}</p>
    </section>
  );
}

const GIORNATA = [{ ora: 8, nuovi: 1 }, { ora: 13, nuovi: 0 }, { ora: 18, nuovi: 3 }, { ora: 22, nuovi: 2 }].map((f) => ({ ...f, quando: '', letture: 1, passata: true }));
const SERA = new Date(2026, 0, 1, 23, 40);

export function Benvenuto() {
  const { cerca, percorso } = usePercorso();
  const accesso = cerca.get('accesso');
  const { dati: info } = useDati<{ iscrizioni: boolean }>('/pubblico/info');
  const entra = `/accesso/google${percorso === '/' ? '' : `?verso=${encodeURIComponent(percorso)}`}`;
  return (
    <div className="pubblica">
      <header className="pubblica-alto"><Marchio lato={38} /><span className="in-riga-stretta"><SceltaTema conto={false} /><SceltaLingua conto={false} /><a className="bottone bottone-secondo" href={entra}><span>{tx('Entra')}</span></a></span></header>
      <SenzaCollegamento />
      <main>
        <section className="apertura">
          <div>
            <h1>{tx('Cerca una volta sola. Poi guarda lui.')}</h1>
            <p>{tx('Dici cosa vuoi e quanto vuoi spendere. Scoutly controlla Vinted, eBay e gli altri marketplace negli orari che scegli, e ti scrive quando esce l\'annuncio giusto.')}</p>
            {accesso && <p className="nota nota-male" role="alert">{accesso === 'chiuse' ? tx('Le iscrizioni sono chiuse: può entrare solo chi ha già un conto.') : tx('L\'accesso con Google non è riuscito. Riprova.')}</p>}
            {!accesso && info?.iscrizioni === false && <p className="nota">{tx('In questo momento le iscrizioni sono chiuse. Se hai già un conto entra come sempre.')}</p>}
            <a className="bottone bottone-primo bottone-grande" href={entra}><LogIn size={20} aria-hidden="true" /><span>{tx('Entra con Google')}</span></a>
            <p className="tenue">{tx('Gratis. Non ti chiedo gli account dei marketplace.')}</p>
          </div>
          <Prova />
        </section>
        <section className="giornata"><h2>{tx('Guarda lui, anche quando dormi')}</h2><p>{tx('Scegli le ore. A ogni passaggio Scoutly confronta gli annunci appena usciti con quello che cerchi.')}</p><Onda fasce={GIORNATA} adesso={SERA} /></section>
        <section className="punti">
          <div><h2>{tx('Ti scrive dove vuoi')}</h2><ul className="dove-avvisa"><li>{ric('<0/>Telegram', <Send size={20} aria-hidden="true" />)}</li><li>{ric('<0/>Gruppi Telegram', <Users size={20} aria-hidden="true" />)}</li><li>{ric('<0/>Email, anche a più indirizzi', <Mail size={20} aria-hidden="true" />)}</li><li>{ric('<0/>Notifiche del browser', <BellRing size={20} aria-hidden="true" />)}</li></ul></div>
          <div><h2>{tx('Prima vedi cosa troverebbe')}</h2><p>{ric('<0/>L\'anteprima mostra quali annunci ti avrebbe segnalato e quali no, con il motivo. Poi decidi.', <ListChecks size={20} aria-hidden="true" />)}</p></div>
          <div><h2>{tx('Non compra e non scrive a nessuno')}</h2><p>{ric('<0/>Guarda e basta. Non conserva niente su chi vende, e se un sito dice di fermarsi si ferma.', <EyeOff size={20} aria-hidden="true" />)}</p></div>
        </section>
      </main>
      <Piede io={null} />
    </div>
  );
}
