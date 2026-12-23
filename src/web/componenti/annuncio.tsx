// Un annuncio trovato: cosa, quanto, dove, perché. E le tre cose che ci si può fare.

import { Archive, ArchiveRestore, Ban, BadgePercent, Ellipsis, ExternalLink, EyeOff, ImageOff, Lightbulb, MessageCircle, NotebookPen, PackageCheck, RotateCcw, Share2, Star, Tag, ThumbsDown, TrendingDown, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { affare, nomeAffare } from '../../condiviso/affare.ts';
import { NOME_DISPONIBILITA, NOME_FONTE, NOME_PRIORITA, TAG_PROPOSTI, type AnnuncioLetto, type Fonte, type Giudizio, type Motivo } from '../../condiviso/tipi.ts';
import { fa, ora } from '../date.ts';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Trovato } from '../tipi.ts';
import { Bottone, Parole, useAzione, useMessaggi } from './base.tsx';
import { Condividi } from './condividi.tsx';
import { MarchioMercato } from './mercati.tsx';
import { useTendina } from './tendina.tsx';
import { euro, inFrase, k, ric, tr, tx } from '../lingua.ts';

export function Foto({ src, titolo = '' }: { src: string | null; titolo?: string }) {
  const [rotta, imposta] = useState<string | null>(null);
  return src && rotta !== src
    ? <img src={src} alt={titolo} loading="lazy" referrerPolicy="no-referrer" onError={() => imposta(src)} />
    : <span className="foto-vuota"><ImageOff size={22} aria-hidden="true" /></span>;
}

export const motivoPrincipale = (m: Motivo[]): Motivo | undefined => m.find((x) => x.tipo === 'no') ?? m.find((x) => x.tipo === 'dubbio') ?? m[0];
export const dettagli = (a: { marca: string | null; taglia: string | null; condizione: string | null }): string => [a.marca, a.taglia && tx('taglia {0}', a.taglia), inFrase(tr(a.condizione))].filter(Boolean).join(', ');

type Proposta = { parola: string; evita: number; anche: string[] };

/** Dopo «Non c'entra»: la parola da escludere, o solo questo annuncio. */
export function Impara({ proposte, escludi, solo, annulla, occupato }: { proposte: Proposta[]; escludi: (parola: string) => void; solo: () => void; annulla?: (() => void) | undefined; occupato: string | null }) {
  return (
    <div className="impara">
      <p><strong>{proposte.length ? tx('Vuoi evitare quelli simili? Scegli la parola di troppo.') : tx('Segnato: non c\'entra.')}</strong></p>
      <div className="impara-scelte">
        {proposte.map((p) => (
          <button key={p.parola} type="button" disabled={occupato !== null} onClick={() => escludi(p.parola)}>{ric('Escludi «{0}»{1}{2}', p.parola, p.anche.length > 0 && <small>{ric('anche {0}', p.anche.slice(0, 2).join(', '))}</small>, p.evita > 1 && <small>{ric('{0} annunci in meno', p.evita)}</small>)}</button>
        ))}
        <button type="button" className="impara-solo" onClick={solo}>{proposte.length ? tx('Solo questo annuncio') : tx('Va bene')}</button>
        {annulla && <button type="button" className="impara-solo" onClick={annulla}>{tx('Annulla')}</button>}
      </div>
    </div>
  );
}

export type AzioniTrovato = {
  proposte: Proposta[] | null; chiudi: () => void; salva: () => void; nonCentra: () => void; annulla: () => void; escludi: (p: string) => void; occupato: string | null;
  ignora: () => void; acquistato: () => void; etichette: (tag: string[]) => void;
  passo: (p: 'da_valutare' | 'contattato' | 'nessuno') => void; archivia: () => void; togli: () => void; nota: (testo: string) => Promise<boolean>;
};

export function useTrovato(t: Trovato): AzioniTrovato {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const [proposte, imposta] = useState<Proposta[] | null>(null);
  const tutto = (): void => aggiorna('/trovati', '/dashboard', '/ricerche', '/io', '/analytics');
  const azione = (azione: string, altro: object = {}): Promise<unknown> => api('/trovati/azioni', 'POST', { ids: [t.id], azione, ...altro });
  const annulla = (): void => void fai('annulla', async () => { await api(`/trovati/${t.id}/non-centra`, 'DELETE'); imposta(null); tutto(); });
  return {
    proposte, occupato, annulla,
    chiudi: () => { imposta(null); tutto(); },
    salva: () => void fai('salva', async () => { await api(`/trovati/${t.id}/salva`, 'POST', { si: !t.salvato }); tutto(); }, t.salvato ? tx('Tolto dalla watchlist') : tx('Aggiunto alla watchlist: ti avviso se scende di prezzo')),
    passo: (passo) => void fai('passo', async () => { await azione('passo', { passo }); tutto(); }, passo === 'nessuno' ? tx('Stato tolto') : passo === 'contattato' ? tx('Segnato: hai scritto al venditore') : tx('Segnato: da valutare')),
    archivia: () => void fai('archivia', async () => { await azione(t.archiviato ? 'disarchivia' : 'archivia'); tutto(); }, t.archiviato ? tx('Ripreso dall\'archivio') : tx('Archiviato: lo ritrovi in Alert, «Archiviati»')),
    togli: () => void fai('togli', async () => { await azione('togli'); tutto(); di(tx('Tolto dagli elenchi'), { azione: { nome: tx('Annulla'), fai: () => void azione('rimetti').then(tutto) } }); }),
    nota: async (nota) => (await fai('nota', async () => { await api(`/trovati/${t.id}/nota`, 'PUT', { nota }); tutto(); return true; }, nota.trim() ? tx('Nota salvata') : tx('Nota tolta'))) === true,
    ignora: () => void fai('ignora', async () => { await api(`/trovati/${t.id}/ignora`, 'POST', { si: !t.ignorato }); tutto(); }, t.ignorato ? tx('Rimesso tra gli annunci') : tx('Ignorato: non lo vedrai più negli elenchi')),
    acquistato: () => void fai('acquistato', async () => { await api(`/trovati/${t.id}/acquistato`, 'POST', { si: !t.acquistato }); tutto(); }, t.acquistato ? tx('Non più segnato come acquistato') : tx('Segnato come acquistato')),
    etichette: (tag) => void fai('tag', async () => { await api(`/trovati/${t.id}/tag`, 'PUT', { tag }); tutto(); aggiorna('/etichette'); }),
    nonCentra: () => void fai('non', async () => { const r = await api<{ proposte: Proposta[] }>(`/trovati/${t.id}/non-centra`, 'POST', {}); imposta(r.proposte); }),
    escludi: (parola) => void fai('escludi', async () => {
      const r = await api<{ tolti: number; parola: string }>(`/trovati/${t.id}/escludi`, 'POST', { parola });
      imposta(null);
      tutto();
      di(r.tolti > 1 ? tx('D\'ora in poi niente «{0}»: {1} annunci in meno', r.parola, r.tolti) : tx('D\'ora in poi niente «{0}»', r.parola));
    }),
  };
}

const SEGNO_PRIORITA = { alta: k('Priorità alta'), media: k('Priorità media'), bassa: k('Priorità bassa') } as const;

/** Quanto conviene rispetto agli altri della stessa ricerca. Solo se ci sono almeno otto annunci simili, mai per eBay. */
export function Affare({ t, lungo = false }: { t: Trovato; lungo?: boolean }) {
  if (t.esito === 'scartato' || t.disponibilita === 'chiuso' || t.disponibilita === 'rimosso') return null;
  const v = affare({ fonte: t.fonte, prezzo: t.prezzo, punti: t.punti, riferimento: t.riferimento });
  if (!v || (!lungo && v.voto < 62)) return null;
  return <span className={`chip chip-affare chip-affare-${v.voto >= 80 ? 'alto' : v.voto >= 62 ? 'buono' : v.voto >= 42 ? 'medio' : 'basso'}`} title={tx('Voto {0} su 100, confrontato con {1} annunci simili (mediana {2})', v.voto, t.riferimento!.n, euro(t.riferimento!.mediana, t.valuta))}>{tx(nomeAffare(v.voto))} · {v.voto}</span>;
}

/** Le etichette di stato: marketplace, priorità, preferito, acquistato, ignorato, non più disponibile, occasione. */
export function Stati({ t }: { t: Trovato }) {
  const finito = t.disponibilita === 'chiuso' || t.disponibilita === 'rimosso';
  return (
    <p className="stati">
      <MarchioMercato fonte={t.fonte} piccolo />
      {t.urgente && t.esito === 'avviso' && <span className="chip chip-urgente">{tx('🚨 Urgente')}</span>}
      {t.priorita && t.esito !== 'scartato' && <span className={`chip chip-priorita-${t.priorita}`} title={tx(NOME_PRIORITA[t.priorita])}>{tx(SEGNO_PRIORITA[t.priorita])}</span>}
      {t.acquistato && <span className="chip chip-bene">{ric('<0/>Acquistato', <PackageCheck size={13} aria-hidden="true" />)}</span>}
      {t.ignorato && <span className="chip">{ric('<0/>Ignorato', <Ban size={13} aria-hidden="true" />)}</span>}
      {finito && <span className="chip chip-male" title={t.disponibilitaIl ? tx('Verificato {0}', fa(t.disponibilitaIl)) : undefined}>{tx(NOME_DISPONIBILITA[t.disponibilita!])}</span>}
      {t.disponibilita === 'riservato' && <span className="chip chip-attesa">{tx('Riservato')}</span>}
      {t.passo && <span className="chip chip-passo">{t.passo === 'contattato' ? <MessageCircle size={13} aria-hidden="true" /> : <Lightbulb size={13} aria-hidden="true" />}{t.passo === 'contattato' ? tx('Contattato') : tx('Da valutare')}</span>}
      {t.archiviato && <span className="chip"><Archive size={13} aria-hidden="true" />{tx('Archiviato')}</span>}
      {!finito && t.irraggiungibileIl && <span className="chip chip-attesa" title={tx('La pagina non ha risposto {0}: non vuol dire che è stato venduto', fa(t.irraggiungibileIl))}>{tx('Da verificare')}</span>}
      <Affare t={t} />
      {t.occasione && <span className="chip chip-occasione" title={tx('Mediana di {0} annunci simili: {1}', t.occasione.n, euro(t.occasione.mediana))}>{ric('<0/>Prezzo basso', <BadgePercent size={13} aria-hidden="true" />)}</span>}
      {t.tag.map((x) => <span key={x} className="chip chip-tag"><Tag size={12} aria-hidden="true" />{x}</span>)}
    </p>
  );
}

/** Le azioni meno frequenti, in un menu: stato, nota, archivio, condivisione. Sul telefono si apre dal basso. */
export function AltreAzioni({ t, a, etichette, nota }: { t: Trovato; a: AzioniTrovato; etichette: () => void; nota: () => void }) {
  const { aperto, apri, zona } = useTendina();
  const [condividi, mostraCondividi] = useState(false);
  const voce = (I: LucideIcon, nome: string, fai: () => void): ReactNode => <button type="button" role="menuitem" onClick={() => { apri(false); fai(); }}><I size={16} aria-hidden="true" />{nome}</button>;
  return (
    <div className="altre-azioni" ref={zona}>
      <button type="button" className="icona-sola" aria-label={tx('Altre azioni per {0}', t.titolo)} aria-haspopup="menu" aria-expanded={aperto} onClick={() => apri(!aperto)}><Ellipsis size={18} aria-hidden="true" /></button>
      {aperto && (
        <div className="menu" role="menu">
          {t.passo !== 'da_valutare' && voce(Lightbulb, tx('Da valutare'), () => a.passo('da_valutare'))}
          {t.passo !== 'contattato' && voce(MessageCircle, tx('Ho contattato il venditore'), () => a.passo('contattato'))}
          {voce(PackageCheck, t.acquistato ? tx('Non l\'ho acquistato') : tx('Segna come acquistato'), a.acquistato)}
          {t.passo && voce(RotateCcw, tx('Togli lo stato'), () => a.passo('nessuno'))}
          {voce(NotebookPen, t.nota ? tx('Modifica la nota') : tx('Aggiungi una nota'), nota)}
          {voce(Tag, tx('Etichette'), etichette)}
          {voce(Share2, tx('Condividi'), () => mostraCondividi(true))}
          {voce(t.archiviato ? ArchiveRestore : Archive, t.archiviato ? tx('Riprendi dall\'archivio') : tx('Archivia'), a.archivia)}
          {voce(t.ignorato ? RotateCcw : Ban, t.ignorato ? tx('Rimetti tra gli annunci') : tx('Ignora'), a.ignora)}
          {voce(EyeOff, tx('Togli dagli elenchi'), a.togli)}
        </div>
      )}
      {condividi && <Condividi tipo="annuncio" id={t.id} titolo={t.titolo} url={t.url} chiudi={() => mostraCondividi(false)} />}
    </div>
  );
}

/** Un appunto personale: lo vedi solo tu. */
export function ModificaNota({ t, a, chiudi }: { t: Trovato; a: AzioniTrovato; chiudi: () => void }) {
  const [testo, scrivi] = useState(t.nota ?? '');
  return (
    <form className="etichette-modifica" onSubmit={(e) => { e.preventDefault(); void a.nota(testo).then((si) => { if (si) chiudi(); }); }}>
      <textarea className="testo" rows={3} maxLength={2000} autoFocus aria-label={tx('Nota su {0}', t.titolo)} placeholder={tx('Solo tu vedi questa nota')} value={testo} onChange={(e) => scrivi(e.target.value)} />
      <span className="in-riga-stretta"><Bottone piccolo tono="primo" type="submit" carica={a.occupato === 'nota'}>{tx('Salva')}</Bottone><Bottone piccolo tono="lieve" onClick={chiudi}>{tx('Annulla')}</Bottone></span>
    </form>
  );
}

/** Le etichette dell'annuncio: si scrivono o si scelgono tra le proposte e quelle già usate. */
export function ModificaEtichette({ t, a, chiudi }: { t: Trovato; a: AzioniTrovato; chiudi: () => void }) {
  const { dati: usate } = useDati<{ voci: string[] }>('/etichette');
  const proposte = [...new Set([...TAG_PROPOSTI.map((x) => tx(x)), ...(usate?.voci ?? [])])].filter((x) => !t.tag.includes(x)).slice(0, 8);
  return (
    <div className="etichette-modifica">
      <Parole id={`tag-${t.id}`} valori={t.tag} segnaposto={tx('Scrivi un\'etichetta')} cambia={(v) => a.etichette(v.slice(0, 8))} />
      {proposte.length > 0 && <div className="pillole pillole-piccole">{proposte.map((x) => <button key={x} type="button" onClick={() => a.etichette([...t.tag, x].slice(0, 8))}>+ {x}</button>)}</div>}
      <Bottone piccolo tono="lieve" onClick={chiudi}>{tx('Fatto')}</Bottone>
    </div>
  );
}

/** I dati di eBay valgono 6 ore: si dice di quando sono, e dopo restano solo il link. */
const scaduto = (t: Trovato): boolean => t.fonte === 'ebay' && !t.titolo;
export const notaEbay = (t: Trovato): string => (t.fonte === 'ebay' ? tx('Dati di eBay delle {0}', ora(t.aggiornatoIl)) : '');

/** `scelta`: nell'elenco si possono scegliere più annunci insieme; senza, la casella non c'è. */
export function Scheda({ t, apri, conRicerca = true, scelta }: { t: Trovato; apri: (t: Trovato) => void; conRicerca?: boolean; scelta?: { si: boolean; cambia: (si: boolean) => void } }) {
  const a = useTrovato(t);
  const [aperto, mostra] = useState<'etichette' | 'nota' | null>(null);
  const casella = scelta && <label className="scheda-spunta"><input type="checkbox" checked={scelta.si} onChange={(e) => scelta.cambia(e.target.checked)} aria-label={tx('Scegli {0}', t.titolo || tx('Annuncio eBay'))} /></label>;
  const m = motivoPrincipale(t.motivi);
  const rimosso = t.nonCentra || t.esito === 'scartato' || t.ignorato;
  if (scaduto(t)) {
    return (
      <article className={`scheda scheda-spenta${scelta?.si ? ' scheda-scelta' : ''}`} aria-label={tx('Annuncio eBay')}>
        {casella}
        <span className="scheda-foto"><Foto src={null} /></span>
        <div className="scheda-testi">
          <Stati t={t} />
          <h2 className="scheda-titolo">{tx('Annuncio eBay')}</h2>
          <p className="tenue">{tx('eBay chiede di non tenere i suoi dati più di 6 ore: titolo e prezzo aggiornati sono sul sito.')}</p>
          <div className="scheda-azioni"><a className="bottone bottone-primo bottone-piccolo" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} aria-hidden="true" /><span>{tx('Apri su eBay')}</span></a>
            <Bottone piccolo tono="lieve" icona={Star} aria-pressed={t.salvato} className={t.salvato ? 'salvato' : ''} carica={a.occupato === 'salva'} onClick={a.salva}>{t.salvato ? tx('Salvato') : tx('Salva')}</Bottone></div>
        </div>
      </article>
    );
  }
  return (
    <article className={`scheda${rimosso ? ' scheda-spenta' : ''}${scelta?.si ? ' scheda-scelta' : ''}`} aria-label={t.titolo}>
      {casella}
      <button type="button" className="scheda-foto" onClick={() => apri(t)} aria-label={tx('Dettagli di {0}', t.titolo)}><Foto src={t.foto} />{t.stato === 'nuovo' && !rimosso && <span className="nuovo">{tx('Nuovo')}</span>}</button>
      <div className="scheda-testi">
        <div className="scheda-capo"><Stati t={t} /><AltreAzioni t={t} a={a} etichette={() => mostra('etichette')} nota={() => mostra('nota')} /></div>
        <h2 className="scheda-titolo"><button type="button" onClick={() => apri(t)}>{t.titolo}</button></h2>
        <p className="scheda-prezzo">{euro(t.prezzo, t.valuta)}{t.ribasso && t.prezzoPrima !== null && <span className="ribasso">{ric('<0/> prima {1}', <TrendingDown size={15} aria-hidden="true" />, euro(t.prezzoPrima, t.valuta))}</span>}{t.vendita === 'asta' && <span className="tenue">{' '}{tx('· asta')}</span>}</p>
        {t.salvato && t.prezzoSalvato !== null && t.prezzo !== null && t.prezzo !== t.prezzoSalvato && <p className={`da-salvato ${t.prezzo < t.prezzoSalvato ? 'da-salvato-giu' : ''}`}>{t.prezzo < t.prezzoSalvato ? tx('{0} in meno da quando l\'hai salvato', euro(t.prezzoSalvato - t.prezzo, t.valuta)) : tx('{0} in più da quando l\'hai salvato', euro(t.prezzo - t.prezzoSalvato, t.valuta))}</p>}
        <p className="tenue frase">{[dettagli(t), t.luogo, t.iniziale ? tx('c\'era già') : fa(t.trovatoIl), notaEbay(t)].filter(Boolean).join(', ')}</p>
        {conRicerca && t.ricerche?.length > 0 && <p className="tenue scheda-ricerca">{t.ricerche.map((r) => r.titolo).join(', ')}</p>}
        {m && <p className={`motivo motivo-${t.nonCentra ? 'no' : m.tipo}`}>{t.nonCentra ? tx('Hai detto che non c\'entra{0}', t.parolaEsclusa ? `: «${t.parolaEsclusa}»` : '') : tr(m.testo)}</p>}
        {t.nota && aperto !== 'nota' && <button type="button" className="nota-personale" onClick={() => mostra('nota')}><NotebookPen size={14} aria-hidden="true" /><span>{t.nota}</span></button>}
        {a.proposte ? <Impara proposte={a.proposte} escludi={a.escludi} solo={a.chiudi} annulla={a.annulla} occupato={a.occupato} /> : (
          <div className="scheda-azioni">
            <a className="bottone bottone-primo bottone-piccolo" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} aria-hidden="true" /><span>{ric('Apri su {0}', NOME_FONTE[t.fonte])}</span></a>
            <Bottone piccolo tono="lieve" icona={Star} aria-pressed={t.salvato} className={t.salvato ? 'salvato' : ''} carica={a.occupato === 'salva'} onClick={a.salva}>{t.salvato ? tx('Salvato') : tx('Salva')}</Bottone>
            {t.nonCentra ? <Bottone piccolo tono="lieve" carica={a.occupato === 'annulla'} onClick={a.annulla}>{tx('Invece c\'entra')}</Bottone>
              : t.esito !== 'scartato' && !t.ignorato && <Bottone piccolo tono="lieve" icona={ThumbsDown} carica={a.occupato === 'non'} onClick={a.nonCentra}>{tx('Non c\'entra')}</Bottone>}
          </div>
        )}
        {aperto === 'etichette' && <ModificaEtichette t={t} a={a} chiudi={() => mostra(null)} />}
        {aperto === 'nota' && <ModificaNota t={t} a={a} chiudi={() => mostra(null)} />}
      </div>
    </article>
  );
}

const NOME_ESITO = { avviso: k('Ti avviserei'), controllare: k('Da controllare'), scartato: k('Scartato') } as const;

/** Una riga dell'anteprima: l'annuncio, il giudizio e il suo perché. */
export function RigaAnteprima({ a, g, fonte, children }: { a: AnnuncioLetto; g: Giudizio; fonte?: Fonte; children?: ReactNode }) {
  const m = motivoPrincipale(g.motivi);
  return (
    <div className={`riga-anteprima riga-${g.corrispondenza}`}>
      <Foto src={a.foto} />
      <div><a href={a.url} target="_blank" rel="noreferrer noopener">{a.titolo}</a><p className="tenue">{fonte && <><MarchioMercato fonte={fonte} piccolo /> </>}{euro(a.prezzo, a.valuta)}{dettagli(a) && `, ${dettagli(a)}`}</p>{m && <p className={`motivo motivo-${m.tipo}`}>{tr(m.testo)}</p>}</div>
      <div className="riga-esito"><span className={`esito esito-${g.esito}`}>{tx(NOME_ESITO[g.esito])}</span>{children}</div>
    </div>
  );
}
