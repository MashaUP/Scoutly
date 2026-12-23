// Un pannello che si apre da un pulsante: si chiude con Esc, toccando fuori, o scegliendo qualcosa. Lo usano profilo, campana e filtri.

import { useEffect, useRef, useState, type ReactNode } from 'react';

export function useTendina(): { aperto: boolean; apri: (si: boolean) => void; zona: React.RefObject<HTMLDivElement | null> } {
  const [aperto, apri] = useState(false);
  const zona = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aperto) return undefined;
    const fuori = (e: PointerEvent): void => { if (!zona.current?.contains(e.target as Node)) apri(false); };
    const tasto = (e: KeyboardEvent): void => { if (e.key === 'Escape') { apri(false); zona.current?.querySelector('button')?.focus(); } };
    window.addEventListener('pointerdown', fuori);
    window.addEventListener('keydown', tasto);
    return () => { window.removeEventListener('pointerdown', fuori); window.removeEventListener('keydown', tasto); };
  }, [aperto]);
  return { aperto, apri, zona };
}

/** Una scelta tra poche voci affiancate: tema, disposizione, periodo. */
export function Segmenti<T extends string>({ nome, voci, scelta, cambia }: { nome: string; voci: { id: T; nome: string; icona?: ReactNode }[]; scelta: T; cambia: (v: T) => void }) {
  return (
    <div className="segmenti" role="radiogroup" aria-label={nome}>
      {voci.map((v) => <button key={v.id} type="button" role="radio" aria-checked={v.id === scelta} onClick={() => cambia(v.id)}>{v.icona}<span>{v.nome}</span></button>)}
    </div>
  );
}
