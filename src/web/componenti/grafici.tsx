// I grafici: una linea per l'andamento, colonne per il dettaglio. Si leggono anche con la tastiera e come tabella.

import { useCallback, useId, useState, type KeyboardEvent, type ReactNode, type RefCallback } from 'react';
import { giornoCorto, giornoIntero, giornoMese } from '../date.ts';
import type { Giorno } from '../tipi.ts';
import { numero, ric, tx } from '../lingua.ts';

/**
 * La larghezza vera dell'elemento, così il testo dei grafici non si deforma mai, e la scala: chi usa caratteri più grandi
 * (o una TV) ha anche il grafico più grande. La larghezza è già divisa per la scala.
 */
export function useLarghezza(serie = 600): [RefCallback<HTMLElement>, number, number] {
  const [m, imposta] = useState({ w: serie, scala: 1 });
  const ref = useCallback<RefCallback<HTMLElement>>((e) => {
    if (!e) return undefined;
    const misura = (): void => { const scala = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1; if (e.clientWidth) imposta({ w: e.clientWidth / scala, scala }); };
    misura();
    const o = new ResizeObserver(misura);
    o.observe(e);
    return () => o.disconnect();
  }, []);
  return [ref, m.w, m.scala];
}

/** Tacche tonde sull'asse: 0, 5, 10… Sempre numeri interi. */
export function tacche(massimo: number, quante = 4): number[] {
  if (massimo <= quante) return Array.from({ length: Math.max(1, massimo) + 1 }, (_, i) => i);
  const grezzo = massimo / quante;
  const base = 10 ** Math.floor(Math.log10(grezzo));
  const passo = [1, 2, 5, 10].map((m) => m * base).find((p) => p >= grezzo && Number.isInteger(p))!;
  return Array.from({ length: Math.ceil(massimo / passo) + 1 }, (_, i) => i * passo);
}

/** Curva morbida che non supera mai i punti veri (Fritsch–Carlson). */
export function curva(p: [number, number][]): string {
  if (p.length < 2) return p[0] ? `M${p[0][0]} ${p[0][1]}` : '';
  const d = p.slice(1).map((q, i) => (q[1] - p[i]![1]) / (q[0] - p[i]![0]));
  const m = p.map((_, i) => (i === 0 ? d[0]! : i === p.length - 1 ? d.at(-1)! : d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2));
  d.forEach((s, i) => {
    if (s === 0) { m[i] = 0; m[i + 1] = 0; return; }
    const [a, b] = [m[i]! / s, m[i + 1]! / s];
    const h = Math.hypot(a, b);
    if (h > 3) { m[i] = (3 * a * s) / h; m[i + 1] = (3 * b * s) / h; }
  });
  const t = (n: number): string => n.toFixed(1);
  return p.slice(1).reduce((s, q, i) => { const a = p[i]!; const x = (q[0] - a[0]) / 3; return `${s}C${t(a[0] + x)} ${t(a[1] + m[i]! * x)} ${t(q[0] - x)} ${t(q[1] - m[i + 1]! * x)} ${t(q[0])} ${t(q[1])}`; }, `M${t(p[0]![0])} ${t(p[0]![1])}`);
}

const MARGINE = { su: 14, giu: 28, sin: 36, des: 10 };

function Cornice({ dati, altezza, nome, riassunto, larghezza, scala, rif, scelto, scegli, tocca, children, fumetto }: {
  dati: Giorno[]; altezza: number; nome: string; riassunto: string; larghezza: number; scala: number; rif: RefCallback<HTMLElement>; scelto: number | null; scegli: (i: number | null) => void; tocca: (x: number) => number; children: ReactNode; fumetto: (g: Giorno) => ReactNode;
}) {
  const tasto = (e: KeyboardEvent): void => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) { if (e.key === 'Escape') scegli(null); return; }
    e.preventDefault();
    scegli(Math.min(dati.length - 1, Math.max(0, (scelto ?? (d > 0 ? -1 : dati.length)) + d)));
  };
  const passo = (larghezza - MARGINE.sin - MARGINE.des) / dati.length;
  const x = scelto === null ? 0 : MARGINE.sin + passo * (scelto + 0.5);
  return (
    <div className="grafico" ref={rif} style={{ height: altezza * scala }} tabIndex={0} role="group" aria-label={tx('{0}. {1}. Frecce per scorrere i giorni.', nome, riassunto)} onKeyDown={tasto} onBlur={() => scegli(null)}
      onPointerMove={(e) => scegli(tocca((e.clientX - e.currentTarget.getBoundingClientRect().left) / scala))} onPointerLeave={() => scegli(null)}>
      <svg width={larghezza * scala} height={altezza * scala} viewBox={`0 0 ${larghezza} ${altezza}`} aria-hidden="true">{children}</svg>
      {scelto !== null && dati[scelto] && <div className="fumetto" role="status" style={{ left: Math.min(larghezza - 76, Math.max(76, x)) * scala }}>{fumetto(dati[scelto])}</div>}
    </div>
  );
}

/** Quali giorni scrivere sotto: quanti ce ne stanno, sempre con l'ultimo. */
function etichette(dati: Giorno[], larghezza: number): { i: number; testo: string }[] {
  const corti = dati.length <= 7;
  const ogni = Math.max(1, Math.ceil(dati.length / Math.max(2, Math.floor(larghezza / (corti ? 40 : 62)))));
  return dati.flatMap((g, i) => ((dati.length - 1 - i) % ogni === 0 ? [{ i, testo: corti ? giornoCorto(g.giorno) : giornoMese(g.giorno) }] : []));
}

const Asse = ({ t, y, larghezza }: { t: number[]; y: (n: number) => number; larghezza: number }) => <>{t.map((n) => <g key={n}><line x1={MARGINE.sin} x2={larghezza - MARGINE.des} y1={y(n)} y2={y(n)} className="griglia" /><text x={MARGINE.sin - 8} y={y(n) + 4} textAnchor="end" className="asse">{numero(n)}</text></g>)}</>;

/** L'andamento degli annunci giusti, un punto al giorno. */
export function Andamento({ dati, altezza = 220 }: { dati: Giorno[]; altezza?: number }) {
  const [rif, w, scala] = useLarghezza();
  const [scelto, scegli] = useState<number | null>(null);
  const id = useId();
  const t = tacche(Math.max(4, ...dati.map((g) => g.trovati)));
  const alto = altezza - MARGINE.su - MARGINE.giu;
  const passo = (w - MARGINE.sin - MARGINE.des) / dati.length;
  const x = (i: number): number => MARGINE.sin + passo * (i + 0.5);
  const y = (n: number): number => MARGINE.su + alto - (n / t.at(-1)!) * alto;
  const punti = dati.map((g, i): [number, number] => [x(i), y(g.trovati)]);
  const linea = curva(punti);
  const totale = dati.reduce((s, g) => s + g.trovati, 0);
  const radi = dati.length <= 14;
  return (
    <Cornice dati={dati} altezza={altezza} larghezza={w} scala={scala} rif={rif} scelto={scelto} scegli={scegli} nome={tx('Annunci trovati per giorno')} riassunto={tx('{0} in {1} giorni', totale, dati.length)}
      tocca={(px) => Math.min(dati.length - 1, Math.max(0, Math.floor((px - MARGINE.sin) / passo)))} fumetto={(g) => <><strong>{g.trovati} {g.trovati === 1 ? 'annuncio' : 'annunci'}</strong><span>{giornoIntero(g.giorno)}</span></>}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5636e5" stopOpacity=".2" /><stop offset="1" stopColor="#5636e5" stopOpacity=".02" /></linearGradient></defs>
      <Asse t={t} y={y} larghezza={w} />
      {etichette(dati, w).map((e) => <text key={e.i} x={x(e.i)} y={altezza - 8} textAnchor="middle" className="asse">{e.testo}</text>)}
      {punti.length > 1 && <path d={`${linea}L${x(dati.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} fill={`url(#${id})`} />}
      {scelto !== null && <line x1={x(scelto)} x2={x(scelto)} y1={MARGINE.su} y2={y(0)} className="mirino" />}
      <path d={linea} className="linea" />
      {punti.map(([px, py], i) => ((radi || i === scelto || i === punti.length - 1) ? <circle key={i} cx={px} cy={py} r={i === scelto ? 6 : 4.5} className="punto" /> : null))}
    </Cornice>
  );
}

/** Giusti e da controllare, giorno per giorno: colonne sovrapposte. */
export function Colonne({ dati, altezza = 240 }: { dati: Giorno[]; altezza?: number }) {
  const [rif, w, scala] = useLarghezza();
  const [scelto, scegli] = useState<number | null>(null);
  const t = tacche(Math.max(4, ...dati.map((g) => g.trovati + g.dubbi)));
  const alto = altezza - MARGINE.su - MARGINE.giu;
  const passo = (w - MARGINE.sin - MARGINE.des) / dati.length;
  const largo = Math.max(2, Math.min(24, passo * 0.68));
  const x = (i: number): number => MARGINE.sin + passo * (i + 0.5);
  const y = (n: number): number => MARGINE.su + alto - (n / t.at(-1)!) * alto;
  // Solo la cima è arrotondata: la base resta appoggiata allo zero.
  const colonna = (cx: number, su: number, giu: number, tonda: boolean): string => {
    const r = tonda ? Math.min(4, largo / 2, giu - su) : 0;
    return `M${cx - largo / 2} ${giu}V${su + r}Q${cx - largo / 2} ${su} ${cx - largo / 2 + r} ${su}H${cx + largo / 2 - r}Q${cx + largo / 2} ${su} ${cx + largo / 2} ${su + r}V${giu}Z`;
  };
  const [tr, du] = [dati.reduce((s, g) => s + g.trovati, 0), dati.reduce((s, g) => s + g.dubbi, 0)];
  return (
    <>
      <ul className="legenda"><li>{ric('<0/>Giusti', <i className="serie-1" />)}</li><li>{ric('<0/>Da controllare', <i className="serie-2" />)}</li></ul>
      <Cornice dati={dati} altezza={altezza} larghezza={w} scala={scala} rif={rif} scelto={scelto} scegli={scegli} nome={tx('Annunci per giorno')} riassunto={tx('{0} giusti e {1} da controllare in {2} giorni', tr, du, dati.length)}
        tocca={(px) => Math.min(dati.length - 1, Math.max(0, Math.floor((px - MARGINE.sin) / passo)))} fumetto={(g) => <><strong>{ric('{0} giusti', g.trovati)}</strong><span>{ric('{0} da controllare', g.dubbi)}</span><span>{giornoIntero(g.giorno)}</span></>}>
        <Asse t={t} y={y} larghezza={w} />
        {etichette(dati, w).map((e) => <text key={e.i} x={x(e.i)} y={altezza - 8} textAnchor="middle" className="asse">{e.testo}</text>)}
        {scelto !== null && <rect x={x(scelto) - passo / 2} y={MARGINE.su} width={passo} height={alto} className="colonna-scelta" />}
        {dati.map((g, i) => (
          <g key={g.giorno}>
            {g.trovati > 0 && <path d={colonna(x(i), y(g.trovati), y(0), g.dubbi === 0)} className="serie-1" />}
            {g.dubbi > 0 && <path d={colonna(x(i), y(g.trovati + g.dubbi), Math.max(y(g.trovati + g.dubbi) + 1, y(g.trovati) - (g.trovati ? 2 : 0)), true)} className="serie-2" />}
          </g>
        ))}
      </Cornice>
    </>
  );
}

/** Gli stessi numeri in tabella, per chi preferisce leggerli. */
export function TabellaGiorni({ dati }: { dati: Giorno[] }) {
  return (
    <details className="numeri">
      <summary>{tx('Vedi i numeri')}</summary>
      <table><thead><tr><th scope="col">{tx('Giorno')}</th><th scope="col">{tx('Giusti')}</th><th scope="col">{tx('Da controllare')}</th></tr></thead>
        <tbody>{[...dati].reverse().map((g) => <tr key={g.giorno}><th scope="row">{giornoIntero(g.giorno)}</th><td>{g.trovati}</td><td>{g.dubbi}</td></tr>)}</tbody></table>
    </details>
  );
}
