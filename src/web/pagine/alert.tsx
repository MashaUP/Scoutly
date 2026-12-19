import { Bell, CheckCheck, Download, Heart, Search, SlidersHorizontal, X } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import { Bottone, Euro, Linguette, Testo, Vuoto, useAzione } from '../componenti/base.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { Elenco } from '../componenti/elenco.tsx';
import { NOME_FONTE, FONTI } from '../../condiviso/tipi.ts';
import { conParametri, usePercorso, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Gruppo, Io, Ricerca, Trovato } from '../tipi.ts';

const VISTE = [
  { id: 'nuovi', nome: 'Nuovi' }, { id: 'urgenti', nome: '🚨 Urgenti' }, { id: 'avvisi', nome: 'Tutti' }, { id: 'controllare', nome: 'Da controllare' }, { id: 'scartati', nome: 'Scartati' },
  { id: 'ignorati', nome: 'Ignorati' }, { id: 'acquistati', nome: 'Acquistati' },
] as const;
type Vista = (typeof VISTE)[number]['id'];
const VUOTO: Record<Vista, [string, string]> = {
  nuovi: ['Hai visto tutto', 'Quando esce qualcosa lo trovi qui, e dove hai scelto di farti avvisare.'],
  urgenti: ['Nessun urgente da guardare', 'Gli annunci urgenti delle tue ricerche restano qui finché non li apri.'],
  avvisi: ['Ancora nessun alert', 'Qui restano tutti gli annunci giusti trovati dalle tue ricerche.'],
  controllare: ['Niente da controllare', 'Gli annunci su cui ho un dubbio finiscono qui, senza avviso.'],
  scartati: ['Niente di scartato', 'Gli annunci scartati restano qui sette giorni, con il motivo.'],
  ignorati: ['Nessun annuncio ignorato', 'Con «Ignora» un annuncio sparisce dagli elenchi e non manda altri avvisi. Lo ritrovi qui.'],
  acquistati: ['Niente di acquistato', 'Segna «Acquistato» quello che hai comprato: resta qui come promemoria.'],
};
const ORDINI = [{ id: 'recenti', nome: 'Più recenti' }, { id: 'prezzo', nome: 'Prezzo crescente' }, { id: '-prezzo', nome: 'Prezzo decrescente' }, { id: 'pubblicazione', nome: 'Data di pubblicazione' }, { id: 'priorita', nome: 'Priorità' }] as const;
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
  const esporta = (formato: 'csv' | 'xlsx'): string => `/api/trovati/esporta?${new URLSearchParams({ ...filtro, formato })}`;
  const togliTutti = (): void => { scrivi(''); vai(conParametri(Object.fromEntries(CHIAVI.map((k) => [k, null]))), true); };
  const centesimi = (k: string): number | null => (/^\d+$/.test(valore(k)) ? Number(valore(k)) : null);
  return (
    <>
      <Testata titolo="Alert" sotto="Gli annunci trovati dalle tue ricerche, su tutti i marketplace">
        {io.nuovi > 0 && <Bottone icona={CheckCheck} carica={occupato === 'visti'} onClick={() => void fai('visti', async () => { await api('/trovati/visti', 'POST', {}); aggiorna('/trovati', '/io', '/dashboard'); })}>Segna tutti come visti</Bottone>}
      </Testata>
      <div className="filtri">
        {/* La linguetta degli urgenti c'è solo quando serve. */}
        <Linguette nome="Quali annunci" voci={VISTE.filter((v) => v.id !== 'urgenti' || io.urgenti > 0 || vista === 'urgenti').map((v) => ({ ...v, ...(v.id === 'nuovi' && io.nuovi ? { numero: io.nuovi } : v.id === 'urgenti' && io.urgenti ? { numero: io.urgenti } : {}) }))} scelta={vista} cambia={(v) => metti('vista', v === 'avvisi' ? null : v)} />
      </div>
      <div className="filtri filtri-cerca">
        <span className="cerca-piccolo"><Search size={17} aria-hidden="true" /><Testo type="search" aria-label="Cerca nei titoli" placeholder="Cerca nei titoli" value={testo} onChange={(e) => scrivi(e.target.value)} /></span>
        <select aria-label="Ricerca" value={valore('ricerca')} onChange={(e) => metti('ricerca', e.target.value)}><option value="">Ogni ricerca</option>{ricerche?.voci.map((r) => <option key={r.id} value={r.id}>{r.titolo}</option>)}</select>
        <select aria-label="Marketplace" value={valore('fonte')} onChange={(e) => metti('fonte', e.target.value)}><option value="">Ogni marketplace</option>{FONTI.filter((f) => f !== 'wallapop').map((f) => <option key={f} value={f}>{NOME_FONTE[f]}</option>)}</select>
        <select aria-label="Ordina" value={valore('ordine') || 'recenti'} onChange={(e) => metti('ordine', e.target.value === 'recenti' ? null : e.target.value)}>{ORDINI.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
        <Bottone piccolo tono="lieve" icona={SlidersHorizontal} aria-expanded={aperti} onClick={() => apriFiltri(!aperti)}>Altri filtri{attivi.filter((k) => !['testo', 'ricerca', 'fonte'].includes(k)).length ? ` (${attivi.filter((k) => !['testo', 'ricerca', 'fonte'].includes(k)).length})` : ''}</Bottone>
        {attivi.length > 0 && <Bottone piccolo tono="lieve" icona={X} onClick={togliTutti}>Togli i filtri</Bottone>}
      </div>
      {aperti && (
        <div className="filtri filtri-altri">
          <select aria-label="Gruppo" value={valore('gruppo')} onChange={(e) => metti('gruppo', e.target.value)}><option value="">Ogni gruppo</option>{gruppi?.voci.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}</select>
          <select aria-label="Priorità" value={valore('priorita')} onChange={(e) => metti('priorita', e.target.value)}><option value="">Ogni priorità</option><option value="alta">Priorità alta</option><option value="media">Priorità media</option><option value="bassa">Priorità bassa</option></select>
          <select aria-label="Stato" value={valore('stato')} onChange={(e) => metti('stato', e.target.value)}><option value="">Ogni stato</option><option value="nuovo">Nuovi</option><option value="visto">Già visti</option><option value="preferito">Preferiti</option><option value="non_disponibile">Non più disponibili</option></select>
          <select aria-label="Etichetta" value={valore('tag')} onChange={(e) => metti('tag', e.target.value)}><option value="">Ogni etichetta</option>{etichette?.voci.map((t) => <option key={t} value={t}>{t}</option>)}</select>
          <span className="prezzi-filtro"><Euro id="filtro-da" valore={centesimi('prezzoDa')} segnaposto="Da" cambia={(c) => metti('prezzoDa', c === null ? null : String(c))} /><Euro id="filtro-a" valore={centesimi('prezzoA')} segnaposto="A" cambia={(c) => metti('prezzoA', c === null ? null : String(c))} /></span>
          <label className="spunta-piccola"><input type="checkbox" checked={valore('occasioni') === '1'} onChange={(e) => metti('occasioni', e.target.checked ? '1' : null)} />Solo prezzi bassi</label>
        </div>
      )}
      <Elenco filtro={filtro} apri={apri} vuoto={<Vuoto icona={Bell} titolo={attivi.length ? 'Nessun annuncio con questi filtri' : VUOTO[vista][0]}><p>{attivi.length ? 'Prova a togliere qualche filtro.' : VUOTO[vista][1]}</p>{attivi.length > 0 && <Bottone onClick={togliTutti}>Togli i filtri</Bottone>}</Vuoto>} />
      <p className="esporta tenue">
        <Download size={16} aria-hidden="true" />Esporta questo elenco: <a href={esporta('csv')} download>CSV</a> · <a href={esporta('xlsx')} download>Excel</a>
        <span>Senza eBay: la sua licenza non permette di esportarne i dati.</span>
      </p>
    </>
  );
}

export function Preferiti({ apri }: { apri: (t: Trovato) => void }) {
  return (
    <>
      <Testata titolo="Preferiti" sotto="Gli annunci che hai salvato. Una volta al giorno controllo se sono ancora disponibili; se scendono di prezzo ti avviso." />
      <Elenco filtro={{ vista: 'preferiti' }} apri={apri} vuoto={<Vuoto icona={Heart} titolo="Nessun preferito"><p>Tocca «Salva» su un annuncio per ritrovarlo qui. <Vai a="/alert">Vai agli alert</Vai></p></Vuoto>} />
    </>
  );
}
