import { ArrowRight, Bell, ChartColumn, Check, Heart, Search, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { euro } from '../../condiviso/prezzi.ts';
import { NOME_FONTE, type Spec } from '../../condiviso/tipi.ts';
import { Foto } from '../componenti/annuncio.tsx';
import { MarchioMercato, StatoMercatoEtichetta } from '../componenti/mercati.tsx';
import { Attesa, Bottone, Guasto, Interruttore, useAzione } from '../componenti/base.tsx';
import { Andamento, TabellaGiorni } from '../componenti/grafici.tsx';
import { Onda } from '../componenti/onda.tsx';
import { fa, quanti, tra } from '../date.ts';
import { impedimento } from '../notifiche.ts';
import { conParametri, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Dashboard as Dati, Io, Marketplace, Trovato } from '../tipi.ts';

const STATI: Record<string, { nome: string; tono: string }> = {
  attiva: { nome: 'Attivo', tono: 'bene' }, pausa: { nome: 'In pausa', tono: 'cosi' }, ferma: { nome: 'Fermo', tono: 'male' }, manuale: { nome: 'Fermo', tono: 'male' }, spenta: { nome: 'Spento', tono: 'spento' },
};

export function statoDi(m: Marketplace): { nome: string; tono: string; testo: string } {
  const s = m.accesa ? (m.email && (m.stato === 'ferma' || m.stato === 'manuale') ? STATI.attiva! : STATI[m.stato] ?? STATI.spenta!) : STATI.spenta!;
  const fermo = m.stato === 'ferma' || m.stato === 'manuale';
  const testo = !m.accesa ? 'Spento da te' : m.id === 'wallapop' ? m.nota
    // Subito con le pagine rifiutate ma le email che arrivano: funziona, e va detto così.
    : m.email && fermo ? `Legge gli avvisi email${m.email.ultima ? `, l'ultimo ${fa(m.email.ultima)}` : ''} · le pagine le rifiuta questo server${m.finoA ? `, riprova ${tra(m.finoA)}` : ''}`
      : m.finoA ? `Riprende ${tra(m.finoA)}` : m.motivo ?? (m.ultima ? `Ultimo controllo ${fa(m.ultima)}` : m.nota);
  return { ...s, testo };
}

export function RigaMarketplace({ m, lungo = false }: { m: Marketplace; lungo?: boolean }) {
  const { occupato, fai } = useAzione();
  const s = statoDi(m);
  return (
    <li className="market">
      <MarchioMercato fonte={m.id} />
      <span className="market-testi"><small>{s.testo}{lungo && m.motivo && !s.testo.includes(m.motivo) ? `. ${m.motivo}` : ''}{lungo && m.tetto !== null && m.oggi !== null ? ` · ${m.oggi.toLocaleString('it-IT')} di ${m.tetto.toLocaleString('it-IT')} richieste oggi` : ''}{lungo && m.dettagliFermi ? ` · ${m.dettagliFermi}` : ''}</small></span>
      <StatoMercatoEtichetta stato={m.statoMercato} />
      <Interruttore nome={`Usa ${m.nome}`} acceso={m.accesa} disabled={occupato !== null} cambia={(accesa) => void fai('m', async () => { await api(`/marketplace/${m.id}`, 'PUT', { accesa }); aggiorna('/marketplace', '/dashboard', '/ricerche'); }, accesa ? `${m.nome} riacceso` : `${m.nome} spento: le ricerche restano`)} />
    </li>
  );
}

function Numero({ a, icona: I, tono, nome, n, sotto }: { a: string; icona: LucideIcon; tono: string; nome: string; n: number; sotto: ReactNode }) {
  return <Vai a={a} className="numerone"><span className={`numerone-icona tinta-${tono}`}><I size={24} aria-hidden="true" /></span><span><span className="numerone-nome">{nome}</span><strong>{n.toLocaleString('it-IT')}</strong><small>{sotto}</small></span></Vai>;
}

/** Al posto di «Scopri Scoutly Pro»: i passi che mancano perché gli avvisi arrivino davvero. */
function Passi({ d, io, nuova }: { d: Dati; io: Io; nuova: () => void }) {
  const ricerche = d.numeri.ricercheAttive + d.numeri.ricercheInPausa > 0;
  const passi = [
    { fatto: ricerche, testo: 'Crea la prima ricerca', fai: nuova },
    { fatto: d.canali.telegram || d.canali.email > 0, testo: io.servizi.telegram ? 'Collega Telegram, o un\'email' : 'Aggiungi un\'email', fai: () => vai('/impostazioni#avvisi') },
    ...(impedimento() && !d.canali.browser ? [] : [{ fatto: d.canali.browser, testo: 'Attiva le notifiche del browser', fai: () => vai('/impostazioni#avvisi') }]),
  ];
  const mancano = passi.filter((p) => !p.fatto);
  if (!mancano.length) return null;
  return (
    <section className="riquadro riquadro-viola" aria-labelledby="passi">
      <h2 id="passi">{ricerche ? 'Fatti avvisare' : 'Si parte da qui'}</h2>
      <p>{ricerche ? 'Le ricerche girano già. Scegli dove vuoi ricevere le novità.' : 'Dici una volta cosa cerchi. Poi guardo io, anche a pagina chiusa.'}</p>
      <ul className="passi">{passi.map((p) => <li key={p.testo} className={p.fatto ? 'passo-fatto' : ''}>{p.fatto ? <span><i><Check size={16} aria-hidden="true" /></i>{p.testo}</span> : <button type="button" onClick={p.fai}><i />{p.testo}<ArrowRight size={16} aria-hidden="true" /></button>}</li>)}</ul>
    </section>
  );
}

const RigaAlert = ({ t }: { t: Trovato }) => (
  <li><Vai a={conParametri({ annuncio: t.id })} className="riga-alert"><Foto src={t.foto} /><span><strong>{t.titolo}</strong><small>{t.ricerche.map((r) => r.titolo).join(', ')}, {t.iniziale ? 'c\'era già' : fa(t.trovatoIl)}</small></span><span className="riga-alert-prezzo">{euro(t.prezzo, t.valuta)}<small>{NOME_FONTE[t.fonte]}</small></span>{!t.visto && !t.iniziale && <i className="pallino" aria-label="Nuovo" />}</Vai></li>
);

export function Dashboard({ io, nuova }: { io: Io; nuova: (p?: Partial<Spec>) => void }) {
  const [giorni, imposta] = useState(7);
  const { dati: d, errore, ricarica } = useDati<Dati>(`/dashboard?giorni=${giorni}`, 30_000);
  if (!d) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} alta />;
  const n = d.numeri;
  const vuota = n.ricercheAttive + n.ricercheInPausa === 0;
  const market = (
    <section className="riquadro" aria-labelledby="marketplace">
      <header><h2 id="marketplace">Marketplace</h2><Vai a="/impostazioni#marketplace" className="collegamento">Gestisci<ArrowRight size={16} aria-hidden="true" /></Vai></header>
      <ul className="lista-market">{d.marketplace.map((m) => <RigaMarketplace key={m.id} m={m} />)}</ul>
    </section>
  );
  const questa = (q: number): ReactNode => (q ? <em className="su">+{q} questa settimana</em> : 'nessuno questa settimana');
  return (
    <>
      <section className="eroe">
        <div className="eroe-testi">
          <h1>Ciao{io.nome ? ` ${io.nome.split(' ')[0]}` : ''}! <span aria-hidden="true">👋</span></h1>
          <p>{!n.ricercheAttive ? 'Dimmi cosa cerchi: controllo io negli orari che scegli.' : `${n.alertNuovi ? quanti(n.alertNuovi, 'annuncio nuovo da vedere', 'annunci nuovi da vedere') : 'Niente di nuovo per ora'}. ${d.inCorso ? 'Sto guardando adesso.' : d.prossimo ? `Prossimo sguardo ${tra(d.prossimo)}.` : ''}`}</p>
        </div>
        <Onda fasce={d.giornata} />
      </section>
      {d.canali.guasti.length > 0 && <div className="nota nota-male"><p>{d.canali.guasti.length === 1 ? `Gli avvisi su ${d.canali.guasti[0]!.etichetta} non arrivano: ${d.canali.guasti[0]!.motivo ?? 'il canale non risponde'}` : `${d.canali.guasti.length} canali non ricevono più gli avvisi.`}</p><Bottone piccolo onClick={() => vai('/impostazioni#avvisi')}>Controlla</Bottone></div>}
      {!d.canali.guasti.length && d.avvisiFalliti > 0 && <div className="nota nota-male"><p>{quanti(d.avvisiFalliti, 'avviso non è partito', 'avvisi non sono partiti')} negli ultimi due giorni. Gli annunci li trovi comunque in Alert.</p></div>}
      {/* Chi ha appena iniziato vede da dove partire, non una fila di zeri. */}
      {vuota ? <div className="griglia-due"><Passi d={d} io={io} nuova={() => nuova()} />{market}</div> : <>
      <div className="numeroni">
        <Numero a="/ricerche" icona={Search} tono="viola" nome="Ricerche attive" n={n.ricercheAttive} sotto={n.ricercheInPausa ? `${n.ricercheInPausa} in pausa` : n.ricercheAttive ? `${d.giri === null ? 'negli orari scelti' : `fino a ${d.giri} volte al giorno`}` : 'creane una'} />
        <Numero a="/alert?vista=nuovi" icona={Bell} tono="verde" nome="Alert nuovi" n={n.alertNuovi} sotto={n.alertSettimana ? `${n.alertSettimana} questa settimana` : 'nessuno questa settimana'} />
        <Numero a="/alert" icona={ChartColumn} tono="azzurro" nome="Prodotti trovati" n={n.trovati} sotto={questa(n.trovatiSettimana)} />
        <Numero a="/preferiti" icona={Heart} tono="ambra" nome="Preferiti" n={n.preferiti} sotto={questa(n.preferitiSettimana)} />
      </div>
      <p className="stato-sistema tenue">
        <span>Marketplace attivi: <strong>{n.mercatiAttivi}</strong> di {d.marketplace.length}</span>
        <span>Ignorati: <Vai a="/alert?vista=ignorati">{n.ignorati}</Vai></span>
        <span>Acquistati: <Vai a="/alert?vista=acquistati">{n.acquistati}</Vai></span>
        <span className={n.erroriOggi ? 'testo-male' : ''}>Letture non riuscite nelle ultime 24 ore: {n.erroriOggi}</span>
        <span className={d.lavoroVivo ? '' : 'testo-male'}>Sistema: {d.lavoroVivo ? 'al lavoro' : 'fermo'}</span>
        {d.pausaAvvisi && <span className="testo-male">Avvisi in pausa fino {tra(d.pausaAvvisi)}</span>}
      </p>
      <div className="griglia-due"><div className="pila">
        <section className="riquadro" aria-labelledby="andamento">
          <header><h2 id="andamento">Annunci trovati</h2><select aria-label="Periodo" value={giorni} onChange={(e) => imposta(Number(e.target.value))}><option value={7}>Ultimi 7 giorni</option><option value={30}>Ultimi 30 giorni</option></select></header>
          <Andamento dati={d.andamento} />
          <TabellaGiorni dati={d.andamento} />
        </section>
        <section className="riquadro" aria-labelledby="ultimi">
          <header><h2 id="ultimi">Ultimi alert</h2><Vai a="/alert" className="collegamento">Vedi tutti<ArrowRight size={16} aria-hidden="true" /></Vai></header>
          {d.ultimi.length ? <ul className="lista-alert">{d.ultimi.map((t) => <RigaAlert key={t.id} t={t} />)}</ul>
            : <div className="vuoto vuoto-piccolo"><p>Qui arrivano gli annunci giusti, appena escono.</p></div>}
        </section>
      </div><div className="pila">{market}<Passi d={d} io={io} nuova={() => nuova()} /></div></div></>}
    </>
  );
}
