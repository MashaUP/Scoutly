// Tre modi per non partire dal foglio bianco: dirlo a parole, scegliere un modello, mostrare una foto. Tutti riempiono il modulo qui sotto,
// che resta da controllare: niente si attiva da solo.

import { Camera, LayoutGrid, MessageSquareText, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { daModello, MODELLI_RICERCA, type Modello } from '../../condiviso/modelli-ricerca.ts';
import type { AnnuncioLetto, Spec } from '../../condiviso/tipi.ts';
import { euro, ric, tx } from '../lingua.ts';
import { api } from '../rete.ts';
import { regole } from '../riassunto.ts';
import type { Io } from '../tipi.ts';
import { Foto } from './annuncio.tsx';
import { Bottone, Testo, useAzione } from './base.tsx';

/** Una foto del telefono pesa anche 10 MB: per riconoscere l'oggetto basta molto meno. Si rimpicciolisce qui, prima di mandarla. */
export async function rimpicciolisci(f: File, lato = 1024): Promise<string> {
  const b = await createImageBitmap(f).catch(() => null);
  if (!b) throw new Error(tx('Questo file non è un\'immagine che so leggere.'));
  const scala = Math.min(1, lato / Math.max(b.width, b.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(b.width * scala)), height: Math.max(1, Math.round(b.height * scala)) });
  c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  return c.toDataURL('image/jpeg', 0.85);
}

type Come = 'frase' | 'modelli' | 'foto';
export function PartiDa({ io, riempi }: { io: Io; riempi: (s: Partial<Spec>, tutto: boolean) => void }) {
  const [come, scegli] = useState<Come | null>(null);
  const [frase, scrivi] = useState('');
  const [capito, imposta] = useState<{ testo: string; come: 'regole' | 'assistente'; luogo: string | null } | null>(null);
  const [modello, mettiModello] = useState<Modello | null>(null);
  const [foto, mettiFoto] = useState<{ nome: string | null; annunci: AnnuncioLetto[] } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { occupato, fai } = useAzione();
  const interpreta = (): void => void fai('i', async () => {
    const r = await api<{ spec: Spec; come: 'regole' | 'assistente'; luogoSconosciuto: string | null }>('/interpreta', 'POST', { testo: frase });
    riempi(r.spec, true);
    imposta({ testo: [`«${r.spec.nome}»`, ...regole(r.spec)].join(', '), come: r.come, luogo: r.luogoSconosciuto });
  });
  const cerca = (f: File | undefined): void => { if (f) void fai('f', async () => { mettiFoto(await api('/ricerca-immagine', 'POST', { immagine: await rimpicciolisci(f) })); }); };
  const voci: { id: Come; nome: string; icona: typeof Camera }[] = [{ id: 'frase', nome: tx('Dillo a parole'), icona: MessageSquareText }, { id: 'modelli', nome: tx('Da un modello'), icona: LayoutGrid }, ...(io.bandiere.immagini ? [{ id: 'foto' as const, nome: tx('Da una foto'), icona: Camera }] : [])];
  return (
    <section className="parti-da" aria-label={tx('Parti da qui')}>
      <div className="parti-da-scelte">{voci.map((v) => <Bottone key={v.id} piccolo icona={v.icona} aria-expanded={come === v.id} onClick={() => scegli(come === v.id ? null : v.id)}>{v.nome}</Bottone>)}</div>
      {come === 'frase' && (
        <div className="parti-da-zona">
          <span className="con-azione"><Testo autoFocus aria-label={tx('Descrivi cosa cerchi')} maxLength={600} placeholder={tx('Nintendo Switch OLED sotto i 200 euro, in buone condizioni, vicino a Roma')} value={frase} onChange={(e) => scrivi(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (frase.trim()) interpreta(); } }} />
            <Bottone tono="primo" icona={Sparkles} disabled={!frase.trim()} carica={occupato === 'i'} onClick={interpreta}>{tx('Compila')}</Bottone></span>
          {capito ? <p role="status">{ric('Ho capito: <0>{1}</0>. Controlla qui sotto.', <strong />, capito.testo)} <span className="tenue">{capito.come === 'assistente' ? tx('Letto dall\'assistente.') : tx('Letto con le regole di Scoutly, senza mandare niente fuori.')}</span>{capito.luogo && <span className="testo-male">{' '}{tx('Non conosco «{0}»: per la distanza scegli il comune dall\'elenco.', capito.luogo)}</span>}</p>
            : <p className="tenue">{tx('Capisco prezzo, condizioni, luogo, marketplace, parole da escludere e condizioni come «AND (OLED OR versione bianca)».')}{io.servizi.assistente && ` ${tx('La frase passa dal servizio scelto da chi gestisce Scoutly.')}`}</p>}
        </div>
      )}
      {come === 'modelli' && (
        <div className="parti-da-zona">
          <div className="pillole">{MODELLI_RICERCA.map((m) => <button key={m.id} type="button" aria-pressed={modello?.id === m.id} onClick={() => { mettiModello(m); riempi({ ...daModello(m), nome: '' }, false); }}>{tx(m.nome)}</button>)}</div>
          {modello && <p>{tx(modello.spiega)} {modello.nota && tx(modello.nota)} <span className="tenue">{ric('Ho messo le parole da escludere: {0}. Ora scrivi il nome, per esempio {1}.', (modello.spec.escluse ?? []).join(', '), modello.esempi.map((e, i) => <span key={e}>{i > 0 && ', '}<button type="button" className="collegamento" onClick={() => riempi({ nome: e }, false)}>{e}</button></span>))}</span></p>}
        </div>
      )}
      {come === 'foto' && (
        <div className="parti-da-zona">
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { cerca(e.target.files?.[0]); e.target.value = ''; }} />
          <span className="in-riga-stretta"><Bottone icona={Camera} carica={occupato === 'f'} onClick={() => file.current?.click()}>{foto ? tx('Un\'altra foto') : tx('Scegli una foto')}</Bottone><span className="tenue">{tx('La cerco su eBay per capire come si chiama l\'oggetto. La foto non si conserva.')}</span></span>
          {foto && (foto.annunci.length ? <>
            <p role="status">{foto.nome ? ric('Sembra «{0}». <0>Usa questo nome</0>', foto.nome, <button type="button" className="collegamento" onClick={() => riempi({ nome: foto.nome! }, false)} />) : tx('Ho trovato oggetti simili, ma con nomi troppo diversi. Se uno è quello giusto, tocca il suo titolo.')}</p>
            <ul className="foto-simili">{foto.annunci.slice(0, 8).map((a) => <li key={a.id}><button type="button" onClick={() => riempi({ nome: a.titolo.slice(0, 60) }, false)}><Foto src={a.foto} /><span>{a.titolo}</span><small>{euro(a.prezzo, a.valuta)}</small></button></li>)}</ul>
          </> : <p role="status">{tx('Nessun oggetto simile. Prova una foto con l\'oggetto al centro e uno sfondo semplice.')}</p>)}
        </div>
      )}
    </section>
  );
}
