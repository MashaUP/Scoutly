// L'inizio con Scoutly. La visita: un fumetto alla volta sui punti veri della pagina. La lista: i passi che mancano perché gli avvisi arrivino davvero.
// Tutto si salta, si riprende e si azzera; a che punto si è lo sa il conto, non il browser.

import { ArrowLeft, ArrowRight, Check, Rocket, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NOME_PASSO, PASSI, type PassoAvvio } from '../../condiviso/avvio.ts';
import { k, tx } from '../lingua.ts';
import { Vai } from '../percorso.tsx';
import { aggiorna, api } from '../rete.ts';
import type { Io } from '../tipi.ts';
import { Bottone, useMessaggi } from './base.tsx';

export const salvaAvvio = async (d: { fatti?: PassoAvvio[]; saltatoIl?: string | null; finitoIl?: string | null; visita?: number | null; daCapo?: boolean }): Promise<void> => { await api('/io/avvio', 'PUT', d); aggiorna('/io'); };
export const segnaPasso = (io: Io, p: PassoAvvio): Promise<void> => (io.avvio.fatti.includes(p) ? Promise.resolve() : salvaAvvio({ fatti: [...io.avvio.fatti, p] }));

export const Progresso = ({ fatti, tutti, nome }: { fatti: number; tutti: number; nome: string }) => (
  <div className="progresso" role="progressbar" aria-label={nome} aria-valuemin={0} aria-valuemax={tutti} aria-valuenow={fatti}><span style={{ width: `${(fatti / tutti) * 100}%` }} /></div>
);

/** Il riquadro della dashboard finché manca qualcosa. */
export function CartaAvvio({ io }: { io: Io }) {
  const di = useMessaggi();
  const fatti = io.avvio.passi;
  if (io.avvio.finitoIl || io.avvio.saltatoIl || fatti.length === PASSI.length) return null;
  const prossimi = PASSI.filter((p) => !fatti.includes(p)).slice(0, 3);
  return (
    <section className="riquadro riquadro-viola" aria-labelledby="avvio">
      <header><h2 id="avvio">{fatti.length ? tx('Ti manca poco') : tx('Si parte da qui')}</h2><strong>{tx('{0} di {1}', fatti.length, PASSI.length)}</strong></header>
      <Progresso fatti={fatti.length} tutti={PASSI.length} nome={tx('Passi fatti')} />
      <ul className="passi">
        {prossimi.map((p) => <li key={p}><Vai a={`/avvio#${p}`}><i />{tx(NOME_PASSO[p].titolo)}<ArrowRight size={16} aria-hidden="true" /></Vai></li>)}
        {PASSI.filter((p) => fatti.includes(p)).slice(-2).map((p) => <li key={p} className="passo-fatto"><span><i><Check size={16} aria-hidden="true" /></i>{tx(NOME_PASSO[p].titolo)}</span></li>)}
      </ul>
      <button type="button" className="passi-salta" onClick={() => void salvaAvvio({ saltatoIl: new Date().toISOString() }).then(() => di(tx('Va bene. Lo riprendi quando vuoi da «Guide e aiuto».')), (e: Error) => di(e.message, { male: true }))}>{tx('Faccio da solo')}</button>
    </section>
  );
}

// ── La visita ───────────────────────────────────────────────────────────────────────────────────────────────
type Tappa = { dove: string | null; titolo: string; testo: string };
const TAPPE: Tappa[] = [
  { dove: null, titolo: k('Benvenuto in Scoutly'), testo: k('Dici una volta cosa cerchi. Scoutly controlla i marketplace per te, negli orari che vuoi, e ti scrive solo per gli annunci giusti. Ti faccio vedere dove sono le cose: un minuto.') },
  { dove: '.cerca-campo', titolo: k('Scrivi qui cosa cerchi'), testo: k('Anche come lo diresti a voce: «Nintendo Switch OLED sotto i 200 euro vicino a Roma». Si apre la ricerca già compilata, da controllare prima di attivarla.') },
  { dove: '[data-visita="/ricerche"]', titolo: k('Le tue ricerche'), testo: k('Ognuna ha i suoi marketplace, prezzi, parole da escludere e orari. Prima di attivarla, l\'anteprima ti mostra cosa troverebbe adesso.') },
  { dove: '[data-visita="/alert"]', titolo: k('Gli annunci trovati'), testo: k('Qui arrivano quelli giusti, con il motivo per cui te li mostro. «Non c\'entra» insegna alla ricerca cosa evitare.') },
  { dove: '[data-visita="/preferiti"]', titolo: k('La watchlist'), testo: k('Gli annunci che ti interessano: controllo io se scendono di prezzo o se vengono venduti. Puoi incollare anche il link di un annuncio trovato da te.') },
  { dove: '.campana', titolo: k('Le notifiche'), testo: k('Quello che ti scrivo su Telegram, email o browser resta anche qui, se perdi il messaggio.') },
  { dove: '.alto .profilo > button', titolo: k('Impostazioni e aiuto'), testo: k('Canali, orari, marketplace, tema e lingua. Qui trovi anche le guide e «Segnala un problema».') },
  { dove: null, titolo: k('Adesso tocca a te'), testo: k('Sette passi corti: dimmi quando guardare, dove scriverti e cosa cerchi. Puoi farli nell\'ordine che vuoi, o saltarli.') },
];

export function Visita({ io }: { io: Io }) {
  const [n, vaiA] = useState(io.avvio.visita ?? 0);
  const [dove, misura] = useState<DOMRect | null>(null);
  const r = useRef<HTMLDivElement>(null);
  const t = TAPPE[n]!;
  const ultima = n === TAPPE.length - 1;
  useLayoutEffect(() => {
    const guarda = (): void => {
      const e = t.dove ? [...document.querySelectorAll<HTMLElement>(t.dove)].find((x) => x.offsetWidth > 0) : null;
      e?.scrollIntoView({ block: 'nearest' });
      misura(e ? e.getBoundingClientRect() : null);
    };
    guarda();
    window.addEventListener('resize', guarda);
    return () => window.removeEventListener('resize', guarda);
  }, [t.dove]);
  useEffect(() => { r.current?.focus(); }, [n]);
  const passa = (m: number): void => { vaiA(m); void salvaAvvio({ visita: m }).catch(() => undefined); };
  const finisci = (): void => void salvaAvvio({ visita: null }).catch(() => undefined);
  useEffect(() => {
    const tasto = (e: KeyboardEvent): void => { if (e.key === 'Escape') void salvaAvvio({ visita: null }).catch(() => undefined); };
    window.addEventListener('keydown', tasto);
    return () => window.removeEventListener('keydown', tasto);
  }, []);
  // Il fumetto sta sotto quello che indica, o sopra se sotto non c'è posto; senza un punto da indicare, al centro.
  const largo = Math.min(360, innerWidth - 24);
  const sotto = dove ? dove.bottom + 220 < innerHeight : false;
  const stile = dove ? { width: largo, left: Math.max(12, Math.min(innerWidth - largo - 12, dove.left + dove.width / 2 - largo / 2)), ...(sotto ? { top: dove.bottom + 14 } : { bottom: innerHeight - dove.top + 14 }) } : { width: largo, left: (innerWidth - largo) / 2, top: '50%', translate: '0 -50%' };
  return (
    <div className="visita" role="dialog" aria-modal="true" aria-labelledby="visita-titolo">
      <div className={`visita-velo${dove ? '' : ' visita-velo-pieno'}`} style={dove ? { left: dove.left - 6, top: dove.top - 6, width: dove.width + 12, height: dove.height + 12 } : undefined} />
      <div className="visita-fumetto" ref={r} tabIndex={-1} style={stile}>
        <button type="button" className="icona-sola visita-via" aria-label={tx('Salta la visita')} onClick={finisci}><X size={18} aria-hidden="true" /></button>
        <h2 id="visita-titolo">{tx(t.titolo)}</h2>
        <p>{tx(t.testo)}</p>
        <footer>
          <span className="visita-punti" aria-label={tx('{0} di {1}', n + 1, TAPPE.length)}>{TAPPE.map((x, i) => <i key={x.titolo} className={i === n ? 'qui' : ''} />)}</span>
          {n > 0 && <Bottone piccolo tono="lieve" icona={ArrowLeft} onClick={() => passa(n - 1)}>{tx('Indietro')}</Bottone>}
          {ultima ? <Vai a="/avvio" className="bottone bottone-primo bottone-piccolo" onClick={finisci}><Rocket size={16} aria-hidden="true" /><span>{tx('Cominciamo')}</span></Vai> : <Bottone piccolo tono="primo" onClick={() => passa(n + 1)}>{n === 0 ? tx('Fammi vedere') : tx('Avanti')}</Bottone>}
        </footer>
      </div>
    </div>
  );
}
