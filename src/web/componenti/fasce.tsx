// Le strisce in cima alla pagina: il collegamento che manca, le manutenzioni, le comunicazioni di chi gestisce, gli urgenti, la versione nuova.

import { CloudOff, Info, RefreshCw, TriangleAlert, Wrench, X } from 'lucide-react';
import { tra } from '../date.ts';
import { ric, tr, tx } from '../lingua.ts';
import { usePercorso, Vai } from '../percorso.tsx';
import { aggiorna, api, riprovaAdesso, useCollegamento } from '../rete.ts';
import type { Io } from '../tipi.ts';
import { Bottone, useAzione } from './base.tsx';
import type { Versione } from './piede.tsx';

/** Si vede solo quando il server non risponde da un po': la pagina riprova da sola. */
export function SenzaCollegamento() {
  const c = useCollegamento();
  if (c === 'bene') return null;
  return (
    <div className="striscia striscia-attenzione" role="status">
      <CloudOff size={18} aria-hidden="true" />
      <p><strong>{c === 'senza_rete' ? tx('Sei senza rete.') : c === 'riavvio' ? tx('Scoutly si sta riavviando.') : tx('Il server non risponde.')}</strong>{' '}{c === 'senza_rete' ? tx('Vedi gli ultimi dati letti. Le ricerche continuano sul server.') : c === 'riavvio' ? tx('Succede durante gli aggiornamenti: tra poco questa pagina si riprende da sola.') : tx('Riprovo da solo; quello che vedi è di prima.')}</p>
      <Bottone piccolo icona={RefreshCw} onClick={riprovaAdesso}>{tx('Riprova adesso')}</Bottone>
    </div>
  );
}

const ICONA = { info: Info, attenzione: TriangleAlert, problema: TriangleAlert } as const;

export function Fasce({ io, versione }: { io: Io; versione: Versione | null }) {
  const { percorso, cerca } = usePercorso();
  const { occupato, fai } = useAzione();
  const chiudi = (cosa: string): void => void fai(cosa, async () => { await api('/chiusure', 'POST', { cosa }); aggiorna('/io'); });
  return (
    <>
      <SenzaCollegamento />
      {io.servizio.stato === 'sola_lettura' && <div className="striscia striscia-attenzione" role="status"><Wrench size={18} aria-hidden="true" /><p><strong>{tx('Scoutly è in sola lettura.')}</strong>{' '}{tr(io.servizio.messaggio) || tx('Puoi guardare tutto; le modifiche riprendono tra poco.')}{io.servizio.finoA ? ` ${tx('Fino {0}.', tra(io.servizio.finoA))}` : ''}</p></div>}
      {io.servizio.stato === 'chiuso' && <div className="striscia striscia-attenzione" role="status"><Wrench size={18} aria-hidden="true" /><p><strong>{tx('Manutenzione in corso.')}</strong>{' '}{tx('La vedi solo tu che gestisci: per gli altri c\'è la pagina di manutenzione.')}</p></div>}
      {io.banner.map((b) => {
        const I = b.modo ? Wrench : ICONA[b.tono];
        return (
          <div key={b.cosa} className={`striscia striscia-${b.tono}`} role="status">
            <I size={18} aria-hidden="true" />
            <p><strong>{tr(b.titolo)}</strong>{b.testo && ` ${tr(b.testo)}`}{b.url && <>{' '}{b.url.startsWith('/') ? <Vai a={b.url}>{tx('Apri')}</Vai> : <a href={b.url} target="_blank" rel="noreferrer noopener">{tx('Apri')}</a>}</>}</p>
            <button type="button" className="icona-sola" aria-label={tx('Chiudi «{0}»', tr(b.titolo))} disabled={occupato === b.cosa} onClick={() => chiudi(b.cosa)}><X size={18} aria-hidden="true" /></button>
          </div>
        );
      })}
      {versione && <div className="striscia striscia-info" role="status"><Info size={18} aria-hidden="true" /><p>{ric('È uscita la versione {0} di Scoutly{1}', versione.version, versione.notes[0] ? `: ${versione.notes[0]}` : '.')}</p><Bottone piccolo tono="primo" onClick={() => location.reload()}>{tx('Ricarica')}</Bottone></div>}
      {io.urgenti > 0 && !(percorso === '/alert' && cerca.get('vista') === 'urgenti') && (
        <p className="urgenti-fascia" role="status"><span aria-hidden="true">🚨</span>{io.urgenti === 1 ? tx('Un annuncio urgente da guardare') : tx('{0} annunci urgenti da guardare', io.urgenti)}<Vai a="/alert?vista=urgenti">{tx('Guardali')}</Vai></p>
      )}
    </>
  );
}
