// I pezzi di base: pulsanti, campi, interruttori, finestre, messaggi.

import { X, type LucideIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from 'react';
import { elenco } from '../../condiviso/testo.ts';
import type { Errore } from '../rete.ts';
import { tr, tx } from '../lingua.ts';

type Tono = 'primo' | 'secondo' | 'lieve' | 'pericolo';
export function Bottone({ tono = 'secondo', icona: I, carica = false, piccolo = false, children, className = '', ...altro }: { tono?: Tono; icona?: LucideIcon; carica?: boolean; piccolo?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...altro} disabled={altro.disabled || carica} aria-busy={carica || undefined} className={`bottone bottone-${tono}${piccolo ? ' bottone-piccolo' : ''} ${className}`}>
      {carica ? <span className="rotella" aria-hidden="true" /> : I ? <I size={piccolo ? 16 : 18} aria-hidden="true" /> : null}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Interruttore({ acceso, cambia, nome, disabled = false }: { acceso: boolean; cambia: (si: boolean) => void; nome: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={acceso} aria-label={nome} disabled={disabled} className="interruttore" onClick={() => cambia(!acceso)}><span /></button>;
}

export function Campo({ nome, aiuto, errore, children }: { nome: string; aiuto?: ReactNode; errore?: string | null; children: (id: string, descritto: string | undefined) => ReactNode }) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{nome}</label>
      {children(id, aiuto || errore ? `${id}-a` : undefined)}
      {(errore || aiuto) && <p id={`${id}-a`} className={errore ? 'campo-errore' : 'campo-aiuto'}>{errore || aiuto}</p>}
    </div>
  );
}

export const Testo = (p: ComponentProps<'input'>) => <input type="text" autoComplete="off" {...p} className={`testo ${p.className ?? ''}`} />;

/** Un prezzo in euro, tenuto in centesimi. */
export function Euro({ id, valore, cambia, segnaposto, descritto }: { id: string; valore: number | null; cambia: (c: number | null) => void; segnaposto?: string; descritto?: string | undefined }) {
  const [t, imposta] = useState(valore === null ? '' : String(valore / 100).replace('.', ','));
  const ultimo = useRef(valore);
  useEffect(() => { if (valore !== ultimo.current) { ultimo.current = valore; imposta(valore === null ? '' : String(valore / 100).replace('.', ',')); } }, [valore]);
  return (
    <span className="euro">
      <Testo id={id} inputMode="decimal" placeholder={segnaposto} value={t} aria-describedby={descritto} onChange={(e) => {
        const v = e.target.value.replace(/[^\d.,]/g, '').slice(0, 9);
        const n = v.trim() === '' ? null : Math.round(Number(v.replace(',', '.')) * 100);
        imposta(v);
        ultimo.current = n === null || Number.isFinite(n) ? n : ultimo.current;
        if (n === null || Number.isFinite(n)) cambia(n);
      }} />
      <span aria-hidden="true">€</span>
    </span>
  );
}

/** Parole come etichette: si aggiungono con Invio o virgola. */
export function Parole({ id, valori, cambia, segnaposto, descritto }: { id: string; valori: string[]; cambia: (v: string[]) => void; segnaposto: string; descritto?: string | undefined }) {
  const [t, imposta] = useState('');
  const aggiungi = (grezzo: string): void => { const n = elenco([...valori, ...elenco(grezzo)]); if (n.length !== valori.length) cambia(n); imposta(''); };
  return (
    <div className="parole">
      {valori.map((v) => <span key={v} className="parola">{v}<button type="button" aria-label={tx('Togli {0}', v)} onClick={() => cambia(valori.filter((x) => x !== v))}><X size={14} aria-hidden="true" /></button></span>)}
      <input id={id} value={t} placeholder={valori.length ? '' : segnaposto} aria-describedby={descritto} autoComplete="off" maxLength={80}
        onChange={(e) => { if (/[,;]/.test(e.target.value)) aggiungi(e.target.value); else imposta(e.target.value); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && t.trim()) { e.preventDefault(); aggiungi(t); }
          if (e.key === 'Backspace' && !t && valori.length) cambia(valori.slice(0, -1));
        }}
        onBlur={() => { if (t.trim()) aggiungi(t); }} />
    </div>
  );
}

export function Linguette<T extends string>({ voci, scelta, cambia, nome }: { voci: { id: T; nome: string; numero?: number | undefined }[]; scelta: T; cambia: (v: T) => void; nome: string }) {
  const r = useRef<HTMLDivElement>(null);
  // Sul telefono le linguette scorrono: quella scelta si deve vedere.
  useEffect(() => {
    const riga = r.current!;
    const b = riga.querySelector<HTMLElement>('[aria-selected=true]');
    if (b) riga.scrollLeft = b.offsetLeft - (riga.clientWidth - b.offsetWidth) / 2;
  }, [scelta]);
  return (
    <div className="linguette" role="tablist" aria-label={nome} ref={r}>
      {voci.map((v, i) => (
        <button key={v.id} type="button" role="tab" aria-selected={v.id === scelta} tabIndex={v.id === scelta ? 0 : -1} onClick={() => cambia(v.id)} onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!d) return;
          const n = (i + d + voci.length) % voci.length;
          cambia(voci[n]!.id);
          (e.currentTarget.parentElement!.children[n] as HTMLElement).focus();
        }}>{tx(v.nome)}{v.numero !== undefined && <span className="linguetta-numero">{v.numero}</span>}</button>
      ))}
    </div>
  );
}

/** Finestra vera del browser: tiene il fuoco, si chiude con Esc. */
export function Finestra({ titolo, chiudi, larga = false, children, piede }: { titolo: string; chiudi: () => void; larga?: boolean; children: ReactNode; piede?: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = r.current!;
    if (!d.open) d.showModal();
    // Il fuoco va sulla finestra, non sulla «X»: chi usa la tastiera parte dal contenuto.
    d.focus();
    document.documentElement.classList.add('con-finestra');
    return () => { document.documentElement.classList.remove('con-finestra'); d.close(); };
  }, []);
  return (
    <dialog ref={r} tabIndex={-1} className={`finestra${larga ? ' finestra-larga' : ''}`} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); chiudi(); }} onMouseDown={(e) => { if (e.target === r.current) chiudi(); }}>
      <div className="finestra-dentro">
        <header><h2 id={id}>{titolo}</h2><button type="button" className="icona-sola" aria-label={tx('Chiudi')} onClick={chiudi}><X size={20} aria-hidden="true" /></button></header>
        <div className="finestra-corpo">{children}</div>
        {piede && <footer>{piede}</footer>}
      </div>
    </dialog>
  );
}

export function Vuoto({ icona: I, titolo, children }: { icona: LucideIcon; titolo: string; children?: ReactNode }) {
  return <div className="vuoto"><span className="vuoto-icona"><I size={26} aria-hidden="true" /></span><h2>{titolo}</h2>{children}</div>;
}

export function Guasto({ errore, riprova }: { errore: Errore; riprova: () => void }) {
  return <div className="nota nota-male" role="alert"><p>{tr(errore.message)}</p><Bottone piccolo onClick={riprova}>{tx('Riprova')}</Bottone></div>;
}

export const Attesa = ({ righe = 3, alta = false }: { righe?: number; alta?: boolean }) => <div className="attesa" aria-busy="true" aria-label={tx('Carico')}>{Array.from({ length: righe }, (_, i) => <span key={i} className={alta ? 'attesa-alta' : ''} />)}</div>;

// ── Messaggi brevi ───────────────────────────────────────────────────────────────────────────────────────────

type Messaggio = { id: number; testo: string; male: boolean; azione?: { nome: string; fai: () => void } | undefined };
type Di = (testo: string, opzioni?: { male?: boolean; azione?: { nome: string; fai: () => void } }) => void;
const Messaggi = createContext<Di>(() => {});
export const useMessaggi = (): Di => useContext(Messaggi);

export function ConMessaggi({ children }: { children: ReactNode }) {
  const [voci, imposta] = useState<Messaggio[]>([]);
  const n = useRef(0);
  const togli = useCallback((id: number) => imposta((v) => v.filter((x) => x.id !== id)), []);
  const di = useCallback<Di>((testo, o = {}) => {
    const id = ++n.current;
    imposta((v) => [...v.slice(-2), { id, testo, male: o.male ?? false, azione: o.azione }]);
    setTimeout(() => togli(id), o.azione || o.male ? 8000 : 4000);
  }, [togli]);
  const valore = useMemo(() => di, [di]);
  return (
    <Messaggi.Provider value={valore}>
      {children}
      <div className="messaggi" role="status" aria-live="polite">
        {voci.map((v) => <div key={v.id} className={`messaggio${v.male ? ' messaggio-male' : ''}`}><span>{v.testo}</span>{v.azione && <button type="button" onClick={() => { v.azione!.fai(); togli(v.id); }}>{v.azione.nome}</button>}<button type="button" className="icona-sola" aria-label={tx('Chiudi')} onClick={() => togli(v.id)}><X size={16} aria-hidden="true" /></button></div>)}
      </div>
    </Messaggi.Provider>
  );
}

/** Esegue un'azione, mostra la rotella, dice se è andata male. */
export function useAzione(): { occupato: string | null; fai: <T>(chiave: string, lavoro: () => Promise<T>, bene?: string) => Promise<T | undefined> } {
  const di = useMessaggi();
  const [occupato, imposta] = useState<string | null>(null);
  const fai = useCallback(async <T,>(chiave: string, lavoro: () => Promise<T>, bene?: string): Promise<T | undefined> => {
    imposta(chiave);
    try { const r = await lavoro(); if (bene) di(bene); return r; } catch (e) { di(tr((e as Error).message), { male: true }); return undefined; } finally { imposta(null); }
  }, [di]);
  return { occupato, fai };
}

export const senza = (e: { preventDefault: () => void }): void => e.preventDefault();
