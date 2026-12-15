// Un elenco di annunci trovati, a pagine, con il dettaglio che si apre sopra.

import { useState, type ReactNode } from 'react';
import { api, useDati } from '../rete.ts';
import type { Pagina, Trovato } from '../tipi.ts';
import { Scheda } from './annuncio.tsx';
import { Attesa, Bottone, Guasto, useAzione } from './base.tsx';

export function Elenco({ filtro, apri, vuoto, conRicerca = true }: { filtro: Record<string, string>; apri: (t: Trovato) => void; vuoto: ReactNode; conRicerca?: boolean }) {
  const percorso = `/trovati?${new URLSearchParams({ ...filtro, n: '24' })}`;
  const { dati, errore, ricarica } = useDati<Pagina>(percorso, 60_000);
  // Le pagine dopo la prima valgono solo per questo filtro: cambiandolo si riparte.
  const [dopo, imposta] = useState<{ percorso: string } & Pagina>({ percorso, voci: [], altri: null });
  const { occupato, fai } = useAzione();
  const mie = dopo.percorso === percorso ? dopo : { percorso, voci: [], altri: null };
  if (!dati) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />;
  const prime = new Set(dati.voci.map((t) => t.id));
  const voci = [...dati.voci, ...mie.voci.filter((t) => !prime.has(t.id))];
  if (!voci.length) return <>{vuoto}</>;
  const altri = mie.voci.length ? mie.altri : dati.altri;
  return (
    <>
      <div className="schede">{voci.map((t) => <Scheda key={t.id} t={t} apri={apri} conRicerca={conRicerca} />)}</div>
      {altri && <div className="altri"><Bottone carica={occupato === 'altri'} onClick={() => void fai('altri', async () => {
        const p = await api<Pagina>(`${percorso}&prima=${encodeURIComponent(altri)}`);
        imposta({ percorso, voci: [...mie.voci, ...p.voci], altri: p.altri });
      })}>Mostra altri</Bottone></div>}
    </>
  );
}
