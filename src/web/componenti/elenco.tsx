// Un elenco di annunci trovati. Le pagine arrivano da sole scorrendo; quelle lontane dallo schermo lasciano il posto a uno spazio della stessa
// altezza, così anche con migliaia di annunci la pagina resta leggera. Se ne possono scegliere più insieme.

import { Archive, ArchiveRestore, Ban, Columns3, Download, EyeOff, Lightbulb, RotateCcw, Star } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { quanti } from '../date.ts';
import { k, tx } from '../lingua.ts';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Pagina, Trovato } from '../tipi.ts';
import { Scheda } from './annuncio.tsx';
import { Attesa, Bottone, Finestra, Guasto, useAzione, useMessaggi } from './base.tsx';
import { Confronto } from './confronto.tsx';

const PAGINA = 24;
const MASSIMO_CONFRONTO = 4;
/** Gli id viaggiano nell'indirizzo del file da scaricare: di più non ci starebbero. */
const MASSIMO_ESPORTA = 200;
type Passo = 'da_valutare' | 'contattato' | 'acquistato' | 'nessuno';
const DETTO_PASSO: Record<Passo, string> = { da_valutare: k('Segnati da valutare'), contattato: k('Segnati contattati'), acquistato: k('Segnati acquistati'), nessuno: k('Stato tolto') };

/** Disegna i figli solo vicino allo schermo; lontano tiene la loro altezza. */
function VicinoAlloSchermo({ children, stima }: { children: ReactNode; stima: number }) {
  const r = useRef<HTMLDivElement>(null);
  const [vicino, imposta] = useState(true);
  const [alta, misura] = useState(stima);
  useEffect(() => {
    const e = r.current!;
    const o = new IntersectionObserver(([v]) => { if (!v!.isIntersecting) misura(e.offsetHeight); imposta(v!.isIntersecting); }, { rootMargin: '1600px 0px' });
    o.observe(e);
    return () => o.disconnect();
  }, []);
  return <div ref={r} style={vicino ? undefined : { height: alta }}>{vicino && children}</div>;
}

/** Quando si vede, chiede la pagina dopo. */
function InFondo({ chiama, carica }: { chiama: () => void; carica: boolean }) {
  const r = useRef<HTMLDivElement>(null);
  const f = useRef(chiama);
  useEffect(() => { f.current = chiama; });
  useEffect(() => {
    if (carica) return undefined;
    const o = new IntersectionObserver(([v]) => { if (v!.isIntersecting) f.current(); }, { rootMargin: '600px 0px' });
    o.observe(r.current!);
    return () => o.disconnect();
  }, [carica]);
  return <div className="altri" ref={r}><Bottone carica={carica} onClick={chiama}>{tx('Mostra altri')}</Bottone></div>;
}

function BarraScelti({ scelti, vista, finito, confronta }: { scelti: Trovato[]; vista: string; finito: () => void; confronta: () => void }) {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const [toglie, chiedi] = useState(false);
  const ids = scelti.map((t) => t.id);
  // I dati di eBay non si esportano: lo chiede la sua licenza.
  const fuori = scelti.filter((t) => t.fonte !== 'ebay').map((t) => t.id).slice(0, MASSIMO_ESPORTA);
  const tutto = (): void => aggiorna('/trovati', '/dashboard', '/ricerche', '/io');
  const azione = (azione: string, bene: string, altro: object = {}, indietro?: string): void => void fai(azione, async () => {
    const { fatte } = await api<{ fatte: number }>('/trovati/azioni', 'POST', { ids, azione, ...altro });
    tutto();
    finito();
    di(`${bene} (${fatte})`, indietro ? { azione: { nome: tx('Annulla'), fai: () => void api('/trovati/azioni', 'POST', { ids, azione: indietro }).then(tutto) } } : {});
  });
  return (
    <div className="barra-azioni" role="toolbar" aria-label={tx('Azioni sugli annunci scelti')}>
      <strong>{quanti(ids.length, 'scelto', 'scelti')}</strong>
      <Bottone piccolo icona={Columns3} disabled={ids.length < 2 || ids.length > MASSIMO_CONFRONTO} title={tx('Da 2 a {0} annunci', MASSIMO_CONFRONTO)} onClick={confronta}>{tx('Confronta')}</Bottone>
      {vista === 'preferiti' ? <Bottone piccolo icona={Star} carica={occupato === 'non_salvare'} onClick={() => azione('non_salvare', tx('Tolti dalla watchlist'), {}, 'salva')}>{tx('Togli dalla watchlist')}</Bottone>
        : <Bottone piccolo icona={Star} carica={occupato === 'salva'} onClick={() => azione('salva', tx('Aggiunti alla watchlist'), {}, 'non_salvare')}>{tx('Salva')}</Bottone>}
      <label className="con-icona sposta"><Lightbulb size={16} aria-hidden="true" /><select aria-label={tx('Cambia lo stato')} value="" disabled={occupato !== null} onChange={(e) => azione('passo', tx(DETTO_PASSO[e.target.value as Passo]), { passo: e.target.value })}>
        <option value="" disabled>{tx('Stato')}</option><option value="da_valutare">{tx('Da valutare')}</option><option value="contattato">{tx('Contattati')}</option><option value="acquistato">{tx('Acquistati')}</option><option value="nessuno">{tx('Togli lo stato')}</option></select></label>
      {vista === 'archiviati' ? <Bottone piccolo icona={ArchiveRestore} onClick={() => azione('disarchivia', tx('Ripresi dall\'archivio'), {}, 'archivia')}>{tx('Riprendi')}</Bottone>
        : <Bottone piccolo icona={Archive} carica={occupato === 'archivia'} onClick={() => azione('archivia', tx('Archiviati'), {}, 'disarchivia')}>{tx('Archivia')}</Bottone>}
      {vista === 'ignorati' || vista === 'scartati' ? <Bottone piccolo icona={RotateCcw} onClick={() => azione('recupera', tx('Rimessi tra gli annunci'), {}, 'scarta')}>{tx('Recupera')}</Bottone>
        : <Bottone piccolo icona={Ban} carica={occupato === 'scarta'} onClick={() => azione('scarta', tx('Scartati'), {}, 'recupera')}>{tx('Scarta')}</Bottone>}
      <Bottone piccolo icona={EyeOff} onClick={() => chiedi(true)}>{tx('Togli')}</Bottone>
      {fuori.length > 0 ? <a className="bottone bottone-secondo bottone-piccolo" href={`/api/trovati/esporta?${new URLSearchParams({ vista: vista || 'avvisi', formato: 'csv', ids: fuori.join(',') })}`} download><Download size={16} aria-hidden="true" /><span>{tx('Esporta')}</span></a>
        : <Bottone piccolo icona={Download} disabled title={tx('La licenza di eBay non permette di esportarne i dati.')}>{tx('Esporta')}</Bottone>}
      {toglie && <Finestra titolo={tx('Togli dagli elenchi')} chiudi={() => chiedi(false)} piede={<><Bottone onClick={() => chiedi(false)}>{tx('Annulla')}</Bottone><Bottone tono="pericolo" icona={EyeOff} carica={occupato === 'togli'} onClick={() => { chiedi(false); azione('togli', tx('Tolti dagli elenchi'), {}, 'rimetti'); }}>{tx('Togli')}</Bottone></>}>
        <p>{quanti(ids.length, '{0} annuncio sparisce da ogni elenco e non torna come nuovo.', '{0} annunci spariscono da ogni elenco e non tornano come nuovi.')} {tx('Per ritrovarli dopo, meglio «Archivia».')}</p></Finestra>}
    </div>
  );
}

export function Elenco({ filtro, apri, vuoto, conRicerca = true, compatto = false }: { filtro: Record<string, string>; apri: (t: Trovato) => void; vuoto: ReactNode; conRicerca?: boolean; compatto?: boolean }) {
  const percorso = `/trovati?${new URLSearchParams({ ...filtro, n: String(PAGINA) })}`;
  const { dati, errore, ricarica } = useDati<Pagina>(percorso, 60_000);
  // Le pagine dopo la prima valgono solo per questo filtro: cambiandolo si riparte.
  const [dopo, imposta] = useState<{ percorso: string } & Pagina>({ percorso, voci: [], altri: null });
  const [scelti, scegli] = useState<Trovato[]>([]);
  const [scelgo, mettiScelgo] = useState(false);
  const [confronto, confronta] = useState(false);
  const [guasto, mettiGuasto] = useState(false);
  const { occupato, fai } = useAzione();
  const mie = dopo.percorso === percorso ? dopo : { percorso, voci: [], altri: null };
  if (!dati) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />;
  const prime = new Set(dati.voci.map((t) => t.id));
  const voci = [...dati.voci, ...mie.voci.filter((t) => !prime.has(t.id))];
  if (!voci.length) return <>{vuoto}</>;
  const altri = mie.voci.length ? mie.altri : dati.altri;
  const pezzi = Array.from({ length: Math.ceil(voci.length / PAGINA) }, (_, i) => voci.slice(i * PAGINA, (i + 1) * PAGINA));
  const qui = new Set(voci.map((t) => t.id));
  const miei = scelti.filter((t) => qui.has(t.id));
  const finito = (): void => { scegli([]); mettiScelgo(false); };
  const chiedi = (): void => void fai('altri', async () => {
    mettiGuasto(true);
    const p = await api<Pagina>(`${percorso}&prima=${encodeURIComponent(altri!)}`);
    mettiGuasto(false);
    imposta({ percorso, voci: [...mie.voci, ...p.voci], altri: p.altri });
  });
  return (
    <>
      <div className="elenco-testa">
        {scelgo ? <label className="spunta-piccola"><input type="checkbox" checked={miei.length === voci.length} onChange={(e) => scegli(e.target.checked ? voci : [])} />{tx('Scegli tutti quelli caricati')}</label> : <span />}
        <Bottone piccolo tono="lieve" aria-pressed={scelgo} onClick={() => (scelgo ? finito() : mettiScelgo(true))}>{scelgo ? tx('Fine') : tx('Scegli più annunci')}</Bottone>
      </div>
      {miei.length > 0 && <BarraScelti scelti={miei} vista={filtro.vista ?? ''} finito={finito} confronta={() => confronta(true)} />}
      {pezzi.map((p, i) => (
        <VicinoAlloSchermo key={`${percorso}-${i}`} stima={compatto ? 1700 : 2400}>
          <div className={`schede${compatto ? ' schede-compatte' : ''}`}>{p.map((t) => <Scheda key={t.id} t={t} apri={apri} conRicerca={conRicerca} {...(scelgo ? { scelta: { si: miei.some((x) => x.id === t.id), cambia: (si: boolean) => scegli((v) => (si ? [...v, t] : v.filter((x) => x.id !== t.id))) } } : {})} />)}</div>
        </VicinoAlloSchermo>
      ))}
      {altri && (guasto && occupato !== 'altri' ? <div className="altri"><Bottone onClick={chiedi}>{tx('Riprova a caricare gli altri')}</Bottone></div> : <InFondo chiama={chiedi} carica={occupato === 'altri'} />)}
      {confronto && <Confronto voci={miei.slice(0, MASSIMO_CONFRONTO)} chiudi={() => confronta(false)} />}
    </>
  );
}
