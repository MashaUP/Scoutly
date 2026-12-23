import { Bell, CheckCheck, Download, LayoutGrid, Link2, List, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import { Bottone, Euro, Linguette, Testo, Vuoto, useAzione, useMessaggi } from '../componenti/base.tsx';
import { salvaAspetto } from '../componenti/aspetto.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { Segmenti } from '../componenti/tendina.tsx';
import { Elenco } from '../componenti/elenco.tsx';
import { NOME_FONTE, FONTI } from '../../condiviso/tipi.ts';
import { conParametri, usePercorso, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Gruppo, Io, Ricerca, Trovato } from '../tipi.ts';
import { k, ric, tx } from '../lingua.ts';

const VISTE = [
  { id: 'nuovi', nome: k('Nuovi') }, { id: 'urgenti', nome: k('🚨 Urgenti') }, { id: 'avvisi', nome: k('Tutti') }, { id: 'controllare', nome: k('Da controllare') }, { id: 'scartati', nome: k('Scartati') },
  { id: 'ignorati', nome: k('Ignorati') }, { id: 'acquistati', nome: k('Acquistati') }, { id: 'archiviati', nome: k('Archiviati') }, { id: 'annotati', nome: k('Con una nota') },
] as const;
type Vista = (typeof VISTE)[number]['id'];
const VUOTO: Record<Vista, [string, string]> = {
  nuovi: [k('Hai visto tutto'), k('Quando esce qualcosa lo trovi qui, e dove hai scelto di farti avvisare.')],
  urgenti: [k('Nessun urgente da guardare'), k('Gli annunci urgenti delle tue ricerche restano qui finché non li apri.')],
  avvisi: [k('Ancora nessun alert'), k('Qui restano tutti gli annunci giusti trovati dalle tue ricerche.')],
  controllare: [k('Niente da controllare'), k('Gli annunci su cui ho un dubbio finiscono qui, senza avviso.')],
  scartati: [k('Niente di scartato'), k('Gli annunci scartati restano qui sette giorni, con il motivo.')],
  ignorati: [k('Nessun annuncio ignorato'), k('Con «Ignora» un annuncio sparisce dagli elenchi e non manda altri avvisi. Lo ritrovi qui.')],
  archiviati: [k('Archivio vuoto'), k('«Archivia» toglie un annuncio dagli elenchi di tutti i giorni senza perderlo.')],
  annotati: [k('Nessuna nota'), k('Scrivi un appunto su un annuncio dal menu con i tre puntini: lo ritrovi qui.')],
  acquistati: [k('Niente di acquistato'), k('Segna «Acquistato» quello che hai comprato: resta qui come promemoria.')],
};
const ORDINI = [{ id: 'recenti', nome: k('Più recenti') }, { id: 'prezzo', nome: k('Prezzo crescente') }, { id: '-prezzo', nome: k('Prezzo decrescente') }, { id: 'pubblicazione', nome: k('Data di pubblicazione') }, { id: 'priorita', nome: k('Priorità') }, { id: 'convenienza', nome: k('Più convenienti') }] as const;
/** I filtri che stanno nell'indirizzo, così una ricerca globale si può riaprire o condividere. */
const CHIAVI = ['ricerca', 'gruppo', 'fonte', 'priorita', 'stato', 'tag', 'prezzoDa', 'prezzoA', 'ordine', 'occasioni', 'testo'] as const;

export function Alert({ io, apri }: { io: Io; apri: (t: Trovato) => void }) {
  const { cerca } = usePercorso();
  const vista = VISTE.find((v) => v.id === cerca.get('vista'))?.id ?? 'avvisi';
  const valore = (k: string): string => cerca.get(k) ?? '';
  const { dati: ricerche } = useDati<{ voci: Ricerca[] }>('/ricerche');
  const { dati: gruppi } = useDati<{ voci: Gruppo[] }>('/gruppi');
  const { dati: etichette } = useDati<{ voci: string[] }>('/etichette');
  const { occupato, fai } = useAzione();
  const [testo, scrivi] = useState(valore('testo'));
  const cercato = useDeferredValue(testo.trim());
  const attivi = CHIAVI.filter((k) => k !== 'ordine' && valore(k));
  const [aperti, apriFiltri] = useState(attivi.some((k) => k !== 'testo' && k !== 'ricerca'));
  useEffect(() => { if (cercato !== valore('testo')) vai(conParametri({ testo: cercato || null }), true); }, [cercato]); // eslint-disable-line react-hooks/exhaustive-deps
  const filtro: Record<string, string> = { vista, ...Object.fromEntries(CHIAVI.map((k) => [k, valore(k)]).filter(([, v]) => v)) };
  const metti = (k: string, v: string | null): void => vai(conParametri({ [k]: v || null }), true);
  const esporta = (formato: 'csv' | 'xlsx' | 'json'): string => `/api/trovati/esporta?${new URLSearchParams({ ...filtro, formato })}`;
  const togliTutti = (): void => { scrivi(''); vai(conParametri(Object.fromEntries(CHIAVI.map((k) => [k, null]))), true); };
  const centesimi = (k: string): number | null => (/^\d+$/.test(valore(k)) ? Number(valore(k)) : null);
  return (
    <>
      <Testata titolo={tx('Alert')} sotto={tx('Gli annunci trovati dalle tue ricerche, su tutti i marketplace')}>
        {io.nuovi > 0 && <Bottone icona={CheckCheck} carica={occupato === 'visti'} onClick={() => void fai('visti', async () => { await api('/trovati/visti', 'POST', {}); aggiorna('/trovati', '/io', '/dashboard'); })}>{tx('Segna tutti come visti')}</Bottone>}
        <ComeVederli io={io} />
      </Testata>
      <div className="filtri">
        {/* La linguetta degli urgenti c'è solo quando serve. */}
        <Linguette nome={tx('Quali annunci')} voci={VISTE.filter((v) => v.id !== 'urgenti' || io.urgenti > 0 || vista === 'urgenti').map((v) => ({ ...v, ...(v.id === 'nuovi' && io.nuovi ? { numero: io.nuovi } : v.id === 'urgenti' && io.urgenti ? { numero: io.urgenti } : {}) }))} scelta={vista} cambia={(v) => metti('vista', v === 'avvisi' ? null : v)} />
      </div>
      <div className={`filtri filtri-cerca${aperti ? ' filtri-aperti' : ''}`}>
        <span className="cerca-piccolo"><Search size={17} aria-hidden="true" /><Testo type="search" aria-label={tx('Cerca nei titoli')} placeholder={tx('Cerca nei titoli')} value={testo} onChange={(e) => scrivi(e.target.value)} /></span>
        <select aria-label={tx('Ricerca')} className={valore('ricerca') ? '' : 'filtro-raro'} value={valore('ricerca')} onChange={(e) => metti('ricerca', e.target.value)}><option value="">{tx('Ogni ricerca')}</option>{ricerche?.voci.map((r) => <option key={r.id} value={r.id}>{r.titolo}</option>)}</select>
        <select aria-label={tx('Marketplace')} className={valore('fonte') ? '' : 'filtro-raro'} value={valore('fonte')} onChange={(e) => metti('fonte', e.target.value)}><option value="">{tx('Ogni marketplace')}</option>{FONTI.filter((f) => f !== 'wallapop').map((f) => <option key={f} value={f}>{NOME_FONTE[f]}</option>)}</select>
        <select aria-label={tx('Ordina')} value={valore('ordine') || 'recenti'} onChange={(e) => metti('ordine', e.target.value === 'recenti' ? null : e.target.value)}>{ORDINI.map((o) => <option key={o.id} value={o.id}>{tx(o.nome)}</option>)}</select>
        <Bottone piccolo tono="lieve" icona={SlidersHorizontal} aria-expanded={aperti} onClick={() => apriFiltri(!aperti)}>{ric('Altri filtri{0}', attivi.filter((k) => !['testo', 'ricerca', 'fonte'].includes(k)).length ? ` (${attivi.filter((k) => !['testo', 'ricerca', 'fonte'].includes(k)).length})` : '')}</Bottone>
        {attivi.length > 0 && <Bottone piccolo tono="lieve" icona={X} onClick={togliTutti}>{tx('Togli i filtri')}</Bottone>}
      </div>
      {aperti && (
        <div className="filtri filtri-altri">
          <select aria-label={tx('Gruppo')} value={valore('gruppo')} onChange={(e) => metti('gruppo', e.target.value)}><option value="">{tx('Ogni gruppo')}</option>{gruppi?.voci.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}</select>
          <select aria-label={tx('Priorità')} value={valore('priorita')} onChange={(e) => metti('priorita', e.target.value)}><option value="">{tx('Ogni priorità')}</option><option value="alta">{tx('Priorità alta')}</option><option value="media">{tx('Priorità media')}</option><option value="bassa">{tx('Priorità bassa')}</option></select>
          <select aria-label={tx('Stato')} value={valore('stato')} onChange={(e) => metti('stato', e.target.value)}><option value="">{tx('Ogni stato')}</option><option value="nuovo">{tx('Nuovi')}</option><option value="visto">{tx('Già visti')}</option><option value="preferito">{tx('Preferiti')}</option><option value="da_valutare">{tx('Da valutare')}</option><option value="contattato">{tx('Contattati')}</option><option value="ribassato">{tx('Scesi di prezzo')}</option><option value="non_disponibile">{tx('Non più disponibili')}</option></select>
          <select aria-label={tx('Etichetta')} value={valore('tag')} onChange={(e) => metti('tag', e.target.value)}><option value="">{tx('Ogni etichetta')}</option>{etichette?.voci.map((t) => <option key={t} value={t}>{t}</option>)}</select>
          <span className="prezzi-filtro"><Euro id="filtro-da" valore={centesimi('prezzoDa')} segnaposto={tx('Da')} cambia={(c) => metti('prezzoDa', c === null ? null : String(c))} /><Euro id="filtro-a" valore={centesimi('prezzoA')} segnaposto={tx('Fino a')} cambia={(c) => metti('prezzoA', c === null ? null : String(c))} /></span>
          <label className="spunta-piccola">{ric('<0/>Solo prezzi bassi', <input type="checkbox" checked={valore('occasioni') === '1'} onChange={(e) => metti('occasioni', e.target.checked ? '1' : null)} />)}</label>
        </div>
      )}
      <Elenco filtro={filtro} apri={apri} compatto={io.aspetto.annunci === 'elenco'} vuoto={<Vuoto icona={Bell} titolo={attivi.length ? tx('Nessun annuncio con questi filtri') : tx(VUOTO[vista][0])}><p>{attivi.length ? tx('Prova a togliere qualche filtro.') : tx(VUOTO[vista][1])}</p>{attivi.length > 0 && <Bottone onClick={togliTutti}>{tx('Togli i filtri')}</Bottone>}</Vuoto>} />
      <p className="esporta tenue">{ric('<0/>Esporta questo elenco: <1>CSV</1> · <2>Excel</2> · <3>JSON</3><4>Senza eBay: la sua licenza non permette di esportarne i dati.</4>', <Download size={16} aria-hidden="true" />, <a href={esporta('csv')} download />, <a href={esporta('xlsx')} download />, <a href={esporta('json')} download />, <span />)}</p>
    </>
  );
}

/** Schede grandi o righe strette: la scelta vale su ogni dispositivo. */
function ComeVederli({ io }: { io: Io }) {
  const di = useMessaggi();
  return <Segmenti nome={tx('Come vedere gli annunci')} scelta={io.aspetto.annunci} cambia={(annunci) => void salvaAspetto({ aspetto: { ...io.aspetto, annunci } }).catch((e: Error) => di(e.message, { male: true }))} voci={[{ id: 'griglia', nome: tx('Schede'), icona: <LayoutGrid size={16} aria-hidden="true" /> }, { id: 'elenco', nome: tx('Righe'), icona: <List size={16} aria-hidden="true" /> }]} />;
}

/** Aggiunge un annuncio dal suo indirizzo, senza nessuna ricerca. */
function SeguiDaLink({ apri }: { apri: (t: Trovato) => void }) {
  const { occupato, fai } = useAzione();
  const [link, scrivi] = useState('');
  return (
    <form className="segui-link" onSubmit={(e) => { e.preventDefault(); if (link.trim()) void fai('segui', async () => { const r = await api<{ id: string }>('/seguiti', 'POST', { link: link.trim() }); scrivi(''); aggiorna('/trovati', '/dashboard'); apri({ id: r.id } as Trovato); }, tx('Aggiunto: titolo, prezzo e foto arrivano al prossimo sguardo')); }}>
      <Link2 size={18} aria-hidden="true" />
      <input className="testo" type="text" inputMode="url" aria-label={tx('Link di un annuncio da seguire')} placeholder={tx('Incolla il link di un annuncio di Vinted, eBay o Subito')} value={link} onChange={(e) => scrivi(e.target.value)} />
      <Bottone tono="primo" type="submit" disabled={!link.trim()} carica={occupato === 'segui'}>{tx('Segui')}</Bottone>
    </form>
  );
}

const FILTRI_SEGUITI = [{ id: '', nome: k('Tutti') }, { id: 'ribassato', nome: k('Scesi di prezzo') }, { id: 'da_valutare', nome: k('Da valutare') }, { id: 'contattato', nome: k('Contattati') }, { id: 'non_disponibile', nome: k('Non più disponibili') }] as const;

export function Watchlist({ io, apri }: { io: Io; apri: (t: Trovato) => void }) {
  const { cerca } = usePercorso();
  const stato = FILTRI_SEGUITI.find((f) => f.id === cerca.get('stato'))?.id ?? '';
  const ordine = cerca.get('ordine') ?? 'recenti';
  return (
    <>
      <Testata titolo={tx('Watchlist')} sotto={tx('Gli annunci che segui, anche senza una ricerca. Una volta al giorno controllo prezzo e disponibilità, e ti avviso se scende.')}><ComeVederli io={io} /></Testata>
      <SeguiDaLink apri={apri} />
      <div className="filtri">
        <Linguette nome={tx('Quali annunci')} voci={FILTRI_SEGUITI.map((f) => ({ id: f.id, nome: f.nome }))} scelta={stato} cambia={(v) => vai(conParametri({ stato: v || null }), true)} />
        <select aria-label={tx('Ordina')} value={ordine} onChange={(e) => vai(conParametri({ ordine: e.target.value === 'recenti' ? null : e.target.value }), true)}>{ORDINI.map((o) => <option key={o.id} value={o.id}>{tx(o.nome)}</option>)}</select>
      </div>
      <Elenco filtro={{ vista: 'preferiti', ...(stato ? { stato } : {}), ...(ordine !== 'recenti' ? { ordine } : {}) }} apri={apri} compatto={io.aspetto.annunci === 'elenco'}
        vuoto={<Vuoto icona={Star} titolo={stato ? tx('Nessun annuncio così') : tx('La watchlist è vuota')}><p>{stato ? tx('Prova con «Tutti».') : ric('Tocca «Salva» su un annuncio, o incolla qui sopra il suo link: controllo io se scende di prezzo o se viene venduto. <0>Vai agli alert</0>', <Vai a="/alert" />)}</p></Vuoto>} />
      <p className="esporta tenue">{ric('<0/>Esporta la watchlist: <1>CSV</1> · <2>Excel</2> · <3>JSON</3>', <Download size={16} aria-hidden="true" />, <a href="/api/trovati/esporta?vista=preferiti&formato=csv" download />, <a href="/api/trovati/esporta?vista=preferiti&formato=xlsx" download />, <a href="/api/trovati/esporta?vista=preferiti&formato=json" download />)}</p>
    </>
  );
}
