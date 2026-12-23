// La barra in alto. Come su Vinted: si apre e mostra le tue ricerche, con «+N» davanti se c'è qualcosa di nuovo.
// Mentre scrivi diventa il modo più veloce per crearne una.

import { ArrowRight, Plus, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { interpreta } from '../../condiviso/frase.ts';
import { titoloDi } from '../../condiviso/richieste.ts';
import { normalizza } from '../../condiviso/testo.ts';
import type { Spec } from '../../condiviso/tipi.ts';
import { vai } from '../percorso.tsx';
import { useDati } from '../rete.ts';
import { dove, regole } from '../riassunto.ts';
import type { Ricerca } from '../tipi.ts';
import { tr, tx } from '../lingua.ts';

type Voce = { id: string; titolo: string; sotto: string; nuovi: number; crea?: Spec };

export const ordinaPerNovita = (r: Ricerca[]): Ricerca[] => [...r].sort((a, b) => b.nuovi - a.nuovi || Number(b.stato === 'attiva') - Number(a.stato === 'attiva'));

export function Cerca({ nuova }: { nuova: (partenza: Partial<Spec>) => void }) {
  const { dati } = useDati<{ voci: Ricerca[] }>('/ricerche', 60_000);
  const [testo, imposta] = useState('');
  const [aperto, apri] = useState(false);
  const [scelta, scegli] = useState(-1);
  const campo = useRef<HTMLInputElement>(null);
  const zona = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    const tasto = (e: globalThis.KeyboardEvent): void => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { e.preventDefault(); campo.current?.focus(); campo.current?.select(); } };
    const fuori = (e: PointerEvent): void => { if (!zona.current?.contains(e.target as Node)) apri(false); };
    window.addEventListener('keydown', tasto);
    window.addEventListener('pointerdown', fuori);
    return () => { window.removeEventListener('keydown', tasto); window.removeEventListener('pointerdown', fuori); };
  }, []);

  const chiudi = (): void => { apri(false); imposta(''); scegli(-1); campo.current?.blur(); };
  const scritto = testo.trim();
  const letto = scritto ? interpreta(scritto) : null;
  const ricerche = ordinaPerNovita(dati?.voci ?? []);
  const simili = scritto ? ricerche.filter((r) => normalizza(r.titolo).includes(normalizza(letto?.ok && letto.spec.nome ? letto.spec.nome : scritto))) : ricerche;
  const voci: Voce[] = [
    ...(scritto && letto?.ok ? [{ id: 'crea', titolo: letto.spec.link ? tx('Crea la ricerca da questo link') : tx('Cerca «{0}»', titoloDi(letto.spec)), sotto: regole(letto.spec).join(', ') || tx('Guarda subito cosa c\'è, poi decidi se attivarla'), nuovi: 0, crea: letto.spec }] : []),
    ...simili.slice(0, 8).map((r) => ({ id: r.id, titolo: r.titolo, sotto: r.stato === 'pausa' ? tx('In pausa') : regole(r.spec, r.filtri).join(', ') || dove(r.spec), nuovi: r.nuovi })),
  ];
  const usa = (v: Voce | undefined): void => {
    if (!v) return;
    if (v.crea) nuova(v.crea); else vai(`/ricerche/${v.id}`);
    chiudi();
  };
  const tasto = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { if (testo) imposta(''); else { apri(false); campo.current?.blur(); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); apri(true); scegli((s) => (voci.length ? (s + (e.key === 'ArrowDown' ? 1 : -1) + (s < 0 && e.key === 'ArrowUp' ? 1 : 0) + voci.length) % voci.length : -1)); return; }
    if (e.key === 'Enter') { e.preventDefault(); usa(voci[scelta] ?? (scritto ? voci[0] : undefined)); }
  };

  return (
    <div className="cerca" ref={zona}>
      <div className="cerca-campo">
        <Search size={20} aria-hidden="true" />
        <input ref={campo} type="text" role="combobox" aria-expanded={aperto} aria-controls={`${id}-l`} aria-activedescendant={aperto && voci[scelta] ? `${id}-${scelta}` : undefined} aria-autocomplete="list" aria-label={tx('Le tue ricerche, o una nuova')}
          placeholder={tx('Cosa cerchi? O incolla un link di Vinted')} autoComplete="off" spellCheck={false} maxLength={2000} value={testo}
          onFocus={() => apri(true)} onClick={() => apri(true)} onChange={(e) => { imposta(e.target.value); scegli(-1); apri(true); }} onKeyDown={tasto} onBlur={(e) => { if (e.relatedTarget && !zona.current?.contains(e.relatedTarget)) apri(false); }} />
        {testo ? <button type="button" className="icona-sola" aria-label={tx('Svuota')} onClick={() => { imposta(''); campo.current?.focus(); }}><X size={18} aria-hidden="true" /></button> : <kbd aria-hidden="true">{'Ctrl K'}</kbd>}
      </div>
      {aperto && (
        <div className="cerca-menu">
          {!scritto && <p className="cerca-titolo">{tx('Le tue ricerche')}</p>}
          <ul role="listbox" id={`${id}-l`} aria-label={scritto ? tx('Risultati') : tx('Le tue ricerche')}>
            {voci.map((v, i) => (
              <li key={v.id} id={`${id}-${i}`} role="option" aria-selected={i === scelta} className={v.crea ? 'cerca-crea' : ''} onPointerMove={() => scegli(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => usa(v)}>
                {v.crea ? <span className="cerca-icona"><Plus size={18} aria-hidden="true" /></span> : <Search size={18} aria-hidden="true" className="cerca-lente" />}
                <span className="cerca-testi"><strong>{v.nuovi > 0 && <b className="piu">+{v.nuovi}<span className="solo-voce">{' '}{tx('nuovi,')}{' '}</span></b>}{v.titolo}</strong><small>{v.sotto}</small></span>
                <ArrowRight size={16} aria-hidden="true" className="cerca-vai" />
              </li>
            ))}
          </ul>
          {scritto && letto && !letto.ok && <p className="cerca-vuoto">{tr(letto.motivo)}</p>}
          {!scritto && dati && !voci.length && <p className="cerca-vuoto">{tx('Qui trovi le tue ricerche, con un «+» quando esce qualcosa. Per la prima, scrivi cosa cerchi: «Terrorscape max 60».')}</p>}
        </div>
      )}
    </div>
  );
}
