// Un riquadro delle impostazioni: titolo, una riga che spiega, i comandi.

import type { ReactNode } from 'react';

export const Blocco = ({ titolo, sotto, id, children }: { titolo: string; sotto?: ReactNode; id?: string; children: ReactNode }) => <section className="riquadro blocco" id={id}><h2>{titolo}</h2>{sotto && <p className="tenue">{sotto}</p>}{children}</section>;
