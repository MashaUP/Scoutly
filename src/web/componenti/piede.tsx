// In fondo a ogni pagina: versione, aggiornamento, report, contatti. I link si cambiano da links.json, senza versione nuova.

import { useEffect, useState } from 'react';
import { Vai } from '../percorso.tsx';
import { api } from '../rete.ts';
import type { Io } from '../tipi.ts';
import { useAzione } from './base.tsx';
import { ric, tx } from '../lingua.ts';

declare const __VERSIONE__: string;
export const VERSIONE = __VERSIONE__;

type Link = { id: string; nome: string; url: string };
const DI_SERIE: Link[] = [{ id: 'discord', nome: 'Discord', url: 'https://discord.gg/EPsbQCuAkx' }, { id: 'kofi', nome: 'Ko-fi', url: 'https://ko-fi.com/mashaup' }];
const CONSENTITI: Record<string, string[]> = { discord: ['discord.gg', 'discord.com'], kofi: ['ko-fi.com'] };

/** Ogni voce si controlla da sola: una sbagliata resta al valore di serie, una spenta sparisce. */
export function leggiLink(j: unknown): Link[] {
  const voci = (j as { links?: Record<string, { url?: unknown; enabled?: unknown; label?: unknown }> } | null)?.links;
  return DI_SERIE.flatMap((s) => {
    const v = voci?.[s.id];
    if (!v) return [s];
    if (v.enabled === false) return [];
    try {
      const u = new URL(String(v.url));
      if (u.protocol === 'https:' && CONSENTITI[s.id]!.includes(u.hostname)) return [{ id: s.id, url: u.href, nome: typeof v.label === 'string' && v.label.trim() ? v.label.slice(0, 40) : s.nome }];
    } catch { /* resta quello di serie */ }
    return [s];
  });
}

export function useLink(): Link[] {
  const [voci, imposta] = useState(DI_SERIE);
  useEffect(() => { fetch('/links.json', { cache: 'no-store' }).then((r) => r.json()).then((j) => imposta(leggiLink(j)), () => {}); }, []);
  return voci;
}

export type Versione = { version: string; date: string; notes: string[] };
const numeri = (v: string): number[] => v.split('.').map(Number);
export const piuNuova = (a: string, b: string): boolean => { const [x, y] = [numeri(a), numeri(b)]; const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i]! > (y[i] ?? 0); };

export async function chiediVersione(): Promise<Versione> {
  const r = await fetch('/version.json', { cache: 'no-store' }).catch(() => null);
  if (!r?.ok) throw new Error(tx('Non riesco a leggere la versione: controlla la connessione e riprova.'));
  const j = (await r.json()) as Partial<Versione>;
  if (!/^\d+\.\d+\.\d+$/.test(j.version ?? '')) throw new Error(tx('La versione sul server è scritta male.'));
  return { version: j.version!, date: String(j.date ?? ''), notes: Array.isArray(j.notes) ? j.notes.filter((n) => typeof n === 'string').slice(0, 12) : [] };
}

/** Il server è stato aggiornato mentre la pagina era aperta? */
export function useVersioneNuova(): Versione | null {
  const [v, imposta] = useState<Versione | null>(null);
  useEffect(() => {
    const guarda = (): void => { if (document.visibilityState === 'visible') chiediVersione().then((x) => { if (piuNuova(x.version, VERSIONE)) imposta(x); }, () => {}); };
    const t = setInterval(guarda, 30 * 60_000);
    document.addEventListener('visibilitychange', guarda);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', guarda); };
  }, []);
  return v;
}

/** Il report da incollare in una segnalazione: solo stato e numeri. */
export async function copiaReport(): Promise<void> {
  const r = await api<object>('/diagnostica');
  const testo = JSON.stringify({ ...r, pagina: VERSIONE, browser: navigator.userAgent, schermo: `${innerWidth}x${innerHeight}`, notifiche: 'Notification' in window ? Notification.permission : 'assenti' }, null, 2);
  try { await navigator.clipboard.writeText(testo); } catch {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([testo], { type: 'application/json' })), download: 'scoutly-report.json' });
    a.click();
    URL.revokeObjectURL(a.href);
  }
}

export function CercaAggiornamento() {
  const [esito, imposta] = useState<Versione | 'uguale' | null>(null);
  const { occupato, fai } = useAzione();
  if (esito && esito !== 'uguale') return <span role="status">{ric('C\'è la {0}{1} <2/>', esito.version, esito.notes[0] ? `: ${esito.notes[0]}` : '', <button type="button" className="collegamento" onClick={() => location.reload()}>{tx('Ricarica')}</button>)}</span>;
  return <button type="button" className="collegamento" disabled={occupato !== null} onClick={() => void fai('v', async () => { const v = await chiediVersione(); imposta(piuNuova(v.version, VERSIONE) ? v : 'uguale'); })}>{esito === 'uguale' ? tx('Hai già l\'ultima') : tx('Cerca aggiornamento')}</button>;
}

export function Piede({ io }: { io: Io | null }) {
  const link = useLink();
  const { occupato, fai } = useAzione();
  return (
    <footer className="piede">
      <span>{ric('Scoutly {0}', VERSIONE)}</span>
      <CercaAggiornamento />
      {io && <button type="button" className="collegamento" disabled={occupato !== null} onClick={() => void fai('report', copiaReport, tx('Report copiato: incollalo dove segnali il problema'))}>{tx('Copia il report')}</button>}
      {link.map((l) => <a key={l.id} href={l.url} target="_blank" rel="noreferrer noopener">{l.nome}</a>)}
      <Vai a="/novita">{tx('Novità')}</Vai>
      {io && <Vai a="/supporto">{tx('Segnala un problema')}</Vai>}
      <Vai a="/privacy">{tx('Privacy')}</Vai>
      <Vai a="/cookie">{tx('Cookie')}</Vai>
      <Vai a="/termini">{tx('Condizioni')}</Vai>
      <small className="piede-nota">{tx('Scoutly non è affiliato a Vinted, eBay, Subito, Wallapop, Telegram o WhatsApp. Luoghi: GeoNames, CC BY 4.0.')}</small>
    </footer>
  );
}
