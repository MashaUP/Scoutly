// La campana: le ultime notifiche senza lasciare la pagina. Il centro completo sta in /notifiche.

import { Archive, Bell, CheckCheck, CircleAlert, FileClock, Handshake, Info, LifeBuoy, Megaphone, PackageX, Plug, Sparkles, TrendingDown, Wrench, type LucideIcon } from 'lucide-react';
import { fa } from '../date.ts';
import { tr, tx } from '../lingua.ts';
import { Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Io, Notifica } from '../tipi.ts';
import { Attesa, Bottone, useAzione } from './base.tsx';
import { useTendina } from './tendina.tsx';

export const ICONA_NOTIFICA: Record<string, LucideIcon> = {
  annunci: Sparkles, ribasso: TrendingDown, non_disponibile: PackageX, modifica: FileClock, errore: CircleAlert, collegamento: Plug, aggiornamento: Info, comunicazione: Megaphone, manutenzione: Wrench, supporto: LifeBuoy, condivisione: Handshake,
};
/** Le notifiche arrivano dal server come frase e valori: qui diventano testo nella lingua di chi legge. */
export const testoNotifica = (n: Notifica): string => (n.valori.length ? tx(n.testo, ...n.valori.map((v) => (typeof v === 'string' ? tr(v) : v))) : tr(n.testo));
export const segnaNotifiche = async (azione: 'lette' | 'da_leggere' | 'archivia' | 'riprendi' | 'elimina', ids: string[] | null): Promise<void> => { await api('/notifiche/azioni', 'POST', { azione, ids }); aggiorna('/notifiche', '/io'); };

export function RigaNotifica({ n, vicino }: { n: Notifica; vicino?: () => void }) {
  const I = ICONA_NOTIFICA[n.tipo] ?? Bell;
  const apri = (): void => { if (!n.letta) void segnaNotifiche('lette', [n.id]).catch(() => undefined); vicino?.(); if (n.url) vai(n.url); };
  return (
    <button type="button" className={`notifica${n.letta ? '' : ' notifica-nuova'}`} onClick={apri}>
      <span className={`notifica-icona notifica-${n.tipo}`}><I size={17} aria-hidden="true" /></span>
      <span className="notifica-testi"><span>{testoNotifica(n)}</span><small>{fa(n.creataIl)}</small></span>
      {!n.letta && <i className="pallino" aria-label={tx('Da leggere')} />}
    </button>
  );
}

function Ultime({ chiudi }: { chiudi: () => void }) {
  const { dati } = useDati<{ voci: Notifica[]; daLeggere: number }>('/notifiche?n=8');
  const { occupato, fai } = useAzione();
  return (
    <div className="menu campana-menu" role="dialog" aria-label={tx('Notifiche')}>
      <div className="campana-testa"><strong>{tx('Notifiche')}</strong>{(dati?.daLeggere ?? 0) > 0 && <Bottone piccolo tono="lieve" icona={CheckCheck} carica={occupato === 'l'} onClick={() => void fai('l', () => segnaNotifiche('lette', null))}>{tx('Segna tutte lette')}</Bottone>}</div>
      {!dati ? <div className="campana-attesa"><Attesa righe={3} /></div> : dati.voci.length ? <div className="campana-voci">{dati.voci.map((n) => <RigaNotifica key={n.id} n={n} vicino={chiudi} />)}</div>
        : <p className="tenue campana-vuota"><Archive size={18} aria-hidden="true" />{tx('Niente di nuovo. Qui restano annunci, ribassi e comunicazioni, anche se perdi il messaggio sul telefono.')}</p>}
      <Vai a="/notifiche" className="campana-tutte" onClick={chiudi}>{tx('Vedi tutte')}</Vai>
    </div>
  );
}

export function Campana({ io }: { io: Io }) {
  const { aperto, apri, zona } = useTendina();
  const n = io.notifiche.daLeggere;
  return (
    <div className="campana-zona" ref={zona}>
      <button type="button" className="campana" aria-expanded={aperto} aria-haspopup="dialog" aria-label={n ? tx('Notifiche: {0} da leggere', n) : tx('Notifiche')} onClick={() => apri(!aperto)}><Bell size={22} aria-hidden="true" />{n > 0 && <b className="numero" aria-hidden="true">{n > 99 ? '99+' : n}</b>}</button>
      {aperto && <Ultime chiudi={() => apri(false)} />}
    </div>
  );
}
