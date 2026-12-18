import { ArrowLeft, BellOff, Copy, FolderInput, History, Link2, Pause, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { descriviQuando } from '../../condiviso/orari.ts';
import { linkMercato, richiesteDi } from '../../condiviso/richieste.ts';
import { NOME_FONTE, type Spec } from '../../condiviso/tipi.ts';
import { Foto } from '../componenti/annuncio.tsx';
import { Attesa, Bottone, Finestra, Guasto, Interruttore, Linguette, Vuoto, useAzione } from '../componenti/base.tsx';
import { ordinaPerNovita } from '../componenti/cerca.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { Elenco } from '../componenti/elenco.tsx';
import { MarchioMercato, regoleMercato } from '../componenti/mercati.tsx';
import { fa, quanti, tra } from '../date.ts';
import { conParametri, usePercorso, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import { regole } from '../riassunto.ts';
import type { Gruppo, Ricerca, Trovato } from '../tipi.ts';

/** Cosa sta succedendo a questa ricerca, in una riga. */
export function situazione(r: Ricerca): string {
  if (r.stato === 'pausa') return 'In pausa';
  if (r.problema) return r.problema;
  if (!richiesteDi(r.spec).length) return r.spec.fonti.includes('subito') ? 'Aspetta gli avvisi email di Subito' : 'Solo link: la guardi tu';
  if (!r.ultimo) return 'Prima lettura tra poco';
  return `Ultimo controllo ${fa(r.ultimo)}${r.prossimo ? `, prossimo ${tra(r.prossimo)}` : ''}`;
}

const cambia = async (r: Ricerca, stato: 'attiva' | 'pausa'): Promise<void> => { await api(`/ricerche/${r.id}/stato`, 'POST', { stato }); aggiorna('/ricerche', '/dashboard'); };

function Riga({ r, scelta, scegli }: { r: Ricerca; scelta: boolean; scegli: (si: boolean) => void }) {
  const { occupato, fai } = useAzione();
  return (
    <li className={`ricerca${r.stato === 'pausa' ? ' ricerca-ferma' : ''}${scelta ? ' ricerca-scelta' : ''}`}>
      <input type="checkbox" className="ricerca-spunta" aria-label={`Scegli ${r.titolo}`} checked={scelta} onChange={(e) => scegli(e.target.checked)} />
      <Vai a={`/ricerche/${r.id}`} className="ricerca-link">
        <Foto src={r.foto} />
        <span className="ricerca-testi">
          <strong>{r.nuovi > 0 && <b className="piu">+{r.nuovi}<span className="solo-voce"> nuovi, </span></b>}{r.titolo}</strong>
          <span className="ricerca-mercati">{r.spec.fonti.map((f) => <MarchioMercato key={f} fonte={f} piccolo />)}{!r.notifiche && <span className="chip"><BellOff size={12} aria-hidden="true" />Senza avvisi</span>}</span>
          <span className="ricerca-regole">{[r.spec.nome && r.spec.nome !== r.titolo ? `«${r.spec.nome}»` : '', ...regole(r.spec, r.filtri)].filter(Boolean).join(', ')}</span>
          <small className={r.problema ? 'testo-male' : ''}>{situazione(r)}</small>
        </span>
        <span className="ricerca-numero"><strong>{r.trovati}</strong><small>{r.trovati === 1 ? 'trovato' : 'trovati'}</small></span>
      </Vai>
      <Interruttore nome={`${r.titolo} attiva`} acceso={r.stato === 'attiva'} disabled={occupato !== null} cambia={(si) => void fai('s', () => cambia(r, si ? 'attiva' : 'pausa'), si ? 'Ricerca riattivata' : 'Ricerca in pausa')} />
    </li>
  );
}

/** Le azioni sulle ricerche scelte: pausa, ripresa, gruppo, avvisi, eliminazione. */
function BarraAzioni({ ids, gruppi, finito }: { ids: string[]; gruppi: Gruppo[]; finito: () => void }) {
  const { occupato, fai } = useAzione();
  const [elimina, chiedi] = useState(false);
  const azione = (azione: string, bene: string, gruppo?: string | null): void => void fai(azione, async () => {
    await api('/ricerche/azioni', 'POST', { ids, azione, gruppo });
    aggiorna();
    finito();
  }, bene);
  return (
    <div className="barra-azioni" role="toolbar" aria-label="Azioni sulle ricerche scelte">
      <strong>{quanti(ids.length, 'scelta', 'scelte')}</strong>
      <Bottone piccolo icona={Pause} carica={occupato === 'pausa'} onClick={() => azione('pausa', 'Ricerche in pausa')}>Pausa</Bottone>
      <Bottone piccolo icona={Play} carica={occupato === 'riprendi'} onClick={() => azione('riprendi', 'Ricerche riattivate')}>Riattiva</Bottone>
      <label className="con-icona sposta"><FolderInput size={16} aria-hidden="true" /><select aria-label="Sposta nel gruppo" value="" onChange={(e) => azione('gruppo', 'Ricerche spostate', e.target.value === '-' ? null : e.target.value)}>
        <option value="" disabled>Sposta in…</option><option value="-">Nessun gruppo</option>{gruppi.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
      </select></label>
      <Bottone piccolo icona={BellOff} carica={occupato === 'avvisi_no'} onClick={() => azione('avvisi_no', 'Avvisi spenti')}>Spegni avvisi</Bottone>
      <Bottone piccolo carica={occupato === 'avvisi_si'} onClick={() => azione('avvisi_si', 'Avvisi accesi')}>Accendi avvisi</Bottone>
      <Bottone piccolo tono="pericolo" icona={Trash2} onClick={() => chiedi(true)}>Elimina</Bottone>
      <Bottone piccolo tono="lieve" onClick={finito}>Annulla</Bottone>
      {elimina && <Finestra titolo="Elimina le ricerche" chiudi={() => chiedi(false)} piede={<><Bottone onClick={() => chiedi(false)}>Annulla</Bottone><Bottone tono="pericolo" icona={Trash2} carica={occupato === 'elimina'} onClick={() => azione('elimina', 'Ricerche eliminate')}>Elimina {ids.length}</Bottone></>}>
        <p>Elimino {quanti(ids.length, 'ricerca', 'ricerche')} e gli annunci trovati, compresi quelli salvati nei preferiti da queste ricerche. Non si può annullare.</p>
      </Finestra>}
    </div>
  );
}

function Gruppi({ voci }: { voci: Gruppo[] }) {
  const { occupato, fai } = useAzione();
  const [nome, scrivi] = useState('');
  const [rinomina, mettiRinomina] = useState<{ id: string; nome: string } | null>(null);
  return (
    <div className="gruppi-gestione">
      <form className="con-azione" onSubmit={(e) => { e.preventDefault(); if (nome.trim()) void fai('nuovo', async () => { await api('/gruppi', 'POST', { nome }); scrivi(''); aggiorna('/gruppi', '/ricerche'); }, 'Gruppo creato'); }}>
        <input className="testo" aria-label="Nome del nuovo gruppo" placeholder="Nuovo gruppo" maxLength={60} value={nome} onChange={(e) => scrivi(e.target.value)} />
        <Bottone piccolo type="submit" disabled={!nome.trim()} carica={occupato === 'nuovo'}>Crea</Bottone>
      </form>
      <ul>{voci.map((g) => <li key={g.id}>
        {rinomina?.id === g.id
          ? <form className="con-azione" onSubmit={(e) => { e.preventDefault(); void fai('rin', async () => { await api(`/gruppi/${g.id}`, 'PUT', { nome: rinomina.nome }); mettiRinomina(null); aggiorna('/gruppi', '/ricerche'); }, 'Gruppo rinominato'); }}>
              <input className="testo" aria-label="Nuovo nome" autoFocus maxLength={60} value={rinomina.nome} onChange={(e) => mettiRinomina({ id: g.id, nome: e.target.value })} />
              <Bottone piccolo type="submit" carica={occupato === 'rin'}>Salva</Bottone><Bottone piccolo tono="lieve" onClick={() => mettiRinomina(null)}>Annulla</Bottone>
            </form>
          : <><span>{g.nome} <small className="tenue">{quanti(g.ricerche, 'ricerca', 'ricerche')}</small></span>
              <Bottone piccolo tono="lieve" onClick={() => mettiRinomina({ id: g.id, nome: g.nome })}>Rinomina</Bottone>
              <Bottone piccolo tono="lieve" carica={occupato === g.id} onClick={() => void fai(g.id, async () => { await api(`/gruppi/${g.id}`, 'DELETE'); aggiorna('/gruppi', '/ricerche'); }, 'Gruppo eliminato: le ricerche restano')}>Elimina</Bottone></>}
      </li>)}</ul>
    </div>
  );
}

export function Ricerche({ nuova }: { nuova: (p?: Partial<Spec>) => void }) {
  const { dati, errore, ricarica } = useDati<{ voci: Ricerca[] }>('/ricerche', 30_000);
  const { dati: gruppi } = useDati<{ voci: Gruppo[] }>('/gruppi');
  const [scelte, scegli] = useState<string[]>([]);
  const [gestisci, mettiGestisci] = useState(false);
  const voci = ordinaPerNovita(dati?.voci ?? []);
  const attive = voci.filter((r) => r.stato === 'attiva').length;
  // In gruppi, nell'ordine dei gruppi; senza gruppo in fondo.
  const per = new Map<string, { nome: string; voci: Ricerca[] }>();
  for (const g of gruppi?.voci ?? []) per.set(g.id, { nome: g.nome, voci: [] });
  for (const r of voci) {
    const k = r.gruppo?.id ?? '';
    if (!per.has(k)) per.set(k, { nome: r.gruppo?.nome ?? 'Senza gruppo', voci: [] });
    per.get(k)!.voci.push(r);
  }
  const blocchi = [...per.entries()].filter(([k, b]) => b.voci.length && k !== '').concat(per.get('')?.voci.length ? [['', per.get('')!]] : []);
  const conGruppi = blocchi.length > 1 || (blocchi[0] && blocchi[0][0] !== '');
  const tutte = voci.length > 0 && scelte.length === voci.length;
  return (
    <>
      <Testata titolo="Ricerche" sotto={dati && voci.length ? `${quanti(attive, 'attiva', 'attive')}${voci.length > attive ? `, ${voci.length - attive} in pausa` : ''}` : undefined}>
        <Bottone tono="lieve" onClick={() => mettiGestisci(!gestisci)} aria-expanded={gestisci}>Gruppi</Bottone>
        <Bottone tono="primo" icona={Plus} onClick={() => nuova()}>Nuova ricerca</Bottone>
      </Testata>
      {gestisci && <Gruppi voci={gruppi?.voci ?? []} />}
      {voci.length > 1 && <label className="spunta-piccola scegli-tutte"><input type="checkbox" checked={tutte} onChange={(e) => scegli(e.target.checked ? voci.map((r) => r.id) : [])} />Scegli tutte</label>}
      {scelte.length > 0 && <BarraAzioni ids={scelte} gruppi={gruppi?.voci ?? []} finito={() => scegli([])} />}
      {!dati ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} alta />)
        : voci.length ? blocchi.map(([k, b]) => (
          <section key={k || 'senza'} className="blocco-gruppo" aria-label={b.nome}>
            {conGruppi && <h2 className="gruppo-titolo">{b.nome}<small>{b.voci.length}</small></h2>}
            <ul className="ricerche">{b.voci.map((r) => <Riga key={r.id} r={r} scelta={scelte.includes(r.id)} scegli={(si) => scegli((v) => (si ? [...v, r.id] : v.filter((x) => x !== r.id)))} />)}</ul>
          </section>
        ))
          : <Vuoto icona={Search} titolo="Ancora nessuna ricerca"><p>Scrivi cosa cerchi, scegli i marketplace, guarda l'anteprima e attivala. Da quel momento controllo io.</p><Bottone tono="primo" icona={Plus} onClick={() => nuova()}>Nuova ricerca</Bottone></Vuoto>}
    </>
  );
}

function Storico({ id }: { id: string }) {
  const { dati, errore, ricarica } = useDati<{ voci: { quando: string; cosa: string[] }[] }>(`/ricerche/${id}/modifiche`);
  if (!dati) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={2} />;
  return <ol className="storico">{dati.voci.map((v) => <li key={`${v.quando}${v.cosa[0]}`}><time dateTime={v.quando}>{fa(v.quando)}</time><span>{v.cosa.join(' · ')}</span></li>)}</ol>;
}

const VISTE = [{ id: 'avvisi', nome: 'Trovati' }, { id: 'controllare', nome: 'Da controllare' }, { id: 'scartati', nome: 'Scartati' }] as const;

export function PaginaRicerca({ id, modifica, apri }: { id: string; modifica: (r: Ricerca) => void; apri: (t: Trovato) => void }) {
  const { dati: r, errore, ricarica } = useDati<Ricerca>(`/ricerche/${id}`, 15_000);
  const { cerca } = usePercorso();
  const vista = VISTE.find((v) => v.id === cerca.get('vista'))?.id ?? 'avvisi';
  const { occupato, fai } = useAzione();
  const [elimina, chiediElimina] = useState(false);
  const [storico, mostraStorico] = useState(false);
  // Quanti erano nuovi all'apertura: il numero resta a schermo anche dopo averli segnati come visti.
  const [erano, imposta] = useState<{ id: string; n: number } | null>(null);
  const nuovi = r?.nuovi ?? 0;
  if (r && (erano?.id !== id || nuovi > erano.n)) imposta({ id, n: nuovi });

  // Aprire una ricerca azzera il suo «+N»: ma solo dopo averla guardata un momento.
  useEffect(() => {
    if (!nuovi) return undefined;
    const t = setTimeout(() => { api(`/ricerche/${id}/vista`, 'POST', {}).then(() => aggiorna('/ricerche', '/io', '/dashboard'), () => {}); }, 2500);
    return () => clearTimeout(t);
  }, [id, nuovi]);

  if (!r) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} alta />;
  const leggibili = richiesteDi(r.spec);
  return (
    <>
      <Vai a="/ricerche" className="indietro"><ArrowLeft size={18} aria-hidden="true" />Ricerche</Vai>
      <Testata titolo={r.titolo} sotto={<>{erano && erano.id === id && erano.n > 0 && <b className="piu">+{erano.n} {erano.n === 1 ? 'nuovo' : 'nuovi'}</b>}{r.gruppo && <span className="chip">{r.gruppo.nome}</span>}<span className={r.problema ? 'testo-male' : ''}>{situazione(r)}</span></>}>
        <Bottone icona={Pencil} onClick={() => modifica(r)}>Modifica</Bottone>
        <Bottone icona={r.stato === 'attiva' ? Pause : Play} carica={occupato === 'stato'} onClick={() => void fai('stato', () => cambia(r, r.stato === 'attiva' ? 'pausa' : 'attiva'), r.stato === 'attiva' ? 'Ricerca in pausa' : 'Ricerca riattivata')}>{r.stato === 'attiva' ? 'Pausa' : 'Riattiva'}</Bottone>
        <Bottone icona={Copy} carica={occupato === 'copia'} onClick={() => void fai('copia', async () => { const c = await api<{ id: string }>(`/ricerche/${id}/duplica`, 'POST', {}); aggiorna('/ricerche'); vai(`/ricerche/${c.id}`); }, 'Copia creata, in pausa: modificala e attivala')}>Duplica</Bottone>
        <Bottone icona={Trash2} onClick={() => chiediElimina(true)}>Elimina</Bottone>
      </Testata>
      <div className="mercati-ricerca">
        {r.spec.fonti.map((f) => {
          const link = linkMercato(r.spec, f);
          const quando = r.perFonte[f];
          return (
            <div key={f} className="mercato-ricerca">
              <MarchioMercato fonte={f} />
              <span>{regoleMercato(r.spec, f).join(', ')}</span>
              <small className="tenue">{f === 'wallapop' ? 'Solo link' : f === 'subito' ? 'Dagli avvisi email' : quando ? `Controllato ${fa(quando)}` : 'Non ancora controllato'}</small>
              {link && <a href={link} target="_blank" rel="noreferrer noopener"><Link2 size={15} aria-hidden="true" />Apri su {NOME_FONTE[f]}</a>}
            </div>
          );
        })}
      </div>
      <ul className="etichette">
        {[...r.spec.altriNomi.map((n) => `anche «${n}»`), ...(r.spec.alternative.length ? [`una tra ${r.spec.alternative.join(', ')}`] : []),
          // Il prezzo sta già nei riquadri dei marketplace, con quello proprio di ognuno.
          ...regole(r.spec, r.filtri).filter((x) => !x.includes('€')), ...(leggibili.length ? [descriviQuando(r.ore, r.ogni)] : []), ...(r.notifiche ? [] : ['Avvisi spenti'])].map((v) => <li key={v}>{v}</li>)}
      </ul>
      {r.attese > 0 && <p className="nota">{quanti(r.attese, 'annuncio aspetta', 'annunci aspettano')} che legga la descrizione: lo faccio tra un giro e l'altro.</p>}
      {r.giri !== null && r.stato === 'attiva' && <p className="nota">Le ricerche attive chiedono più letture del massimo: per ora questa si guarda fino a {quanti(r.giri, 'volta', 'volte')} al giorno.</p>}
      {r.forsePersi && <p className="nota">Sono usciti più annunci di quanti ne stanno in una pagina: qualcuno potrebbe essermi sfuggito. Guarda più spesso o rendi la ricerca più precisa.</p>}
      <button type="button" className="apri-chiudi" aria-expanded={storico} onClick={() => mostraStorico(!storico)}><History size={16} aria-hidden="true" />Storico delle modifiche</button>
      {storico && <Storico id={id} />}
      <Linguette nome="Annunci" voci={VISTE.map((v) => ({ ...v, ...(v.id === 'avvisi' ? { numero: r.trovati } : v.id === 'controllare' ? { numero: r.controllare } : {}) }))} scelta={vista} cambia={(v) => vai(conParametri({ vista: v === 'avvisi' ? null : v }), true)} />
      <Elenco filtro={{ vista, ricerca: id }} apri={apri} conRicerca={false} vuoto={
        <Vuoto icona={Search} titolo={vista === 'avvisi' ? 'Ancora niente' : 'Niente qui'}>
          <p>{vista === 'avvisi' ? (r.stato === 'pausa' ? 'La ricerca è in pausa: riattivala per continuare a guardare.' : 'Continuo a guardare negli orari scelti e ti avviso quando esce.') : vista === 'controllare' ? 'Gli annunci su cui ho un dubbio finiscono qui, senza avviso.' : 'Gli annunci scartati restano qui sette giorni, con il motivo.'}</p>
        </Vuoto>} />
      {elimina && <Finestra titolo="Elimina la ricerca" chiudi={() => chiediElimina(false)} piede={<><Bottone onClick={() => chiediElimina(false)}>Annulla</Bottone><Bottone tono="pericolo" icona={Trash2} carica={occupato === 'elimina'} onClick={() => void fai('elimina', async () => { await api(`/ricerche/${id}`, 'DELETE'); aggiorna(); vai('/ricerche', true); }, 'Ricerca eliminata')}>Elimina</Bottone></>}>
        <p>Elimino «{r.titolo}» e gli annunci trovati, compresi quelli salvati nei preferiti da questa ricerca. Non si può annullare.</p>
      </Finestra>}
    </>
  );
}
