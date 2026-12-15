// Il dettaglio di un annuncio: perché te l'ho segnalato, e se il prezzo chiesto è alto o basso rispetto agli altri.

import { Check, CircleHelp, ExternalLink, Star, ThumbsDown, TrendingDown, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { euro } from '../../condiviso/prezzi.ts';
import { NOME_FONTE, type Motivo } from '../../condiviso/tipi.ts';
import { fa } from '../date.ts';
import { Vai } from '../percorso.tsx';
import { aggiorna, useDati } from '../rete.ts';
import type { Trovato } from '../tipi.ts';
import { dettagli, Foto, Impara, useTrovato } from './annuncio.tsx';
import { Attesa, Bottone, Finestra, Guasto } from './base.tsx';

type Dettagli = { voce: Trovato; prezzi: { min: number; max: number; n: number } | null; simili: Trovato[] };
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
  const fatto = useRef(false);
  // Arriva dal pulsante «Non c'entra» della notifica: la scelta è già stata fatta.
  useEffect(() => { if (subitoNo && !fatto.current) { fatto.current = true; if (!t.nonCentra) a.nonCentra(); } }, [subitoNo, a, t.nonCentra]);
  return (
    <div className="dettaglio">
      <div className="dettaglio-foto"><Foto src={t.foto} titolo={`Foto di ${t.titolo}`} /></div>
      <div className="dettaglio-testi">
        <h3>{t.titolo}</h3>
        <p className="dettaglio-prezzo">{euro(t.prezzo, t.valuta)}{t.ribasso && t.prezzoPrima !== null && <span className="ribasso"><TrendingDown size={16} aria-hidden="true" /> prima {euro(t.prezzoPrima, t.valuta)}</span>}</p>
        {t.prezzoTotale !== null && t.prezzoTotale !== t.prezzo && <p className="tenue">{euro(t.prezzoTotale, t.valuta)} con la protezione acquisti, più la spedizione</p>}
        <p className="tenue frase">{[dettagli(t), `visto su ${NOME_FONTE[t.fonte]} ${fa(t.trovatoIl)}`].filter(Boolean).join(', ')}</p>
        <p className="tenue">Ricerca: {t.ricerche.map((r, i) => <span key={r.id}>{i > 0 && ', '}<Vai a={`/ricerche/${r.id}`}>{r.titolo}</Vai></span>)}</p>
        <Motivi voci={t.motivi} />
        {d.prezzi && d.prezzi.n >= 3 && <Fascia prezzo={t.prezzo} p={d.prezzi} valuta={t.valuta} />}
        {a.proposte ? <Impara proposte={a.proposte} escludi={a.escludi} solo={a.chiudi} annulla={a.annulla} occupato={a.occupato} /> : (
          <div className="scheda-azioni">
            <a className="bottone bottone-primo" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={18} aria-hidden="true" /><span>Apri su {NOME_FONTE[t.fonte]}</span></a>
            <Bottone tono="lieve" icona={Star} aria-pressed={t.salvato} className={t.salvato ? 'salvato' : ''} carica={a.occupato === 'salva'} onClick={a.salva}>{t.salvato ? 'Salvato' : 'Salva'}</Bottone>
            {t.nonCentra ? <Bottone tono="lieve" carica={a.occupato === 'annulla'} onClick={a.annulla}>Invece c'entra</Bottone> : t.esito !== 'scartato' && <Bottone tono="lieve" icona={ThumbsDown} carica={a.occupato === 'non'} onClick={a.nonCentra}>Non c'entra</Bottone>}
          </div>
        )}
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
