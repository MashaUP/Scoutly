// La cornice dell'app: menu a sinistra, barra in alto, e sul telefono il menu in basso.

import { Bell, ChartColumn, Eye, Heart, House, LogOut, Plus, Search, Settings, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Spec } from '../../condiviso/tipi.ts';
import { tra } from '../date.ts';
import { Vai, usePercorso } from '../percorso.tsx';
import { api, useDati } from '../rete.ts';
import type { Dashboard, Io } from '../tipi.ts';
import { Bottone } from './base.tsx';
import { Cerca } from './cerca.tsx';
import { Marchio } from './logo.tsx';

const VOCI: { a: string; nome: string; icona: LucideIcon; basso: boolean }[] = [
  { a: '/', nome: 'Dashboard', icona: House, basso: true }, { a: '/ricerche', nome: 'Ricerche', icona: Search, basso: true }, { a: '/alert', nome: 'Alert', icona: Bell, basso: true },
  { a: '/preferiti', nome: 'Preferiti', icona: Heart, basso: true }, { a: '/analytics', nome: 'Analytics', icona: ChartColumn, basso: false }, { a: '/impostazioni', nome: 'Impostazioni', icona: Settings, basso: false },
];

export const iniziali = (nome: string): string => nome.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || 'S';
export const esci = (): void => void api('/esci', 'POST', {}).finally(() => location.assign('/'));

function Profilo({ io, conNome = false }: { io: Io; conNome?: boolean }) {
  const [aperto, apri] = useState(false);
  const r = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aperto) return undefined;
    const fuori = (e: PointerEvent): void => { if (!r.current?.contains(e.target as Node)) apri(false); };
    const tasto = (e: KeyboardEvent): void => { if (e.key === 'Escape') apri(false); };
    window.addEventListener('pointerdown', fuori);
    window.addEventListener('keydown', tasto);
    return () => { window.removeEventListener('pointerdown', fuori); window.removeEventListener('keydown', tasto); };
  }, [aperto]);
  return (
    <div className={`profilo${conNome ? ' profilo-largo' : ''}`} ref={r}>
      <button type="button" aria-expanded={aperto} aria-label="Il tuo profilo" onClick={() => apri(!aperto)}>
        <span className="tondo">{iniziali(io.nome)}</span>
        {conNome && <span className="profilo-nome"><strong>{io.nome || 'Il tuo Scoutly'}</strong><small>{io.email ?? 'Su questo computer'}</small></span>}
      </button>
      {aperto && (
        <div className="menu" onClick={() => apri(false)}>
          <Vai a="/analytics"><ChartColumn size={18} aria-hidden="true" />Analytics</Vai>
          <Vai a="/impostazioni"><Settings size={18} aria-hidden="true" />Impostazioni</Vai>
          {io.modo === 'server' && <button type="button" onClick={esci}><LogOut size={18} aria-hidden="true" />Esci</button>}
        </div>
      )}
    </div>
  );
}

/** Al posto di «Passa a Pro» del mockup: cosa sta facendo Scoutly, sempre vero. */
function Stato({ d, nuova }: { d: Dashboard | undefined; nuova: () => void }) {
  const v = d?.marketplace.find((m) => m.id === 'vinted');
  const male = d && (!d.lavoroVivo || (v && v.stato !== 'attiva' && v.accesa));
  const attive = d?.numeri.ricercheAttive ?? 0;
  const [titolo, testo] = !d ? ['Scoutly', 'Un attimo…']
    : !d.lavoroVivo ? ['Non sta guardando', 'Il motore di Scoutly è fermo. Riavvialo, poi ricarica questa pagina.']
      : v && !v.accesa ? ['Vinted è spento', 'L\'hai spento tu: si riaccende dalla dashboard.']
        : v && v.stato !== 'attiva' ? ['Vinted è in pausa', v.finoA ? `Riprende ${tra(v.finoA)}.` : 'Riparte solo a mano, dalle Impostazioni.']
          : !attive ? ['Pronto a guardare', 'Dimmi cosa cerchi e ci penso io.']
            : [d.inCorso ? 'Sto guardando' : d.prossimo ? `Guardo ${tra(d.prossimo)}` : 'In attesa', `${attive === 1 ? 'Una ricerca attiva' : `${attive} ricerche attive`}, anche a pagina chiusa.`];
  const I = male ? TriangleAlert : Eye;
  return (
    <div className={`stato${male ? ' stato-male' : ''}`}>
      <I size={22} aria-hidden="true" />
      <strong>{titolo}</strong>
      <p>{testo}</p>
      <Bottone tono="primo" icona={Plus} onClick={nuova}>Nuova ricerca</Bottone>
    </div>
  );
}

export function Cornice({ io, nuova, children }: { io: Io; nuova: (p?: Partial<Spec>) => void; children: ReactNode }) {
  const { percorso, cerca } = usePercorso();
  const { dati: d } = useDati<Dashboard>('/dashboard?giorni=7', 60_000);
  const qui = (a: string): boolean => (a === '/' ? percorso === '/' : percorso === a || percorso.startsWith(`${a}/`));
  const link = (v: (typeof VOCI)[number]): ReactNode => (
    <Vai key={v.a} a={v.a} aria-current={qui(v.a) ? 'page' : undefined}><v.icona size={22} aria-hidden="true" /><span>{v.nome}</span>{v.a === '/alert' && io.nuovi > 0 && <b className="numero">{io.nuovi > 99 ? '99+' : io.nuovi}<span className="solo-voce"> nuovi</span></b>}</Vai>
  );
  return (
    <div className="app">
      <a className="salta" href="#pagina">Vai al contenuto</a>
      <aside className="fianco">
        <div className="fianco-dentro">
          <Vai a="/" className="fianco-marchio" aria-label="Scoutly, vai alla dashboard"><Marchio lato={38} /></Vai>
          <nav aria-label="Menu">{VOCI.map(link)}</nav>
          <Stato d={d} nuova={() => nuova()} />
          <Profilo io={io} conNome />
        </div>
      </aside>
      <div className="colonna">
        <header className="alto">
          <Vai a="/" className="alto-marchio" aria-label="Scoutly, vai alla dashboard"><Marchio lato={32} /></Vai>
          <Cerca nuova={nuova} />
          <Vai a="/alert?vista=nuovi" className="campana" aria-label={io.nuovi ? `${io.nuovi} annunci nuovi` : 'Nessun annuncio nuovo'}><Bell size={22} aria-hidden="true" />{io.nuovi > 0 && <b className="numero" aria-hidden="true">{io.nuovi > 99 ? '99+' : io.nuovi}</b>}</Vai>
          <Profilo io={io} />
        </header>
        <main id="pagina" tabIndex={-1}>
          {io.urgenti > 0 && !(percorso === '/alert' && cerca.get('vista') === 'urgenti') && (
            <p className="urgenti-fascia" role="status"><span aria-hidden="true">🚨</span>{io.urgenti === 1 ? 'Un annuncio urgente da guardare' : `${io.urgenti} annunci urgenti da guardare`}<Vai a="/alert?vista=urgenti">Guardali</Vai></p>
          )}
          {children}
        </main>
      </div>
      <nav className="basso" aria-label="Menu">
        {VOCI.filter((v) => v.basso).slice(0, 2).map(link)}
        <button type="button" className="basso-piu" aria-label="Nuova ricerca" onClick={() => nuova()}><Plus size={26} aria-hidden="true" /></button>
        {VOCI.filter((v) => v.basso).slice(2).map(link)}
      </nav>
    </div>
  );
}

export const Testata = ({ titolo, sotto, children }: { titolo: string; sotto?: ReactNode; children?: ReactNode }) => <div className="testata"><div><h1>{titolo}</h1>{sotto && <p>{sotto}</p>}</div>{children && <div className="testata-azioni">{children}</div>}</div>;
