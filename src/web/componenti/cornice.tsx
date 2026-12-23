// La cornice dell'app: menu a sinistra, barra in alto, e sul telefono il menu in basso.

import { Bell, BookOpen, ChartColumn, Eye, House, LifeBuoy, LogOut, Megaphone, Plus, Search, Settings, ShieldCheck, Star, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Spec } from '../../condiviso/tipi.ts';
import { tra } from '../date.ts';
import { Vai, usePercorso } from '../percorso.tsx';
import { api, useDati } from '../rete.ts';
import type { Dashboard, Io } from '../tipi.ts';
import { SceltaLingua, SceltaTema } from './aspetto.tsx';
import { Bottone } from './base.tsx';
import { Campana } from './campana.tsx';
import { Cerca } from './cerca.tsx';
import { Fasce } from './fasce.tsx';
import { Marchio } from './logo.tsx';
import type { Versione } from './piede.tsx';
import { useTendina } from './tendina.tsx';
import { k, tr, tx } from '../lingua.ts';

const VOCI: { a: string; nome: string; icona: LucideIcon; basso: boolean; staff?: boolean }[] = [
  { a: '/', nome: k('Dashboard'), icona: House, basso: true }, { a: '/ricerche', nome: k('Ricerche'), icona: Search, basso: true }, { a: '/alert', nome: k('Alert'), icona: Bell, basso: true },
  { a: '/preferiti', nome: k('Watchlist'), icona: Star, basso: true }, { a: '/analytics', nome: k('Analytics'), icona: ChartColumn, basso: false }, { a: '/guide', nome: k('Guide e aiuto'), icona: BookOpen, basso: false },
  { a: '/impostazioni', nome: k('Impostazioni'), icona: Settings, basso: false }, { a: '/gestione', nome: k('Gestione'), icona: ShieldCheck, basso: false, staff: true },
];

export const iniziali = (nome: string): string => nome.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || 'S';
export const esci = (): void => void api('/esci', 'POST', {}).finally(() => location.assign('/'));

function Profilo({ io, conNome = false }: { io: Io; conNome?: boolean }) {
  const { aperto, apri, zona } = useTendina();
  const voce = (a: string, I: LucideIcon, nome: string): ReactNode => <Vai a={a} onClick={() => apri(false)}><I size={18} aria-hidden="true" />{nome}</Vai>;
  return (
    <div className={`profilo${conNome ? ' profilo-largo' : ''}`} ref={zona}>
      <button type="button" aria-expanded={aperto} aria-label={tx('Il tuo profilo')} onClick={() => apri(!aperto)}>
        <span className="tondo">{iniziali(io.nome)}</span>
        {conNome && <span className="profilo-nome"><strong>{io.nome || tx('Il tuo Scoutly')}</strong><small>{io.email ?? tx('Su questo computer')}</small></span>}
      </button>
      {aperto && (
        <div className="menu menu-profilo">
          {voce('/analytics', ChartColumn, tx('Analytics'))}
          {voce('/impostazioni', Settings, tx('Impostazioni'))}
          {voce('/guide', BookOpen, tx('Guide e aiuto'))}
          {voce('/supporto', LifeBuoy, tx('Segnala un problema'))}
          {voce('/novita', Megaphone, tx('Novità'))}
          {io.ruolo !== 'utente' && voce('/gestione', ShieldCheck, tx('Gestione'))}
          <div className="menu-aspetto"><SceltaTema tema={io.tema} /><SceltaLingua /></div>
          {io.modo === 'server' && <button type="button" onClick={esci}><LogOut size={18} aria-hidden="true" />{tx('Esci')}</button>}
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
  const [titolo, testo] = !d ? ['Scoutly', tx('Un attimo…')]
    : !d.lavoroVivo ? [tx('Non sta guardando'), tx('Il motore di Scoutly è fermo. Riavvialo, poi ricarica questa pagina.')]
      : v && !v.accesa ? [tx('Vinted è spento'), tx('L\'hai spento tu: si riaccende dalla dashboard.')]
        : v?.stato === 'spenta' ? [tx('Vinted è spento'), tr(v.motivo)]
          : v && v.stato !== 'attiva' ? [tx('Vinted è in pausa'), v.finoA ? tx('Riprende {0}.', tra(v.finoA)) : tr(v.motivo)]
          : !attive ? [tx('Pronto a guardare'), tx('Dimmi cosa cerchi e ci penso io.')]
            : [d.inCorso ? tx('Sto guardando') : d.prossimo ? tx('Guardo {0}', tra(d.prossimo)) : tx('In attesa'), tx('{0}, anche a pagina chiusa.', attive === 1 ? tx('Una ricerca attiva') : tx('{0} ricerche attive', attive))];
  const I = male ? TriangleAlert : Eye;
  return (
    <div className={`stato${male ? ' stato-male' : ''}`}>
      <I size={22} aria-hidden="true" />
      <strong>{titolo}</strong>
      <p>{testo}</p>
      <Bottone tono="primo" icona={Plus} onClick={nuova}>{tx('Nuova ricerca')}</Bottone>
    </div>
  );
}

export function Cornice({ io, nuova, versione, children }: { io: Io; nuova: (p?: Partial<Spec>) => void; versione: Versione | null; children: ReactNode }) {
  const { percorso } = usePercorso();
  const { dati: d } = useDati<Dashboard>('/dashboard?giorni=7', 60_000);
  const qui = (a: string): boolean => (a === '/' ? percorso === '/' : percorso === a || percorso.startsWith(`${a}/`));
  const link = (v: (typeof VOCI)[number]): ReactNode => (
    <Vai key={v.a} a={v.a} data-visita={v.a} aria-current={qui(v.a) ? 'page' : undefined}><v.icona size={22} aria-hidden="true" /><span>{tx(v.nome)}</span>{v.a === '/alert' && io.nuovi > 0 && <b className="numero">{io.nuovi > 99 ? '99+' : io.nuovi}<span className="solo-voce">{' '}{tx('nuovi')}</span></b>}</Vai>
  );
  return (
    <div className="app">
      <a className="salta" href="#pagina">{tx('Vai al contenuto')}</a>
      <aside className="fianco">
        <div className="fianco-dentro">
          <Vai a="/" className="fianco-marchio" aria-label={tx('Scoutly, vai alla dashboard')}><Marchio lato={38} /></Vai>
          <nav aria-label={tx('Menu')}>{VOCI.filter((v) => !v.staff || io.ruolo !== 'utente').map(link)}</nav>
          <Stato d={d} nuova={() => nuova()} />
          <Profilo io={io} conNome />
        </div>
      </aside>
      <div className="colonna">
        <header className="alto">
          <Vai a="/" className="alto-marchio" aria-label={tx('Scoutly, vai alla dashboard')}><Marchio lato={32} /></Vai>
          <Cerca nuova={nuova} />
          <Campana io={io} />
          <Profilo io={io} />
        </header>
        <main id="pagina" tabIndex={-1}>
          <Fasce io={io} versione={versione} />
          {children}
        </main>
      </div>
      <nav className="basso" aria-label={tx('Menu')}>
        {VOCI.filter((v) => v.basso).slice(0, 2).map(link)}
        <button type="button" className="basso-piu" aria-label={tx('Nuova ricerca')} onClick={() => nuova()}><Plus size={26} aria-hidden="true" /></button>
        {VOCI.filter((v) => v.basso).slice(2).map(link)}
      </nav>
    </div>
  );
}

export const Testata = ({ titolo, sotto, children }: { titolo: string; sotto?: ReactNode; children?: ReactNode }) => <div className="testata"><div><h1>{titolo}</h1>{sotto && <p>{sotto}</p>}</div>{children && <div className="testata-azioni">{children}</div>}</div>;
