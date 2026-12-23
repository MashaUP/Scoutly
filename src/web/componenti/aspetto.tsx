// Lingua e tema: si applicano subito e si salvano nel conto, così valgono su ogni dispositivo. Senza conto restano su questo.

import { Monitor, Moon, Sun } from 'lucide-react';
import type { Aspetto } from '../../condiviso/aspetto.ts';
import { LINGUE, NOME_LINGUA, eLingua, type Lingua } from '../../condiviso/lingua.ts';
import { lingua, mettiLingua, tx } from '../lingua.ts';
import { aggiorna, api } from '../rete.ts';
import { mettiTema, temaRicordato } from '../tema.ts';
import type { Tema } from '../tipi.ts';
import { useMessaggi } from './base.tsx';
import { Segmenti } from './tendina.tsx';

export async function salvaAspetto(d: { lingua?: Lingua; tema?: Tema; aspetto?: Aspetto }): Promise<void> { await api('/io/aspetto', 'PUT', d); aggiorna('/io', '/dashboard'); }

export function SceltaLingua({ conto = true, id }: { conto?: boolean; id?: string }) {
  const di = useMessaggi();
  const cambia = (l: string): void => {
    if (!eLingua(l)) return;
    mettiLingua(l).then(() => (conto ? salvaAspetto({ lingua: l }) : undefined)).catch((e: Error) => di(e.message, { male: true }));
  };
  return <select id={id} aria-label={tx('Lingua')} value={lingua()} onChange={(e) => cambia(e.target.value)}>{LINGUE.map((l) => <option key={l} value={l} lang={l}>{NOME_LINGUA[l]}</option>)}</select>;
}

export function SceltaTema({ tema, conto = true, cambiato }: { tema?: Tema; conto?: boolean; cambiato?: () => void }) {
  const di = useMessaggi();
  const cambia = (t: Tema): void => { mettiTema(t); cambiato?.(); if (conto) salvaAspetto({ tema: t }).catch((e: Error) => di(e.message, { male: true })); };
  return <Segmenti nome={tx('Tema')} scelta={tema ?? temaRicordato()} cambia={cambia} voci={[{ id: 'sistema', nome: tx('Automatico'), icona: <Monitor size={16} aria-hidden="true" /> }, { id: 'chiaro', nome: tx('Chiaro'), icona: <Sun size={16} aria-hidden="true" /> }, { id: 'scuro', nome: tx('Scuro'), icona: <Moon size={16} aria-hidden="true" /> }]} />;
}
