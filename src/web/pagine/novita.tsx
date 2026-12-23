// Cosa cambia da una versione all'altra. Si apre anche senza conto; dentro l'app dice anche se c'è una versione più recente.

import { Bug, Info, Rocket, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react';
import { NOVITA, type TipoNovita } from '../../condiviso/novita.ts';
import { SceltaLingua, SceltaTema } from '../componenti/aspetto.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { Marchio } from '../componenti/logo.tsx';
import { CercaAggiornamento, Piede, VERSIONE } from '../componenti/piede.tsx';
import { dataIntera } from '../date.ts';
import { k, tx } from '../lingua.ts';
import { Vai } from '../percorso.tsx';

const TIPO: Record<TipoNovita, { nome: string; icona: LucideIcon }> = { importante: { nome: k('Importante'), icona: Info }, nuovo: { nome: k('Nuovo'), icona: Sparkles }, migliorato: { nome: k('Migliorato'), icona: Rocket }, corretto: { nome: k('Corretto'), icona: Bug }, noto: { nome: k('Problema noto'), icona: TriangleAlert } };

export function Novita({ dentro = true }: { dentro?: boolean }) {
  const corpo = (
    <>
      <Testata titolo={tx('Novità')} sotto={tx('Stai usando la versione {0}', VERSIONE)}><CercaAggiornamento /></Testata>
      {NOVITA.map((r) => (
        <section key={r.versione} className="riquadro rilascio" aria-labelledby={`v${r.versione}`}>
          <header><h2 id={`v${r.versione}`}>{r.versione}{r.versione === VERSIONE && <span className="chip chip-bene">{tx('Questa')}</span>}</h2><time dateTime={r.data} className="tenue">{dataIntera(`${r.data}T12:00:00Z`)}</time></header>
          <ul>{r.voci.map((v) => { const T = TIPO[v.tipo]; return <li key={v.testo}><span className={`chip novita-${v.tipo}`}><T.icona size={13} aria-hidden="true" />{tx(T.nome)}</span><span>{tx(v.testo)}</span></li>; })}</ul>
        </section>
      ))}
    </>
  );
  if (dentro) return corpo;
  return (
    <div className="pubblica">
      <header className="pubblica-alto"><Vai a="/" aria-label="Scoutly"><Marchio lato={38} /></Vai><span className="in-riga-stretta"><SceltaTema conto={false} /><SceltaLingua conto={false} /></span></header>
      <main className="pila">{corpo}</main>
      <Piede io={null} />
    </div>
  );
}
