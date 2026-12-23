// Il prezzo di un annuncio nel tempo: una linea a gradini, perché tra un cambio e l'altro il prezzo non si muove.

import { useState } from 'react';
import { quandoIntero, giornoMese } from '../date.ts';
import { euro, tx } from '../lingua.ts';
import { useLarghezza } from './grafici.tsx';

const ALTA = 132;
const M = { su: 14, giu: 24, sin: 8, des: 8 };

export function StoriaPrezzo({ punti, valuta, adesso }: { punti: { quando: string; prezzo: number }[]; valuta: string; /** Fin quando si sa che vale l'ultimo prezzo. */ adesso: string }) {
  const [rif, w, scala] = useLarghezza(420);
  const [scelto, scegli] = useState<number | null>(null);
  const t = punti.map((p) => Date.parse(p.quando));
  const fine = Math.max(Date.parse(adesso), t.at(-1)! + 3600_000);
  const prezzi = punti.map((p) => p.prezzo);
  const [basso, alto] = [Math.min(...prezzi), Math.max(...prezzi)];
  const aria = Math.max((alto - basso) * 0.18, alto * 0.02, 1);
  const x = (q: number): number => M.sin + ((q - t[0]!) / (fine - t[0]!)) * (w - M.sin - M.des);
  const y = (p: number): number => M.su + (1 - (p - basso + aria) / (alto - basso + 2 * aria)) * (ALTA - M.su - M.giu);
  let d = `M${x(t[0]!)} ${y(prezzi[0]!)}`;
  for (let i = 1; i < punti.length; i++) d += `H${x(t[i]!).toFixed(1)}V${y(prezzi[i]!).toFixed(1)}`;
  d += `H${x(fine).toFixed(1)}`;
  const i = scelto ?? punti.length - 1;
  const px = x(t[i]!);
  return (
    <figure className="storia-prezzo" ref={rif}>
      <p className="storia-prezzo-testo" aria-live="polite"><strong>{euro(prezzi[i]!, valuta)}</strong> <span className="tenue">{tx('dal {0}', quandoIntero(punti[i]!.quando))}</span></p>
      <svg width={w * scala} height={ALTA * scala} viewBox={`0 0 ${w} ${ALTA}`} role="img" aria-label={tx('Prezzo nel tempo: {0}', punti.map((p) => `${giornoMese(p.quando.slice(0, 10))} ${euro(p.prezzo, valuta)}`).join(', '))}
        onPointerLeave={() => scegli(null)} onPointerMove={(e) => {
          const q = (e.nativeEvent.offsetX / scala);
          let piu = 0;
          for (let n = 0; n < t.length; n++) if (x(t[n]!) <= q + 4) piu = n;
          scegli(piu);
        }}>
        <line x1={M.sin} x2={w - M.des} y1={ALTA - M.giu} y2={ALTA - M.giu} className="griglia" />
        <path d={d} className="linea" />
        {scelto !== null && <line x1={px} x2={px} y1={M.su - 6} y2={ALTA - M.giu} className="mirino" />}
        <circle cx={px} cy={y(prezzi[i]!)} r={5} className="punto" />
        <text x={M.sin} y={ALTA - 6} className="asse">{giornoMese(punti[0]!.quando.slice(0, 10))}</text>
        <text x={w - M.des} y={ALTA - 6} textAnchor="end" className="asse">{giornoMese(new Date(fine).toISOString().slice(0, 10))}</text>
      </svg>
    </figure>
  );
}
