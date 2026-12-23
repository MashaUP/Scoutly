// La giornata di Scoutly. L'onda del mockup, ma vera: una gobba per ogni fascia oraria, piena se ha già guardato, più alta se ha trovato.

import { useId } from 'react';
import { quanti } from '../date.ts';
import type { Fascia } from '../tipi.ts';
import { useLarghezza } from './grafici.tsx';
import { tx } from '../lingua.ts';

const ALTEZZA = 168;
const BASE = 138;

export function Onda({ fasce, adesso = new Date() }: { fasce: Fascia[]; adesso?: Date }) {
  const [rif, w, scala] = useLarghezza(640);
  const id = useId();
  // La giornata parte alle 5, così le fasce della sera non finiscono attaccate al bordo. Chi guarda anche di notte la vede da mezzanotte.
  const inizio = fasce.some((f) => f.ora < 5) ? 0 : 5;
  const x = (ora: number): number => 18 + ((ora - inizio) / 24) * (w - 18);
  const massimo = Math.max(3, ...fasce.map((f) => f.nuovi));
  const gobbe = fasce.map((f) => ({ ...f, x: x(f.ora), alta: 46 + (f.passata ? Math.min(1, f.nuovi / massimo) * 62 : 0) })).sort((a, b) => a.x - b.x);
  const vicine = Math.min(...gobbe.slice(1).map((g, i) => g.x - gobbe[i]!.x), 160);
  const largo = Math.max(4, Math.min(62, vicine * 0.46));
  const quota = (px: number, molla: number, scarto: number): number => gobbe.reduce((s, g) => Math.max(s, 0) + g.alta * molla * Math.exp(-(((px - g.x - scarto) / (largo * (molla < 1 ? 1.5 : 1))) ** 2)), 0);
  const forma = (molla: number, scarto: number): string => {
    let d = `M0 ${BASE}`;
    for (let px = 0; px <= w + 3; px += 3) d += `L${px} ${(BASE - Math.min(BASE - 22, quota(px, molla, scarto))).toFixed(1)}`;
    return `${d}L${w} ${BASE}Z`;
  };
  const ora = Math.max(0, x(adesso.getHours() + adesso.getMinutes() / 60));
  const cima = BASE - Math.min(BASE - 22, quota(ora, 1, 0));
  const ogni = Math.max(1, Math.ceil(gobbe.length / Math.max(2, Math.floor(w / 52))));
  const detto = gobbe.map((g) => `${g.ora}:00 ${g.passata ? (g.letture || g.nuovi ? quanti(g.nuovi, 'nuovo', 'nuovi') : tx('passata')) : tx('deve ancora guardare')}`).join(', ');
  return (
    <figure className="onda" ref={rif} role="img" aria-label={tx('La giornata di Scoutly: {0}', detto)}>
      <svg width={w * scala} height={ALTEZZA * scala} viewBox={`0 0 ${w} ${ALTEZZA}`} aria-hidden="true">
        <defs>
          <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7b5cff" /><stop offset="1" stopColor="#5232e0" /></linearGradient>
          <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="onda-poi-1" /><stop offset="1" className="onda-poi-2" /></linearGradient>
          <clipPath id={`${id}a`}><rect x="0" y="0" width={Math.max(0, ora)} height={ALTEZZA} /></clipPath>
          <clipPath id={`${id}d`}><rect x={ora} y="0" width={Math.max(0, w - ora)} height={ALTEZZA} /></clipPath>
        </defs>
        <path d={forma(0.72, -largo * 0.7)} className="onda-dietro" />
        <path d={forma(0.6, largo * 0.8)} className="onda-dietro" />
        <path d={forma(1, 0)} fill={`url(#${id}f)`} clipPath={`url(#${id}d)`} />
        <path d={forma(1, 0)} fill={`url(#${id}p)`} clipPath={`url(#${id}a)`} />
        <line x1={ora} x2={ora} y1={cima} y2={BASE} className="onda-ora" />
        <circle cx={ora} cy={cima} r="5" className="onda-punto" />
        {gobbe.map((g, i) => (
          <g key={g.ora}>
            {g.nuovi > 0 && <text x={g.x} y={BASE - Math.min(BASE - 22, quota(g.x, 1, 0)) - 8} textAnchor="middle" className="onda-nuovi">+{g.nuovi}</text>}
            {i % ogni === 0 && <text x={Math.min(w - 18, Math.max(18, g.x))} y={BASE + 20} textAnchor="middle" className={g.passata ? 'onda-fatta' : 'onda-dopo'}>{g.ora}:00</text>}
          </g>
        ))}
      </svg>
    </figure>
  );
}
