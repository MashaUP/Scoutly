// Il pannello di chi gestisce Scoutly. Il server controlla ruolo e verifica in due passaggi a ogni richiesta: questa pagina mostra soltanto.
// Moderatori: panoramica e segnalazioni. Gestori: tutto.

import { Activity, DatabaseBackup, Flag, Gauge, Hourglass, LifeBuoy, Link2, Megaphone, Radio, ScrollText, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Attesa, Bottone, Campo, Finestra, Guasto, Interruttore, Testo, useAzione } from '../componenti/base.tsx';
import { Blocco } from '../componenti/blocco.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { ServeVerifica } from '../componenti/duefattori.tsx';
import { MarchioMercato } from '../componenti/mercati.tsx';
import { dataIntera, fa, giornoCorto, quandoIntero, quanti, tra } from '../date.ts';
import { euro, k, numero, ric, tr, tx } from '../lingua.ts';
import { Vai } from '../percorso.tsx';
import { aggiorna, api, apiGrezza, useDati } from '../rete.ts';
import type { Io } from '../tipi.ts';
import { CATEGORIE_SEGNALAZIONE, NOME_CATEGORIA, STATI_SEGNALAZIONE, NOME_STATO_SEGNALAZIONE, NOME_PRIORITA_SEGNALAZIONE, type StatoSegnalazione } from '../../condiviso/segnalazioni.ts';
import { FONTI, NOME_FONTE, type Fonte } from '../../condiviso/tipi.ts';
import { Collegamenti, Copiabile } from './collegamenti.tsx';
import { Messaggi, nomePriorita, StatoTicket, type Segnalazione } from './supporto.tsx';

const byte = (n: number | string | null): string => { const b = Number(n ?? 0); return b < 1024 * 1024 ? `${numero(Math.round(b / 1024))} KB` : `${numero(Math.round((b / 1024 / 1024) * 10) / 10)} MB`; };
/** Un campo data e ora del browser, in ora locale. */
const perCampo = (d: Date): string => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
function Carica<T>({ da, ogni = 0, children }: { da: string; ogni?: number; children: (d: T, ricarica: () => void) => ReactNode }) {
  const { dati, errore, ricarica } = useDati<T>(da, ogni);
  return dati ? <>{children(dati, ricarica)}</> : errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} />;
}
const Tessera = ({ nome, n, sotto, male = false }: { nome: string; n: string; sotto?: string; male?: boolean }) => <div className="tessera"><span>{nome}</span><strong className={male ? 'testo-male' : ''}>{n}</strong>{sotto && <small>{sotto}</small>}</div>;

// ── Panoramica ──────────────────────────────────────────────────────────────────────────────────────────────
type Panorama = {
  numeri: Record<string, number>; versione: string; avviatoDaMin: number; node: string; fuso: string; macchina: { dbMs: number; memoriaMb: number; dbByte: number; avvisiInCoda: number; avvisoPiuVecchioMin: number; lettureInCoda: number; ricercheInRitardo: number };
  lavoro: { vivo: boolean; battito: string | null; turno: { vivo: boolean; dal: string } | null; compiti: { nome: string; ogniMs: number; ultimoBene: number | string | null; errori: number; ultimoErrore: string | null; fermo: boolean }[] };
  problemi: { chiave: string; testo: string }[]; controllatoIl: string | null; copie: { attive: boolean; ultima: string | null }; andamento: { giorno: string; riuscite: number; fallite: number; inviati: number; nonInviati: number }[];
};
function Panoramica() {
  return (
    <Carica<Panorama> da="/gestione/panoramica" ogni={30_000}>{(d) => {
      const n = d.numeri;
      const massimo = Math.max(1, ...d.andamento.map((g) => g.riuscite + g.fallite));
      return (
        <>
          {d.problemi.length > 0 && <div className="striscia striscia-problema" role="alert"><Activity size={18} aria-hidden="true" /><p><strong>{tx('Da guardare:')}</strong> {d.problemi.map((p) => tr(p.testo)).join(' ')}</p></div>}
          <div className="tessere">
            <Tessera nome={tx('Persone')} n={numero(n.utenti!)} sotto={tx('Attive in 7 giorni: {0}. Nuove: {1}', n.attivi7!, n.nuovi7!)} />
            <Tessera nome={tx('Ricerche attive')} n={numero(n.ricercheAttive!)} sotto={tx('In tutto: {0}. Letture diverse: {1}', n.ricerche!, n.piani!)} />
            <Tessera nome={tx('Letture oggi')} n={numero(n.scansioniOggi!)} sotto={tx('{0} fallite', numero(n.scansioniFallite!))} male={n.scansioniFallite! > n.scansioniOggi!} />
            <Tessera nome={tx('Avvisi mandati oggi')} n={numero(n.avvisiInviati!)} sotto={tx('Messaggi: {0}. Non partiti: {1}', numero(n.messaggiInviati!), numero(n.messaggiFalliti!))} />
            <Tessera nome={tx('Annunci visti oggi')} n={numero(n.annunciOggi!)} sotto={tx('Giusti e nuovi: {0}', numero(n.alertOggi!))} />
            <Tessera nome={tx('Segnalazioni aperte')} n={numero(n.segnalazioniAperte!)} />
            <Tessera nome={tx('Errori oggi')} n={numero(n.erroriOggi!)} male={n.erroriOggi! > 20} />
            <Tessera nome={tx('Avvisi da recuperare')} n={numero(n.daRecuperare!)} male={n.daRecuperare! > 0} />
          </div>
          <section className="riquadro"><h2>{tx('Letture negli ultimi 14 giorni')}</h2>
            <div className="barrette" role="img" aria-label={d.andamento.map((g) => `${giornoCorto(g.giorno)} ${g.riuscite}/${g.fallite}`).join(', ')}>{d.andamento.map((g) => <span key={g.giorno} title={tx('{0}: {1} riuscite, {2} fallite, {3} messaggi mandati, {4} no', g.giorno, g.riuscite, g.fallite, g.inviati, g.nonInviati)}><i className="serie-1" style={{ height: `${(g.riuscite / massimo) * 100}%` }} /><i className="barretta-male" style={{ height: `${(g.fallite / massimo) * 100}%` }} /><small>{giornoCorto(g.giorno)}</small></span>)}</div>
            <ul className="legenda"><li><i className="serie-1" />{tx('Riuscite')}</li><li><i className="barretta-male" />{tx('Fallite')}</li></ul>
          </section>
          <section className="riquadro"><h2>{tx('Il server')}</h2>
            <p>{tx('Versione {0}, acceso da {1} ore, Node {2}. Database: risponde in {3} ms, occupa {4}. Memoria: {5} MB.', d.versione, numero(Math.round(d.avviatoDaMin / 6) / 10), d.node, d.macchina.dbMs, byte(d.macchina.dbByte), numero(d.macchina.memoriaMb))}</p>
            <p>{d.lavoro.vivo ? <span className="bollo bollo-bene">{tx('Lavoro in sottofondo attivo')}</span> : <span className="bollo bollo-male">{tx('Lavoro in sottofondo fermo')}</span>} {tx('In fila: avvisi {0}, letture {1}. Letture in ritardo: {2}.', d.macchina.avvisiInCoda, d.macchina.lettureInCoda, d.macchina.ricercheInRitardo)}</p>
            <p>{d.copie.attive ? <span className="bollo bollo-bene">{tx('Copie automatiche attive')}</span> : <span className="bollo bollo-cosi">{tx('Copie automatiche spente')}</span>} {d.copie.ultima ? tx('Ultima copia riuscita {0}.', fa(d.copie.ultima)) : tx('Nessuna copia finora.')} <Vai a="/gestione/copie">{tx('Copie di sicurezza')}</Vai></p>
            <div className="scorri"><table className="tabella"><thead><tr><th scope="col">{tx('Compito')}</th><th scope="col">{tx('Ogni')}</th><th scope="col">{tx('Ultima volta bene')}</th><th scope="col">{tx('Errori')}</th></tr></thead><tbody>{d.lavoro.compiti.map((c) => <tr key={c.nome}><td>{c.nome}{c.fermo && <span className="chip chip-male">{tx('fermo')}</span>}</td><td>{c.ogniMs >= 60_000 ? tx('{0} min', Math.round(c.ogniMs / 60_000)) : tx('{0} s', c.ogniMs / 1000)}</td><td>{c.ultimoBene ? fa(new Date(c.ultimoBene).toISOString()) : tx('mai')}</td><td title={c.ultimoErrore ?? undefined}>{c.errori}</td></tr>)}</tbody></table></div>
          </section>
        </>
      );
    }}</Carica>
  );
}

// ── Segnalazioni ────────────────────────────────────────────────────────────────────────────────────────────
function Segnalazioni() {
  const [filtro, imposta] = useState({ stato: 'aperte', categoria: '', testo: '' });
  const [aperta, apri] = useState<string | null>(null);
  const q = new URLSearchParams(Object.entries(filtro).filter(([, v]) => v));
  return (
    <>
      <div className="filtri">
        <select aria-label={tx('Stato')} value={filtro.stato} onChange={(e) => imposta({ ...filtro, stato: e.target.value })}><option value="aperte">{tx('Aperte')}</option><option value="">{tx('Tutte')}</option>{STATI_SEGNALAZIONE.map((s) => <option key={s} value={s}>{tx(NOME_STATO_SEGNALAZIONE[s])}</option>)}</select>
        <select aria-label={tx('Categoria')} value={filtro.categoria} onChange={(e) => imposta({ ...filtro, categoria: e.target.value })}><option value="">{tx('Ogni categoria')}</option>{CATEGORIE_SEGNALAZIONE.map((c) => <option key={c} value={c}>{tx(NOME_CATEGORIA[c])}</option>)}</select>
        <Testo type="search" className="testo-stretto" aria-label={tx('Cerca')} placeholder={tx('Codice, email o parola')} value={filtro.testo} onChange={(e) => imposta({ ...filtro, testo: e.target.value })} />
      </div>
      <Carica<{ voci: Segnalazione[]; aperte: number }> da={`/gestione/segnalazioni?${q}`} ogni={60_000}>{(d) => (d.voci.length ? (
        <ul className="riquadro verifiche">{d.voci.map((s) => <li key={s.id}><button type="button" className="collegamento" onClick={() => apri(s.id)}>{s.titolo}</button><StatoTicket s={s.stato} />{s.priorita !== 'normale' && <span className="chip chip-attesa">{nomePriorita(s.priorita)}</span>}<small className="tenue">{[s.codice, tx(NOME_CATEGORIA[s.categoria]), s.email, fa(s.aggiornataIl)].join(' · ')}</small></li>)}</ul>
      ) : <p className="riquadro tenue">{tx('Nessuna segnalazione così.')}</p>)}</Carica>
      {aperta && <Finestra titolo={tx('Segnalazione')} larga chiudi={() => apri(null)}><Carica<Segnalazione> da={`/gestione/segnalazioni/${aperta}`}>{(s) => <Rispondi s={s} />}</Carica></Finestra>}
    </>
  );
}
function Rispondi({ s }: { s: Segnalazione }) {
  const [testo, scrivi] = useState('');
  const [stato, mettiStato] = useState<StatoSegnalazione>(s.stato);
  const [priorita, mettiPriorita] = useState(s.priorita);
  const { occupato, fai } = useAzione();
  return (
    <div className="pila-stretta">
      <p><strong>{s.titolo}</strong> <span className="tenue">{[s.codice, tx(NOME_CATEGORIA[s.categoria]), s.nome, s.email, `Scoutly ${s.versione}`].filter(Boolean).join(' · ')}</span></p>
      <Messaggi s={s} immagine={`/api/gestione/segnalazioni/${s.id}/immagine`} />
      {s.diagnostica && <details className="resoconto"><summary>{tx('Diagnostica allegata')}</summary><pre className="blocco-testo">{JSON.stringify(s.diagnostica, null, 2)}</pre></details>}
      <form className="pila-stretta" onSubmit={(e) => { e.preventDefault(); void fai('r', async () => { await api(`/gestione/segnalazioni/${s.id}`, 'POST', { testo: testo.trim() || undefined, stato, priorita }); scrivi(''); aggiorna('/gestione/segnalazioni', '/gestione/panoramica'); }, tx('Aggiornata: la persona lo vede tra le notifiche')); }}>
        <textarea className="testo" rows={4} maxLength={5000} aria-label={tx('Risposta')} placeholder={tx('Risposta (facoltativa se cambi solo lo stato)')} value={testo} onChange={(e) => scrivi(e.target.value)} />
        <span className="in-riga-stretta"><select aria-label={tx('Stato')} value={stato} onChange={(e) => mettiStato(e.target.value as StatoSegnalazione)}>{STATI_SEGNALAZIONE.map((x) => <option key={x} value={x}>{tx(NOME_STATO_SEGNALAZIONE[x])}</option>)}</select>
          <select aria-label={tx('Priorità')} value={priorita} onChange={(e) => mettiPriorita(e.target.value)}>{Object.keys(NOME_PRIORITA_SEGNALAZIONE).map((x) => <option key={x} value={x}>{nomePriorita(x)}</option>)}</select>
          <Bottone tono="primo" type="submit" disabled={!testo.trim() && stato === s.stato && priorita === s.priorita} carica={occupato === 'r'}>{tx('Invia')}</Bottone></span>
      </form>
    </div>
  );
}

// ── Marketplace ─────────────────────────────────────────────────────────────────────────────────────────────
type Mercato = {
  id: Fonte; nome: string; legge: boolean; stato: string; motivo: string | null; circuito: 'chiuso' | 'aperto' | 'semiaperto'; aperture: number; finoA: string | null; sospesaIl: string | null; sospesaMotivo: string | null; ultimoSuccesso: string | null; ultimoErrore: string | null; ultimoErroreIl: string | null;
  erroriDiFila: number; fallite: number | null; letture7: number; durataMedia: number | null; nuovi7: number; ricerche: number; uso: { pagine: number; dettagli: number } | null; tetto: number | null; intervalloSec: number | null; stop: { quando: string; motivo: string }[];
};
const NOME_CIRCUITO = { chiuso: k('Funziona'), aperto: k('Fermo'), semiaperto: k('Una lettura di prova') } as const;
function Marketplace() {
  const { occupato, fai } = useAzione();
  const [spegne, chiedi] = useState<Mercato | null>(null);
  const [motivo, scrivi] = useState('');
  const manda = (m: Mercato, azione: string, bene: string, corpo: object = {}): void => void fai(`${m.id}${azione}`, async () => { await api(`/gestione/marketplace/${m.id}/${azione}`, 'POST', corpo); chiedi(null); aggiorna('/gestione/marketplace', '/marketplace', '/dashboard'); }, bene);
  return (
    <Carica<{ voci: Mercato[] }> da="/gestione/marketplace" ogni={20_000}>{(d) => (
      <>
        <p className="tenue">{tx('Un marketplace che rifiuta si ferma da solo, aspetta sempre di più e poi riprova con una lettura sola. «Spegni per tutti» è l\'interruttore a mano: resta spento anche dopo un riavvio.')}</p>
        <div className="mercati-gestione">{d.voci.map((m) => {
          const fermo = m.sospesaIl !== null;
          return (
            <section key={m.id} className="riquadro" aria-label={m.nome}>
              <header><MarchioMercato fonte={m.id} /><span className={`bollo bollo-${fermo ? 'spento' : !m.legge ? 'spento' : m.circuito === 'chiuso' ? 'bene' : m.circuito === 'aperto' ? 'male' : 'cosi'}`}>{fermo ? tx('Spento per tutti') : !m.legge ? tx('Solo link') : tx(NOME_CIRCUITO[m.circuito])}</span></header>
              {fermo && <p className="testo-male">{m.sospesaMotivo || tx('Spento a mano')} <span className="tenue">{tx('Spento {0}', fa(m.sospesaIl!))}</span></p>}
              {!fermo && m.motivo && <p className="testo-male">{tr(m.motivo)}{m.finoA ? ` ${tx('Riprova {0}.', tra(m.finoA))}` : ''}</p>}
              {m.legge && <dl className="dati">
                <div><dt>{tx('Ultima lettura riuscita')}</dt><dd>{m.ultimoSuccesso ? fa(m.ultimoSuccesso) : tx('mai')}</dd></div>
                <div><dt>{tx('In sette giorni')}</dt><dd>{tx('Letture {0}, fallite {1}%, annunci nuovi {2}', numero(m.letture7), m.fallite ?? 0, numero(m.nuovi7))}</dd></div>
                <div><dt>{tx('Durata media')}</dt><dd>{m.durataMedia === null ? '–' : tx('{0} ms', numero(m.durataMedia))}</dd></div>
                <div><dt>{tx('Ricerche attive')}</dt><dd>{m.ricerche}</dd></div>
                {m.uso && m.tetto !== null && <div><dt>{tx('Oggi')}</dt><dd>{tx('{0} di {1} pagine, una ogni {2} s', numero(m.uso.pagine), numero(m.tetto), m.intervalloSec ?? 0)}</dd></div>}
                {m.ultimoErrore && <div><dt>{tx('Ultimo errore')}</dt><dd>{tr(m.ultimoErrore)} <span className="tenue">{m.ultimoErroreIl && fa(m.ultimoErroreIl)}</span></dd></div>}
              </dl>}
              {m.stop.length > 0 && <details className="numeri"><summary>{tx('Ultimi stop')}</summary><ul className="posta">{m.stop.map((x) => <li key={x.quando}><span>{fa(x.quando)}</span><span>{tr(x.motivo)}</span></li>)}</ul></details>}
              <span className="in-riga-stretta">
                {fermo ? <Bottone piccolo tono="primo" carica={occupato === `${m.id}riaccendi`} onClick={() => manda(m, 'riaccendi', tx('Riacceso per tutti'))}>{tx('Riaccendi')}</Bottone> : <Bottone piccolo onClick={() => { scrivi(''); chiedi(m); }}>{tx('Spegni per tutti')}</Bottone>}
                {!fermo && m.stato !== 'attiva' && m.id !== 'telegram' && <Bottone piccolo tono="primo" carica={occupato === `${m.id}riprendi`} onClick={() => manda(m, 'riprendi', tx('Lettura ripresa'))}>{tx('Riprendi adesso')}</Bottone>}
              </span>
            </section>
          );
        })}</div>
        {spegne && <Finestra titolo={tx('Spegni {0} per tutti', spegne.nome)} chiudi={() => chiedi(null)} piede={<><Bottone onClick={() => chiedi(null)}>{tx('Annulla')}</Bottone><Bottone tono="pericolo" carica={occupato === `${spegne.id}sospendi`} onClick={() => manda(spegne, 'sospendi', tx('Spento per tutti'), { motivo })}>{tx('Spegni')}</Bottone></>}><Campo nome={tx('Motivo')} aiuto={tx('Lo vedono le persone nella riga del marketplace. Le loro ricerche restano.')}>{(id, x) => <Testo id={id} aria-describedby={x} maxLength={200} value={motivo} onChange={(e) => scrivi(e.target.value)} />}</Campo></Finestra>}
      </>
    )}</Carica>
  );
}

// ── Funzioni e manutenzione ─────────────────────────────────────────────────────────────────────────────────
type Bandiera = { nome: string; titolo: string; spiega: string; serie: boolean; bloccata?: string; accesa: boolean; storia: { quando: string; chi: string | null; dettagli: { dopo?: boolean } }[] };
type Manutenzione = { id: string; titolo: string; testo: string; inizio: string; durataMin: number; fine: string; modo: 'avviso' | 'sola_lettura' | 'chiuso'; preavvisoOre: number; stato: string; conclusaIl: string | null };
const NOME_MODO = { avviso: k('Solo un avviso'), sola_lettura: k('Sola lettura'), chiuso: k('Pagina di manutenzione') } as const;
function Funzioni() {
  const { occupato, fai } = useAzione();
  const [apre, chiedi] = useState<Bandiera | null>(null);
  const [messaggio, scrivi] = useState('');
  const [fino, mettiFino] = useState('');
  const [nuova, mostraNuova] = useState(false);
  const cambia = (b: Bandiera, accesa: boolean, altro: object = {}): void => void fai(b.nome, async () => { await api(`/gestione/bandiere/${b.nome}`, 'PUT', { accesa, ...altro }); chiedi(null); aggiorna(); }, accesa ? tx('Accesa: «{0}»', tx(b.titolo)) : tx('Spenta: «{0}»', tx(b.titolo)));
  return (
    <>
      <Carica<{ voci: Bandiera[] }> da="/gestione/bandiere">{(d) => (
        <Blocco titolo={tx('Funzioni')} sotto={tx('Si accendono e si spengono senza pubblicare una versione. Il server le controlla a ogni richiesta.')}>
          <ul className="funzioni">{d.voci.map((b) => (
            <li key={b.nome}><span><strong>{tx(b.titolo)}</strong><small>{tx(b.spiega)}</small>{b.bloccata && <small className="testo-male">{tx(b.bloccata)}</small>}<small className="tenue"><code>{b.nome}</code>{b.storia[0] && ` · ${tx('cambiata {0} da {1}', fa(b.storia[0].quando), b.storia[0].chi ?? '–')}`}</small></span>
              <Interruttore nome={tx(b.titolo)} acceso={b.accesa} disabled={Boolean(b.bloccata) || occupato !== null} cambia={(si) => { if (si && (b.nome === 'MAINTENANCE_MODE' || b.nome === 'READ_ONLY_MODE')) { scrivi(''); mettiFino(''); chiedi(b); } else cambia(b, si); }} /></li>
          ))}</ul>
        </Blocco>
      )}</Carica>
      {apre && <Finestra titolo={tx(apre.titolo)} chiudi={() => chiedi(null)} piede={<><Bottone onClick={() => chiedi(null)}>{tx('Annulla')}</Bottone><Bottone tono="pericolo" carica={occupato === apre.nome} onClick={() => cambia(apre, true, { messaggio, finoA: fino ? new Date(fino).toISOString() : null })}>{tx('Accendi adesso')}</Bottone></>}>
        <div className="pila-stretta"><p>{apre.nome === 'MAINTENANCE_MODE' ? tx('Al posto di Scoutly tutti vedono la pagina di manutenzione, e le ricerche si fermano. Tu continui a entrare.') : tx('Tutti possono guardare ma non modificare. Le ricerche continuano.')}</p>
          <Campo nome={tx('Messaggio per le persone')}>{(id) => <Testo id={id} maxLength={500} value={messaggio} onChange={(e) => scrivi(e.target.value)} />}</Campo>
          <Campo nome={tx('Fino a quando, se lo sai')}>{(id) => <input id={id} className="testo" type="datetime-local" value={fino} onChange={(e) => mettiFino(e.target.value)} />}</Campo></div>
      </Finestra>}
      <Carica<{ voci: Manutenzione[] }> da="/gestione/manutenzioni">{(d) => (
        <Blocco titolo={tx('Manutenzioni programmate')} sotto={tx('Le persone le vedono in anticipo, nel loro fuso orario. All\'ora scelta il blocco parte e finisce da solo.')}>
          {d.voci.length > 0 && <ul className="verifiche">{d.voci.slice(0, 12).map((m) => { const viva = !m.conclusaIl && m.stato !== 'annullata' && Date.parse(m.fine) > Date.now(); return <li key={m.id}><strong>{m.titolo}</strong><small className="tenue">{tx('{0}, {1} minuti', quandoIntero(m.inizio), m.durataMin)} · {tx(NOME_MODO[m.modo])}</small><span className={`chip${viva && m.stato === 'pubblicata' ? ' chip-attesa' : ''}`}>{m.stato === 'annullata' ? tx('annullata') : !viva ? tx('finita') : m.stato === 'bozza' ? tx('bozza') : Date.parse(m.inizio) <= Date.now() ? tx('in corso') : tx('programmata')}</span>
            {viva && <Bottone piccolo carica={occupato === m.id} onClick={() => void fai(m.id, async () => { await api(`/gestione/manutenzioni/${m.id}`, 'DELETE'); aggiorna('/gestione/manutenzioni', '/io'); }, tx('Fatto'))}>{Date.parse(m.inizio) <= Date.now() && m.stato === 'pubblicata' ? tx('Chiudi e riapri Scoutly') : tx('Annulla')}</Bottone>}
            {viva && m.stato === 'bozza' && <Bottone piccolo tono="primo" onClick={() => void fai(`p${m.id}`, async () => { await api(`/gestione/manutenzioni/${m.id}`, 'PUT', { titolo: m.titolo, testo: m.testo, inizio: m.inizio, durataMin: m.durataMin, modo: m.modo, preavvisoOre: m.preavvisoOre, pubblica: true }); aggiorna('/gestione/manutenzioni', '/io'); }, tx('Pubblicata'))}>{tx('Pubblica')}</Bottone>}</li>; })}</ul>}
          <span><Bottone onClick={() => mostraNuova(true)}>{tx('Programma una manutenzione')}</Bottone></span>
          {nuova && <NuovaManutenzione chiudi={() => mostraNuova(false)} />}
        </Blocco>
      )}</Carica>
    </>
  );
}
function NuovaManutenzione({ chiudi }: { chiudi: () => void }) {
  const [d, imposta] = useState(() => ({ titolo: '', testo: '', inizio: perCampo(new Date(Date.now() + 86_400_000)), durataMin: 30, modo: 'chiuso' as Manutenzione['modo'], preavvisoOre: 24 }));
  const { occupato, fai } = useAzione();
  const salva = (pubblica: boolean): void => void fai(pubblica ? 'p' : 'b', async () => { await api('/gestione/manutenzioni', 'POST', { ...d, inizio: new Date(d.inizio).toISOString(), pubblica }); aggiorna('/gestione/manutenzioni', '/io'); chiudi(); }, pubblica ? tx('Pubblicata') : tx('Bozza salvata'));
  return (
    <Finestra titolo={tx('Nuova manutenzione')} chiudi={chiudi} piede={<><Bottone carica={occupato === 'b'} disabled={!d.titolo.trim()} onClick={() => salva(false)}>{tx('Salva la bozza')}</Bottone><Bottone tono="primo" carica={occupato === 'p'} disabled={!d.titolo.trim()} onClick={() => salva(true)}>{tx('Pubblica')}</Bottone></>}>
      <div className="pila-stretta">
        <Campo nome={tx('Titolo')}>{(id) => <Testo id={id} maxLength={120} placeholder={tx('Manutenzione programmata')} value={d.titolo} onChange={(e) => imposta({ ...d, titolo: e.target.value })} />}</Campo>
        <Campo nome={tx('Messaggio')}>{(id) => <textarea id={id} className="testo" rows={3} maxLength={1000} value={d.testo} onChange={(e) => imposta({ ...d, testo: e.target.value })} />}</Campo>
        <div className="due-colonne">
          <Campo nome={tx('Inizio')} aiuto={tx('Ora del tuo dispositivo')}>{(id, x) => <input id={id} aria-describedby={x} className="testo" type="datetime-local" value={d.inizio} onChange={(e) => imposta({ ...d, inizio: e.target.value })} />}</Campo>
          <Campo nome={tx('Durata in minuti')}>{(id) => <input id={id} className="testo" type="number" min={5} max={2880} value={d.durataMin} onChange={(e) => imposta({ ...d, durataMin: Number(e.target.value) })} />}</Campo>
          <Campo nome={tx('Cosa succede')}>{(id) => <select id={id} value={d.modo} onChange={(e) => imposta({ ...d, modo: e.target.value as Manutenzione['modo'] })}>{Object.entries(NOME_MODO).map(([m, n]) => <option key={m} value={m}>{tx(n)}</option>)}</select>}</Campo>
          <Campo nome={tx('Preavviso in ore')}>{(id) => <input id={id} className="testo" type="number" min={0} max={336} value={d.preavvisoOre} onChange={(e) => imposta({ ...d, preavvisoOre: Number(e.target.value) })} />}</Campo>
        </div>
      </div>
    </Finestra>
  );
}

// ── Comunicazioni ───────────────────────────────────────────────────────────────────────────────────────────
type Comunicazione = { id: string; tono: 'info' | 'attenzione' | 'problema'; titolo: string; testo: string; url: string | null; destinatari: { tipo: string }; banner: boolean; notifica: boolean; dal: string; al: string | null; ritirataIl: string | null; persone: number; chiusa: number };
function Comunicazioni() {
  const vuota = { tono: 'info', titolo: '', testo: '', url: '', a: 'tutti', banner: true, notifica: true, al: '' };
  const [d, imposta] = useState(vuota);
  const { occupato, fai } = useAzione();
  const destinatari = (): object => { const [tipo, v] = d.a.split(':'); return tipo === 'fonte' ? { tipo, fonte: v } : tipo === 'canale' ? { tipo, canale: v } : tipo === 'ruolo' ? { tipo, ruolo: v } : { tipo: 'tutti' }; };
  return (
    <>
      <Blocco titolo={tx('Nuova comunicazione')} sotto={tx('Una striscia in cima a Scoutly, una voce nel centro notifiche, o tutte e due. Ognuno la può chiudere.')}>
        <form className="pila-stretta" onSubmit={(e) => { e.preventDefault(); void fai('c', async () => { await api('/gestione/comunicazioni', 'POST', { tono: d.tono, titolo: d.titolo, testo: d.testo, url: d.url || null, destinatari: destinatari(), banner: d.banner, notifica: d.notifica, al: d.al ? new Date(d.al).toISOString() : null }); imposta(vuota); aggiorna('/gestione/comunicazioni', '/io'); }, tx('Pubblicata')); }}>
          <Campo nome={tx('Titolo')}>{(id) => <Testo id={id} required maxLength={120} value={d.titolo} onChange={(e) => imposta({ ...d, titolo: e.target.value })} />}</Campo>
          <Campo nome={tx('Testo')}>{(id) => <textarea id={id} className="testo" rows={3} maxLength={1000} value={d.testo} onChange={(e) => imposta({ ...d, testo: e.target.value })} />}</Campo>
          <div className="due-colonne">
            <Campo nome={tx('Tono')}>{(id) => <select id={id} value={d.tono} onChange={(e) => imposta({ ...d, tono: e.target.value })}><option value="info">{tx('Informazione')}</option><option value="attenzione">{tx('Attenzione')}</option><option value="problema">{tx('Problema')}</option></select>}</Campo>
            <Campo nome={tx('A chi')}>{(id) => <select id={id} value={d.a} onChange={(e) => imposta({ ...d, a: e.target.value })}><option value="tutti">{tx('A tutti')}</option>{FONTI.map((f) => <option key={f} value={`fonte:${f}`}>{tx('Chi cerca su {0}', NOME_FONTE[f])}</option>)}<option value="canale:telegram">{tx('Chi riceve su Telegram')}</option><option value="canale:email">{tx('Chi riceve per email')}</option><option value="ruolo:gestore">{tx('Solo a chi gestisce')}</option></select>}</Campo>
            <Campo nome={tx('Link')} aiuto={tx('Una pagina di Scoutly (/novita) o un sito https')}>{(id, x) => <Testo id={id} aria-describedby={x} value={d.url} onChange={(e) => imposta({ ...d, url: e.target.value })} />}</Campo>
            <Campo nome={tx('Fino a')}>{(id) => <input id={id} className="testo" type="datetime-local" value={d.al} onChange={(e) => imposta({ ...d, al: e.target.value })} />}</Campo>
          </div>
          <span className="in-riga-stretta"><label className="spunta-piccola"><input type="checkbox" checked={d.banner} onChange={(e) => imposta({ ...d, banner: e.target.checked })} />{tx('Striscia in cima')}</label><label className="spunta-piccola"><input type="checkbox" checked={d.notifica} onChange={(e) => imposta({ ...d, notifica: e.target.checked })} />{tx('Centro notifiche')}</label></span>
          <span><Bottone tono="primo" type="submit" disabled={!d.titolo.trim() || (!d.banner && !d.notifica)} carica={occupato === 'c'}>{tx('Pubblica')}</Bottone></span>
        </form>
      </Blocco>
      <Carica<{ voci: Comunicazione[] }> da="/gestione/comunicazioni">{(x) => (x.voci.length ? <Blocco titolo={tx('Pubblicate')}><ul className="verifiche">{x.voci.map((c) => <li key={c.id}><strong>{c.titolo}</strong><small className="tenue">{[quandoIntero(c.dal), tx('Persone: {0}. Chiusa da: {1}', c.persone, c.chiusa)].join(' · ')}</small>{c.ritirataIl ? <span className="chip">{tx('ritirata')}</span> : <Bottone piccolo carica={occupato === c.id} onClick={() => void fai(c.id, async () => { await api(`/gestione/comunicazioni/${c.id}`, 'DELETE'); aggiorna('/gestione/comunicazioni', '/io'); }, tx('Ritirata'))}>{tx('Ritira')}</Bottone>}</li>)}</ul></Blocco> : null)}</Carica>
    </>
  );
}

// ── Persone ─────────────────────────────────────────────────────────────────────────────────────────────────
type Persona = { id: string; email: string; nome: string; ruolo: string; creatoIl: string; ultimoAccesso: string | null; sospesoIl: string | null; sospesoMotivo: string | null; cestinatoIl: string | null; piano: string; pianoFino: string | null; dueFattori: boolean; ricerche: number; attive: number };
type Scheda = Persona & { daAmbiente: boolean; canali: { tipo: string; stato: string; quanti: number }[]; fonti: { fonte: Fonte; ricerche: number }[]; settimana: { inviati: number; falliti: number; trovati: number }; sessioni: number; segnalazioni: { id: string; codice: string; titolo: string; stato: string }[]; registro: { quando: string; azione: string; oggetto: string | null; chi: string | null }[] };
const NOME_RUOLO: Record<string, string> = { utente: k('Utente'), moderatore: k('Moderatore'), gestore: k('Gestore') };
function Persone({ io }: { io: Io }) {
  const [f, imposta] = useState({ testo: '', stato: '', ruolo: '' });
  const [aperta, apri] = useState<string | null>(null);
  const [pagina, vaiA] = useState(0);
  const q = new URLSearchParams([...Object.entries(f).filter(([, v]) => v), ['offset', String(pagina * 50)]]);
  return (
    <>
      <div className="filtri">
        <Testo type="search" className="testo-stretto" aria-label={tx('Cerca')} placeholder={tx('Nome o email')} value={f.testo} onChange={(e) => { vaiA(0); imposta({ ...f, testo: e.target.value }); }} />
        <select aria-label={tx('Stato')} value={f.stato} onChange={(e) => { vaiA(0); imposta({ ...f, stato: e.target.value }); }}><option value="">{tx('Ogni stato')}</option><option value="attive">{tx('Attive')}</option><option value="sospese">{tx('Sospese')}</option><option value="cestino">{tx('In cancellazione')}</option></select>
        <select aria-label={tx('Ruolo')} value={f.ruolo} onChange={(e) => { vaiA(0); imposta({ ...f, ruolo: e.target.value }); }}><option value="">{tx('Ogni ruolo')}</option>{Object.entries(NOME_RUOLO).map(([r, n]) => <option key={r} value={r}>{tx(n)}</option>)}</select>
      </div>
      <Carica<{ voci: Persona[]; totale: number }> da={`/gestione/persone?${q}`}>{(d) => (
        <section className="riquadro"><p className="tenue">{quanti(d.totale, '{0} persona', '{0} persone')}</p>
          <div className="scorri"><table className="tabella tabella-persone"><thead><tr><th scope="col">{tx('Persona')}</th><th scope="col">{tx('Ruolo')}</th><th scope="col">{tx('Ricerche')}</th><th scope="col">{tx('Ultimo accesso')}</th><th scope="col">{tx('Stato')}</th></tr></thead>
            <tbody>{d.voci.map((p) => <tr key={p.id}><td><button type="button" className="collegamento" onClick={() => apri(p.id)}>{p.nome || p.email}</button><small className="tenue">{p.email}</small></td><td>{tx(NOME_RUOLO[p.ruolo] ?? p.ruolo)}</td><td>{p.attive}/{p.ricerche}</td><td>{p.ultimoAccesso ? fa(p.ultimoAccesso) : tx('mai')}</td><td>{p.sospesoIl ? <span className="chip chip-male">{tx('sospesa')}</span> : p.cestinatoIl ? <span className="chip chip-attesa">{tx('in cancellazione')}</span> : <span className="chip chip-bene">{tx('attiva')}</span>}</td></tr>)}</tbody></table></div>
          {d.totale > 50 && <span className="in-riga-stretta"><Bottone piccolo disabled={pagina === 0} onClick={() => vaiA(pagina - 1)}>{tx('Indietro')}</Bottone><Bottone piccolo disabled={(pagina + 1) * 50 >= d.totale} onClick={() => vaiA(pagina + 1)}>{tx('Avanti')}</Bottone></span>}
        </section>
      )}</Carica>
      {aperta && <Finestra titolo={tx('Persona')} larga chiudi={() => apri(null)}><Carica<Scheda> da={`/gestione/persone/${aperta}`}>{(p) => <UnaPersona p={p} mia={p.email === io.email} chiudi={() => apri(null)} />}</Carica></Finestra>}
    </>
  );
}
function UnaPersona({ p, mia, chiudi }: { p: Scheda; mia: boolean; chiudi: () => void }) {
  const { occupato, fai } = useAzione();
  const [motivo, scrivi] = useState('');
  const [elimina, chiedi] = useState('');
  const azione = (a: string, bene: string, corpo: object = {}): void => void fai(a, async () => { await api(`/gestione/persone/${p.id}/${a}`, 'POST', corpo); aggiorna('/gestione/persone', '/gestione/panoramica'); if (a === 'elimina') chiudi(); }, bene);
  const fissa = mia || p.daAmbiente;
  return (
    <div className="pila-stretta">
      <p><strong>{p.nome || p.email}</strong> <span className="tenue">{p.email} · {tx('iscritta il {0}', dataIntera(p.creatoIl))} · {tx('{0} dispositivi collegati', p.sessioni)} · {p.dueFattori ? tx('verifica in due passaggi accesa') : tx('senza verifica in due passaggi')}</span></p>
      <dl className="dati">
        <div><dt>{tx('Ricerche')}</dt><dd>{tx('{0} attive su {1}', p.attive, p.ricerche)} {p.fonti.map((f) => `${NOME_FONTE[f.fonte]} ${f.ricerche}`).join(', ')}</dd></div>
        <div><dt>{tx('Canali')}</dt><dd>{p.canali.map((c) => `${c.tipo} ${c.stato !== 'attivo' ? `(${c.stato})` : ''} ${c.quanti}`).join(', ') || tx('nessuno')}</dd></div>
        <div><dt>{tx('In sette giorni')}</dt><dd>{tx('{0} annunci trovati, {1} messaggi mandati, {2} non partiti', p.settimana.trovati, p.settimana.inviati, p.settimana.falliti)}</dd></div>
        <div><dt>{tx('Segnalazioni')}</dt><dd>{p.segnalazioni.map((s) => `${s.codice} ${s.titolo}`).join('; ') || tx('nessuna')}</dd></div>
      </dl>
      <p className="tenue">{tx('Le parole cercate e gli annunci non si vedono da qui: sono della persona.')}</p>
      {fissa ? <p className="nota">{mia ? tx('È il tuo conto: queste azioni le può fare solo un altro gestore.') : tx('È gestore dalla configurazione del server (INITIAL_ADMIN_EMAIL o SCOUTLY_GESTORI): si cambia da lì.')}</p> : <>
        <div className="in-riga-stretta">
          <label className="campo-in-riga">{tx('Ruolo')}<select value={p.ruolo} disabled={occupato !== null} onChange={(e) => azione('ruolo', tx('Ruolo cambiato'), { ruolo: e.target.value })}>{Object.entries(NOME_RUOLO).map(([r, n]) => <option key={r} value={r}>{tx(n)}</option>)}</select></label>
          <label className="campo-in-riga">{tx('Piano')}<select value={p.piano} disabled={occupato !== null} onChange={(e) => azione('piano', tx('Piano cambiato'), { piano: e.target.value, fino: null })}><option value="free">Free</option><option value="pro">Pro</option><option value="premium">Premium</option></select></label>
          <Bottone piccolo carica={occupato === 'sessioni'} onClick={() => azione('sessioni', tx('Uscita da tutti i dispositivi'))}>{tx('Falla uscire ovunque')}</Bottone>
          {p.dueFattori && <Bottone piccolo carica={occupato === 'due-fattori'} onClick={() => azione('due-fattori', tx('Verifica tolta'))}>{tx('Togli la verifica in due passaggi')}</Bottone>}
        </div>
        {p.sospesoIl ? <p className="nota nota-male"><span>{tx('Sospesa {0}: {1}', fa(p.sospesoIl), p.sospesoMotivo || '–')}</span><Bottone piccolo tono="primo" carica={occupato === 'riattiva'} onClick={() => azione('riattiva', tx('Riattivata'))}>{tx('Riattiva')}</Bottone></p>
          : <form className="in-riga" onSubmit={(e) => { e.preventDefault(); azione('sospendi', tx('Sospesa: le sue ricerche sono ferme'), { motivo }); }}><Campo nome={tx('Sospendi, con il motivo che leggerà')}>{(id) => <Testo id={id} maxLength={300} required value={motivo} onChange={(e) => scrivi(e.target.value)} />}</Campo><Bottone type="submit" disabled={!motivo.trim()} carica={occupato === 'sospendi'}>{tx('Sospendi')}</Bottone></form>}
        <form className="in-riga" onSubmit={(e) => { e.preventDefault(); azione('elimina', tx('Conto eliminato'), { conferma: 'elimina' }); }}><Campo nome={tx('Elimina per sempre: scrivi la sua email')}>{(id) => <Testo id={id} autoComplete="off" value={elimina} onChange={(e) => chiedi(e.target.value)} />}</Campo><Bottone type="submit" tono="pericolo" disabled={elimina.trim().toLowerCase() !== p.email.toLowerCase()} carica={occupato === 'elimina'}>{tx('Elimina')}</Bottone></form>
      </>}
      {p.registro.length > 0 && <details className="numeri"><summary>{tx('Registro')}</summary><ul className="posta">{p.registro.map((r, i) => <li key={i}><span>{quandoIntero(r.quando)}</span><span>{r.azione} {r.oggetto} <span className="tenue">{r.chi}</span></span></li>)}</ul></details>}
    </div>
  );
}

// ── Copie ───────────────────────────────────────────────────────────────────────────────────────────────────
type Copie = { dove: 'cartella' | 's3' | null; ogniOre: number; tieni: number; voci: { id: string; creataIl: string; motivo: string; dove: string; nome: string; byte: string; durata: number; errore: string | null; verificataIl: string | null; verificaErrore: string | null; eliminataIl: string | null }[] };
const NOME_MOTIVO: Record<string, string> = { automatica: k('Automatica'), a_mano: k('A mano'), aggiornamento: k('Prima di un aggiornamento') };
/** I nomi a destra sono quelli che Railway dà al suo deposito: li riempie lui, qui non passa nessuna chiave. */
const VARIABILI_BUCKET = [['INDIRIZZO', 'ENDPOINT'], ['SECCHIO', 'BUCKET'], ['REGIONE', 'REGION'], ['CHIAVE', 'ACCESS_KEY_ID'], ['SEGRETO', 'SECRET_ACCESS_KEY']].map(([nostro, loro]) => `COPIE_S3_${nostro}=\${{Bucket.${loro}}}`).join('\n');
function CopieDiSicurezza() {
  const { occupato, fai } = useAzione();
  return (
    <Carica<Copie> da="/gestione/copie">{(d) => (
      <Blocco titolo={tx('Copie di sicurezza')} sotto={tx('Cifrate con la chiave del server. «Verifica» la ripristina davvero in un database vuoto e conta le righe: la produzione non si tocca.')}>
        <p>{d.dove ? (d.ogniOre ? tx('Automatiche ogni {0} ore, in {1}. Ne tengo {2}.', d.ogniOre, d.dove === 's3' ? tx('un deposito S3') : tx('una cartella del server'), d.tieni) : tx('Quelle automatiche sono spente: si accendono con COPIE_OGNI_ORE. Puoi farne una quando vuoi.')) : <span className="testo-male">{tx('Le copie automatiche sono spente: manca dove metterle (COPIE_CARTELLA o COPIE_S3_…). Intanto scaricale da qui.')}</span>}</p>
        {!d.dove && <details className="istruzioni"><summary>{tx('Come accenderle su Railway')}</summary><ol className="passaggi">
          <li>{ric('Nel progetto su Railway premi «Create», scegli «Bucket» e una regione europea. Si paga a consumo, sul peso delle copie: <0>i prezzi</0>.', <a href="https://docs.railway.com/storage-buckets/billing" target="_blank" rel="noreferrer" />)}</li>
          <li>{tx('Nelle variabili del servizio di Scoutly, con «Raw Editor», aggiungi queste righe. Se il bucket ha un altro nome, scrivilo al posto di «Bucket».')}<pre className="blocco-testo">{VARIABILI_BUCKET}</pre><Copiabile testo={VARIABILI_BUCKET} soloPulsante /></li>
          <li>{tx('Railway riavvia Scoutly. Torna qui, premi «Fai una copia adesso» e poi «Verifica».')}</li></ol></details>}
        <span className="in-riga-stretta">{d.dove && <Bottone tono="primo" carica={occupato === 'fai'} onClick={() => void fai('fai', async () => { await api('/gestione/copie', 'POST', {}); aggiorna('/gestione/copie'); }, tx('Copia fatta'))}>{tx('Fai una copia adesso')}</Bottone>}
          <Bottone carica={occupato === 'scarica'} onClick={() => void fai('scarica', async () => { const r = await apiGrezza('/gestione/copie/scarica', 'POST', {}); const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await r.blob()), download: r.headers.get('x-nome-file') ?? 'scoutly.copia' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); aggiorna('/gestione/copie'); }, tx('Scaricata: tienila insieme alla chiave SCOUTLY_CHIAVE, senza non si apre'))}>{tx('Scarica una copia')}</Bottone></span>
        {d.voci.length > 0 && <div className="scorri"><table className="tabella"><thead><tr><th scope="col">{tx('Quando')}</th><th scope="col">{tx('Perché')}</th><th scope="col">{tx('Peso')}</th><th scope="col">{tx('Verifica')}</th></tr></thead><tbody>{d.voci.map((c) => <tr key={c.id}><td>{quandoIntero(c.creataIl)}</td><td>{tx(NOME_MOTIVO[c.motivo] ?? c.motivo)}</td><td>{c.errore ? <span className="testo-male">{tr(c.errore)}</span> : byte(c.byte)}</td><td>{c.eliminataIl ? <span className="tenue">{tx('eliminata')}</span> : c.verificaErrore ? <span className="testo-male">{tr(c.verificaErrore)}</span> : c.verificataIl ? <span className="bollo bollo-bene">{fa(c.verificataIl)}</span> : c.dove === 'scarico' || c.errore ? '–' : <Bottone piccolo carica={occupato === c.id} onClick={() => void fai(c.id, async () => { await api(`/gestione/copie/${c.id}/verifica`, 'POST', {}); aggiorna('/gestione/copie'); }, tx('Si ripristina: dati completi'))}>{tx('Verifica')}</Bottone>}</td></tr>)}</tbody></table></div>}
      </Blocco>
    )}</Carica>
  );
}

// ── Consumi, registri, conservazione ────────────────────────────────────────────────────────────────────────
type Consumo = { prezzi: { limiteDbMb: number | null; costoWhatsApp: number | null; costoMese: number | null }; messaggi: { tipo: string; bene: number; male: number }[]; stimaWhatsApp: number | null; pagine: { fonte: Fonte; pagine: number; dettagli: number; massimo: number }[]; tabelle: { nome: string; byte: string; righe: string }[]; db: number; processo: { richieste: number; uscitiByte: number; processore: number; memoriaMb: number; accesoDaMin: number } };
function Consumi() {
  return (
    <Carica<Consumo> da="/gestione/consumi">{(d) => (
      <>
        <div className="tessere"><Tessera nome={tx('Database')} n={byte(d.db)} sotto={d.prezzi.limiteDbMb ? tx('su {0} MB', numero(d.prezzi.limiteDbMb)) : tx('limite non indicato')} />{d.messaggi.map((m) => <Tessera key={m.tipo} nome={m.tipo} n={numero(m.bene)} sotto={tx('{0} non partiti, 30 giorni', numero(m.male))} />)}{d.stimaWhatsApp !== null && <Tessera nome={tx('WhatsApp, stima')} n={euro(d.stimaWhatsApp * 100)} sotto={tx('con il prezzo scritto sotto')} />}</div>
        <section className="riquadro"><h2>{tx('Questo processo')}</h2>
          <p>{tx('Acceso da {0} ore. Processore: in media {1}% di un nucleo. Memoria: {2} MB. Traffico in uscita: {3}, richieste servite: {4}.', numero(Math.round(d.processo.accesoDaMin / 6) / 10), numero(d.processo.processore), numero(d.processo.memoriaMb), byte(d.processo.uscitiByte), numero(d.processo.richieste))}</p>
          <p className="tenue">{tx('Sono misure prese qui e ripartono a ogni riavvio. Quanto paghi lo dice solo la pagina «Usage» del servizio che ospita Scoutly.')}</p></section>
        <section className="riquadro"><h2>{tx('Pagine lette in 30 giorni')}</h2><div className="scorri"><table className="tabella"><thead><tr><th scope="col">{tx('Marketplace')}</th><th scope="col">{tx('Pagine')}</th><th scope="col">{tx('Di singoli annunci')}</th><th scope="col">{tx('Giorno più pieno')}</th></tr></thead><tbody>{d.pagine.map((p) => <tr key={p.fonte}><td>{NOME_FONTE[p.fonte]}</td><td>{numero(p.pagine)}</td><td>{numero(p.dettagli)}</td><td>{numero(p.massimo)}</td></tr>)}</tbody></table></div></section>
        <section className="riquadro"><h2>{tx('Tabelle più grandi')}</h2><div className="scorri"><table className="tabella"><tbody>{d.tabelle.map((t) => <tr key={t.nome}><td><code>{t.nome}</code></td><td>{byte(t.byte)}</td><td>{Number(t.righe) > 0 ? tx('{0} righe', numero(Number(t.righe))) : '–'}</td></tr>)}</tbody></table></div></section>
        <Prezzi p={d.prezzi} />
      </>
    )}</Carica>
  );
}
function Prezzi({ p }: { p: Consumo['prezzi'] }) {
  const [d, imposta] = useState({ limiteDbMb: p.limiteDbMb === null ? '' : String(p.limiteDbMb), costoWhatsApp: p.costoWhatsApp === null ? '' : String(p.costoWhatsApp), costoMese: p.costoMese === null ? '' : String(p.costoMese) });
  const { occupato, fai } = useAzione();
  const n = (v: string): number | null => { const x = Number(v.replace(',', '.')); return v.trim() && Number.isFinite(x) ? x : null; };
  return (
    <Blocco titolo={tx('Prezzi e limiti')} sotto={tx('Scoutly non legge le fatture: scrivi qui quello che paghi e i limiti del tuo piano, e le stime useranno questi numeri.')}>
      <form className="in-riga" onSubmit={(e) => { e.preventDefault(); void fai('p', async () => { await api('/gestione/consumi', 'PUT', { limiteDbMb: n(d.limiteDbMb), costoWhatsApp: n(d.costoWhatsApp), costoMese: n(d.costoMese) }); aggiorna('/gestione/consumi'); }, tx('Salvato')); }}>
        <Campo nome={tx('Spazio del database, MB')}>{(id) => <Testo id={id} inputMode="decimal" value={d.limiteDbMb} onChange={(e) => imposta({ ...d, limiteDbMb: e.target.value })} />}</Campo>
        <Campo nome={tx('Un messaggio WhatsApp, €')}>{(id) => <Testo id={id} inputMode="decimal" value={d.costoWhatsApp} onChange={(e) => imposta({ ...d, costoWhatsApp: e.target.value })} />}</Campo>
        <Campo nome={tx('Hosting al mese, €')}>{(id) => <Testo id={id} inputMode="decimal" value={d.costoMese} onChange={(e) => imposta({ ...d, costoMese: e.target.value })} />}</Campo>
        <Bottone type="submit" carica={occupato === 'p'}>{tx('Salva')}</Bottone>
      </form>
    </Blocco>
  );
}

function Registri() {
  const [dove, scegli] = useState('');
  const { occupato, fai } = useAzione();
  return (
    <>
      <Carica<{ gruppi: { tipo: string; motivo: string; quanti: number; persone: number; ultimo: string }[] }> da="/gestione/falliti">{(d) => (d.gruppi.length ? (
        <Blocco titolo={tx('Avvisi non partiti')} sotto={tx('Rimandarli parte solo dove il canale adesso funziona e l\'annuncio c\'è ancora, in un riepilogo per persona.')}>
          <ul className="posta">{d.gruppi.map((g, i) => <li key={i}><span>{g.quanti} · {g.tipo}</span><span>{tr(g.motivo)} <span className="tenue">{tx('Persone: {0}. Ultimo: {1}', g.persone, fa(g.ultimo))}</span></span></li>)}</ul>
          <span className="in-riga-stretta">{(['riprova', 'archivia'] as const).map((a) => <Bottone key={a} carica={occupato === a} onClick={() => void fai(a, async () => { await api(`/gestione/falliti/${a}`, 'POST', {}); aggiorna('/gestione/falliti', '/gestione/panoramica'); }, a === 'riprova' ? tx('Rimessi in fila') : tx('Archiviati'))}>{a === 'riprova' ? tx('Rimanda') : tx('Archivia')}</Bottone>)}</span>
        </Blocco>
      ) : null)}</Carica>
      <Carica<{ voci: { id: string; quando: string; dove: string; messaggio: string }[]; dove: string[] }> da={`/gestione/errori${dove ? `?dove=${encodeURIComponent(dove)}` : ''}`}>{(d) => (
        <Blocco titolo={tx('Errori')} sotto={tx('Chiavi, indirizzi e codici sono già nascosti.')}>
          <select aria-label={tx('Dove')} value={dove} onChange={(e) => scegli(e.target.value)}><option value="">{tx('Ovunque')}</option>{d.dove.map((x) => <option key={x}>{x}</option>)}</select>
          {d.voci.length ? <ul className="posta registro">{d.voci.map((e) => <li key={e.id}><span>{quandoIntero(e.quando)} · {e.dove}</span><span>{e.messaggio}</span></li>)}</ul> : <p className="tenue">{tx('Nessun errore.')}</p>}
        </Blocco>
      )}</Carica>
      <Carica<{ voci: { id: string; quando: string; chi: string | null; ruolo: string | null; azione: string; oggetto: string | null; dettagli: object; richiesta: string | null }[] }> da="/gestione/registro">{(d) => (
        <Blocco titolo={tx('Registro del pannello')} sotto={tx('Chi ha fatto cosa. Non si modifica e non si cancella da qui.')}>
          {d.voci.length ? <ul className="posta registro">{d.voci.map((r) => <li key={r.id}><span>{quandoIntero(r.quando)}</span><span><strong>{r.azione}</strong> {r.oggetto} <span className="tenue">{r.chi ?? tx('sistema')}{Object.keys(r.dettagli ?? {}).length ? ` · ${JSON.stringify(r.dettagli)}` : ''}</span></span></li>)}</ul> : <p className="tenue">{tx('Ancora niente.')}</p>}
        </Blocco>
      )}</Carica>
      <Carica<{ voci: { versione: string; installataIl: string; avviataIl: string; avvii: number }[]; attuale: string }> da="/gestione/versioni">{(d) => <Blocco titolo={tx('Versioni installate')}><ul className="posta">{d.voci.map((v) => <li key={v.versione}><span>{v.versione}{v.versione === d.attuale && ` (${tx('questa')})`}</span><span>{tx('dal {0}, {1} avvii', quandoIntero(v.installataIl), v.avvii)}</span></li>)}</ul></Blocco>}</Carica>
    </>
  );
}

type Regola = { nome: string; titolo: string; spiega: string; giorni: number; minimo: number; massimo: number };
function Conservazione() {
  const { fai } = useAzione();
  return (
    <Carica<{ regole: Regola[]; valori: Record<string, number> }> da="/gestione/conservazione">{(d) => (
      <Blocco titolo={tx('Per quanto si tengono i dati')} sotto={tx('Preferiti, acquistati e ricerche non scadono mai. Cambiare un tempo aggiorna anche la pagina Privacy.')}>
        <ul className="funzioni">{d.regole.map((r) => <li key={r.nome}><span><strong>{tx(r.titolo)}</strong><small>{tx(r.spiega)}</small></span><label className="campo-in-riga"><input className="testo giorni" type="number" min={r.minimo} max={r.massimo} defaultValue={d.valori[r.nome]} aria-label={tx('{0}, giorni', tx(r.titolo))} onBlur={(e) => { const v = Number(e.target.value); if (v !== d.valori[r.nome]) void fai(r.nome, async () => { await api('/gestione/conservazione', 'PUT', { [r.nome]: v }); aggiorna('/gestione/conservazione'); }, tx('Salvato')); }} />{tx('giorni')}</label></li>)}</ul>
      </Blocco>
    )}</Carica>
  );
}

const PARTI: { id: string; nome: string; icona: LucideIcon; staff?: boolean }[] = [
  { id: 'panoramica', nome: k('Panoramica'), icona: Gauge, staff: true }, { id: 'segnalazioni', nome: k('Segnalazioni'), icona: LifeBuoy, staff: true }, { id: 'marketplace', nome: k('Marketplace'), icona: Radio }, { id: 'persone', nome: k('Persone'), icona: Users },
  { id: 'funzioni', nome: k('Funzioni e manutenzione'), icona: Flag }, { id: 'comunicazioni', nome: k('Comunicazioni'), icona: Megaphone }, { id: 'collegamenti', nome: k('Collegamenti'), icona: Link2 }, { id: 'copie', nome: k('Copie di sicurezza'), icona: DatabaseBackup },
  { id: 'consumi', nome: k('Consumi'), icona: Activity }, { id: 'registri', nome: k('Registri'), icona: ScrollText }, { id: 'conservazione', nome: k('Conservazione'), icona: Hourglass },
];

export function Gestione({ io, parte }: { io: Io; parte: string | null }) {
  const [verificato, fatto] = useState(false);
  const voci = PARTI.filter((p) => p.staff || io.gestore);
  const qui = voci.find((p) => p.id === parte)?.id ?? 'panoramica';
  // Sul telefono le parti scorrono di lato: quella aperta si deve vedere.
  const menu = useRef<HTMLElement>(null);
  useEffect(() => { const m = menu.current; const a = m?.querySelector<HTMLElement>('[aria-current]'); if (m && a) m.scrollLeft = a.offsetLeft - (m.clientWidth - a.offsetWidth) / 2; }, [qui]);
  if (io.dueFattori.serve && !verificato) return <><Testata titolo={tx('Gestione')} sotto={tx('Il pannello di chi manda avanti Scoutly')} /><ServeVerifica io={io} fatto={() => fatto(true)} /></>;
  return (
    <>
      <Testata titolo={tx('Gestione')} sotto={ric('{0}', io.gestore ? tx('Tutto quello che cambi qui finisce nel registro') : tx('Come moderatore vedi la panoramica e le segnalazioni'))} />
      <nav className="pannello-menu" ref={menu} aria-label={tx('Parti del pannello')}>{voci.map((p) => <Vai key={p.id} a={`/gestione/${p.id}`} aria-current={p.id === qui ? 'page' : undefined}><p.icona size={17} aria-hidden="true" />{tx(p.nome)}</Vai>)}</nav>
      <div className="pannello">
        {qui === 'panoramica' && <Panoramica />}
        {qui === 'segnalazioni' && <Segnalazioni />}
        {qui === 'marketplace' && <Marketplace />}
        {qui === 'persone' && <Persone io={io} />}
        {qui === 'funzioni' && <Funzioni />}
        {qui === 'comunicazioni' && <Comunicazioni />}
        {qui === 'collegamenti' && <Collegamenti />}
        {qui === 'copie' && <CopieDiSicurezza />}
        {qui === 'consumi' && <Consumi />}
        {qui === 'registri' && <Registri />}
        {qui === 'conservazione' && <Conservazione />}
      </div>
    </>
  );
}
