import { Bell, CheckCheck, Heart } from 'lucide-react';
import { Bottone, Linguette, Vuoto, useAzione } from '../componenti/base.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { Elenco } from '../componenti/elenco.tsx';
import { NOME_FONTE, FONTI } from '../../condiviso/tipi.ts';
import { conParametri, usePercorso, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Io, Ricerca, Trovato } from '../tipi.ts';

const VISTE = [{ id: 'nuovi', nome: 'Nuovi' }, { id: 'avvisi', nome: 'Tutti' }, { id: 'controllare', nome: 'Da controllare' }, { id: 'scartati', nome: 'Scartati' }] as const;
const VUOTO: Record<(typeof VISTE)[number]['id'], [string, string]> = {
  nuovi: ['Hai visto tutto', 'Quando esce qualcosa lo trovi qui, e dove hai scelto di farti avvisare.'],
  avvisi: ['Ancora nessun alert', 'Qui restano tutti gli annunci giusti trovati dalle tue ricerche.'],
  controllare: ['Niente da controllare', 'Gli annunci su cui ho un dubbio finiscono qui, senza avviso.'],
  scartati: ['Niente di scartato', 'Gli annunci scartati restano qui sette giorni, con il motivo.'],
};

export function Alert({ io, apri }: { io: Io; apri: (t: Trovato) => void }) {
  const { cerca } = usePercorso();
  const vista = VISTE.find((v) => v.id === cerca.get('vista'))?.id ?? 'avvisi';
  const ricerca = cerca.get('ricerca') ?? '';
  const fonte = cerca.get('fonte') ?? '';
  const { dati } = useDati<{ voci: Ricerca[] }>('/ricerche');
  const { occupato, fai } = useAzione();
  return (
    <>
      <Testata titolo="Alert" sotto="Gli annunci giusti, dal più recente">
        {io.nuovi > 0 && <Bottone icona={CheckCheck} carica={occupato === 'visti'} onClick={() => void fai('visti', async () => { await api('/trovati/visti', 'POST', {}); aggiorna('/trovati', '/io', '/dashboard'); })}>Segna tutti come visti</Bottone>}
      </Testata>
      <div className="filtri">
        <Linguette nome="Quali annunci" voci={VISTE.map((v) => ({ ...v, ...(v.id === 'nuovi' && io.nuovi ? { numero: io.nuovi } : {}) }))} scelta={vista} cambia={(v) => vai(conParametri({ vista: v === 'avvisi' ? null : v }), true)} />
        <select aria-label="Ricerca" value={ricerca} onChange={(e) => vai(conParametri({ ricerca: e.target.value || null }), true)}><option value="">Tutte le ricerche</option>{dati?.voci.map((r) => <option key={r.id} value={r.id}>{r.titolo}</option>)}</select>
        <select aria-label="Marketplace" value={fonte} onChange={(e) => vai(conParametri({ fonte: e.target.value || null }), true)}><option value="">Tutti i marketplace</option>{FONTI.map((f) => <option key={f} value={f}>{NOME_FONTE[f]}</option>)}</select>
      </div>
      <Elenco filtro={{ vista, ...(ricerca ? { ricerca } : {}), ...(fonte ? { fonte } : {}) }} apri={apri} vuoto={<Vuoto icona={Bell} titolo={VUOTO[vista][0]}><p>{VUOTO[vista][1]}</p></Vuoto>} />
    </>
  );
}

export function Preferiti({ apri }: { apri: (t: Trovato) => void }) {
  return (
    <>
      <Testata titolo="Preferiti" sotto="Gli annunci che hai salvato. Prezzo e disponibilità sono dell'ultimo sguardo." />
      <Elenco filtro={{ vista: 'preferiti' }} apri={apri} vuoto={<Vuoto icona={Heart} titolo="Nessun preferito"><p>Tocca «Salva» su un annuncio per ritrovarlo qui. <Vai a="/alert">Vai agli alert</Vai></p></Vuoto>} />
    </>
  );
}
