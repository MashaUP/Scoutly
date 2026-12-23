import { Archive, ArchiveRestore, ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, BellOff, ChevronsUp, Copy, FolderInput, History, Link2, ListPlus, Pause, Pencil, Play, Plus, RotateCcw, Search, Share2, Star, Trash2, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { descriviQuando } from '../../condiviso/orari.ts';
import { linkMercato, richiesteDi } from '../../condiviso/richieste.ts';
import { descriviUrgenza } from '../../condiviso/urgenza.ts';
import { NOME_FONTE, type Spec } from '../../condiviso/tipi.ts';
import { Foto } from '../componenti/annuncio.tsx';
import { Attesa, Bottone, Finestra, Guasto, Interruttore, Linguette, Vuoto, useAzione, useMessaggi } from '../componenti/base.tsx';
import { Condividi } from '../componenti/condividi.tsx';
import { Lista } from '../componenti/lista.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { Elenco } from '../componenti/elenco.tsx';
import { MarchioMercato, regoleMercato } from '../componenti/mercati.tsx';
import { dataIntera, fa, quanti, tra } from '../date.ts';
import { conParametri, usePercorso, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import { regole } from '../riassunto.ts';
import type { Gruppo, Io, Ricerca, Trovato } from '../tipi.ts';
import { Modelli } from '../componenti/modelli.tsx';
import { k, ric, tr, tx } from '../lingua.ts';

/** Cosa sta succedendo a questa ricerca, in una riga. */
export function situazione(r: Ricerca): string {
  if (r.stato === 'pausa') return tx('In pausa');
  if (r.problema) return tr(r.problema);
  if (!richiesteDi(r.spec).length) return tx('Solo link: la guardi tu');
  if (!r.ultimo) return tx('Prima lettura tra poco');
  return tx('Ultimo controllo {0}{1}', fa(r.ultimo), r.prossimo ? tx(', prossimo {0}', tra(r.prossimo)) : '');
}

const cambia = async (r: Ricerca, stato: 'attiva' | 'pausa'): Promise<void> => { await api(`/ricerche/${r.id}/stato`, 'POST', { stato }); aggiorna('/ricerche', '/dashboard'); };

const posto = (ordine: string[], id: string): number => { const i = ordine.indexOf(id); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };

/** Uno spostamento alla volta: se due salvataggi si incrociassero, l'ultimo potrebbe arrivare prima. */
let codaOrdine: Promise<unknown> = Promise.resolve();
const salvaOrdine = (ordine: string[], male: (e: Error) => void): void => {
  codaOrdine = codaOrdine.then(() => api('/ricerche/ordine', 'PUT', { ids: ordine })).then(() => aggiorna('/ricerche'), male);
};

/** In «Riordina»: le frecce per spostare una ricerca nel suo gruppo. `null` dove non si può andare oltre. */
type Sposta = { su: (() => void) | null; giu: (() => void) | null };

function Riga({ r, scelta, scegli, sposta }: { r: Ricerca; scelta: boolean; scegli: (si: boolean) => void; sposta?: Sposta }) {
  const { occupato, fai } = useAzione();
  return (
    <li className={`ricerca${r.stato === 'pausa' ? ' ricerca-ferma' : ''}${scelta ? ' ricerca-scelta' : ''}${sposta ? ' ricerca-riordina' : ''}`}>
      {!sposta && <input type="checkbox" className="ricerca-spunta" aria-label={tx('Scegli {0}', r.titolo)} checked={scelta} onChange={(e) => scegli(e.target.checked)} />}
      <Vai a={`/ricerche/${r.id}`} className="ricerca-link">
        <Foto src={r.foto} />
        <span className="ricerca-testi">
          <strong>{r.nuovi > 0 && <b className="piu">+{r.nuovi}<span className="solo-voce">{' '}{tx('nuovi,')}{' '}</span></b>}{r.titolo}</strong>
          <span className="ricerca-mercati">{r.spec.fonti.map((f) => <MarchioMercato key={f} fonte={f} piccolo />)}{!r.notifiche && <span className="chip">{ric('<0/>Senza avvisi', <BellOff size={12} aria-hidden="true" />)}</span>}{r.priorita > 0 && <span className="chip chip-attesa"><ChevronsUp size={12} aria-hidden="true" />{tx('Prima delle altre')}</span>}{r.collabora && <span className="chip"><Users size={12} aria-hidden="true" />{tx('In comune')}</span>}</span>
          <span className="ricerca-regole">{[r.spec.nome && r.spec.nome !== r.titolo ? `«${r.spec.nome}»` : '', ...regole(r.spec, r.filtri)].filter(Boolean).join(', ')}</span>
          <small className={r.problema ? 'testo-male' : ''}>{situazione(r)}</small>
        </span>
        <span className="ricerca-numero"><strong>{r.trovati}</strong><small>{r.trovati === 1 ? tx('trovato') : tx('trovati')}</small></span>
      </Vai>
      {sposta ? (
        <span className="ricerca-sposta">
          <button type="button" id={`su-${r.id}`} className="bottone bottone-secondo bottone-piccolo" aria-label={tx('Sposta più su «{0}»', r.titolo)} disabled={!sposta.su} onClick={() => sposta.su?.()}><ArrowUp size={18} aria-hidden="true" /></button>
          <button type="button" id={`giu-${r.id}`} className="bottone bottone-secondo bottone-piccolo" aria-label={tx('Sposta più giù «{0}»', r.titolo)} disabled={!sposta.giu} onClick={() => sposta.giu?.()}><ArrowDown size={18} aria-hidden="true" /></button>
        </span>
      ) : r.archiviata ? <Bottone piccolo icona={ArchiveRestore} carica={occupato === 'r'} onClick={() => void fai('r', async () => { await api(`/ricerche/${r.id}/archivio`, 'POST', { si: false }); aggiorna('/ricerche', '/dashboard'); }, tx('Ripresa, in pausa: riattivala quando vuoi'))}>{tx('Riprendi')}</Bottone> : <><button type="button" className={`icona-sola stella${r.preferita ? ' stella-si' : ''}`} aria-pressed={r.preferita} aria-label={r.preferita ? tx('Togli «{0}» dalle preferite', r.titolo) : tx('Metti «{0}» tra le preferite', r.titolo)} onClick={() => void fai('p', async () => { await api(`/ricerche/${r.id}`, 'PATCH', { preferita: !r.preferita }); aggiorna('/ricerche', '/dashboard'); })}><Star size={20} aria-hidden="true" /></button><Interruttore nome={tx('{0} attiva', r.titolo)} acceso={r.stato === 'attiva'} disabled={occupato !== null} cambia={(si) => void fai('s', () => cambia(r, si ? 'attiva' : 'pausa'), si ? tx('Ricerca riattivata') : tx('Ricerca in pausa'))} /></>}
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
    <div className="barra-azioni" role="toolbar" aria-label={tx('Azioni sulle ricerche scelte')}>
      <strong>{quanti(ids.length, 'scelta', 'scelte')}</strong>
      <Bottone piccolo icona={Pause} carica={occupato === 'pausa'} onClick={() => azione('pausa', tx('Ricerche in pausa'))}>{tx('Pausa')}</Bottone>
      <Bottone piccolo icona={Play} carica={occupato === 'riprendi'} onClick={() => azione('riprendi', tx('Ricerche riattivate'))}>{tx('Riattiva')}</Bottone>
      <label className="con-icona sposta"><FolderInput size={16} aria-hidden="true" /><select aria-label={tx('Sposta nel gruppo')} value="" onChange={(e) => azione('gruppo', tx('Ricerche spostate'), e.target.value === '-' ? null : e.target.value)}>
        <option value="" disabled>{tx('Sposta in…')}</option><option value="-">{tx('Nessun gruppo')}</option>{gruppi.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
      </select></label>
      <Bottone piccolo icona={BellOff} carica={occupato === 'avvisi_no'} onClick={() => azione('avvisi_no', tx('Avvisi spenti'))}>{tx('Spegni avvisi')}</Bottone>
      <Bottone piccolo carica={occupato === 'avvisi_si'} onClick={() => azione('avvisi_si', tx('Avvisi accesi'))}>{tx('Accendi avvisi')}</Bottone>
      <Bottone piccolo icona={Archive} carica={occupato === 'archivia'} onClick={() => azione('archivia', tx('Archiviate, in pausa'))}>{tx('Archivia')}</Bottone>
      <Bottone piccolo tono="pericolo" icona={Trash2} onClick={() => chiedi(true)}>{tx('Elimina')}</Bottone>
      <Bottone piccolo tono="lieve" onClick={finito}>{tx('Annulla')}</Bottone>
      {elimina && <Finestra titolo={tx('Elimina le ricerche')} chiudi={() => chiedi(false)} piede={<><Bottone onClick={() => chiedi(false)}>{tx('Annulla')}</Bottone><Bottone tono="pericolo" icona={Trash2} carica={occupato === 'elimina'} onClick={() => azione('elimina', tx('Nel cestino'))}>{ric('Elimina {0}', ids.length)}</Bottone></>}>
        <p>{ric('{0} nel cestino: da lì si riprendono com\'erano. Gli annunci salvati restano nella watchlist.', quanti(ids.length, '{0} ricerca va', '{0} ricerche vanno'))}</p>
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
      <form className="con-azione" onSubmit={(e) => { e.preventDefault(); if (nome.trim()) void fai('nuovo', async () => { await api('/gruppi', 'POST', { nome }); scrivi(''); aggiorna('/gruppi', '/ricerche'); }, tx('Gruppo creato')); }}>
        <input className="testo" aria-label={tx('Nome del nuovo gruppo')} placeholder={tx('Nuovo gruppo')} maxLength={60} value={nome} onChange={(e) => scrivi(e.target.value)} />
        <Bottone piccolo type="submit" disabled={!nome.trim()} carica={occupato === 'nuovo'}>{tx('Crea')}</Bottone>
      </form>
      <ul>{voci.map((g) => <li key={g.id}>
        {rinomina?.id === g.id
          ? <form className="con-azione" onSubmit={(e) => { e.preventDefault(); void fai('rin', async () => { await api(`/gruppi/${g.id}`, 'PUT', { nome: rinomina.nome }); mettiRinomina(null); aggiorna('/gruppi', '/ricerche'); }, tx('Gruppo rinominato')); }}>
              <input className="testo" aria-label={tx('Nuovo nome')} autoFocus maxLength={60} value={rinomina.nome} onChange={(e) => mettiRinomina({ id: g.id, nome: e.target.value })} />
              <Bottone piccolo type="submit" carica={occupato === 'rin'}>{tx('Salva')}</Bottone><Bottone piccolo tono="lieve" onClick={() => mettiRinomina(null)}>{tx('Annulla')}</Bottone>
            </form>
          : <><span>{g.nome} <small className="tenue">{quanti(g.ricerche, 'ricerca', 'ricerche')}</small></span>
              <Bottone piccolo tono="lieve" onClick={() => mettiRinomina({ id: g.id, nome: g.nome })}>{tx('Rinomina')}</Bottone>
              <Bottone piccolo tono="lieve" carica={occupato === g.id} onClick={() => void fai(g.id, async () => { await api(`/gruppi/${g.id}`, 'DELETE'); aggiorna('/gruppi', '/ricerche'); }, tx('Gruppo eliminato: le ricerche restano'))}>{tx('Elimina')}</Bottone></>}
      </li>)}</ul>
    </div>
  );
}

type Cestinata = { id: string; titolo: string; cestinataIl: string; sparisceIl: string; trovati: number };
function Cestino() {
  const { dati, errore, ricarica } = useDati<{ voci: Cestinata[] }>('/cestino');
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const [svuota, chiedi] = useState(false);
  if (!dati) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} />;
  if (!dati.voci.length) return <Vuoto icona={Trash2} titolo={tx('Il cestino è vuoto')}><p>{tx('Le ricerche eliminate restano qui per un po\', poi spariscono da sole: ognuna dice fino a quando.')}</p></Vuoto>;
  const dopo = (): void => aggiorna('/cestino', '/ricerche', '/dashboard', '/trovati');
  return (
    <section className="riquadro">
      <p className="tenue">{tx('Riprendi una ricerca e torna com\'era, con i suoi annunci: se era attiva ricomincia a guardare.')}</p>
      <ul className="verifiche">{dati.voci.map((v) => (
        <li key={v.id}><strong>{v.titolo}</strong><small className="tenue">{tx('eliminata {0}, sparisce il {1}', fa(v.cestinataIl), dataIntera(v.sparisceIl))}</small>
          <Bottone piccolo icona={RotateCcw} carica={occupato === v.id} onClick={() => void fai(v.id, async () => { const { stato } = await api<{ stato: string }>(`/cestino/${v.id}/riprendi`, 'POST', {}); dopo(); di(stato === 'attiva' ? tx('Ripresa: ricomincia a guardare') : tx('Ripresa, in pausa: riattivala quando vuoi')); })}>{tx('Riprendi')}</Bottone>
          <Bottone piccolo tono="lieve" icona={Trash2} carica={occupato === `x${v.id}`} onClick={() => void fai(`x${v.id}`, async () => { await api(`/cestino/${v.id}`, 'DELETE'); dopo(); }, tx('Eliminata per sempre'))}>{tx('Elimina per sempre')}</Bottone></li>
      ))}</ul>
      <span><Bottone piccolo icona={Trash2} onClick={() => chiedi(true)}>{tx('Svuota il cestino')}</Bottone></span>
      {svuota && <Finestra titolo={tx('Svuota il cestino')} chiudi={() => chiedi(false)} piede={<><Bottone onClick={() => chiedi(false)}>{tx('Annulla')}</Bottone><Bottone tono="pericolo" icona={Trash2} carica={occupato === 'tutto'} onClick={() => void fai('tutto', async () => { await api('/cestino', 'DELETE'); chiedi(false); dopo(); }, tx('Cestino svuotato'))}>{tx('Svuota')}</Bottone></>}><p>{tx('Le {0} ricerche nel cestino spariscono per sempre, con gli annunci trovati. Quelli salvati restano nella watchlist.', dati.voci.length)}</p></Finestra>}
    </section>
  );
}

type Link = { id: string; tipo: 'ricerca' | 'collabora' | 'annuncio'; ruolo: string | null; nota: string | null; creataIl: string; scadeIl: string; revocataIl: string | null; usata: number; titolo: string };
function Condivisioni() {
  const { dati, errore, ricarica } = useDati<{ voci: Link[] }>('/condivisioni');
  const { occupato, fai } = useAzione();
  if (!dati) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} />;
  if (!dati.voci.length) return <Vuoto icona={Share2} titolo={tx('Nessun link attivo')}><p>{tx('Apri una ricerca o un annuncio e scegli «Condividi»: chi riceve il link lo apre con il suo conto di Scoutly.')}</p></Vuoto>;
  return (
    <section className="riquadro"><ul className="verifiche">{dati.voci.map((v) => (
      <li key={v.id}><strong>{v.titolo}</strong><small className="tenue">{[v.tipo === 'collabora' ? (v.ruolo === 'editore' ? tx('In comune, possono modificare') : tx('In comune, solo da seguire')) : v.tipo === 'ricerca' ? tx('Copia della ricerca') : tx('Annuncio'), v.usata ? quanti(v.usata, 'usato {0} volta', 'usato {0} volte') : tx('non ancora usato'), v.revocataIl ? tx('revocato') : tx('vale fino al {0}', dataIntera(v.scadeIl))].join(' · ')}</small>
        {!v.revocataIl && <Bottone piccolo carica={occupato === v.id} onClick={() => void fai(v.id, async () => { await api(`/condivisioni/${v.id}`, 'DELETE'); aggiorna('/condivisioni'); }, tx('Link chiuso: non si può più usare'))}>{tx('Revoca')}</Bottone>}</li>
    ))}</ul></section>
  );
}

const PARTI = [{ id: 'tutte', nome: k('Ricerche') }, { id: 'archiviate', nome: k('Archiviate') }, { id: 'cestino', nome: k('Cestino') }, { id: 'condivisioni', nome: k('Condivisioni') }] as const;

export function Ricerche({ io, nuova }: { io: Io; nuova: (p?: Partial<Spec>) => void }) {
  const { cerca } = usePercorso();
  const parte = PARTI.find((p) => p.id === cerca.get('parte'))?.id ?? 'tutte';
  const [lista, mostraLista] = useState(false);
  const { dati, errore, ricarica } = useDati<{ voci: Ricerca[] }>('/ricerche', 30_000);
  const { dati: gruppi } = useDati<{ voci: Gruppo[] }>('/gruppi');
  const [scelte, scegli] = useState<string[]>([]);
  const [gestisci, mettiGestisci] = useState(false);
  const [riordina, mettiRiordina] = useState(false);
  // L'ordine appena scelto qui vale finché il server manda ancora quello di prima (`base`); poi vale il server.
  const [mio, mettiMio] = useState<{ ordine: string[]; base: string } | null>(null);
  const [annuncio, mettiAnnuncio] = useState('');
  const di = useMessaggi();
  const dalServer = (dati?.voci ?? []).filter((r) => r.archiviata === (parte === 'archiviate'));
  const archiviate = (dati?.voci ?? []).filter((r) => r.archiviata).length;
  const idsServer = dalServer.map((r) => r.id).join();
  const voci = mio && mio.base === idsServer ? [...dalServer].sort((a, b) => posto(mio.ordine, a.id) - posto(mio.ordine, b.id)) : dalServer;
  const attive = voci.filter((r) => r.stato === 'attiva').length;
  // In gruppi, nell'ordine dei gruppi; senza gruppo in fondo.
  const per = new Map<string, { nome: string; voci: Ricerca[] }>();
  for (const g of gruppi?.voci ?? []) per.set(g.id, { nome: g.nome, voci: [] });
  for (const r of voci) {
    const k = r.gruppo?.id ?? '';
    if (!per.has(k)) per.set(k, { nome: r.gruppo?.nome ?? tx('Senza gruppo'), voci: [] });
    per.get(k)!.voci.push(r);
  }
  const blocchi = [...per.entries()].filter(([k, b]) => b.voci.length && k !== '').concat(per.get('')?.voci.length ? [['', per.get('')!]] : []);
  const conGruppi = blocchi.length > 1 || (blocchi[0] && blocchi[0][0] !== '');
  const tutte = voci.length > 0 && scelte.length === voci.length;
  // Una ricerca si sposta solo tra quelle del suo gruppo; l'ordine si salva subito, uno spostamento alla volta.
  const spostaDi = (b: Ricerca[], i: number): Sposta => {
    const vai2 = (verso: -1 | 1): (() => void) | null => {
      const altra = b[i + verso];
      if (!altra) return null;
      return () => {
        const ordine = voci.map((x) => x.id);
        const a = ordine.indexOf(b[i]!.id);
        const z = ordine.indexOf(altra.id);
        [ordine[a], ordine[z]] = [ordine[z]!, ordine[a]!];
        mettiMio({ ordine, base: idsServer });
        mettiAnnuncio(tx('«{0}» ora è {1}ª di {2}', b[i]!.titolo, i + verso + 1, b.length));
        salvaOrdine(ordine, (e) => { di(e.message, { male: true }); mettiMio(null); });
        // Il pulsante resta sotto il dito (e sotto la tastiera) anche dopo lo spostamento.
        requestAnimationFrame(() => document.getElementById(`${verso < 0 ? 'su' : 'giu'}-${b[i]!.id}`)?.focus());
      };
    };
    return { su: vai2(-1), giu: vai2(1) };
  };
  return (
    <>
      <Testata titolo={tx('Ricerche')} sotto={dati && voci.length ? `${quanti(attive, 'attiva', 'attive')}${voci.length > attive ? tx(', {0} in pausa', voci.length - attive) : ''}` : undefined}>
        {voci.length > 1 && <Bottone tono={riordina ? 'primo' : 'lieve'} icona={ArrowUpDown} aria-pressed={riordina} onClick={() => mettiRiordina(!riordina)}>{riordina ? tx('Fatto') : tx('Riordina')}</Bottone>}
        <Bottone tono="lieve" onClick={() => mettiGestisci(!gestisci)} aria-expanded={gestisci}>{tx('Gruppi')}</Bottone>
        <Bottone icona={ListPlus} onClick={() => mostraLista(true)}>{tx('Da una lista')}</Bottone>
        <Bottone tono="primo" icona={Plus} onClick={() => nuova()}>{tx('Nuova ricerca')}</Bottone>
      </Testata>
      <Linguette nome={tx('Quali ricerche')} voci={PARTI.filter((p) => p.id !== 'condivisioni' || io.bandiere.condivisioni).map((p) => ({ ...p, ...(p.id === 'archiviate' && archiviate ? { numero: archiviate } : {}) }))} scelta={parte} cambia={(p) => { scegli([]); vai(conParametri({ parte: p === 'tutte' ? null : p }), true); }} />
      {gestisci && <Gruppi voci={gruppi?.voci ?? []} />}
      {lista && <Lista chiudi={() => mostraLista(false)} />}
      {parte === 'cestino' ? <Cestino /> : parte === 'condivisioni' ? <Condivisioni /> : <>
      {riordina && <p className="nota">{tx('Sposta le ricerche con le frecce: l\'ordine si salva subito e vale anche sugli altri dispositivi.')}</p>}
      <p className="solo-voce" aria-live="polite">{annuncio}</p>
      {voci.length > 1 && !riordina && <label className="spunta-piccola scegli-tutte">{ric('<0/>Scegli tutte', <input type="checkbox" checked={tutte} onChange={(e) => scegli(e.target.checked ? voci.map((r) => r.id) : [])} />)}</label>}
      {scelte.length > 0 && <BarraAzioni ids={scelte} gruppi={gruppi?.voci ?? []} finito={() => scegli([])} />}
      {!dati ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} alta />)
        : voci.length ? blocchi.map(([k, b]) => (
          <section key={k || 'senza'} className="blocco-gruppo" aria-label={b.nome}>
            {conGruppi && <h2 className="gruppo-titolo">{b.nome}<small>{b.voci.length}</small></h2>}
            <ul className="ricerche">{b.voci.map((r, i) => <Riga key={r.id} r={r} scelta={scelte.includes(r.id)} scegli={(si) => scegli((v) => (si ? [...v, r.id] : v.filter((x) => x !== r.id)))} {...(riordina ? { sposta: spostaDi(b.voci, i) } : {})} />)}</ul>
          </section>
        ))
          : parte === 'archiviate' ? <Vuoto icona={Archive} titolo={tx('Nessuna ricerca archiviata')}><p>{tx('«Archivia» mette via una ricerca finita senza perdere regole e annunci.')}</p></Vuoto>
            : <><Vuoto icona={Search} titolo={tx('Ancora nessuna ricerca')}><p>{tx('Scrivi cosa cerchi, scegli i marketplace, guarda l\'anteprima e attivala. Da quel momento controllo io.')}</p><Bottone tono="primo" icona={Plus} onClick={() => nuova()}>{tx('Nuova ricerca')}</Bottone></Vuoto><h2>{tx('Oppure parti da un modello')}</h2><Modelli nuova={nuova} /></>}
      </>}
    </>
  );
}

function Storico({ id }: { id: string }) {
  const { dati, errore, ricarica } = useDati<{ voci: { quando: string; cosa: string[] }[] }>(`/ricerche/${id}/modifiche`);
  if (!dati) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={2} />;
  return <ol className="storico">{dati.voci.map((v) => <li key={`${v.quando}${v.cosa[0]}`}><time dateTime={v.quando}>{fa(v.quando)}</time><span>{v.cosa.join(' · ')}</span></li>)}</ol>;
}

const VISTE = [{ id: 'avvisi', nome: k('Trovati') }, { id: 'controllare', nome: k('Da controllare') }, { id: 'scartati', nome: k('Scartati') }] as const;

/** Chi segue la stessa ricerca, e come uscirne. */
function InComune({ r }: { r: Ricerca }) {
  const { dati } = useDati<{ voci: { nome: string; ruolo: string; io: boolean }[] }>(`/ricerche/${r.id}/comune`);
  const { occupato, fai } = useAzione();
  const mio = r.collabora!.ruolo;
  return (
    <div className="nota"><p><Users size={16} aria-hidden="true" /> {tx('In comune con {0}.', (dati?.voci ?? []).filter((v) => !v.io).map((v) => v.nome || tx('una persona')).join(', ') || tx('nessuno ancora'))}{' '}{mio === 'lettore' ? tx('Le regole le cambia chi l\'ha creata; annunci, preferiti e avvisi sono tuoi.') : tx('Se cambi le regole cambiano per tutti; annunci, preferiti e avvisi restano di ognuno.')}</p>
      <Bottone piccolo carica={occupato === 'esci'} onClick={() => void fai('esci', async () => { await api(`/ricerche/${r.id}/comune`, 'DELETE'); aggiorna('/ricerche'); }, mio === 'proprietario' ? tx('Non è più in comune: ognuno ha la sua copia') : tx('Ne sei uscito: resta la tua copia'))}>{mio === 'proprietario' ? tx('Smetti di condividerla') : tx('Esci e tieni la mia copia')}</Bottone></div>
  );
}

export function PaginaRicerca({ io, id, modifica, apri }: { io: Io; id: string; modifica: (r: Ricerca) => void; apri: (t: Trovato) => void }) {
  const { dati: r, errore, ricarica } = useDati<Ricerca>(`/ricerche/${id}`, 15_000);
  const { cerca } = usePercorso();
  const vista = VISTE.find((v) => v.id === cerca.get('vista'))?.id ?? 'avvisi';
  const { occupato, fai } = useAzione();
  const [elimina, chiediElimina] = useState(false);
  const [storico, mostraStorico] = useState(false);
  const [condividi, mostraCondividi] = useState(false);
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
      <Vai a="/ricerche" className="indietro">{ric('<0/>Ricerche', <ArrowLeft size={18} aria-hidden="true" />)}</Vai>
      <Testata titolo={r.titolo} sotto={<>{erano && erano.id === id && erano.n > 0 && <b className="piu">+{erano.n} {erano.n === 1 ? tx('nuovo') : tx('nuovi')}</b>}{r.gruppo && <span className="chip">{r.gruppo.nome}</span>}<span className={r.problema ? 'testo-male' : ''}>{situazione(r)}</span></>}>
        <Bottone icona={Pencil} disabled={r.collabora?.ruolo === 'lettore'} title={r.collabora?.ruolo === 'lettore' ? tx('Le regole le cambia chi l\'ha creata') : undefined} onClick={() => modifica(r)}>{tx('Modifica')}</Bottone>
        <Bottone icona={r.stato === 'attiva' ? Pause : Play} carica={occupato === 'stato'} onClick={() => void fai('stato', () => cambia(r, r.stato === 'attiva' ? 'pausa' : 'attiva'), r.stato === 'attiva' ? tx('Ricerca in pausa') : tx('Ricerca riattivata'))}>{r.stato === 'attiva' ? tx('Pausa') : tx('Riattiva')}</Bottone>
        <Bottone icona={Copy} carica={occupato === 'copia'} onClick={() => void fai('copia', async () => { const c = await api<{ id: string }>(`/ricerche/${id}/duplica`, 'POST', {}); aggiorna('/ricerche'); vai(`/ricerche/${c.id}`); }, tx('Copia creata, in pausa: modificala e attivala'))}>{tx('Duplica')}</Bottone>
        {io.bandiere.condivisioni && <Bottone icona={Share2} onClick={() => mostraCondividi(true)}>{tx('Condividi')}</Bottone>}
        <Bottone icona={Trash2} onClick={() => chiediElimina(true)}>{tx('Elimina')}</Bottone>
      </Testata>
      {r.archiviata && <div className="nota"><p>{tx('È archiviata: non controllo niente. Riprendila per farla ripartire.')}</p><Bottone piccolo icona={ArchiveRestore} onClick={() => void fai('ar', async () => { await api(`/ricerche/${id}/archivio`, 'POST', { si: false }); aggiorna('/ricerche', '/dashboard'); })}>{tx('Riprendi')}</Bottone></div>}
      {r.collabora && <InComune r={r} />}
      {condividi && <Condividi tipo="ricerca" id={id} titolo={r.titolo} chiudi={() => mostraCondividi(false)} />}
      <div className="mercati-ricerca">
        {r.spec.fonti.map((f) => {
          const link = linkMercato(r.spec, f);
          const quando = r.perFonte[f];
          return (
            <div key={f} className="mercato-ricerca">
              <MarchioMercato fonte={f} />
              <span>{regoleMercato(r.spec, f).join(', ')}</span>
              <small className="tenue">{f === 'wallapop' ? tx('Solo link') : quando ? tx('Controllato {0}', fa(quando)) : tx('Non ancora controllato')}</small>
              {link && <a href={link} target="_blank" rel="noreferrer noopener">{ric('<0/>Apri su {1}', <Link2 size={15} aria-hidden="true" />, NOME_FONTE[f])}</a>}
            </div>
          );
        })}
      </div>
      <ul className="etichette">
        {[...r.spec.altriNomi.map((n) => tx('anche «{0}»', n)), ...(r.spec.alternative.length ? [tx('una tra {0}', r.spec.alternative.join(', '))] : []),
          // Il prezzo sta già nei riquadri dei marketplace, con quello proprio di ognuno.
          ...regole(r.spec, r.filtri).filter((x) => !x.includes('€')), ...(leggibili.length ? [tr(descriviQuando(r.ore, r.ogni))] : []), ...(r.notifiche ? [] : [tx('Avvisi spenti')]),
          ...(r.notifiche && descriviUrgenza(r.spec.urgenza) ? [`🚨 ${tr(descriviUrgenza(r.spec.urgenza))}`] : [])].map((v) => <li key={v}>{v}</li>)}
      </ul>
      {r.attese > 0 && <p className="nota">{ric('{0} che legga la descrizione: lo faccio tra un giro e l\'altro.', quanti(r.attese, 'annuncio aspetta', 'annunci aspettano'))}</p>}
      {r.giri !== null && r.stato === 'attiva' && <p className="nota">{ric('Le ricerche attive chiedono più letture del massimo: per ora questa si guarda fino a {0} al giorno.', quanti(r.giri, 'volta', 'volte'))}</p>}
      {r.forsePersi && <p className="nota">{tx('Sono usciti più annunci di quanti ne stanno in una pagina: qualcuno potrebbe essermi sfuggito. Guarda più spesso o rendi la ricerca più precisa.')}</p>}
      <button type="button" className="apri-chiudi" aria-expanded={storico} onClick={() => mostraStorico(!storico)}>{ric('<0/>Storico delle modifiche', <History size={16} aria-hidden="true" />)}</button>
      {storico && <Storico id={id} />}
      <Linguette nome={tx('Annunci')} voci={VISTE.map((v) => ({ ...v, ...(v.id === 'avvisi' ? { numero: r.trovati } : v.id === 'controllare' ? { numero: r.controllare } : {}) }))} scelta={vista} cambia={(v) => vai(conParametri({ vista: v === 'avvisi' ? null : v }), true)} />
      <Elenco filtro={{ vista, ricerca: id }} apri={apri} conRicerca={false} compatto={io.aspetto.annunci === 'elenco'} vuoto={
        <Vuoto icona={Search} titolo={vista === 'avvisi' ? tx('Ancora niente') : tx('Niente qui')}>
          <p>{vista === 'avvisi' ? (r.stato === 'pausa' ? tx('La ricerca è in pausa: riattivala per continuare a guardare.') : tx('Continuo a guardare negli orari scelti e ti avviso quando esce.')) : vista === 'controllare' ? tx('Gli annunci su cui ho un dubbio finiscono qui, senza avviso.') : tx('Gli annunci scartati restano qui sette giorni, con il motivo.')}</p>
        </Vuoto>} />
      {elimina && <Finestra titolo={tx('Elimina la ricerca')} chiudi={() => chiediElimina(false)} piede={<><Bottone onClick={() => chiediElimina(false)}>{tx('Annulla')}</Bottone><Bottone tono="pericolo" icona={Trash2} carica={occupato === 'elimina'} onClick={() => void fai('elimina', async () => { await api(`/ricerche/${id}`, 'DELETE'); aggiorna(); vai('/ricerche', true); }, tx('Nel cestino: la riprendi da Ricerche'))}>{tx('Elimina')}</Bottone></>}>
        <p>{ric('«{0}» va nel cestino: da lì la riprendi com\'era. Gli annunci salvati restano nella watchlist.', r.titolo)}</p><p className="tenue">{ric('Vuoi solo metterla via? <0>Archiviala</0>: regole e annunci restano.', <button type="button" className="collegamento" onClick={() => void fai('arch', async () => { await api(`/ricerche/${id}/archivio`, 'POST', { si: true }); aggiorna(); vai('/ricerche', true); }, tx('Ricerca archiviata'))} />)}</p>
      </Finestra>}
    </>
  );
}
