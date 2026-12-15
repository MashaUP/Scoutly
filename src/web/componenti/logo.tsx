// Il segno di Scoutly, dal mockup di Andrea: un cartellino con dentro una lente.

import { useId } from 'react';

const CARTELLINO = 'M250 64Q230 66 212 82L78 198Q60 214 61 242L72 372Q75 412 98 440L262 628Q296 668 345 668L430 668Q500 664 545 615L612 540Q642 480 644 410Q643 330 600 285L460 125Q440 102 410 97Z';

export function Segno({ lato = 32, colore = 'var(--viola)', piega = true }: { lato?: number; colore?: string; piega?: boolean }) {
  const id = useId();
  return (
    <svg style={{ width: `${lato / 16}rem`, height: `${lato / 16}rem` }} viewBox="40 44 690 690" aria-hidden="true" focusable="false">
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="780" height="780">
        <path d={CARTELLINO} fill="#fff" />
        <circle cx="264" cy="188" r="40" fill="#000" />
        <circle cx="388" cy="410" r="115" fill="none" stroke="#000" strokeWidth="51" />
        <path d="M478 506L572 610" stroke="#000" strokeWidth="54" />
      </mask>
      <path d="M572 569L655 661" stroke={colore} strokeWidth="98" />
      <circle cx="655" cy="661" r="49" fill={colore} />
      <path d={CARTELLINO} fill={colore} mask={`url(#${id})`} />
      {piega && <path d="M61 242Q60 214 78 198L212 82L228 72Q224 108 198 136L98 258Q88 266 62 258Z" fill="#1d0a7a" opacity=".42" />}
    </svg>
  );
}

export function Marchio({ lato = 34 }: { lato?: number }) {
  return (
    <span className="marchio">
      <Segno lato={lato} />
      <span>Scoutly</span>
    </span>
  );
}
