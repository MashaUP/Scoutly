// Le guide e l'aiuto: si cercano per parola, ognuna dice i passi, i problemi più comuni e dove andare.

import { ArrowLeft, ArrowRight, BookOpen, CircleHelp, LifeBuoy, Rocket, Search, Stethoscope } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import { normalizza } from '../../condiviso/testo.ts';
import { salvaAvvio } from '../componenti/avvio.tsx';
import { Attesa, Bottone, Testo, Vuoto, useMessaggi } from '../componenti/base.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { useLink } from '../componenti/piede.tsx';
import { CAPITOLI, caricaGuide, DOVE, GUIDE, type Guida, type Guide as Testi, type IdGuida } from '../guide/indice.ts';
import { k, lingua, ric, tx } from '../lingua.ts';
import { Vai, vai } from '../percorso.tsx';
import type { Io } from '../tipi.ts';

const NOMI = [k('Per cominciare'), k('Marketplace'), k('Avvisi'), k('Ogni giorno'), k('Quando qualcosa non va')];

function Una({ id, testi, io }: { id: IdGuida; testi: Testi; io: Io }) {
  const g: Guida = testi[id];
  const vicine = CAPITOLI.find((c) => c.guide.includes(id))!.guide.filter((x) => x !== id);
  return (
    <>
      <Vai a="/guide" className="indietro"><ArrowLeft size={18} aria-hidden="true" />{tx('Tutte le guide')}</Vai>
      <Testata titolo={g.titolo} sotto={g.sunto}>{DOVE[id] && <Vai a={DOVE[id]} className="bottone bottone-primo"><span>{tx('Vai lì')}</span><ArrowRight size={18} aria-hidden="true" /></Vai>}</Testata>
      {id === 'whatsapp' && !io.servizi.whatsapp && <p className="nota">{tx('Su questo Scoutly WhatsApp non è attivo.')}</p>}
      <section className="riquadro"><h2>{tx('Come si fa')}</h2><ol className="passaggi">{g.passi.map((p) => <li key={p}>{p}</li>)}</ol></section>
      <section className="riquadro"><h2>{tx('Se qualcosa non va')}</h2><dl className="domande">{g.errori.map(([q, a]) => <div key={q}><dt><CircleHelp size={18} aria-hidden="true" />{q}</dt><dd>{a}</dd></div>)}</dl></section>
      <section className="guide-vicine" aria-label={tx('Altre guide')}>{vicine.map((v) => <Vai key={v} a={`/guide/${v}`} className="collegamento">{testi[v].titolo}<ArrowRight size={15} aria-hidden="true" /></Vai>)}</section>
    </>
  );
}

export function Guide({ io, id }: { io: Io; id: string | null }) {
  const [testi, imposta] = useState<Testi | null>(null);
  const [q, scrivi] = useState('');
  const cercato = normalizza(useDeferredValue(q));
  const link = useLink();
  const di = useMessaggi();
  useEffect(() => { let vivo = true; caricaGuide[lingua()]().then((m) => { if (vivo) imposta(m.default); }, (e: Error) => di(e.message, { male: true })); return () => { vivo = false; }; }, [di]);
  if (!testi) return <Attesa righe={5} />;
  if (id) return (GUIDE as readonly string[]).includes(id) ? <Una id={id as IdGuida} testi={testi} io={io} /> : <Vuoto icona={BookOpen} titolo={tx('Questa guida non c\'è')}><Vai a="/guide">{tx('Tutte le guide')}</Vai></Vuoto>;
  const giusta = (g: IdGuida): boolean => { const t = testi[g]; return !cercato || cercato.split(' ').every((p) => normalizza([t.titolo, t.sunto, ...t.passi, ...t.errori.flat()].join(' ')).includes(p)); };
  const trovate = GUIDE.filter(giusta);
  return (
    <>
      <Testata titolo={tx('Guide e aiuto')} sotto={tx('Passi concreti, errori comuni e soluzioni. Se non basta, scrivimi.')}>
        <Vai a="/diagnostica" className="bottone bottone-secondo"><Stethoscope size={18} aria-hidden="true" /><span>{tx('Diagnostica account')}</span></Vai>
        <Vai a="/supporto" className="bottone bottone-secondo"><LifeBuoy size={18} aria-hidden="true" /><span>{tx('Segnala un problema')}</span></Vai>
        <Bottone icona={Rocket} onClick={() => void salvaAvvio({ saltatoIl: null, finitoIl: null, visita: 0 }).then(() => vai('/'), (e: Error) => di(e.message, { male: true }))}>{tx('Rifai la visita')}</Bottone>
      </Testata>
      <span className="cerca-piccolo cerca-guide"><Search size={17} aria-hidden="true" /><Testo type="search" aria-label={tx('Cerca nelle guide')} placeholder={tx('Cerca nelle guide')} value={q} onChange={(e) => scrivi(e.target.value)} /></span>
      {!trovate.length && <Vuoto icona={BookOpen} titolo={tx('Nessuna guida ne parla')}><p>{ric('Prova con un\'altra parola, oppure <0>segnala il problema</0>.', <Vai a="/supporto" />)}</p></Vuoto>}
      {CAPITOLI.map((c, i) => { const g = c.guide.filter((x) => trovate.includes(x)); return g.length > 0 && (
        <section key={c.nome} aria-labelledby={`cap${i}`} className="capitolo"><h2 id={`cap${i}`}>{tx(NOMI[i]!)}</h2>
          <ul className="guide-elenco">{g.map((x) => <li key={x}><Vai a={`/guide/${x}`}><strong>{testi[x].titolo}</strong><span>{testi[x].sunto}</span></Vai></li>)}</ul>
        </section>); })}
      {link.length > 0 && <p className="tenue">{ric('Vuoi parlarne con altri? {0}', link.filter((l) => l.id === 'discord').map((l) => <a key={l.id} href={l.url} target="_blank" rel="noreferrer noopener">{l.nome}</a>))}</p>}
    </>
  );
}
