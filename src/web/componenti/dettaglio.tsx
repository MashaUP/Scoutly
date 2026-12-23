// Il dettaglio di un annuncio: perché te l'ho segnalato, e se il prezzo chiesto è alto o basso rispetto agli altri.

import { Bell, Check, CircleHelp, CloudOff, ExternalLink, FileText, History, Image, NotebookPen, PackageX, Repeat2, Sparkles, Star, ThumbsDown, TrendingDown, TrendingUp, Type, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { affare } from '../../condiviso/affare.ts';
import { NOME_DISPONIBILITA, NOME_FONTE, type Disponibilita, type Fonte, type Motivo } from '../../condiviso/tipi.ts';
import { fa, quandoIntero } from '../date.ts';
import { Vai } from '../percorso.tsx';
import { aggiorna, useDati } from '../rete.ts';
import type { Fatto, Gemello, Trovato } from '../tipi.ts';
import { Affare, AltreAzioni, dettagli, Foto, Impara, ModificaEtichette, ModificaNota, notaEbay, Stati, useTrovato } from './annuncio.tsx';
import { MarchioMercato } from './mercati.tsx';
import { Attesa, Bottone, Finestra, Guasto } from './base.tsx';
import { euro, k, ric, tr, tx } from '../lingua.ts';
import { StoriaPrezzo } from './prezzi.tsx';

type Dettagli = {
  voce: Trovato; prezzi: { min: number; max: number; n: number } | null; simili: Trovato[];
  storico: { quando: string; prezzo: number }[]; confronto: { fonte: Fonte; n: number; min: number; mediana: number; max: number }[];
  ripubblicato: { titolo: string; url: string; vistoIl: string; prezzo: number | null } | null;
  storia: Fatto[]; gemelli: Gemello[];
};
const SEGNO = { ok: Check, dubbio: CircleHelp, no: X };

export const Motivi = ({ voci }: { voci: Motivo[] }) => <ul className="motivi">{voci.map((m) => { const I = SEGNO[m.tipo]; return <li key={m.testo} className={`motivo-${m.tipo}`}><I size={18} aria-hidden="true" />{tr(m.testo)}</li>; })}</ul>;

/** Dove cade questo prezzo tra quelli chiesti adesso per la stessa ricerca. */
function Fascia({ prezzo, p, valuta }: { prezzo: number | null; p: { min: number; max: number; n: number }; valuta: string }) {
  const dove = prezzo === null || p.max === p.min ? null : Math.min(1, Math.max(0, (prezzo - p.min) / (p.max - p.min)));
  return (
    <div className="fascia">
      <p>{ric('Prezzi chiesti adesso in {0} annunci di questa ricerca', p.n)}</p>
      {dove !== null && <div className="fascia-riga" aria-hidden="true"><i style={{ left: `${dove * 100}%` }} /></div>}
      <p className="fascia-estremi"><span>{ric('da {0}', euro(p.min, valuta))}</span><span>{tx('a {0}', euro(p.max, valuta))}</span></p>
    </div>
  );
}

const ICONA_FATTO: Record<Fatto['cosa'], LucideIcon> = { trovato: Sparkles, prezzo: TrendingDown, titolo: Type, descrizione: FileText, foto: Image, disponibilita: PackageX, avviso: Bell, irraggiungibile: CloudOff };
const NOME_CANALE: Record<string, string> = { telegram: 'Telegram', gruppo: k('Gruppo Telegram'), browser: k('Notifiche del browser'), email: k('Email'), whatsapp: 'WhatsApp' };
/** Un fatto della storia, detto in una riga. */
function dettoFatto(f: Fatto, valuta: string): string {
  switch (f.cosa) {
    case 'trovato': return f.dopo ? tx('Trovato da «{0}»', f.dopo) : tx('Aggiunto da te');
    case 'prezzo': return tx('Prezzo da {0} a {1}', euro(Number(f.prima), valuta), euro(Number(f.dopo), valuta));
    case 'titolo': return tx('Titolo cambiato: prima era «{0}»', f.prima ?? '');
    case 'descrizione': return tx('Descrizione cambiata');
    case 'foto': return tx('Foto principale cambiata');
    case 'disponibilita': return tx(NOME_DISPONIBILITA[f.dopo as Disponibilita] ?? 'Disponibilità cambiata');
    case 'avviso': return tx('Avviso mandato su {0}', tx(NOME_CANALE[f.dopo ?? ''] ?? f.dopo ?? ''));
    case 'irraggiungibile': return tx('La pagina non rispondeva: riprovo');
  }
}

/** Tutto quello che è successo a questo annuncio, dal più recente. I primi tre fatti si vedono subito. */
function Storia({ fatti, valuta }: { fatti: Fatto[]; valuta: string }) {
  const [tutti, mostra] = useState(false);
  if (fatti.length < 2) return null;
  return (
    <section className="storia">
      <h4><History size={16} aria-hidden="true" />{tx('Cosa è successo')}</h4>
      <ol>{(tutti ? fatti : fatti.slice(0, 3)).map((f, i) => {
        const I = f.cosa === 'prezzo' && Number(f.dopo) > Number(f.prima) ? TrendingUp : ICONA_FATTO[f.cosa];
        return (
          <li key={`${f.quando}${f.cosa}${i}`}><I size={15} aria-hidden="true" /><span>{dettoFatto(f, valuta)}</span><time dateTime={f.quando} title={quandoIntero(f.quando)}>{fa(f.quando)}</time>
            {f.cosa === 'descrizione' && <details><summary>{tx('Prima e dopo')}</summary><p><strong>{tx('Prima')}</strong><br />{f.prima}</p><p><strong>{tx('Dopo')}</strong><br />{f.dopo}</p></details>}</li>
        );
      })}</ol>
      {fatti.length > 3 && <button type="button" className="collegamento piccolo" onClick={() => mostra(!tutti)}>{tutti ? tx('Mostra meno') : tx('Mostra tutto ({0})', fatti.length)}</button>}
    </section>
  );
}

function Contenuto({ d, apri, subitoNo }: { d: Dettagli; apri: (t: Trovato) => void; subitoNo: boolean }) {
  const t = d.voce;
  const a = useTrovato(t);
  const [aperto, mostra] = useState<'etichette' | 'nota' | null>(null);
  const v = affare({ fonte: t.fonte, prezzo: t.prezzo, punti: t.punti, riferimento: t.riferimento });
  const fatto = useRef(false);
  // Arriva dal pulsante «Non c'entra» della notifica: la scelta è già stata fatta.
  useEffect(() => { if (subitoNo && !fatto.current) { fatto.current = true; if (!t.nonCentra) a.nonCentra(); } }, [subitoNo, a, t.nonCentra]);
  return (
    <div className="dettaglio">
      <div className="dettaglio-foto"><Foto src={t.foto} titolo={tx('Foto di {0}', t.titolo)} /></div>
      <div className="dettaglio-testi">
        <Stati t={t} />
        <h3>{t.titolo}</h3>
        <p className="dettaglio-prezzo">{euro(t.prezzo, t.valuta)}{t.ribasso && t.prezzoPrima !== null && <span className="ribasso">{ric('<0/> prima {1}', <TrendingDown size={16} aria-hidden="true" />, euro(t.prezzoPrima, t.valuta))}</span>}</p>
        {t.prezzoTotale !== null && t.prezzoTotale !== t.prezzo && <p className="tenue">{euro(t.prezzoTotale, t.valuta)} {t.fonte === 'ebay' ? tx('con la spedizione') : tx('con la protezione acquisti, più la spedizione')}</p>}
        <p className="tenue frase">{[dettagli(t), t.luogo, t.vendita === 'asta' ? tx('asta') : '', tx('visto su {0} {1}', NOME_FONTE[t.fonte], fa(t.trovatoIl)), t.pubblicatoIl ? tx('pubblicato {0}', fa(t.pubblicatoIl)) : '', notaEbay(t)].filter(Boolean).join(', ')}</p>
        {t.ricerche.length > 0 && <p className="tenue">{ric('Ricerca: {0}', t.ricerche.map((r, i) => <span key={r.id}>{i > 0 && ', '}<Vai a={`/ricerche/${r.id}`}>{r.titolo}</Vai></span>))}</p>}
        <Motivi voci={t.motivi} />
        {d.prezzi && d.prezzi.n >= 3 && <Fascia prezzo={t.prezzo} p={d.prezzi} valuta={t.valuta} />}
        {t.occasione && <p className="nota nota-bene">{ric('Prezzo basso: la mediana di {0} annunci simili di questa ricerca è {1}.', t.occasione.n, euro(t.occasione.mediana, t.valuta))}</p>}
        {v && <p className={`nota${v.sospetto ? ' nota-male' : ''}`}><Affare t={t} lungo />{v.sospetto ? tx('Costa molto meno degli altri: controlla bene foto e descrizione, e paga solo dal marketplace.') : v.sconto > 0 ? tx('{0}% in meno del prezzo di mezzo di {1} annunci simili.', v.sconto, t.riferimento!.n) : v.sconto < 0 ? tx('{0}% in più del prezzo di mezzo di {1} annunci simili.', -v.sconto, t.riferimento!.n) : tx('Costa come il prezzo di mezzo di {0} annunci simili.', t.riferimento!.n)}</p>}
        {d.storico.length > 1 && (
          <div className="storico-prezzi">
            <h4>{tx('Prezzo nel tempo')}</h4>
            <StoriaPrezzo punti={d.storico} valuta={t.valuta} adesso={t.aggiornatoIl} />
          </div>
        )}
        {d.confronto.length > 1 && (
          <div className="confronto-prezzi">
            <h4>{tx('Prezzi su ogni marketplace, ultimi 30 giorni')}</h4>
            <ul>{d.confronto.map((c) => <li key={c.fonte}><MarchioMercato fonte={c.fonte} piccolo /><span>{ric('mediana <0/>', <strong>{euro(c.mediana, t.valuta)}</strong>)}</span><span className="tenue">{ric('da {0} a {1}, {2} annunci', euro(c.min, t.valuta), euro(c.max, t.valuta), c.n)}</span></li>)}</ul>
          </div>
        )}
        {d.gemelli.length > 0 && (
          <div className="confronto-prezzi">
            <h4>{tx('Forse lo stesso oggetto altrove')}</h4>
            <ul>{d.gemelli.map((g) => <li key={g.id}><MarchioMercato fonte={g.fonte} piccolo /><button type="button" className="collegamento" onClick={() => apri({ id: g.id } as Trovato)}>{g.titolo}</button><strong>{euro(g.prezzo, g.valuta)}</strong><span className="tenue">{tx('titolo uguale al {0}%', Math.round(g.somiglianza * 100))}</span></li>)}</ul>
          </div>
        )}
        {d.ripubblicato && <p className="nota">{ric('<0/> Forse ripubblicato: un annuncio con lo stesso titolo{1} era uscito {2}. <3>Quello vecchio</3>', <Repeat2 size={16} aria-hidden="true" />, d.ripubblicato.prezzo !== null ? ` a ${euro(d.ripubblicato.prezzo, t.valuta)}` : '', fa(d.ripubblicato.vistoIl), <a href={d.ripubblicato.url} target="_blank" rel="noreferrer noopener" />)}</p>}
        {t.nota && aperto !== 'nota' && <button type="button" className="nota-personale" onClick={() => mostra('nota')}><NotebookPen size={14} aria-hidden="true" /><span>{t.nota}</span></button>}
        <Storia fatti={d.storia} valuta={t.valuta} />
      </div>
      {d.simili.length > 0 && (
        <div className="dettaglio-simili">
          <h4>{tx('Altri trovati per questa ricerca')}</h4>
          <ul>{d.simili.map((s) => <li key={s.id}><button type="button" onClick={() => apri(s)}><Foto src={s.foto} /><span>{s.titolo}</span><strong>{euro(s.prezzo, s.valuta)}</strong></button></li>)}</ul>
        </div>
      )}
      {/* Sempre a portata di mano, anche con una storia lunga da scorrere. */}
      <div className="dettaglio-azioni">
        {aperto === 'etichette' && <ModificaEtichette t={t} a={a} chiudi={() => mostra(null)} />}
        {aperto === 'nota' && <ModificaNota t={t} a={a} chiudi={() => mostra(null)} />}
        {a.proposte ? <Impara proposte={a.proposte} escludi={a.escludi} solo={a.chiudi} annulla={a.annulla} occupato={a.occupato} /> : (
          <div className="scheda-azioni">
            <a className="bottone bottone-primo" href={t.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={18} aria-hidden="true" /><span>{ric('Apri su {0}', NOME_FONTE[t.fonte])}</span></a>
            <Bottone tono="lieve" icona={Star} aria-pressed={t.salvato} className={t.salvato ? 'salvato' : ''} carica={a.occupato === 'salva'} onClick={a.salva}>{t.salvato ? tx('Salvato') : tx('Salva')}</Bottone>
            {t.nonCentra ? <Bottone tono="lieve" carica={a.occupato === 'annulla'} onClick={a.annulla}>{tx('Invece c\'entra')}</Bottone> : t.esito !== 'scartato' && <Bottone tono="lieve" icona={ThumbsDown} carica={a.occupato === 'non'} onClick={a.nonCentra}>{tx('Non c\'entra')}</Bottone>}
            <AltreAzioni t={t} a={a} etichette={() => mostra('etichette')} nota={() => mostra('nota')} />
          </div>
        )}
      </div>
    </div>
  );
}

export function Dettaglio({ id, apri, chiudi, subitoNo = false }: { id: string; apri: (t: Trovato) => void; chiudi: () => void; subitoNo?: boolean }) {
  const { dati, errore, ricarica } = useDati<Dettagli>(`/trovati/${id}`);
  const visto = dati?.voce.id;
  // Aprirlo lo segna come visto: i contatori altrove devono saperlo.
  useEffect(() => { if (visto) aggiorna('/io', '/dashboard'); }, [visto]);
  return (
    <Finestra titolo={tx('Dettaglio alert')} chiudi={chiudi} larga>
      {dati ? <Contenuto key={id} d={dati} apri={apri} subitoNo={subitoNo} /> : errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} />}
    </Finestra>
  );
}
