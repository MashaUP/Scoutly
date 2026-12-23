// Le regole fini di una ricerca: condizioni scritte per esteso, gruppi «basta una», esclusioni per marca e tipo, distanza, e l'indicatore di qualità.

import { CircleCheck, CircleHelp, Lightbulb, MapPin, Plus, X } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { formulaDi, leggiFormula } from '../../condiviso/formula.ts';
import type { Qualita } from '../../condiviso/qualita.ts';
import { daCercareAnche } from '../../condiviso/sinonimi.ts';
import { LIMITI } from '../../condiviso/spec.ts';
import { NOME_TIPO, TIPI_ANNUNCIO, type Spec } from '../../condiviso/tipi.ts';
import { ric, tr, tx } from '../lingua.ts';
import { useDati } from '../rete.ts';
import { Bottone, Campo, Interruttore, Parole, Testo } from './base.tsx';

type Cambia = (c: Partial<Spec>) => void;

// lingue: esempio di formula, uguale in tutte le lingue
const ESEMPIO = 'Nintendo Switch AND (OLED OR versione bianca) NOT rotto';

/** «Nintendo Switch AND (OLED OR versione bianca) NOT rotto»: si scrive in una riga e finisce nei campi, dove si vede e si corregge. */
export function PerEsteso({ spec, cambia }: { spec: Spec; cambia: Cambia }) {
  const [testo, scrivi] = useState<string | null>(null);
  if (testo === null) return <button type="button" className="collegamento piccolo" onClick={() => scrivi(spec.nome ? formulaDi(spec) : '')}>{tx('Scrivi le condizioni in una riga (AND, OR, NOT)')}</button>;
  const f = testo.trim() ? leggiFormula(testo) : null;
  const usa = (): void => { if (f?.ok) { cambia({ ...f.parti, alternative: [] }); scrivi(null); } };
  return (
    <Campo nome={tx('Condizioni in una riga')} errore={f && !f.ok ? tr(f.motivo) : null} aiuto={tx('AND: servono tutte. OR: ne basta una, tra parentesi. NOT: da escludere. Gli operatori vanno in maiuscolo.')}>
      {(id, d) => <span className="con-azione"><Testo id={id} aria-describedby={d} autoFocus spellCheck={false} maxLength={1000} placeholder={ESEMPIO} value={testo} onChange={(e) => scrivi(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); usa(); } }} />
        <Bottone piccolo disabled={!f?.ok} onClick={usa}>{tx('Usa')}</Bottone><button type="button" className="icona-sola" aria-label={tx('Chiudi')} onClick={() => scrivi(null)}><X size={18} aria-hidden="true" /></button></span>}
    </Campo>
  );
}

/** I gruppi «basta una» oltre al primo: tra un gruppo e l'altro vale «e». */
export function Gruppetti({ spec, cambia }: { spec: Spec; cambia: Cambia }) {
  const metti = (i: number, v: string[]): void => cambia({ clausole: spec.clausole.map((c, k) => (k === i ? v.slice(0, LIMITI.vociClausola) : c)) });
  return (
    <>
      {spec.clausole.map((c, i) => (
        <Campo key={i} nome={tx('E almeno una tra')}>{(id) => <span className="con-azione"><Parole id={id} valori={c} segnaposto={tx('OLED, versione bianca')} cambia={(v) => metti(i, v)} /><button type="button" className="icona-sola" aria-label={tx('Togli questo gruppo')} onClick={() => cambia({ clausole: spec.clausole.filter((_, k) => k !== i) })}><X size={18} aria-hidden="true" /></button></span>}</Campo>
      ))}
      {spec.clausole.length < LIMITI.clausole && (spec.alternative.length > 0 || spec.clausole.length > 0) && <button type="button" className="collegamento piccolo" onClick={() => cambia({ clausole: [...spec.clausole, []] })}><Plus size={15} aria-hidden="true" />{tx('Aggiungi un altro gruppo «almeno una tra»')}</button>}
    </>
  );
}

export function Equivalenti({ spec, cambia }: { spec: Spec; cambia: Cambia }) {
  const anche = [spec.nome, ...spec.altriNomi].map((n) => daCercareAnche(n)).find(Boolean);
  return <div className="riga-interruttore"><span>{tx('Nomi equivalenti')}<small>{spec.esatta ? tx('Con la frase esatta non si usano') : anche ? tx('Cerco anche «{0}»: è lo stesso oggetto', anche) : tx('«PS5» vale come «PlayStation 5», «Switch» come «Nintendo Switch»')}</small></span><Interruttore nome={tx('Nomi equivalenti')} acceso={spec.sinonimi && !spec.esatta} disabled={spec.esatta} cambia={(sinonimi) => cambia({ sinonimi })} /></div>;
}

export function Esclusioni({ spec, cambia }: { spec: Spec; cambia: Cambia }) {
  return (
    <>
      <Campo nome={tx('Marche da escludere')} aiuto={tx('Guardo la marca indicata da chi vende, o il titolo se manca.')}>{(id, d) => <Parole id={id} descritto={d} valori={spec.marcheEscluse} segnaposto={tx('Shein, senza marca')} cambia={(v) => cambia({ marcheEscluse: v.slice(0, 20) })} />}</Campo>
      <fieldset className="gruppo"><legend>{tx('Annunci da lasciare fuori')}</legend><div className="pillole">{TIPI_ANNUNCIO.map((t) => <button key={t} type="button" aria-pressed={spec.tipiEsclusi.includes(t)} onClick={() => cambia({ tipiEsclusi: spec.tipiEsclusi.includes(t) ? spec.tipiEsclusi.filter((x) => x !== t) : [...spec.tipiEsclusi, t] })}>{tx(NOME_TIPO[t])}</button>)}</div><p className="campo-aiuto">{tx('Senza sceglierli arrivano lo stesso, come dubbi da controllare.')}</p></fieldset>
    </>
  );
}

const FLESSIBILE = [0, 5, 10, 15, 20, 30];
export function Flessibile({ spec, cambia }: { spec: Spec; cambia: Cambia }) {
  if (spec.prezzoA === null) return null;
  return <label className="campo-in-riga">{tx('Se costa poco di più')}<select value={spec.prezzoFlessibile} onChange={(e) => cambia({ prezzoFlessibile: Number(e.target.value) })}>{[...new Set([...FLESSIBILE, spec.prezzoFlessibile])].sort((a, b) => a - b).map((p) => <option key={p} value={p}>{p === 0 ? tx('lascialo fuori') : tx('mostramelo fino al {0}% in più', p)}</option>)}</select></label>;
}

const RAGGI = [10, 20, 30, 50, 100, 200, 300];
type Luogo = { nome: string; sigla: string; lat: number; lon: number };
export function Distanza({ spec, cambia }: { spec: Spec; cambia: Cambia }) {
  const [q, scrivi] = useState('');
  const cercato = useDeferredValue(q.trim());
  const { dati } = useDati<{ voci: Luogo[] }>(cercato.length >= 2 ? `/luoghi?q=${encodeURIComponent(cercato)}` : null);
  const d = spec.distanza;
  if (!d) {
    return (
      <Campo nome={tx('Vicino a')} aiuto={tx('Facoltativo. Scrivi un comune e sceglilo dall\'elenco.')}>{(id, desc) => (
        <div className="categorie">
          <Testo id={id} aria-describedby={desc} placeholder={tx('Avezzano')} value={q} onChange={(e) => scrivi(e.target.value)} />
          {cercato.length >= 2 && dati && <ul>{dati.voci.map((l) => <li key={`${l.nome}${l.sigla}`}><button type="button" onClick={() => { cambia({ distanza: { luogo: l.nome, lat: l.lat, lon: l.lon, km: 50, senza: true } }); scrivi(''); }}><strong>{l.nome}</strong><small>{l.sigla}</small></button></li>)}{!dati.voci.length && <li className="tenue">{tx('Non lo conosco: prova con il comune più vicino.')}</li>}</ul>}
        </div>
      )}</Campo>
    );
  }
  return (
    <div className="distanza">
      <p className="scelta"><MapPin size={18} aria-hidden="true" /><span>{ric('Entro <0/> da <1>{2}</1>', <select aria-label={tx('Distanza massima')} value={d.km} onChange={(e) => cambia({ distanza: { ...d, km: Number(e.target.value) } })}>{[...new Set([...RAGGI, d.km])].sort((a, b) => a - b).map((k) => <option key={k} value={k}>{k} km</option>)}</select>, <strong />, d.luogo)}</span><Bottone piccolo tono="lieve" onClick={() => cambia({ distanza: null })}>{tx('Togli')}</Bottone></p>
      <label className="spunta-piccola"><input type="checkbox" checked={d.senza} onChange={(e) => cambia({ distanza: { ...d, senza: e.target.checked } })} />{tx('Tieni anche chi non dice dove si trova')}</label>
      <p className="campo-aiuto">{tx('In linea d\'aria, dal comune scritto nell\'annuncio. Vinted di solito non lo dice: conta soprattutto per Subito ed eBay.')}</p>
    </div>
  );
}

const ICONA = { buona: CircleCheck, generica: CircleHelp, specifica: CircleHelp, restrittiva: CircleHelp } as const;
/** Com'è fatta la ricerca, con i consigli da applicare con un tocco. I numeri vengono solo dall'anteprima vera. */
export function IndicatoreQualita({ q, applica }: { q: Qualita; applica: (c: Partial<Spec>) => void }) {
  const I = ICONA[q.livello];
  return (
    <div className={`qualita qualita-${q.livello}`} role="status">
      <p><I size={18} aria-hidden="true" /><strong>{tx(q.titolo)}</strong><span>{tx(q.perche, ...(q.valori ?? []))}</span></p>
      {q.consigli.length > 0 && <ul>{q.consigli.map((c) => <li key={c.testo + (c.valori?.join() ?? '')}><Lightbulb size={15} aria-hidden="true" />{c.cambia ? <button type="button" className="collegamento" onClick={() => applica(c.cambia!)}>{tx(c.testo, ...(c.valori ?? []))}</button> : <span>{tx(c.testo, ...(c.valori ?? []))}</span>}</li>)}</ul>}
      {!q.misurata && q.livello === 'buona' ? null : <small className="tenue">{q.misurata ? tx('Dagli annunci letti nell\'anteprima.') : tx('Dalle sole regole: l\'anteprima lo conferma.')}</small>}
    </div>
  );
}
