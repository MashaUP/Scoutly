// Un annuncio trovato: cosa, quanto, dove, perché. E le tre cose che ci si può fare.

import { Ban, BadgePercent, Ellipsis, ExternalLink, ImageOff, PackageCheck, RotateCcw, Star, Tag, ThumbsDown, TrendingDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { euro } from '../../condiviso/prezzi.ts';
import { NOME_DISPONIBILITA, NOME_FONTE, NOME_PRIORITA, TAG_PROPOSTI, type AnnuncioLetto, type Fonte, type Giudizio, type Motivo } from '../../condiviso/tipi.ts';
import { fa, ora } from '../date.ts';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Trovato } from '../tipi.ts';
import { Bottone, Parole, useAzione, useMessaggi } from './base.tsx';
import { MarchioMercato } from './mercati.tsx';

export function Foto({ src, titolo = '' }: { src: string | null; titolo?: string }) {
  const [rotta, imposta] = useState<string | null>(null);
  return src && rotta !== src
    ? <img src={src} alt={titolo} loading="lazy" referrerPolicy="no-referrer" onError={() => imposta(src)} />
    : <span className="foto-vuota"><ImageOff size={22} aria-hidden="true" /></span>;
}

export const motivoPrincipale = (m: Motivo[]): Motivo | undefined => m.find((x) => x.tipo === 'no') ?? m.find((x) => x.tipo === 'dubbio') ?? m[0];
export const dettagli = (a: { marca: string | null; taglia: string | null; condizione: string | null }): string => [a.marca, a.taglia && `taglia ${a.taglia}`, a.condizione?.toLowerCase()].filter(Boolean).join(', ');

type Proposta = { parola: string; evita: number; anche: string[] };

/** Dopo «Non c'entra»: la parola da escludere, o solo questo annuncio. */
export function Impara({ proposte, escludi, solo, annulla, occupato }: { proposte: Proposta[]; escludi: (parola: string) => void; solo: () => void; annulla?: (() => void) | undefined; occupato: string | null }) {
  return (
    <div className="impara">
      <p><strong>{proposte.length ? 'Vuoi evitare quelli simili? Scegli la parola di troppo.' : 'Segnato: non c\'entra.'}</strong></p>
      <div className="impara-scelte">
        {proposte.map((p) => (
          <button key={p.parola} type="button" disabled={occupato !== null} onClick={() => escludi(p.parola)}>
            Escludi «{p.parola}»{p.anche.length > 0 && <small>anche {p.anche.slice(0, 2).join(', ')}</small>}{p.evita > 1 && <small>{p.evita} annunci in meno</small>}
          </button>
        ))}
        <button type="button" className="impara-solo" onClick={solo}>{proposte.length ? 'Solo questo annuncio' : 'Va bene'}</button>
        {annulla && <button type="button" className="impara-solo" onClick={annulla}>Annulla</button>}
      </div>
    </div>
  );
}

export type AzioniTrovato = {
  proposte: Proposta[] | null; chiudi: () => void; salva: () => void; nonCentra: () => void; annulla: () => void; escludi: (p: string) => void; occupato: string | null;
  ignora: () => void; acquistato: () => void; etichette: (tag: string[]) => void;
};

export function useTrovato(t: Trovato): AzioniTrovato {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const [proposte, imposta] = useState<Proposta[] | null>(null);
  const tutto = (): void => aggiorna('/trovati', '/dashboard', '/ricerche', '/io', '/analytics');
  const annulla = (): void => void fai('annulla', async () => { await api(`/trovati/${t.id}/non-centra`, 'DELETE'); imposta(null); tutto(); });
  return {
    proposte, occupato, annulla,
    chiudi: () => { imposta(null); tutto(); },
    salva: () => void fai('salva', async () => { await api(`/trovati/${t.id}/salva`, 'POST', { si: !t.salvato }); tutto(); }, t.salvato ? 'Tolto dai preferiti' : 'Salvato nei preferiti'),
    ignora: () => void fai('ignora', async () => { await api(`/trovati/${t.id}/ignora`, 'POST', { si: !t.ignorato }); tutto(); }, t.ignorato ? 'Rimesso tra gli annunci' : 'Ignorato: non lo vedrai più negli elenchi'),
    acquistato: () => void fai('acquistato', async () => { await api(`/trovati/${t.id}/acquistato`, 'POST', { si: !t.acquistato }); tutto(); }, t.acquistato ? 'Non più segnato come acquistato' : 'Segnato come acquistato'),
    etichette: (tag) => void fai('tag', async () => { await api(`/trovati/${t.id}/tag`, 'PUT', { tag }); tutto(); aggiorna('/etichette'); }),
    nonCentra: () => void fai('non', async () => { const r = await api<{ proposte: Proposta[] }>(`/trovati/${t.id}/non-centra`, 'POST', {}); imposta(r.proposte); }),
    escludi: (parola) => void fai('escludi', async () => {
      const r = await api<{ tolti: number; parola: string }>(`/trovati/${t.id}/escludi`, 'POST', { parola });
      imposta(null);
      tutto();
      di(r.tolti > 1 ? `D'ora in poi niente «${r.parola}»: ${r.tolti} annunci in meno` : `D'ora in poi niente «${r.parola}»`);
    }),
  };
}

const SEGNO_PRIORITA = { alta: 'Priorità alta', media: 'Priorità media', bassa: 'Priorità bassa' } as const;

/** Le etichette di stato: marketplace, priorità, preferito, acquistato, ignorato, non più disponibile, occasione. */
export function Stati({ t }: { t: Trovato }) {
  const finito = t.disponibilita === 'chiuso' || t.disponibilita === 'rimosso';
  return (
    <p className="stati">
      <MarchioMercato fonte={t.fonte} piccolo />
      {t.urgente && t.esito === 'avviso' && <span className="chip chip-urgente">🚨 Urgente</span>}
      {t.priorita && t.esito !== 'scartato' && <span className={`chip chip-priorita-${t.priorita}`} title={NOME_PRIORITA[t.priorita]}>{SEGNO_PRIORITA[t.priorita]}</span>}
      {t.acquistato && <span className="chip chip-bene"><PackageCheck size={13} aria-hidden="true" />Acquistato</span>}
      {t.ignorato && <span className="chip"><Ban size={13} aria-hidden="true" />Ignorato</span>}
      {finito && <span className="chip chip-male" title={t.disponibilitaIl ? `Verificato ${fa(t.disponibilitaIl)}` : undefined}>{NOME_DISPONIBILITA[t.disponibilita!]}</span>}
      {t.disponibilita === 'riservato' && <span className="chip chip-attesa">Riservato</span>}
      {t.occasione && <span className="chip chip-occasione" title={`Mediana di ${t.occasione.n} annunci simili: ${euro(t.occasione.mediana)}`}><BadgePercent size={13} aria-hidden="true" />Prezzo basso</span>}
      {t.tag.map((x) => <span key={x} className="chip chip-tag"><Tag size={12} aria-hidden="true" />{x}</span>)}
    </p>
  );
}

/** Le azioni meno frequenti, in un menu: ignorare, acquistato, etichette. Sta in fondo alla prima riga delle azioni. */
export function AltreAzioni({ t, a, etichette }: { t: Trovato; a: AzioniTrovato; etichette: () => void }) {
  const [aperto, apri] = useState(false);
  const zona = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aperto) return undefined;
    const fuori = (e: MouseEvent): void => { if (!zona.current?.contains(e.target as Node)) apri(false); };
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') apri(false); };
    document.addEventListener('mousedown', fuori);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fuori); document.removeEventListener('keydown', esc); };
  }, [aperto]);
  return (
    <div className="altre-azioni" ref={zona}>
      <button type="button" className="icona-sola" aria-label={`Altre azioni per ${t.titolo}`} aria-haspopup="menu" aria-expanded={aperto} onClick={() => apri(!aperto)}><Ellipsis size={18} aria-hidden="true" /></button>
      {aperto && (
        <div className="menu" role="menu">
          <button type="button" role="menuitem" onClick={() => { apri(false); a.ignora(); }}>{t.ignorato ? <RotateCcw size={16} aria-hidden="true" /> : <Ban size={16} aria-hidden="true" />}{t.ignorato ? 'Rimetti tra gli annunci' : 'Ignora'}</button>
          <button type="button" role="menuitem" onClick={() => { apri(false); a.acquistato(); }}><PackageCheck size={16} aria-hidden="true" />{t.acquistato ? 'Non l\'ho acquistato' : 'Segna come acquistato'}</button>
          <button type="button" role="menuitem" onClick={() => { apri(false); etichette(); }}><Tag size={16} aria-hidden="true" />Etichette</button>
        </div>
      )}
    </div>
  );
}

/** Le etichette dell'annuncio: si scrivono o si scelgono tra le proposte e quelle già usate. */
export function ModificaEtichette({ t, a, chiudi }: { t: Trovato; a: AzioniTrovato; chiudi: () => void }) {
  const { dati: usate } = useDati<{ voci: string[] }>('/etichette');
  const proposte = [...new Set([...TAG_PROPOSTI, ...(usate?.voci ?? [])])].filter((x) => !t.tag.includes(x)).slice(0, 8);
  return (
    <div className="etichette-modifica">
      <Parole id={`tag-${t.id}`} valori={t.tag} segnaposto="Scrivi un'etichetta" cambia={(v) => a.etichette(v.slice(0, 8))} />
      {proposte.length > 0 && <div className="pillole pillole-piccole">{proposte.map((x) => <button key={x} type="button" onClick={() => a.etichette([...t.tag, x].slice(0, 8))}>+ {x}</button>)}</div>}
      <Bottone piccolo tono="lieve" onClick={chiudi}>Fatto</Bottone>
    </div>
  );
}

/** I dati di eBay valgono 6 ore: si dice di quando sono, e dopo restano solo il link. */
const scaduto = (t: Trovato): boolean => t.fonte === 'ebay' && !t.titolo;
export const notaEbay = (t: Trovato): string => (t.fonte === 'ebay' ? `Dati di eBay delle ${ora(t.aggiornatoIl)}` : '');

export function Scheda({ t, apri, conRicerca = true }: { t: Trovato; apri: (t: Trovato) => void; conRicerca?: boolean }) {
  const a = useTrovato(t);
  const [etichette, mostraEtichette] = useState(false);
  const m = motivoPrincipale(t.motivi);
  const rimosso = t.nonCentra || t.esito === 'scartato' || t.ignorato;
  if (scaduto(t)) {
    return (
      <article className="scheda scheda-spenta" aria-label="Annuncio eBay">
        <span className="scheda-foto"><Foto src={null} /></span>
        <div className="scheda-testi">
          <Stati t={t} />
          <h2 className="scheda-titolo">Annuncio eBay</h2>
          <p className="tenue">eBay chiede di non tenere i suoi dati più di 6 ore: titolo e prezzo aggiornati sono sul sito.</p>
          <div className="scheda-azioni"><a className="bottone bottone-primo bottone-piccolo" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} aria-hidden="true" /><span>Apri su eBay</span></a>
            <Bottone piccolo tono="lieve" icona={Star} aria-pressed={t.salvato} className={t.salvato ? 'salvato' : ''} carica={a.occupato === 'salva'} onClick={a.salva}>{t.salvato ? 'Salvato' : 'Salva'}</Bottone></div>
        </div>
      </article>
    );
  }
  return (
    <article className={`scheda${rimosso ? ' scheda-spenta' : ''}`} aria-label={t.titolo}>
      <button type="button" className="scheda-foto" onClick={() => apri(t)} aria-label={`Dettagli di ${t.titolo}`}><Foto src={t.foto} />{t.stato === 'nuovo' && !rimosso && <span className="nuovo">Nuovo</span>}</button>
      <div className="scheda-testi">
        <Stati t={t} />
        <h2 className="scheda-titolo"><button type="button" onClick={() => apri(t)}>{t.titolo}</button></h2>
        <p className="scheda-prezzo">{euro(t.prezzo, t.valuta)}{t.ribasso && t.prezzoPrima !== null && <span className="ribasso"><TrendingDown size={15} aria-hidden="true" /> prima {euro(t.prezzoPrima, t.valuta)}</span>}{t.vendita === 'asta' && <span className="tenue"> · asta</span>}</p>
        <p className="tenue frase">{[dettagli(t), t.luogo, t.iniziale ? 'c\'era già' : fa(t.trovatoIl), notaEbay(t)].filter(Boolean).join(', ')}</p>
        {conRicerca && t.ricerche?.length > 0 && <p className="tenue scheda-ricerca">{t.ricerche.map((r) => r.titolo).join(', ')}</p>}
        {m && <p className={`motivo motivo-${t.nonCentra ? 'no' : m.tipo}`}>{t.nonCentra ? `Hai detto che non c'entra${t.parolaEsclusa ? `: «${t.parolaEsclusa}»` : ''}` : m.testo}</p>}
        {a.proposte ? <Impara proposte={a.proposte} escludi={a.escludi} solo={a.chiudi} annulla={a.annulla} occupato={a.occupato} /> : (
          <div className="scheda-azioni">
            <div className="scheda-azioni-principali">
              <a className="bottone bottone-primo bottone-piccolo" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} aria-hidden="true" /><span>Apri su {NOME_FONTE[t.fonte]}</span></a>
              <Bottone piccolo tono="lieve" icona={Star} aria-pressed={t.salvato} className={t.salvato ? 'salvato' : ''} carica={a.occupato === 'salva'} onClick={a.salva}>{t.salvato ? 'Salvato' : 'Salva'}</Bottone>
              {t.nonCentra ? <Bottone piccolo tono="lieve" carica={a.occupato === 'annulla'} onClick={a.annulla}>Invece c'entra</Bottone>
                : t.esito !== 'scartato' && !t.ignorato && <Bottone piccolo tono="lieve" icona={ThumbsDown} carica={a.occupato === 'non'} onClick={a.nonCentra}>Non c'entra</Bottone>}
            </div>
            <AltreAzioni t={t} a={a} etichette={() => mostraEtichette(true)} />
          </div>
        )}
        {etichette && <ModificaEtichette t={t} a={a} chiudi={() => mostraEtichette(false)} />}
      </div>
    </article>
  );
}

const NOME_ESITO = { avviso: 'Ti avviserei', controllare: 'Da controllare', scartato: 'Scartato' } as const;

/** Una riga dell'anteprima: l'annuncio, il giudizio e il suo perché. */
export function RigaAnteprima({ a, g, fonte, children }: { a: AnnuncioLetto; g: Giudizio; fonte?: Fonte; children?: ReactNode }) {
  const m = motivoPrincipale(g.motivi);
  return (
    <div className={`riga-anteprima riga-${g.corrispondenza}`}>
      <Foto src={a.foto} />
      <div><a href={a.url} target="_blank" rel="noreferrer noopener">{a.titolo}</a><p className="tenue">{fonte && <><MarchioMercato fonte={fonte} piccolo /> </>}{euro(a.prezzo, a.valuta)}{dettagli(a) && `, ${dettagli(a)}`}</p>{m && <p className={`motivo motivo-${m.tipo}`}>{m.testo}</p>}</div>
      <div className="riga-esito"><span className={`esito esito-${g.esito}`}>{NOME_ESITO[g.esito]}</span>{children}</div>
    </div>
  );
}
