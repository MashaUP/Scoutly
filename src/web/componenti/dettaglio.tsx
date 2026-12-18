// Il dettaglio di un annuncio: perché te l'ho segnalato, e se il prezzo chiesto è alto o basso rispetto agli altri.

import { Check, CircleHelp, ExternalLink, Repeat2, Star, ThumbsDown, TrendingDown, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { euro } from '../../condiviso/prezzi.ts';
import { NOME_FONTE, type Fonte, type Motivo } from '../../condiviso/tipi.ts';
import { fa, giornoMese } from '../date.ts';
import { Vai } from '../percorso.tsx';
import { aggiorna, useDati } from '../rete.ts';
import type { Trovato } from '../tipi.ts';
import { AltreAzioni, dettagli, Foto, Impara, ModificaEtichette, notaEbay, Stati, useTrovato } from './annuncio.tsx';
import { MarchioMercato } from './mercati.tsx';
import { Attesa, Bottone, Finestra, Guasto } from './base.tsx';

type Dettagli = {
  voce: Trovato; prezzi: { min: number; max: number; n: number } | null; simili: Trovato[];
  storico: { quando: string; prezzo: number }[]; confronto: { fonte: Fonte; n: number; min: number; mediana: number; max: number }[];
  ripubblicato: { titolo: string; url: string; vistoIl: string; prezzo: number | null } | null;
};
const SEGNO = { ok: Check, dubbio: CircleHelp, no: X };

export const Motivi = ({ voci }: { voci: Motivo[] }) => <ul className="motivi">{voci.map((m) => { const I = SEGNO[m.tipo]; return <li key={m.testo} className={`motivo-${m.tipo}`}><I size={18} aria-hidden="true" />{m.testo}</li>; })}</ul>;

/** Dove cade questo prezzo tra quelli chiesti adesso per la stessa ricerca. */
function Fascia({ prezzo, p, valuta }: { prezzo: number | null; p: { min: number; max: number; n: number }; valuta: string }) {
  const dove = prezzo === null || p.max === p.min ? null : Math.min(1, Math.max(0, (prezzo - p.min) / (p.max - p.min)));
  return (
    <div className="fascia">
      <p>Prezzi chiesti adesso in {p.n} annunci di questa ricerca</p>
      {dove !== null && <div className="fascia-riga" aria-hidden="true"><i style={{ left: `${dove * 100}%` }} /></div>}
      <p className="fascia-estremi"><span>da {euro(p.min, valuta)}</span><span>a {euro(p.max, valuta)}</span></p>
    </div>
  );
}

function Contenuto({ d, apri, subitoNo }: { d: Dettagli; apri: (t: Trovato) => void; subitoNo: boolean }) {
  const t = d.voce;
  const a = useTrovato(t);
  const [etichette, mostraEtichette] = useState(false);
  const fatto = useRef(false);
  // Arriva dal pulsante «Non c'entra» della notifica: la scelta è già stata fatta.
  useEffect(() => { if (subitoNo && !fatto.current) { fatto.current = true; if (!t.nonCentra) a.nonCentra(); } }, [subitoNo, a, t.nonCentra]);
  return (
    <div className="dettaglio">
      <div className="dettaglio-foto"><Foto src={t.foto} titolo={`Foto di ${t.titolo}`} /></div>
      <div className="dettaglio-testi">
        <Stati t={t} />
        <h3>{t.titolo}</h3>
        <p className="dettaglio-prezzo">{euro(t.prezzo, t.valuta)}{t.ribasso && t.prezzoPrima !== null && <span className="ribasso"><TrendingDown size={16} aria-hidden="true" /> prima {euro(t.prezzoPrima, t.valuta)}</span>}</p>
        {t.prezzoTotale !== null && t.prezzoTotale !== t.prezzo && <p className="tenue">{euro(t.prezzoTotale, t.valuta)} {t.fonte === 'ebay' ? 'con la spedizione' : 'con la protezione acquisti, più la spedizione'}</p>}
        <p className="tenue frase">{[dettagli(t), t.luogo, t.vendita === 'asta' ? 'asta' : '', `visto su ${NOME_FONTE[t.fonte]} ${fa(t.trovatoIl)}`, t.pubblicatoIl ? `pubblicato ${fa(t.pubblicatoIl)}` : '', notaEbay(t)].filter(Boolean).join(', ')}</p>
        <p className="tenue">Ricerca: {t.ricerche.map((r, i) => <span key={r.id}>{i > 0 && ', '}<Vai a={`/ricerche/${r.id}`}>{r.titolo}</Vai></span>)}</p>
        <Motivi voci={t.motivi} />
        {d.prezzi && d.prezzi.n >= 3 && <Fascia prezzo={t.prezzo} p={d.prezzi} valuta={t.valuta} />}
        {t.occasione && <p className="nota nota-bene">Prezzo basso: la mediana di {t.occasione.n} annunci simili di questa ricerca è {euro(t.occasione.mediana, t.valuta)}.</p>}
        {d.storico.length > 1 && (
          <div className="storico-prezzi">
            <h4>Prezzo nel tempo</h4>
            <ol>{d.storico.map((x, i) => <li key={x.quando}><span>{giornoMese(x.quando.slice(0, 10))}</span><strong>{euro(x.prezzo, t.valuta)}</strong>{i > 0 && x.prezzo < d.storico[i - 1]!.prezzo && <TrendingDown size={14} aria-label="ribasso" />}</li>)}</ol>
          </div>
        )}
        {d.confronto.length > 1 && (
          <div className="confronto-prezzi">
            <h4>Prezzi su ogni marketplace, ultimi 30 giorni</h4>
            <ul>{d.confronto.map((c) => <li key={c.fonte}><MarchioMercato fonte={c.fonte} piccolo /><span>mediana <strong>{euro(c.mediana, t.valuta)}</strong></span><span className="tenue">da {euro(c.min, t.valuta)} a {euro(c.max, t.valuta)}, {c.n} annunci</span></li>)}</ul>
          </div>
        )}
        {d.ripubblicato && <p className="nota"><Repeat2 size={16} aria-hidden="true" /> Forse ripubblicato: un annuncio con lo stesso titolo{d.ripubblicato.prezzo !== null ? ` a ${euro(d.ripubblicato.prezzo, t.valuta)}` : ''} era uscito {fa(d.ripubblicato.vistoIl)}. <a href={d.ripubblicato.url} target="_blank" rel="noreferrer noopener">Quello vecchio</a></p>}
        {a.proposte ? <Impara proposte={a.proposte} escludi={a.escludi} solo={a.chiudi} annulla={a.annulla} occupato={a.occupato} /> : (
          <div className="scheda-azioni">
            <div className="scheda-azioni-principali">
              <a className="bottone bottone-primo" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={18} aria-hidden="true" /><span>Apri su {NOME_FONTE[t.fonte]}</span></a>
              <Bottone tono="lieve" icona={Star} aria-pressed={t.salvato} className={t.salvato ? 'salvato' : ''} carica={a.occupato === 'salva'} onClick={a.salva}>{t.salvato ? 'Salvato' : 'Salva'}</Bottone>
              {t.nonCentra ? <Bottone tono="lieve" carica={a.occupato === 'annulla'} onClick={a.annulla}>Invece c'entra</Bottone> : t.esito !== 'scartato' && <Bottone tono="lieve" icona={ThumbsDown} carica={a.occupato === 'non'} onClick={a.nonCentra}>Non c'entra</Bottone>}
            </div>
            <AltreAzioni t={t} a={a} etichette={() => mostraEtichette(true)} />
          </div>
        )}
        {etichette && <ModificaEtichette t={t} a={a} chiudi={() => mostraEtichette(false)} />}
      </div>
      {d.simili.length > 0 && (
        <div className="dettaglio-simili">
          <h4>Altri trovati per questa ricerca</h4>
          <ul>{d.simili.map((s) => <li key={s.id}><button type="button" onClick={() => apri(s)}><Foto src={s.foto} /><span>{s.titolo}</span><strong>{euro(s.prezzo, s.valuta)}</strong></button></li>)}</ul>
        </div>
      )}
    </div>
  );
}

export function Dettaglio({ id, apri, chiudi, subitoNo = false }: { id: string; apri: (t: Trovato) => void; chiudi: () => void; subitoNo?: boolean }) {
  const { dati, errore, ricarica } = useDati<Dettagli>(`/trovati/${id}`);
  const visto = dati?.voce.id;
  // Aprirlo lo segna come visto: i contatori altrove devono saperlo.
  useEffect(() => { if (visto) aggiorna('/io', '/dashboard'); }, [visto]);
  return (
    <Finestra titolo="Dettaglio alert" chiudi={chiudi} larga>
      {dati ? <Contenuto key={id} d={dati} apri={apri} subitoNo={subitoNo} /> : errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} />}
    </Finestra>
  );
}
