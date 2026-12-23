import { ArrowDown, ArrowRight, ArrowUp, Bell, ChartColumn, LayoutDashboard, Search, Star, TrendingDown, X, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NOME_RIQUADRO, RIQUADRI, type Aspetto, type Riquadro } from '../../condiviso/aspetto.ts';
import { NOME_FONTE, type Spec } from '../../condiviso/tipi.ts';
import { Foto } from '../componenti/annuncio.tsx';
import { salvaAspetto } from '../componenti/aspetto.tsx';
import { CartaAvvio } from '../componenti/avvio.tsx';
import { Attesa, Bottone, Finestra, Guasto, Interruttore, useAzione } from '../componenti/base.tsx';
import { Andamento, TabellaGiorni } from '../componenti/grafici.tsx';
import { MarchioMercato, StatoMercatoEtichetta } from '../componenti/mercati.tsx';
import { Onda } from '../componenti/onda.tsx';
import { fa, quanti, tra } from '../date.ts';
import { euro, k, numero, ric, tr, tx } from '../lingua.ts';
import { conParametri, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Dashboard as Dati, Io, Marketplace, Trovato } from '../tipi.ts';

const STATI: Record<string, { nome: string; tono: string }> = {
  attiva: { nome: k('Attivo'), tono: 'bene' }, pausa: { nome: k('In pausa'), tono: 'cosi' }, ferma: { nome: k('Fermo'), tono: 'male' }, manuale: { nome: k('Fermo'), tono: 'male' }, spenta: { nome: k('Spento'), tono: 'spento' },
};

export function statoDi(m: Marketplace): { nome: string; tono: string; testo: string } {
  const s = m.accesa ? (m.email && (m.stato === 'ferma' || m.stato === 'manuale') ? STATI.attiva! : STATI[m.stato] ?? STATI.spenta!) : STATI.spenta!;
  const fermo = m.stato === 'ferma' || m.stato === 'manuale';
  const testo = !m.accesa ? tx('Spento da te') : m.id === 'wallapop' ? tr(m.nota)
    // Subito con le pagine rifiutate ma le email che arrivano: funziona, e va detto così.
    : m.email && fermo ? tx('Legge gli avvisi email{0} · le pagine le rifiuta questo server{1}', m.email.ultima ? tx(', l\'ultimo {0}', fa(m.email.ultima)) : '', m.finoA ? tx(', riprova {0}', tra(m.finoA)) : '')
      : m.finoA ? tx('Riprende {0}', tra(m.finoA)) : m.motivo ? tr(m.motivo) : m.ultima ? tx('Ultimo controllo {0}', fa(m.ultima)) : tr(m.nota);
  return { ...s, nome: tx(s.nome), testo };
}

export function RigaMarketplace({ m, lungo = false }: { m: Marketplace; lungo?: boolean }) {
  const { occupato, fai } = useAzione();
  const s = statoDi(m);
  const w = m.settimana;
  return (
    <li className="market">
      <MarchioMercato fonte={m.id} />
      <span className="market-testi">
        <small>{s.testo}{lungo && m.motivo && !s.testo.includes(tr(m.motivo)) ? `. ${tr(m.motivo)}` : ''}</small>
        {lungo && m.accesa && m.id !== 'wallapop' && <small>{[m.prossima ? tx('Prossimo controllo {0}', tra(m.prossima)) : '', w.riuscite + w.fallite > 0 ? tx('In sette giorni: {0} letture riuscite, {1} fallite, {2} annunci', numero(w.riuscite), numero(w.fallite), numero(w.trovati)) : '',
          m.tetto !== null && m.oggi !== null ? tx('{0} di {1} richieste oggi', numero(m.oggi), numero(m.tetto)) : '', m.intervalloSec ? tx('una ogni {0} secondi', m.intervalloSec) : ''].filter(Boolean).join(' · ')}</small>}
        {lungo && m.ultimoErrore && <small className="tenue">{tx('Ultimo problema {0}: {1}', fa(m.ultimoErrore.quando), tr(m.ultimoErrore.testo))}</small>}
        {lungo && m.dettagliFermi && <small>{tr(m.dettagliFermi)}</small>}
      </span>
      <StatoMercatoEtichetta stato={m.statoMercato} />
      <Interruttore nome={tx('Usa {0}', m.nome)} acceso={m.accesa} disabled={occupato !== null} cambia={(accesa) => void fai('m', async () => { await api(`/marketplace/${m.id}`, 'PUT', { accesa }); aggiorna('/marketplace', '/dashboard', '/ricerche'); }, accesa ? tx('{0} riacceso', m.nome) : tx('{0} spento: le ricerche restano', m.nome))} />
    </li>
  );
}

function Numero({ a, icona: I, tono, nome, n, sotto }: { a: string; icona: LucideIcon; tono: string; nome: string; n: number; sotto: ReactNode }) {
  return <Vai a={a} className="numerone"><span className={`numerone-icona tinta-${tono}`}><I size={24} aria-hidden="true" /></span><span><span className="numerone-nome">{nome}</span><strong>{numero(n)}</strong><small>{sotto}</small></span></Vai>;
}

const RigaAlert = ({ t, conSconto = false }: { t: Trovato; conSconto?: boolean }) => {
  const sceso = conSconto && t.prezzo !== null && t.prezzoSalvato !== null && t.prezzo < t.prezzoSalvato;
  return (
    <li><Vai a={conParametri({ annuncio: t.id })} className="riga-alert"><Foto src={t.foto} /><span><strong>{t.titolo || tx('Annuncio eBay')}</strong><small>{[t.ricerche.map((r) => r.titolo).join(', '), conSconto && t.salvatoIl ? tx('salvato {0}', fa(t.salvatoIl)) : t.iniziale ? tx('c\'era già') : fa(t.trovatoIl)].filter(Boolean).join(', ')}</small></span><span className="riga-alert-prezzo">{euro(t.prezzo, t.valuta)}<small className={sceso ? 'su' : ''}>{sceso ? <><TrendingDown size={13} aria-hidden="true" /> {euro(t.prezzoSalvato! - t.prezzo!, t.valuta)}</> : NOME_FONTE[t.fonte]}</small></span>{!conSconto && !t.visto && !t.iniziale && <i className="pallino" aria-label={tx('Nuovo')} />}</Vai></li>
  );
};

/** Quali riquadri vedere e in che ordine: vale su ogni dispositivo. */
function Personalizza({ aspetto, chiudi }: { aspetto: Aspetto; chiudi: () => void }) {
  const [a, imposta] = useState(aspetto);
  const { occupato, fai } = useAzione();
  const sposta = (i: number, verso: -1 | 1): void => imposta((v) => { const o = [...v.ordine]; const altro = o[i + verso]; if (!altro) return v; o[i + verso] = o[i]!; o[i] = altro; return { ...v, ordine: o }; });
  return (
    <Finestra titolo={tx('Personalizza la dashboard')} chiudi={chiudi} piede={<><Bottone onClick={() => imposta({ ...a, ordine: [...RIQUADRI], nascosti: [], compatto: false })}>{tx('Come all\'inizio')}</Bottone><Bottone tono="primo" carica={occupato === 's'} onClick={() => void fai('s', async () => { await salvaAspetto({ aspetto: a }); chiudi(); }, tx('Salvato'))}>{tx('Salva')}</Bottone></>}>
      <div className="riga-interruttore"><span>{ric('Dashboard compatta<0>Righe più strette e meno spazio tra i riquadri</0>', <small />)}</span><Interruttore nome={tx('Dashboard compatta')} acceso={a.compatto} cambia={(compatto) => imposta({ ...a, compatto })} /></div>
      <ul className="riquadri-scelta">{a.ordine.map((r, i) => (
        <li key={r}>
          <Interruttore nome={tx('Mostra «{0}»', tx(NOME_RIQUADRO[r]))} acceso={!a.nascosti.includes(r)} cambia={(si) => imposta({ ...a, nascosti: si ? a.nascosti.filter((x) => x !== r) : [...a.nascosti, r] })} />
          <span>{tx(NOME_RIQUADRO[r])}</span>
          <button type="button" className="icona-sola" aria-label={tx('Sposta più su «{0}»', tx(NOME_RIQUADRO[r]))} disabled={i === 0} onClick={() => sposta(i, -1)}><ArrowUp size={18} aria-hidden="true" /></button>
          <button type="button" className="icona-sola" aria-label={tx('Sposta più giù «{0}»', tx(NOME_RIQUADRO[r]))} disabled={i === a.ordine.length - 1} onClick={() => sposta(i, 1)}><ArrowDown size={18} aria-hidden="true" /></button>
        </li>
      ))}</ul>
    </Finestra>
  );
}

const NOME_TIPO_CANALE: Record<string, string> = { telegram: 'Telegram', gruppo: k('Gruppo Telegram'), browser: k('Notifiche del browser'), email: k('Email'), whatsapp: 'WhatsApp' };

/** Gli avvisi non partiti: si dice perché, si può riprovare, e con la X il riquadro resta chiuso finché non ne fallisce uno nuovo. */
function Falliti({ d }: { d: Dati }) {
  const { occupato, fai } = useAzione();
  if (d.canali.guasti.length || !d.avvisiFalliti) return null;
  const chiudi = async (): Promise<void> => { await api('/chiusure', 'POST', { cosa: 'avvisi-falliti' }); aggiorna('/dashboard'); };
  return (
    <div className="striscia striscia-attenzione" role="status">
      <Bell size={18} aria-hidden="true" />
      <p><strong>{quanti(d.avvisiFalliti, '{0} avviso non è partito', '{0} avvisi non sono partiti')}</strong> ({[...new Set(d.falliti.map((f) => tx(NOME_TIPO_CANALE[f.tipo] ?? f.tipo)))].join(', ')}). {d.falliti[0]?.motivo ? `${tr(d.falliti[0].motivo).replace(/(?<![.!?])$/, '.')} ` : ''}{tx('Gli annunci li trovi comunque in Alert.')}</p>
      <Bottone piccolo carica={occupato === 'r'} onClick={() => void fai('r', async () => { await api('/avvisi-falliti/riprova', 'POST', {}); await chiudi(); }, tx('Li rimando adesso'))}>{tx('Riprova')}</Bottone>
      <button type="button" className="icona-sola" aria-label={tx('Chiudi: torna solo se ne fallisce un altro')} disabled={occupato !== null} onClick={() => { void fai('x', chiudi); }}><X size={18} aria-hidden="true" /></button>
    </div>
  );
}

export function Dashboard({ io, nuova }: { io: Io; nuova: (p?: Partial<Spec>) => void }) {
  const [giorni, imposta] = useState(7);
  const [scelgo, mettiScelgo] = useState(false);
  const { dati: d, errore, ricarica } = useDati<Dati>(`/dashboard?giorni=${giorni}`, 30_000);
  if (!d) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} alta />;
  const n = d.numeri;
  const vuota = n.ricercheAttive + n.ricercheInPausa === 0;
  const questa = (q: number): ReactNode => (q ? <em className="su">{ric('+{0} questa settimana', q)}</em> : tx('nessuno questa settimana'));
  const intestazione = (id: string, nome: string, a: string, link: string): ReactNode => <header><h2 id={id}>{nome}</h2><Vai a={a} className="collegamento">{link}<ArrowRight size={16} aria-hidden="true" /></Vai></header>;
  /** Largo: tutta la riga. Gli altri si affiancano, due per riga. */
  const pezzi: Record<Riquadro, { largo: boolean; dentro: ReactNode }> = {
    numeri: { largo: true, dentro: (
      <div className="numeroni">
        <Numero a="/ricerche" icona={Search} tono="viola" nome={tx('Ricerche attive')} n={n.ricercheAttive} sotto={n.ricercheInPausa ? tx('{0} in pausa', n.ricercheInPausa) : n.ricercheAttive ? `${d.giri === null ? tx('negli orari scelti') : tx('fino a {0} volte al giorno', d.giri)}` : tx('creane una')} />
        <Numero a="/alert?vista=nuovi" icona={Bell} tono="verde" nome={tx('Alert nuovi')} n={n.alertNuovi} sotto={n.alertSettimana ? tx('{0} questa settimana', n.alertSettimana) : tx('nessuno questa settimana')} />
        <Numero a="/alert" icona={ChartColumn} tono="azzurro" nome={tx('Prodotti trovati')} n={n.trovati} sotto={questa(n.trovatiSettimana)} />
        <Numero a="/preferiti" icona={Star} tono="ambra" nome={tx('Watchlist')} n={n.preferiti} sotto={n.ribassati ? <em className="su">{quanti(n.ribassati, '{0} sceso di prezzo', '{0} scesi di prezzo')}</em> : questa(n.preferitiSettimana)} />
      </div>
    ) },
    preferite: { largo: true, dentro: d.preferite.length > 0 && (
      <section className="riquadro" aria-labelledby="r-preferite">{intestazione('r-preferite', tx('Ricerche preferite'), '/ricerche', tx('Tutte'))}
        <ul className="preferite">{d.preferite.map((r) => <li key={r.id}><Vai a={`/ricerche/${r.id}`} className={r.stato === 'pausa' ? 'preferita-ferma' : ''}><Star size={16} aria-hidden="true" />{r.titolo}{r.nuovi > 0 && <b className="numero">+{r.nuovi}</b>}</Vai></li>)}</ul>
      </section>
    ) },
    giornata: { largo: true, dentro: <section className="riquadro" aria-labelledby="r-giornata"><h2 id="r-giornata">{tx('La giornata di Scoutly')}</h2><Onda fasce={d.giornata} /></section> },
    andamento: { largo: false, dentro: (
      <section className="riquadro" aria-labelledby="andamento">
        <header><h2 id="andamento">{tx('Annunci trovati')}</h2><select aria-label={tx('Periodo')} value={giorni} onChange={(e) => imposta(Number(e.target.value))}><option value={7}>{tx('Ultimi 7 giorni')}</option><option value={30}>{tx('Ultimi 30 giorni')}</option></select></header>
        <Andamento dati={d.andamento} />
        <TabellaGiorni dati={d.andamento} />
      </section>
    ) },
    alert: { largo: false, dentro: (
      <section className="riquadro" aria-labelledby="ultimi">{intestazione('ultimi', tx('Ultimi alert'), '/alert', tx('Vedi tutti'))}
        {d.ultimi.length ? <ul className="lista-alert">{d.ultimi.map((t) => <RigaAlert key={t.id} t={t} />)}</ul> : <div className="vuoto vuoto-piccolo"><p>{tx('Qui arrivano gli annunci giusti, appena escono.')}</p></div>}
      </section>
    ) },
    watchlist: { largo: false, dentro: d.watchlist.length > 0 && (
      <section className="riquadro" aria-labelledby="r-watchlist">{intestazione('r-watchlist', tx('Dalla watchlist'), '/preferiti', tx('Vedi tutti'))}
        <ul className="lista-alert">{d.watchlist.map((t) => <RigaAlert key={t.id} t={t} conSconto />)}</ul>
      </section>
    ) },
    marketplace: { largo: false, dentro: (
      <section className="riquadro" aria-labelledby="marketplace">{intestazione('marketplace', tx('Marketplace'), '/impostazioni#marketplace', tx('Gestisci'))}
        <ul className="lista-market">{d.marketplace.map((m) => <RigaMarketplace key={m.id} m={m} />)}</ul>
      </section>
    ) },
  };
  const visibili = io.aspetto.ordine.filter((r) => !io.aspetto.nascosti.includes(r) && Boolean(pezzi[r].dentro));
  // I riquadri stretti vicini si dividono in due colonne; quelli larghi le interrompono. Uno stretto rimasto solo prende tutta la riga.
  const righe: Riquadro[][] = [];
  for (const r of visibili) { const u = righe.at(-1); if (pezzi[r].largo || !u || pezzi[u[0]!].largo) righe.push([r]); else u.push(r); }
  return (
    <>
      <section className={`eroe${vuota ? '' : ' eroe-breve'}`}>
        <div className="eroe-testi">
          <h1>{ric('Ciao{0}! <1/>', io.nome ? ` ${io.nome.split(' ')[0]}` : '', <span aria-hidden="true">👋</span>)}</h1>
          <p>{!n.ricercheAttive ? tx('Dimmi cosa cerchi: controllo io negli orari che scegli.') : `${n.alertNuovi ? quanti(n.alertNuovi, '{0} annuncio nuovo da vedere', '{0} annunci nuovi da vedere') : tx('Niente di nuovo per ora')}. ${d.inCorso ? tx('Sto guardando adesso.') : d.prossimo ? tx('Prossimo sguardo {0}.', tra(d.prossimo)) : ''}`}</p>
        </div>
        {vuota ? <Onda fasce={d.giornata} /> : <Bottone piccolo icona={LayoutDashboard} aria-label={tx('Personalizza')} onClick={() => mettiScelgo(true)}>{tx('Personalizza')}</Bottone>}
      </section>
      {d.canali.guasti.length > 0 && <div className="striscia striscia-problema" role="status"><Bell size={18} aria-hidden="true" /><p>{d.canali.guasti.length === 1 ? tx('Gli avvisi su {0} non arrivano: {1}', tr(d.canali.guasti[0]!.etichetta), d.canali.guasti[0]!.motivo ? tr(d.canali.guasti[0]!.motivo) : tx('il canale non risponde')) : tx('{0} canali non ricevono più gli avvisi.', d.canali.guasti.length)}</p><Bottone piccolo onClick={() => vai('/impostazioni#avvisi')}>{tx('Controlla')}</Bottone></div>}
      <Falliti d={d} />
      {vuota ? <div className="griglia-due"><div className="pila"><CartaAvvio io={io} /><section className="riquadro"><h2>{tx('Cosa cerchi?')}</h2><p className="tenue">{tx('Una ricerca basta per cominciare: la modifichi quando vuoi.')}</p><Bottone tono="primo" icona={Search} onClick={() => nuova()}>{tx('Crea la prima ricerca')}</Bottone></section></div>{pezzi.marketplace.dentro}</div> : (
        <div className={`cruscotto${io.aspetto.compatto ? ' cruscotto-compatto' : ''}`}>
          <CartaAvvio io={io} />
          <p className="stato-sistema tenue">
            <span>{ric('Marketplace attivi: <0/> di {1}', <strong>{n.mercatiAttivi}</strong>, d.marketplace.length)}</span>
            <span>{ric('Ignorati: <0/>', <Vai a="/alert?vista=ignorati">{n.ignorati}</Vai>)}</span>
            <span>{ric('Acquistati: <0/>', <Vai a="/alert?vista=acquistati">{n.acquistati}</Vai>)}</span>
            <span className={n.erroriOggi ? 'testo-male' : ''}>{ric('Letture non riuscite nelle ultime 24 ore: {0}', n.erroriOggi)}</span>
            <span className={d.lavoroVivo ? '' : 'testo-male'}>{ric('Sistema: {0}', d.lavoroVivo ? tx('al lavoro') : tx('fermo'))}</span>
            {d.pausaAvvisi && <span className="testo-male">{ric('Avvisi in pausa fino {0}', tra(d.pausaAvvisi))}</span>}
          </p>
          {righe.map((r) => (r.length === 1 ? <div key={r[0]}>{pezzi[r[0]!].dentro}</div>
            : <div key={r.join()} className="cruscotto-due">{[0, 1].map((c) => <div key={c} className="pila">{r.filter((_, i) => i % 2 === c).map((x) => <div key={x}>{pezzi[x].dentro}</div>)}</div>)}</div>))}
        </div>
      )}
      {scelgo && <Personalizza aspetto={io.aspetto} chiudi={() => mettiScelgo(false)} />}
    </>
  );
}
