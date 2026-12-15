// Un annuncio trovato: cosa, quanto, dove, perché. E le tre cose che ci si può fare.

import { ExternalLink, ImageOff, Star, ThumbsDown, TrendingDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { euro } from '../../condiviso/prezzi.ts';
import { NOME_FONTE, type AnnuncioLetto, type Giudizio, type Motivo } from '../../condiviso/tipi.ts';
import { fa } from '../date.ts';
import { aggiorna, api } from '../rete.ts';
import type { Trovato } from '../tipi.ts';
import { Bottone, useAzione, useMessaggi } from './base.tsx';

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

export function useTrovato(t: Trovato): { proposte: Proposta[] | null; chiudi: () => void; salva: () => void; nonCentra: () => void; annulla: () => void; escludi: (p: string) => void; occupato: string | null } {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const [proposte, imposta] = useState<Proposta[] | null>(null);
  const tutto = (): void => aggiorna('/trovati', '/dashboard', '/ricerche', '/io', '/analytics');
  const annulla = (): void => void fai('annulla', async () => { await api(`/trovati/${t.id}/non-centra`, 'DELETE'); imposta(null); tutto(); });
  return {
    proposte, occupato, annulla,
    chiudi: () => { imposta(null); tutto(); },
    salva: () => void fai('salva', async () => { await api(`/trovati/${t.id}/salva`, 'POST', { si: !t.salvato }); tutto(); }, t.salvato ? 'Tolto dai preferiti' : 'Salvato nei preferiti'),
    nonCentra: () => void fai('non', async () => { const r = await api<{ proposte: Proposta[] }>(`/trovati/${t.id}/non-centra`, 'POST', {}); imposta(r.proposte); }),
    escludi: (parola) => void fai('escludi', async () => {
      const r = await api<{ tolti: number; parola: string }>(`/trovati/${t.id}/escludi`, 'POST', { parola });
      imposta(null);
      tutto();
      di(r.tolti > 1 ? `D'ora in poi niente «${r.parola}»: ${r.tolti} annunci in meno` : `D'ora in poi niente «${r.parola}»`);
    }),
  };
}

export function Scheda({ t, apri, conRicerca = true }: { t: Trovato; apri: (t: Trovato) => void; conRicerca?: boolean }) {
  const a = useTrovato(t);
  const m = motivoPrincipale(t.motivi);
  const rimosso = t.nonCentra || t.esito === 'scartato';
  return (
    <article className={`scheda${rimosso ? ' scheda-spenta' : ''}`} aria-label={t.titolo}>
      <button type="button" className="scheda-foto" onClick={() => apri(t)} aria-label={`Dettagli di ${t.titolo}`}><Foto src={t.foto} />{!t.visto && !t.iniziale && !rimosso && <span className="nuovo">Nuovo</span>}</button>
      <div className="scheda-testi">
        <h2 className="scheda-titolo"><button type="button" onClick={() => apri(t)}>{t.titolo}</button></h2>
        <p className="scheda-prezzo">{euro(t.prezzo, t.valuta)}{t.ribasso && t.prezzoPrima !== null && <span className="ribasso"><TrendingDown size={15} aria-hidden="true" /> prima {euro(t.prezzoPrima, t.valuta)}</span>}</p>
        <p className="tenue frase">{[dettagli(t), NOME_FONTE[t.fonte], t.iniziale ? 'c\'era già' : fa(t.trovatoIl)].filter(Boolean).join(', ')}</p>
        {conRicerca && t.ricerche?.length > 0 && <p className="tenue scheda-ricerca">{t.ricerche.map((r) => r.titolo).join(', ')}</p>}
        {m && <p className={`motivo motivo-${t.nonCentra ? 'no' : m.tipo}`}>{t.nonCentra ? `Hai detto che non c'entra${t.parolaEsclusa ? `: «${t.parolaEsclusa}»` : ''}` : m.testo}</p>}
        {a.proposte ? <Impara proposte={a.proposte} escludi={a.escludi} solo={a.chiudi} annulla={a.annulla} occupato={a.occupato} /> : (
          <div className="scheda-azioni">
            <a className="bottone bottone-primo bottone-piccolo" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} aria-hidden="true" /><span>Apri su {NOME_FONTE[t.fonte]}</span></a>
            <Bottone piccolo tono="lieve" icona={Star} aria-pressed={t.salvato} className={t.salvato ? 'salvato' : ''} carica={a.occupato === 'salva'} onClick={a.salva}>{t.salvato ? 'Salvato' : 'Salva'}</Bottone>
            {t.nonCentra ? <Bottone piccolo tono="lieve" carica={a.occupato === 'annulla'} onClick={a.annulla}>Invece c'entra</Bottone>
              : t.esito !== 'scartato' && <Bottone piccolo tono="lieve" icona={ThumbsDown} carica={a.occupato === 'non'} onClick={a.nonCentra}>Non c'entra</Bottone>}
          </div>
        )}
      </div>
    </article>
  );
}

const NOME_ESITO = { avviso: 'Ti avviserei', controllare: 'Da controllare', scartato: 'Scartato' } as const;

/** Una riga dell'anteprima: l'annuncio, il giudizio e il suo perché. */
export function RigaAnteprima({ a, g, children }: { a: AnnuncioLetto; g: Giudizio; children?: ReactNode }) {
  const m = motivoPrincipale(g.motivi);
  return (
    <div className={`riga-anteprima riga-${g.corrispondenza}`}>
      <Foto src={a.foto} />
      <div><a href={a.url} target="_blank" rel="noreferrer noopener">{a.titolo}</a><p className="tenue">{euro(a.prezzo, a.valuta)}{dettagli(a) && `, ${dettagli(a)}`}</p>{m && <p className={`motivo motivo-${m.tipo}`}>{m.testo}</p>}</div>
      <div className="riga-esito"><span className={`esito esito-${g.esito}`}>{NOME_ESITO[g.esito]}</span>{children}</div>
    </div>
  );
}
