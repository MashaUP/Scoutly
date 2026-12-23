// Due pagine che prendono il posto dell'app: la manutenzione, e il conto sospeso o in via di cancellazione.

import { Clock3, Download, LogOut, RotateCcw, Wrench } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { SceltaLingua, SceltaTema } from '../componenti/aspetto.tsx';
import { Bottone, useAzione } from '../componenti/base.tsx';
import { Marchio } from '../componenti/logo.tsx';
import { Piede } from '../componenti/piede.tsx';
import { dataIntera, tra } from '../date.ts';
import { tr, tx } from '../lingua.ts';
import { aggiorna, api } from '../rete.ts';
import type { Io } from '../tipi.ts';

const Foglio = ({ children }: { children: ReactNode }) => (
  <div className="pubblica">
    <header className="pubblica-alto"><Marchio lato={38} /><span className="in-riga-stretta"><SceltaTema conto={false} /><SceltaLingua conto={false} /></span></header>
    <main className="foglio">{children}</main>
    <Piede io={null} />
  </div>
);

export function InManutenzione({ messaggio, finoA, riprova }: { messaggio: string; finoA: string | null; riprova: () => void }) {
  // Quando si riapre, la pagina se ne accorge da sola.
  useEffect(() => { const t = setInterval(riprova, 30_000); return () => clearInterval(t); }, [riprova]);
  return (
    <Foglio>
      <span className="vuoto-icona"><Wrench size={28} aria-hidden="true" /></span>
      <h1>{tx('Scoutly è in manutenzione')}</h1>
      <p>{messaggio || tx('Stiamo sistemando qualcosa. Le tue ricerche, gli annunci e le impostazioni sono al sicuro.')}</p>
      {finoA && <p className="con-icona"><Clock3 size={18} aria-hidden="true" />{tx('Riapre {0}, salvo imprevisti.', tra(finoA))}</p>}
      <Bottone icona={RotateCcw} onClick={riprova}>{tx('Controlla adesso')}</Bottone>
      <p className="tenue">{tx('Questa pagina si riapre da sola.')}</p>
    </Foglio>
  );
}

export function ContoFermo({ io, esci }: { io: Io; esci: () => void }) {
  const { occupato, fai } = useAzione();
  const f = io.fermo!;
  return (
    <Foglio>
      {f.tipo === 'sospeso' ? <><h1>{tx('Il tuo conto è sospeso')}</h1><p>{f.motivo ? tr(f.motivo) : tx('L\'ha sospeso chi gestisce Scoutly.')}</p><p className="tenue">{tx('Le ricerche sono ferme e i dati restano. Se pensi sia un errore scrivi a chi gestisce Scoutly dai contatti in fondo.')}</p></>
        : <><h1>{tx('Il tuo conto sta per essere cancellato')}</h1><p>{f.sparisceIl ? tx('Tutto sparisce il {0}. Fino ad allora puoi ripensarci: ricerche, canali e annunci tornano com\'erano.', dataIntera(f.sparisceIl)) : ''}</p>
          <Bottone tono="primo" icona={RotateCcw} carica={occupato === 'r'} onClick={() => void fai('r', async () => { await api('/io/riprendi', 'POST', {}); aggiorna(); }, tx('Bentornato: è tutto com\'era'))}>{tx('Ci ho ripensato')}</Bottone></>}
      <span className="in-riga-stretta"><a className="bottone bottone-secondo" href="/api/io/esporta" download="scoutly-dati.json"><Download size={18} aria-hidden="true" /><span>{tx('Scarica i miei dati')}</span></a>{io.modo === 'server' && <Bottone icona={LogOut} onClick={esci}>{tx('Esci')}</Bottone>}</span>
    </Foglio>
  );
}
