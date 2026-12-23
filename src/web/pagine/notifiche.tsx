// Il centro notifiche: tutto quello che Scoutly ti ha detto, anche se il messaggio sul telefono si è perso.

import { Archive, ArchiveRestore, CheckCheck, Inbox, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Attesa, Bottone, Guasto, Linguette, Vuoto, useAzione } from '../componenti/base.tsx';
import { RigaNotifica, segnaNotifiche } from '../componenti/campana.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { k, tx } from '../lingua.ts';
import { conParametri, usePercorso, Vai, vai } from '../percorso.tsx';
import { api, useDati } from '../rete.ts';
import type { Notifica } from '../tipi.ts';

const TIPI = [{ id: '', nome: k('Ogni tipo') }, { id: 'annunci', nome: k('Annunci nuovi') }, { id: 'ribasso', nome: k('Ribassi') }, { id: 'non_disponibile', nome: k('Non più disponibili') }, { id: 'modifica', nome: k('Modifiche') }, { id: 'errore', nome: k('Problemi') },
  { id: 'collegamento', nome: k('Collegamenti') }, { id: 'aggiornamento', nome: k('Aggiornamenti') }, { id: 'comunicazione', nome: k('Comunicazioni') }, { id: 'manutenzione', nome: k('Manutenzioni') }, { id: 'supporto', nome: k('Supporto') }, { id: 'condivisione', nome: k('Condivisioni') }] as const;
type Pagina = { voci: Notifica[]; altri: string | null; daLeggere: number };

export function CentroNotifiche() {
  const { cerca } = usePercorso();
  const quali = (['tutte', 'nuove', 'archivio'] as const).find((q) => q === cerca.get('quali')) ?? 'tutte';
  const tipo = TIPI.find((t) => t.id === cerca.get('tipo'))?.id ?? '';
  const percorso = `/notifiche?${new URLSearchParams({ n: '30', ...(tipo ? { tipo } : {}), ...(quali === 'nuove' ? { nonLette: '1' } : quali === 'archivio' ? { archiviate: '1' } : {}) })}`;
  const { dati, errore, ricarica } = useDati<Pagina>(percorso, 60_000);
  const [dopo, imposta] = useState<{ percorso: string } & Omit<Pagina, 'daLeggere'>>({ percorso, voci: [], altri: null });
  const [scelte, scegli] = useState<string[]>([]);
  const { occupato, fai } = useAzione();
  const mie = dopo.percorso === percorso ? dopo : { voci: [], altri: null };
  const voci = [...(dati?.voci ?? []), ...mie.voci.filter((v) => !dati?.voci.some((x) => x.id === v.id))];
  const altri = mie.voci.length ? mie.altri : dati?.altri ?? null;
  const qui = scelte.filter((id) => voci.some((v) => v.id === id));
  const azione = (a: Parameters<typeof segnaNotifiche>[0], bene: string, ids: string[] | null = qui): void => void fai(a, async () => { await segnaNotifiche(a, ids); scegli([]); imposta({ percorso: '', voci: [], altri: null }); }, bene);
  return (
    <>
      <Testata titolo={tx('Notifiche')} sotto={tx('Annunci, ribassi, problemi e comunicazioni. Restano qui anche se il messaggio sul telefono si perde.')}>
        {(dati?.daLeggere ?? 0) > 0 && <Bottone icona={CheckCheck} carica={occupato === 'lette'} onClick={() => azione('lette', tx('Tutte segnate come lette'), null)}>{tx('Segna tutte lette')}</Bottone>}
      </Testata>
      <div className="filtri">
        <Linguette nome={tx('Quali notifiche')} voci={[{ id: 'tutte', nome: k('Tutte') }, { id: 'nuove', nome: k('Da leggere'), ...(dati?.daLeggere ? { numero: dati.daLeggere } : {}) }, { id: 'archivio', nome: k('Archivio') }]} scelta={quali} cambia={(q) => { scegli([]); vai(conParametri({ quali: q === 'tutte' ? null : q }), true); }} />
        <select aria-label={tx('Tipo di notifica')} value={tipo} onChange={(e) => vai(conParametri({ tipo: e.target.value || null }), true)}>{TIPI.map((t) => <option key={t.id} value={t.id}>{tx(t.nome)}</option>)}</select>
      </div>
      {qui.length > 0 && (
        <div className="barra-azioni" role="toolbar" aria-label={tx('Azioni sulle notifiche scelte')}>
          <strong>{tx('{0} scelte', qui.length)}</strong>
          <Bottone piccolo icona={CheckCheck} onClick={() => azione('lette', tx('Segnate come lette'))}>{tx('Lette')}</Bottone>
          <Bottone piccolo onClick={() => azione('da_leggere', tx('Segnate da leggere'))}>{tx('Da leggere')}</Bottone>
          {quali === 'archivio' ? <Bottone piccolo icona={ArchiveRestore} onClick={() => azione('riprendi', tx('Riprese dall\'archivio'))}>{tx('Riprendi')}</Bottone> : <Bottone piccolo icona={Archive} onClick={() => azione('archivia', tx('Archiviate'))}>{tx('Archivia')}</Bottone>}
          <Bottone piccolo icona={Trash2} onClick={() => azione('elimina', tx('Eliminate'))}>{tx('Elimina')}</Bottone>
          <Bottone piccolo tono="lieve" onClick={() => scegli([])}>{tx('Annulla')}</Bottone>
        </div>
      )}
      {!dati ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={5} />) : voci.length ? (
        <ul className="riquadro lista-notifiche">{voci.map((n) => (
          <li key={n.id}><input type="checkbox" className="ricerca-spunta" aria-label={tx('Scegli questa notifica')} checked={qui.includes(n.id)} onChange={(e) => scegli((v) => (e.target.checked ? [...v, n.id] : v.filter((x) => x !== n.id)))} /><RigaNotifica n={n} /></li>
        ))}</ul>
      ) : <Vuoto icona={Inbox} titolo={quali === 'nuove' ? tx('Hai letto tutto') : quali === 'archivio' ? tx('Archivio vuoto') : tx('Ancora nessuna notifica')}><p>{tx('Quando esce qualcosa lo trovi qui.')} <Vai a="/impostazioni#avvisi">{tx('Scegli dove ricevere gli avvisi')}</Vai></p></Vuoto>}
      {altri && <div className="altri"><Bottone carica={occupato === 'altri'} onClick={() => void fai('altri', async () => { const p = await api<Pagina>(`${percorso}&prima=${encodeURIComponent(altri)}`); imposta({ percorso, voci: [...mie.voci, ...p.voci], altri: p.altri }); })}>{tx('Mostra altre')}</Bottone></div>}
    </>
  );
}
