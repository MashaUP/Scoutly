// Quando guardare su Vinted: le ore, ogni quanti minuti, e cosa vuol dire in parole.

import { useRef, useState } from 'react';
import { INTERVALLI, INTERVALLO, descriviQuando, intervalloValido, lettureAlGiorno, nomeIntervallo } from '../../condiviso/orari.ts';
import { quanti } from '../date.ts';
import { Campo, Testo } from './base.tsx';
import { ric, tr, tx } from '../lingua.ts';

export function Orari({ scelti, cambia }: { scelti: number[]; cambia: (ore: number[]) => void }) {
  return (
    <div className="orari" role="group" aria-label={tx('Ore in cui guardare')}>
      {Array.from({ length: 24 }, (_, h) => (h + 6) % 24).map((h) => {
        const si = scelti.includes(h);
        return <button key={h} type="button" aria-pressed={si} disabled={si && scelti.length === 1} onClick={() => cambia(si ? scelti.filter((x) => x !== h) : [...scelti, h].sort((a, b) => a - b))}>{h}:00</button>;
      })}
    </div>
  );
}

const PRONTI: readonly number[] = INTERVALLI;
const maiuscola = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Ogni quanto. `comeLeAltre` è l'intervallo generale: se c'è, la prima voce lo segue e vale `null`.
 * Mentre si scrive un numero `definitivo` è falso; un numero che non va bene arriva come `NaN`.
 */
export function Intervallo({ valore, cambia, comeLeAltre }: { valore: number | null; cambia: (n: number | null, definitivo: boolean) => void; comeLeAltre?: number }) {
  const [mio, imposta] = useState(valore !== null && !PRONTI.includes(valore));
  const [t, scrivi] = useState(valore === null || Number.isNaN(valore) ? '' : String(valore));
  const campo = useRef<HTMLInputElement>(null);
  const numero = /^\d{1,3}$/.test(t.trim()) ? Number(t) : NaN;
  const bene = intervalloValido(numero);
  const scegli = (v: string): void => {
    if (v === 'mio') {
      const da = valore ?? comeLeAltre ?? INTERVALLO.serie;
      imposta(true); scrivi(String(da)); cambia(da, false);
      setTimeout(() => campo.current?.select(), 0);
    } else { imposta(false); cambia(v === 'altre' ? null : Number(v), true); }
  };
  return (
    <>
      <Campo nome={tx('Ogni quanto')}>{(id) => (
        <select id={id} value={mio ? 'mio' : valore === null ? 'altre' : String(valore)} onChange={(e) => scegli(e.target.value)}>
          {comeLeAltre !== undefined && <option value="altre">{ric('Come le altre ({0})', tr(nomeIntervallo(comeLeAltre)))}</option>}
          {PRONTI.map((n) => <option key={n} value={n}>{maiuscola(tr(nomeIntervallo(n)))}</option>)}
          <option value="mio">{tx('Personalizza…')}</option>
        </select>
      )}</Campo>
      {mio && <Campo nome={tx('Minuti tra uno sguardo e l\'altro')} errore={bene ? null : tx('Un numero intero da {0} a {1}.', INTERVALLO.minimo, INTERVALLO.massimo)}>{(id, d) => (
        <Testo ref={campo} id={id} aria-describedby={d} aria-invalid={!bene} className="minuti" inputMode="numeric" maxLength={3} value={t}
          onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); scrivi(v); cambia(intervalloValido(Number(v)) ? Number(v) : NaN, false); }}
          onBlur={() => { if (bene) cambia(numero, true); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (bene) cambia(numero, true); } }} />
      )}</Campo>}
    </>
  );
}

/** In parole, con quante letture fa. `pagine`: una ricerca con tre nomi legge tre pagine ogni volta. */
export function Riepilogo({ orari, intervallo, pagine = 1, perTutte = false }: { orari: number[]; intervallo: number; pagine?: number; perTutte?: boolean }) {
  if (!intervalloValido(intervallo)) return null;
  const n = lettureAlGiorno(orari, intervallo) * pagine;
  return (
    <div className="riepilogo-orari" aria-live="polite">
      <p className="campo-aiuto">{ric('<0/> {1} al giorno{2}.', <strong>{tr(descriviQuando(orari, intervallo))}.</strong>, quanti(n, 'lettura', 'letture'), perTutte ? tx(' per ogni ricerca') : pagine > 1 ? tx(', perché cerca con {0} nomi', pagine) : '')}</p>
      {intervallo < 15 && <p className="nota nota-male"><span>{tx('Più spesso guardo, più è facile che Vinted rifiuti. Se succede mi fermo fino al mattino dopo, per tutte le ricerche; al terzo stop in una settimana riparto solo a mano.')}</span></p>}
    </div>
  );
}
