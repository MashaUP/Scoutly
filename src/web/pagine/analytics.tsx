import { ChartColumn } from 'lucide-react';
import { euro } from '../../condiviso/prezzi.ts';
import { NOME_FONTE, type Fonte } from '../../condiviso/tipi.ts';
import { Attesa, Guasto, Linguette, Vuoto } from '../componenti/base.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { Colonne, TabellaGiorni } from '../componenti/grafici.tsx';
import { fa, giornoMese, quanti } from '../date.ts';
import { conParametri, usePercorso, Vai, vai } from '../percorso.tsx';
import { useDati } from '../rete.ts';
import type { Giorno, Marketplace } from '../tipi.ts';
import { RigaMarketplace } from './dashboard.tsx';
import { MarchioMercato } from '../componenti/mercati.tsx';

type Dati = {
  giorni: number; totali: { letture: number; letti: number; trovati: number; nonCentra: number; scartati: number }; andamento: Giorno[];
  perRicerca: { id: string; titolo: string; stato: string; trovati: number; dubbi: number; nonCentra: number; prezzoMin: number | null; prezzoMax: number | null; prezzoMedio: number | null; prezzoMediano: number | null }[];
  perFonte: { fonte: Fonte; trovati: number; dubbi: number; prezzoMedio: number | null }[];
  prezzi: { ricerca: string; titolo: string; settimana: string; mediana: number; n: number }[];
  perGruppo: { gruppo: string; trovati: number; ricerche: number }[];
};
export type DatiMarketplace = {
  voci: Marketplace[]; diario: { id: string; fonte?: Fonte; quando: string; stato: string; quanti: number | null; nuovi: number | null; errore: string | null; ricerca: string | null }[];
  ritmo: { intervalloSec: number; pagineGiorno: number; oggi: number; ricerche: number; previste: number; giri: number | null };
  ritmi: Record<'vinted' | 'ebay', { intervalloSec: number; pagineGiorno: number; dettagliGiorno: number; pagine: number; dettagli: number; ricerche: number; previste: number; giri: number | null }>;
  subito: { indirizzo: string | null; posta: { quando: string; tipo: string; quanti: number | null; codice: string | null; collegamento: string | null; diagnosi: string | null }[] };
};

const SCHEDE = [{ id: 'panoramica', nome: 'Panoramica' }, { id: 'ricerche', nome: 'Ricerche' }, { id: 'marketplace', nome: 'Marketplace' }] as const;

const Tessera = ({ nome, n, sotto }: { nome: string; n: string; sotto: string }) => <div className="tessera"><span>{nome}</span><strong>{n}</strong><small>{sotto}</small></div>;

export function Diario({ voci }: { voci: DatiMarketplace['diario'] }) {
  if (!voci.length) return <p className="tenue">Ancora nessuna lettura.</p>;
  return (
    <div className="scorri"><table className="tabella tabella-diario">
      <thead><tr><th scope="col">Quando</th><th scope="col">Ricerca</th><th scope="col">Annunci letti</th><th scope="col">Nuovi</th></tr></thead>
      <tbody>{voci.map((v) => <tr key={v.id}><td>{fa(v.quando)}</td><td>{v.fonte && <><MarchioMercato fonte={v.fonte} piccolo /> </>}{v.ricerca ?? ''}</td>{v.stato === 'riuscita' ? <><td>{v.quanti ?? 0}</td><td>{v.nuovi ?? 0}</td></> : <td colSpan={2} className="testo-male">{v.errore ?? 'Non riuscita'}</td>}</tr>)}</tbody>
    </table></div>
  );
}

export function Analytics() {
  const { cerca } = usePercorso();
  const giorni = [7, 30, 90].includes(Number(cerca.get('giorni'))) ? Number(cerca.get('giorni')) : 30;
  const scheda = SCHEDE.find((s) => s.id === cerca.get('scheda'))?.id ?? 'panoramica';
  const { dati: d, errore, ricarica } = useDati<Dati>(`/analytics?giorni=${giorni}`);
  const { dati: m } = useDati<DatiMarketplace>(scheda === 'marketplace' ? '/marketplace' : null);
  const t = d?.totali;
  return (
    <>
      <Testata titolo="Analytics"><select aria-label="Periodo" value={giorni} onChange={(e) => vai(conParametri({ giorni: e.target.value }), true)}><option value={7}>Ultimi 7 giorni</option><option value={30}>Ultimi 30 giorni</option><option value={90}>Ultimi 90 giorni</option></select></Testata>
      <Linguette nome="Cosa guardare" voci={[...SCHEDE]} scelta={scheda} cambia={(s) => vai(conParametri({ scheda: s === 'panoramica' ? null : s }), true)} />
      {!d || !t ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />) : scheda === 'panoramica' ? (
        <>
          <div className="tessere">
            <Tessera nome="Sguardi" n={t.letture.toLocaleString('it-IT')} sotto="pagine lette per te" />
            <Tessera nome="Annunci letti" n={t.letti.toLocaleString('it-IT')} sotto={`${t.scartati.toLocaleString('it-IT')} nuovi scartati`} />
            <Tessera nome="Prodotti trovati" n={t.trovati.toLocaleString('it-IT')} sotto="usciti dopo l'attivazione" />
            <Tessera nome="Erano giusti" n={t.trovati ? `${Math.round((1 - t.nonCentra / t.trovati) * 100)}%` : '–'} sotto={t.trovati ? `${quanti(t.nonCentra, 'segnato', 'segnati')} «non c'entra»` : 'servono i primi alert'} />
          </div>
          <section className="riquadro" aria-labelledby="giorni"><header><h2 id="giorni">Giorno per giorno</h2></header>
            {t.trovati || d.andamento.some((g) => g.dubbi) ? <><Colonne dati={d.andamento} /><TabellaGiorni dati={d.andamento} /></> : <div className="vuoto vuoto-piccolo"><p>Il grafico si riempie con i primi annunci nuovi.</p></div>}
          </section>
          {d.perGruppo.length > 1 && <section className="riquadro" aria-labelledby="gruppi"><header><h2 id="gruppi">Per gruppo</h2></header>
            <div className="scorri"><table className="tabella"><thead><tr><th scope="col">Gruppo</th><th scope="col">Ricerche</th><th scope="col">Trovati</th></tr></thead><tbody>{d.perGruppo.map((g) => <tr key={g.gruppo}><td>{g.gruppo}</td><td>{g.ricerche}</td><td>{g.trovati}</td></tr>)}</tbody></table></div>
          </section>}
          <p className="tenue">eBay non entra nelle statistiche: la sua licenza non permette di ricavarne prezzi medi o andamenti.</p>
        </>
      ) : scheda === 'ricerche' ? (
        <>
        <section className="riquadro" aria-label="Ricerche">
          {d.perRicerca.length ? <div className="scorri"><table className="tabella">
            <thead><tr><th scope="col">Ricerca</th><th scope="col">Trovati</th><th scope="col">Da controllare</th><th scope="col">Non c'entra</th><th scope="col">Prezzi chiesti</th><th scope="col">Medio</th><th scope="col">Mediano</th></tr></thead>
            <tbody>{d.perRicerca.map((r) => <tr key={r.id}><td><Vai a={`/ricerche/${r.id}`}>{r.titolo}</Vai>{r.stato === 'pausa' && <small> in pausa</small>}</td><td>{r.trovati}</td><td>{r.dubbi}</td><td>{r.nonCentra}</td><td>{r.prezzoMin === null ? '' : r.prezzoMin === r.prezzoMax ? euro(r.prezzoMin) : `${euro(r.prezzoMin)} – ${euro(r.prezzoMax)}`}</td><td>{r.prezzoMedio === null ? '' : euro(r.prezzoMedio)}</td><td>{r.prezzoMediano === null ? '' : euro(r.prezzoMediano)}</td></tr>)}</tbody>
          </table></div> : <Vuoto icona={ChartColumn} titolo="Ancora nessuna ricerca" />}
          <p className="tenue">I prezzi sono quelli chiesti da chi vende, non quelli a cui si è venduto. Senza eBay, come chiede la sua licenza.</p>
        </section>
        {d.prezzi.length > 0 && <section className="riquadro" aria-labelledby="prezzi"><header><h2 id="prezzi">Andamento dei prezzi</h2></header>
          <p className="tenue">Prezzo mediano degli annunci giusti, settimana per settimana.</p>
          <div className="scorri"><table className="tabella"><thead><tr><th scope="col">Ricerca</th><th scope="col">Settimana dal</th><th scope="col">Mediana</th><th scope="col">Annunci</th></tr></thead>
            <tbody>{d.prezzi.map((p) => <tr key={`${p.ricerca}${p.settimana}`}><td>{p.titolo}</td><td>{giornoMese(p.settimana)}</td><td>{euro(p.mediana)}</td><td>{p.n}</td></tr>)}</tbody></table></div>
        </section>}
        </>
      ) : (
        <>
          <section className="riquadro" aria-labelledby="fonti"><header><h2 id="fonti">Trovati per marketplace</h2></header>
            {d.perFonte.length ? <div className="scorri"><table className="tabella"><thead><tr><th scope="col">Marketplace</th><th scope="col">Trovati</th><th scope="col">Da controllare</th><th scope="col">Prezzo medio</th></tr></thead><tbody>{d.perFonte.map((f) => <tr key={f.fonte}><td>{NOME_FONTE[f.fonte]}</td><td>{f.trovati}</td><td>{f.dubbi}</td><td>{f.prezzoMedio === null ? '' : euro(f.prezzoMedio)}</td></tr>)}</tbody></table></div> : <p className="tenue">Ancora nessun annuncio nuovo in questo periodo.</p>}
            <p className="tenue">eBay escluso: la sua licenza non permette statistiche sui suoi annunci.</p>
          </section>
          {m && <section className="riquadro" aria-labelledby="stato"><header><h2 id="stato">Stato</h2></header><ul className="lista-market">{m.voci.map((v) => <RigaMarketplace key={v.id} m={v} lungo />)}</ul></section>}
          {m && <section className="riquadro" aria-labelledby="diario"><header><h2 id="diario">Ultimi sguardi</h2></header><Diario voci={m.diario} /></section>}
        </>
      )}
    </>
  );
}
