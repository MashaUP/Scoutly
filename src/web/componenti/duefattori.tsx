// La verifica in due passaggi: si accende inquadrando un codice con un'app (Google Authenticator, Aegis, 1Password…), poi al pannello serve anche quello.

import { KeyRound, ShieldCheck, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import { qr } from '../../condiviso/qr.ts';
import { ric, tx } from '../lingua.ts';
import { aggiorna, api } from '../rete.ts';
import type { Io } from '../tipi.ts';
import { Bottone, Campo, Testo, useAzione, useMessaggi } from './base.tsx';
import { copia } from './condividi.tsx';

/** Il codice QR disegnato qui: il segreto non passa da nessun altro sito. */
export function DisegnoQr({ testo }: { testo: string }) {
  const m = qr(testo);
  const n = m.length + 8;
  return <svg className="qr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={tx('Codice QR da inquadrare con l\'app dei codici')}><rect width={n} height={n} fill="#fff" /><path fill="#000" d={m.flatMap((r, y) => r.map((si, x) => (si ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')} /></svg>;
}

export function CampoCodice({ nome, invia, occupato, bottone, tono = 'primo' }: { nome: string; invia: (codice: string) => void; occupato: boolean; bottone: string; tono?: 'primo' | 'pericolo' }) {
  const [codice, scrivi] = useState('');
  return (
    <form className="in-riga" onSubmit={(e) => { e.preventDefault(); invia(codice); }}>
      <Campo nome={nome}>{(id) => <Testo id={id} autoFocus autoComplete="one-time-code" spellCheck={false} maxLength={20} value={codice} onChange={(e) => scrivi(e.target.value)} />}</Campo>
      <Bottone type="submit" tono={tono} disabled={codice.trim().length < 6} carica={occupato}>{bottone}</Bottone>
    </form>
  );
}

export function DueFattori({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const [nuovo, imposta] = useState<{ segreto: string; indirizzo: string } | null>(null);
  const [riserva, mettiRiserva] = useState<string[] | null>(null);
  const [togliendo, mettiTogliendo] = useState(false);
  if (riserva) {
    return (
      <div className="pila-stretta">
        <p><strong>{tx('È accesa. Salva questi codici di riserva:')}</strong>{' '}{tx('ognuno vale una volta sola, se perdi il telefono. Non li rivedrai più.')}</p>
        <ul className="codici">{riserva.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
        <span className="in-riga-stretta"><Bottone onClick={() => void copia(riserva.join('\n')).then((si) => di(si ? tx('Codici copiati') : tx('Copiali a mano'), { male: !si }))}>{tx('Copia')}</Bottone><Bottone tono="primo" onClick={() => { mettiRiserva(null); aggiorna('/io', '/sessioni'); }}>{tx('Li ho salvati')}</Bottone></span>
      </div>
    );
  }
  if (io.dueFattori.attiva) {
    return (
      <div className="pila-stretta">
        <p><span className="bollo bollo-bene">{tx('Accesa')}</span></p>
        {togliendo ? <CampoCodice nome={tx('Codice dell\'app, o uno di riserva')} bottone={tx('Spegni la verifica')} tono="pericolo" occupato={occupato === 'via'} invia={(codice) => void fai('via', async () => { await api('/due-fattori/togli', 'POST', { codice }); mettiTogliendo(false); aggiorna('/io'); }, tx('Verifica spenta'))} />
          : <span><Bottone icona={ShieldOff} onClick={() => mettiTogliendo(true)}>{tx('Spegni')}</Bottone></span>}
      </div>
    );
  }
  if (!nuovo) return <div className="pila-stretta"><p className="tenue">{io.ruolo === 'utente' ? tx('Facoltativa: aggiunge un codice del telefono all\'accesso con Google per le azioni delicate.') : tx('Chi gestisce Scoutly deve averla: senza, il pannello resta chiuso.')}</p><span><Bottone icona={ShieldCheck} tono={io.ruolo === 'utente' ? 'secondo' : 'primo'} carica={occupato === 'i'} onClick={() => void fai('i', async () => imposta(await api('/due-fattori/inizia', 'POST', {})))}>{tx('Accendi')}</Bottone></span></div>;
  return (
    <div className="pila-stretta">
      <ol className="passaggi">
        <li>{tx('Apri un\'app per i codici, per esempio Google Authenticator, Aegis o il gestore di password.')}</li>
        <li>{tx('Inquadra questo disegno.')}<DisegnoQr testo={nuovo.indirizzo} /><small className="tenue">{ric('Oppure scrivi a mano: <0/>', <code>{nuovo.segreto.replace(/(.{4})/g, '$1 ').trim()}</code>)}</small></li>
        <li>{tx('Scrivi qui le sei cifre che vedi.')}</li>
      </ol>
      <CampoCodice nome={tx('Codice dell\'app')} bottone={tx('Accendi la verifica')} occupato={occupato === 'a'} invia={(codice) => void fai('a', async () => { mettiRiserva((await api<{ riserva: string[] }>('/due-fattori/attiva', 'POST', { codice })).riserva); imposta(null); })} />
    </div>
  );
}

/** Al posto del pannello quando manca la verifica: si accende, o si scrive il codice. */
export function ServeVerifica({ io, fatto }: { io: Io; fatto: () => void }) {
  const { occupato, fai } = useAzione();
  return (
    <section className="riquadro blocco">
      <h2 className="con-icona"><KeyRound size={20} aria-hidden="true" />{io.dueFattori.attiva ? tx('Conferma che sei tu') : tx('Prima accendi la verifica in due passaggi')}</h2>
      {io.dueFattori.attiva ? <CampoCodice nome={tx('Codice dell\'app, o uno di riserva')} bottone={tx('Entra nel pannello')} occupato={occupato === 'v'} invia={(codice) => void fai('v', async () => { await api('/due-fattori/verifica', 'POST', { codice }); aggiorna('/io', '/gestione'); fatto(); })} /> : <DueFattori io={io} />}
    </section>
  );
}
