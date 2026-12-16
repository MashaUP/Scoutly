// Quando guardare su Vinted: le ore, ogni quanti minuti, e cosa vuol dire in parole.

import { useRef, useState } from 'react';
import { INTERVALLI, INTERVALLO, descriviQuando, intervalloValido, lettureAlGiorno, nomeIntervallo } from '../../condiviso/orari.ts';
import { quanti } from '../date.ts';
import { Campo, Testo } from './base.tsx';

export function Orari({ scelti, cambia }: { scelti: number[]; cambia: (ore: number[]) => void }) {
  return (
    <div className="orari" role="group" aria-label="Ore in cui guardare">
      {Array.from({ length: 24 }, (_, h) => (h + 6) % 24).map((h) => {
        const si = scelti.includes(h);
        return <button key={h} type="button" aria-pressed={si} disabled={si && scelti.length === 1} onClick={() => cambia(si ? scelti.filter((x) => x !== h) : [...scelti, h].sort((a, b) => a - b))}>{h}:00</button>;
      })}
    </div>
  );
}

const PRONTI: readonly number[] = INTERVALLI;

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
      <Campo nome="Ogni quanto">{(id) => (
        <select id={id} value={mio ? 'mio' : valore === null ? 'altre' : String(valore)} onChange={(e) => scegli(e.target.value)}>
          {comeLeAltre !== undefined && <option value="altre">Come le altre ({nomeIntervallo(comeLeAltre)})</option>}
          {PRONTI.map((n) => <option key={n} value={n}>{nomeIntervallo(n).replace(/^o/, 'O')}</option>)}
          <option value="mio">Personalizza…</option>
        </select>
      )}</Campo>
      {mio && <Campo nome="Minuti tra uno sguardo e l'altro" errore={bene ? null : `Un numero intero da ${INTERVALLO.minimo} a ${INTERVALLO.massimo}.`}>{(id, d) => (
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
      <p className="campo-aiuto"><strong>{descriviQuando(orari, intervallo)}.</strong> {quanti(n, 'lettura', 'letture')} al giorno{perTutte ? ' per ogni ricerca' : pagine > 1 ? `, perché cerca con ${pagine} nomi` : ''}.</p>
      {intervallo < 15 && <p className="nota nota-male"><span>Più spesso guardo, più è facile che Vinted rifiuti. Se succede mi fermo fino al mattino dopo, per tutte le ricerche; al terzo stop in una settimana riparto solo a mano.</span></p>}
    </div>
  );
}
