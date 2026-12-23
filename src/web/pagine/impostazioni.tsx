import { BellOff, ClipboardCopy, Copy, Download, ExternalLink, FileUp, LogOut, MonitorSmartphone, Play, Rocket, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SceltaLingua, SceltaTema, salvaAspetto } from '../componenti/aspetto.tsx';
import { salvaAvvio } from '../componenti/avvio.tsx';
import { Blocco } from '../componenti/blocco.tsx';
import { copia } from '../componenti/condividi.tsx';
import { DueFattori } from '../componenti/duefattori.tsx';
import { ConnessioneMercato, MarchioMercato } from '../componenti/mercati.tsx';
import { Attesa, Bottone, Campo, Finestra, Guasto, Interruttore, Linguette, Testo, useAzione, useMessaggi } from '../componenti/base.tsx';
import { Canali } from '../componenti/canali.tsx';
import { GruppiTelegram } from '../componenti/gruppi-telegram.tsx';
import { esci, Testata } from '../componenti/cornice.tsx';
import { Intervallo, Orari, Riepilogo } from '../componenti/orari.tsx';
import { CercaAggiornamento, copiaReport, useLink, VERSIONE } from '../componenti/piede.tsx';
import { fa, quanti, tra } from '../date.ts';
import { usePercorso, Vai, vai } from '../percorso.tsx';
import { aggiorna, api, svuota, useDati } from '../rete.ts';
import type { Io } from '../tipi.ts';
import { Diario, type DatiMarketplace } from './analytics.tsx';
import { RigaMarketplace } from './dashboard.tsx';
import { k, numero, ric, tr, tx } from '../lingua.ts';

type Scheda = 'avvisi' | 'orari' | 'marketplace' | 'aspetto' | 'account' | 'informazioni';
const ORE = Array.from({ length: 24 }, (_, h) => h);

const salvaIo = async (cambi: Record<string, unknown>): Promise<void> => { await api('/io', 'PUT', cambi); aggiorna('/io', '/dashboard', '/ricerche'); };

/** Pausa degli avvisi, riepilogo del giorno e ribassi dei preferiti. */
function PausaERiepilogo({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  const [quando, scegli] = useState('');
  const n = io.notifiche;
  const pausa = (fino: Date | null): void => void fai('pausa', () => salvaIo({ notificheFermeFino: fino ? fino.toISOString() : null }), fino ? tx('Avvisi in pausa') : tx('Avvisi ripresi'));
  const domattina = (): Date => { const d = new Date(); d.setDate(d.getDate() + (d.getHours() >= 8 ? 1 : 0)); d.setHours(8, 0, 0, 0); return d; };
  return (
    <>
      <Blocco titolo={tx('Pausa degli avvisi')} sotto={tx('In pausa Scoutly continua a cercare: gli annunci li trovi qui, ma non ti scrive. Al massimo 30 giorni.')}>
        {n.fermeFino ? <div className="pronto"><p>{ric('<0><1/> In pausa</0> fino {2}', <span className="bollo bollo-cosi" />, <BellOff size={14} aria-hidden="true" />, tra(n.fermeFino))}</p><Bottone icona={Play} carica={occupato === 'pausa'} onClick={() => pausa(null)}>{tx('Riprendi adesso')}</Bottone></div> : (
          <div className="in-riga">
            <Bottone piccolo onClick={() => pausa(new Date(Date.now() + 3600_000))}>{tx('Per un\'ora')}</Bottone>
            <Bottone piccolo onClick={() => pausa(domattina())}>{tx('Fino a domattina')}</Bottone>
            <Bottone piccolo onClick={() => pausa(new Date(Date.now() + 3 * 86_400_000))}>{tx('Per tre giorni')}</Bottone>
            <span className="con-azione"><input className="testo" type="datetime-local" aria-label={tx('Fino a quando')} value={quando} onChange={(e) => scegli(e.target.value)} />
              <Bottone piccolo disabled={!quando} carica={occupato === 'pausa'} onClick={() => pausa(new Date(quando))}>{tx('Metti in pausa')}</Bottone></span>
          </div>
        )}
      </Blocco>
      <Blocco titolo={tx('Riepilogo del giorno')} sotto={tx('Una volta al giorno, sui canali di serie: quanti annunci nuovi per ricerca, i migliori e le ricerche da guardare a mano su Wallapop.')}>
        <div className="silenzio">
          <Interruttore nome={tx('Riepilogo del giorno')} acceso={n.riepilogoOra !== null} disabled={occupato !== null} cambia={(si) => void fai('r', () => salvaIo({ riepilogoOra: si ? 21 : null }), tx('Salvato'))} />
          {n.riepilogoOra === null ? <span className="tenue">{tx('Spento')}</span> : <label>{ric('alle <0/>', <select value={n.riepilogoOra} onChange={(e) => void fai('r', () => salvaIo({ riepilogoOra: Number(e.target.value) }), tx('Salvato'))}>{ORE.map((h) => <option key={h} value={h}>{h}:00</option>)}</select>)}</label>}
        </div>
      </Blocco>
      <Blocco titolo={tx('Ribassi della watchlist')} sotto={tx('Quando un annuncio della watchlist scende di prezzo, ti avviso.')}>
        <div className="silenzio"><Interruttore nome={tx('Ribassi della watchlist')} acceso={n.avvisaRibassi} disabled={occupato !== null} cambia={(si) => void fai('rb', () => salvaIo({ avvisaRibassi: si }), tx('Salvato'))} /><span className="tenue">{n.avvisaRibassi ? tx('Accesi') : tx('Spenti')}</span></div>
      </Blocco>
    </>
  );
}

const CADENZE = [{ id: 'subito', nome: k('Appena esce qualcosa') }, { id: 'ora', nome: k('Un riepilogo ogni ora') }, { id: 'tre_ore', nome: k('Un riepilogo ogni tre ore') }, { id: 'giorno', nome: k('Un riepilogo al giorno') }] as const;

/** Quanti messaggi e quando: gli urgenti passano sempre. */
function Ritmo({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  const n = io.notifiche;
  const salva = (d: Record<string, unknown>): void => void fai('r', () => salvaIo(d), tx('Salvato'));
  const numeroTra = (da: number, a: number): number[] => Array.from({ length: a - da + 1 }, (_, i) => da + i);
  return (
    <Blocco titolo={tx('Quando e quanti')} sotto={tx('Se escono molti annunci insieme ricevi i primi, poi un riepilogo unico: niente raffiche. Gli urgenti arrivano sempre subito.')}>
      <Campo nome={tx('Quando scrivere')}>{(id) => <select id={id} value={n.cadenza} disabled={occupato !== null} onChange={(e) => salva({ cadenza: e.target.value })}>{CADENZE.map((c) => <option key={c.id} value={c.id}>{tx(c.nome)}</option>)}</select>}</Campo>
      <div className="riga-interruttore"><span>{tx('Solo prezzi bassi')}<small>{tx('Avviso solo se il prezzo è sotto quello degli altri annunci della ricerca. Finché non ce ne sono abbastanza per confrontare, avviso sempre.')}</small></span><Interruttore nome={tx('Solo prezzi bassi')} acceso={n.soloOccasioni} disabled={occupato !== null} cambia={(soloOccasioni) => salva({ soloOccasioni })} /></div>
      {n.cadenza === 'subito' && <label className="campo-in-riga">{ric('Al massimo <0/> annunci uno per uno, poi un riepilogo', <select value={n.giro} disabled={occupato !== null} onChange={(e) => salva({ avvisiGiro: Number(e.target.value) })}>{numeroTra(1, 20).map((x) => <option key={x} value={x}>{x}</option>)}</select>)}</label>}
      <label className="campo-in-riga">{ric('Al massimo <0/> messaggi all\'ora', <select value={n.ora} disabled={occupato !== null} onChange={(e) => salva({ avvisiOra: Number(e.target.value) })}>{[...new Set([5, 10, 20, 30, 60, 120, n.ora])].sort((x, y) => x - y).map((x) => <option key={x} value={x}>{x}</option>)}</select>)}</label>
    </Blocco>
  );
}

function Avvisi({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  const acceso = io.silenzioDa !== null && io.silenzioA !== null;
  const salva = (silenzioDa: number | null, silenzioA: number | null): void => void fai('s', () => salvaIo({ silenzioDa, silenzioA }), tx('Salvato'));
  return (
    <>
      <Blocco titolo={tx('Dove arrivano gli avvisi')} sotto={tx('Puoi usarne quanti vuoi. Per ogni ricerca puoi sceglierne solo alcuni.')}><Canali io={io} /></Blocco>
      <Ritmo io={io} />
      <Blocco titolo={tx('Ore di silenzio')} sotto={tx('In queste ore Telegram e browser stanno zitti: gli avvisi arrivano alla fine. Le email partono sempre.')}>
        <div className="silenzio">
          <Interruttore nome={tx('Ore di silenzio')} acceso={acceso} disabled={occupato !== null} cambia={(si) => (si ? salva(23, 8) : salva(null, null))} />
          {!acceso && <span className="tenue">{tx('Spente')}</span>}
          {acceso && <>
            <label>{ric('dalle <0/>', <select value={io.silenzioDa!} onChange={(e) => salva(Number(e.target.value), io.silenzioA)}>{ORE.map((h) => <option key={h} value={h}>{h}:00</option>)}</select>)}</label>
            <label>{ric('fino alle <0/>', <select value={io.silenzioA!} onChange={(e) => salva(io.silenzioDa, Number(e.target.value))}>{ORE.map((h) => <option key={h} value={h}>{h}:00</option>)}</select>)}</label>
          </>}
        </div>
      </Blocco>
      <PausaERiepilogo io={io} />
    </>
  );
}

function QuandoGuardare({ io }: { io: Io }) {
  const { fai } = useAzione();
  const [orari, imposta] = useState(io.orari);
  const [intervallo, mettiIntervallo] = useState(io.intervallo);
  const { dati: m } = useDati<DatiMarketplace>('/marketplace');
  const fusi = Intl.supportedValuesOf('timeZone');
  return (
    <>
      <Blocco titolo={tx('Quando guardare su Vinted ed eBay')} sotto={tx('Vale per tutte le ricerche che non hanno una scelta loro: si cambia anche dentro ogni ricerca, e per ogni marketplace.')}>
        <Intervallo valore={intervallo} cambia={(n, definitivo) => { mettiIntervallo(n ?? io.intervallo); if (definitivo && n !== null && n !== io.intervallo) void fai('intervallo', () => salvaIo({ intervallo: n }), tx('Salvato')); }} />
        <p className="etichetta-campo">{tx('In quali ore')}</p>
        <Orari scelti={orari} cambia={(o) => { imposta(o); void fai('orari', () => salvaIo({ orari: o })); }} />
        <Riepilogo orari={orari} intervallo={intervallo} perTutte />
        {m?.ritmi?.ebay && <p className="tenue">{ric('eBay: una richiesta ogni {0} secondi, al massimo {1} al giorno (oggi {2}).', m.ritmi.ebay.intervalloSec, numero(m.ritmi.ebay.pagineGiorno), numero(m.ritmi.ebay.pagine))}</p>}
        {m && <p className="tenue">{ric('Vinted: tra una pagina e l\'altra aspetto {0} secondi e mi fermo a {1} al giorno, per tutti insieme.{2}', m.ritmo.intervalloSec, numero(m.ritmo.pagineGiorno), m.ritmo.previste > 0 && <>{' '}{ric('Le ricerche attive ne chiedono {0}{1}', numero(m.ritmo.previste), m.ritmo.giri === null ? tx(': c\'è posto per tutte.') : tx(', più di quante ce ne stanno: ognuna ne avrà al massimo {0}, quindi quelle più fitte rallentano.', m.ritmo.giri))}</>)}</p>}
      </Blocco>
      <Blocco titolo={tx('Fuso orario')}><Campo nome={tx('Gli orari sono di')}>{(id) => <select id={id} value={io.fuso} onChange={(e) => void fai('fuso', () => salvaIo({ fuso: e.target.value }), tx('Salvato'))}>{!fusi.includes(io.fuso) && <option>{io.fuso}</option>}{fusi.map((f) => <option key={f} value={f}>{f.replace(/_/g, ' ')}</option>)}</select>}</Campo></Blocco>
    </>
  );
}

/** Solo indirizzi di Google: il link di conferma arriva da un'email, e un'email si può falsificare. */
const LINK_GMAIL = /^https:\/\/(?:mail-settings|mail)\.google\.com\/mail\//;

function GuidaSubito({ s, fermo }: { s: DatiMarketplace['subito']; fermo: boolean }) {
  const di = useMessaggi();
  const [visto, imposta] = useState(false);
  const conferma = s.posta.find((p) => p.tipo === 'conferma');
  const link = conferma?.collegamento && LINK_GMAIL.test(conferma.collegamento) ? conferma.collegamento : null;
  if (!s.indirizzo) return <p>{fermo ? tx('Per avere comunque gli annunci di Subito, inoltra i suoi avvisi email: serve prima la posta di Scoutly, che collega chi lo gestisce.') : tx('Facoltativo. Per inoltrare gli avvisi email di Subito serve prima la posta di Scoutly, che collega chi lo gestisce.')}</p>;
  return (
    <>
      <ol className="passaggi">
        <li>{ric('<0>Su Subito salva la tua ricerca</0> e tieni acceso «Avvisami via email».', <strong />)}</li>
        <li>{ric('<0>Copia il tuo indirizzo personale.</0> Non darlo ad altri: chi lo conosce può mandarti annunci finti.<1/>', <strong />, <span className="copia"><code>{visto ? s.indirizzo : s.indirizzo.replace(/\+[0-9a-f]{12}/, '+············')}</code><Bottone piccolo icona={Copy} onClick={() => void copia(s.indirizzo!).then((ok) => { if (ok) di(tx('Indirizzo copiato')); else { imposta(true); di(tx('Copialo a mano: il browser non me lo lascia fare'), { male: true }); } })}>{tx('Copia')}</Bottone><Bottone piccolo tono="lieve" onClick={() => imposta(!visto)}>{visto ? tx('Nascondi') : tx('Mostra')}</Bottone></span>)}</li>
        <li>{ric('<0>In Gmail aggiungi quell\'indirizzo per l\'inoltro</0>, in «Inoltro e POP/IMAP». Lascia «Disattiva inoltro»: l\'inoltro di tutta la posta manderebbe a Scoutly anche le tue email personali. <1>Apri l\'inoltro di Gmail<2/></1>', <strong />, <a href="https://mail.google.com/mail/u/0/#settings/fwdandpop" target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />)}</li>
        <li><strong>{tx('Gmail manda una conferma.')}</strong> {conferma?.codice ? <>{ric('È arrivato il codice: <0/>', <code>{conferma.codice}</code>)}</>
          : link ? <>{ric('È arrivato il link: <0>Apri il link di conferma<1/></0> e nella pagina premi «Conferma».', <a href={link} target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />)}</>
            : tx('Appena arriva la trovi qui.')}</li>
        <li>{ric('<0>Crea un filtro</0> per la posta da <1>noreply@email.subito.it</1> e scegli «Inoltra a» quell\'indirizzo. <2>Apri i filtri di Gmail<3/></2>', <strong />, <code />, <a href="https://mail.google.com/mail/u/0/#settings/filters" target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />)}</li>
      </ol>
      <p className="tenue">{fermo ? tx('Da questo server Subito rifiuta la lettura delle pagine: con le email inoltrate gli annunci arrivano lo stesso.') : tx('Facoltativo: Scoutly legge già da solo la pagina dei risultati di Subito. Le email inoltrate si aggiungono.')}</p>
      {s.posta.length > 0 && <ul className="posta">{s.posta.map((p) => <li key={p.quando}><span>{fa(p.quando)}</span><span>{p.tipo === 'annunci' ? quanti(p.quanti ?? 0, 'annuncio letto', 'annunci letti') : p.tipo === 'conferma' ? (p.codice ? tx('Codice di Gmail') : tx('Conferma di Gmail')) : p.tipo === 'non_riconosciuta' ? tx('Email di Subito che non so leggere: copia il report e segnalamelo') : tx('Email che non riguarda Subito')}</span></li>)}</ul>}
    </>
  );
}

function Marketplace({ io }: { io: Io }) {
  const { dati: m, errore, ricarica } = useDati<DatiMarketplace>('/marketplace', 20_000);
  if (!m) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />;
  const subito = m.voci.find((v) => v.id === 'subito');
  const subitoFermo = ['ferma', 'manuale'].includes(subito?.stato ?? '');
  return (
    <>
      <Blocco titolo={tx('Marketplace')} sotto={tx('Spegnerne uno vale solo per te: le tue ricerche restano, ma lì non si guarda.')}><ul className="lista-market">{m.voci.map((v) => <RigaMarketplace key={v.id} m={v} lungo />)}</ul></Blocco>
      <Blocco titolo={tx('Verifica dei collegamenti')} sotto={tx('Uscire da Scoutly non scollega niente. Se un accesso scade te lo dico, e qui trovi come rifarlo.')}>
        <ul className="verifiche">{m.voci.map((v) => <li key={v.id}><MarchioMercato fonte={v.id} /><ConnessioneMercato m={v} />{v.connessione !== 'non_serve' && v.id === 'telegram' && <Vai a="/impostazioni#telegram">{v.connessione === 'da_rifare' ? tx('Rifai l\'accesso') : v.connessione === 'da_collegare' ? tx('Collega') : tx('Vedi')}</Vai>}</li>)}</ul>
        <span><Bottone piccolo onClick={ricarica}>{tx('Controlla di nuovo')}</Bottone></span>
      </Blocco>
      {subitoFermo && !subito?.email?.ultima && (
        <Blocco titolo={tx('Perché Subito non si legge da qui')} sotto={tx('Subito rifiuta le richieste che arrivano da molti server, come quello su cui gira questo Scoutly. Non dipende dal tuo account e insistere non serve.')}>
          <ul className="elenco-semplice"><li>{tx('La strada consigliata: inoltra gli avvisi email di Subito, qui sotto. Gli annunci passano dalle stesse regole.')}</li><li>{tx('Oppure usa Scoutly sul tuo computer di casa: da lì Subito si legge come gli altri.')}</li><li>{tx('Ogni tanto riprovo con una sola lettura: se Subito cambia idea, riprende da solo.')}</li></ul>
        </Blocco>
      )}
      <Blocco titolo={tx('Come funziona ogni marketplace')}>
        <dl className="come-funziona">
          <dt>{'Vinted'}</dt><dd>{tx('Scoutly apre la pagina pubblica dei risultati, con calma. Per cercare nella descrizione apre anche la pagina dell\'annuncio, solo quando serve.')}</dd>
          <dt>{'eBay'}</dt><dd>{tx('Come per Vinted: Scoutly apre la pagina pubblica dei risultati, con calma, e la pagina dell\'annuncio solo quando serve. Se chi gestisce Scoutly mette le chiavi dell\'interfaccia ufficiale, usa quella. Gli annunci di eBay restano fuori da statistiche ed esportazioni.')}</dd>
          <dt>{'Subito'}</dt><dd>{tx('Come per Vinted: Scoutly apre la pagina pubblica dei risultati, con calma, e rispetta il suo robots.txt. La descrizione arriva con i risultati; la pagina dell\'annuncio si apre solo per i preferiti. Puoi anche inoltrargli gli avvisi email delle ricerche salvate su Subito.')}</dd>
          <dt>{'Telegram'}</dt><dd>{tx('Scoutly entra con il tuo account e legge i gruppi e i canali che scegli, a intervalli di qualche minuto e a ogni ora: sono messaggi che arrivano a te. Non scrive e non apre le chat private. Dei messaggi tiene solo quelli che corrispondono a una ricerca.')}</dd>
          <dt>{'Wallapop'}</dt><dd>{tx('Le sue condizioni vietano i programmi che leggono il sito: Scoutly prepara il link della ricerca con i filtri e te lo ricorda nel riepilogo del giorno.')}</dd>
        </dl>
      </Blocco>
      <Blocco titolo={tx('Gruppi Telegram')} sotto={tx('Facoltativo. Per i gruppi e i canali dove si vendono le cose che cerchi.')} id="telegram"><GruppiTelegram gestore={io.gestore} /></Blocco>
      <Blocco titolo={tx('Avvisi email di Subito')} sotto={subitoFermo ? tx('Consigliato: da questo server Subito rifiuta la lettura delle pagine.') : tx('Facoltativo.')} id="subito"><GuidaSubito s={m.subito} fermo={subitoFermo} /></Blocco>
      <Blocco titolo={tx('Ultimi sguardi')}><Diario voci={m.diario} /></Blocco>
    </>
  );
}

type Sessione = { id: string; dispositivo: string; creataIl: string; usataIl: string; scadeIl: string; questa: boolean };
function Dispositivi() {
  const { dati, errore, ricarica } = useDati<{ voci: Sessione[] }>('/sessioni');
  const { occupato, fai } = useAzione();
  if (!dati) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={2} />;
  const chiudi = (quale: string, bene: string): void => void fai(quale, async () => { await api('/sessioni/chiudi', 'POST', { quale }); if (quale === 'tutte') location.assign('/'); else aggiorna('/sessioni'); }, bene);
  return (
    <>
      <ul className="verifiche">{dati.voci.map((s) => <li key={s.id}><MonitorSmartphone size={20} aria-hidden="true" /><strong>{tr(s.dispositivo) || tx('Dispositivo sconosciuto')}</strong><small className="tenue">{s.questa ? tx('questo dispositivo') : tx('usato {0}', fa(s.usataIl))}</small>{!s.questa && <Bottone piccolo carica={occupato === s.id} onClick={() => chiudi(s.id, tx('Uscito da quel dispositivo'))}>{tx('Esci da lì')}</Bottone>}</li>)}</ul>
      <span className="in-riga-stretta">{dati.voci.length > 1 && <Bottone icona={LogOut} carica={occupato === 'altre'} onClick={() => chiudi('altre', tx('Uscito da tutti gli altri'))}>{tx('Esci da tutti gli altri')}</Bottone>}<Bottone carica={occupato === 'tutte'} onClick={() => chiudi('tutte', tx('Uscito ovunque'))}>{tx('Esci da tutti, anche da qui')}</Bottone></span>
    </>
  );
}

type Esito = { ricerche: { nuove: number; gia: number; rifiutate: string[] }; watchlist: { nuovi: number; gia: number; rifiutati: number }; gruppi: number; preferenze: boolean };
/** Rimette dentro un file esportato: prima dice cosa cambierebbe, poi lo fa. */
function Importa() {
  const file = useRef<HTMLInputElement>(null);
  const [dati, tieni] = useState<unknown>(null);
  const [prova, mostra] = useState<Esito | null>(null);
  const [preferenze, scegli] = useState(false);
  const { occupato, fai } = useAzione();
  const leggi = (f: File | undefined): void => { if (f) void fai('leggi', async () => {
    if (f.size > 12_000_000) throw new Error(tx('Il file è troppo grande.'));
    let j: unknown;
    try { j = JSON.parse(await f.text()); } catch { throw new Error(tx('Questo file non è un\'esportazione di Scoutly.')); }
    mostra(await api<Esito>('/io/importa', 'POST', { dati: j, prova: true }));
    tieni(j);
  }); };
  return (
    <>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { leggi(e.target.files?.[0]); e.target.value = ''; }} />
      <Bottone icona={FileUp} carica={occupato === 'leggi'} onClick={() => file.current?.click()}>{tx('Importa da un file')}</Bottone>
      {prova && dati !== null && (
        <Finestra titolo={tx('Cosa entra nel tuo conto')} chiudi={() => mostra(null)} piede={<><Bottone onClick={() => mostra(null)}>{tx('Annulla')}</Bottone><Bottone tono="primo" carica={occupato === 'fai'} onClick={() => void fai('fai', async () => { await api('/io/importa', 'POST', { dati, preferenze }); mostra(null); aggiorna(); }, tx('Importato'))}>{tx('Importa')}</Bottone></>}>
          <ul className="elenco-semplice">
            <li>{quanti(prova.ricerche.nuove, '{0} ricerca nuova', '{0} ricerche nuove')}{prova.ricerche.gia > 0 && `, ${quanti(prova.ricerche.gia, '{0} c\'è già', '{0} ci sono già')}`}</li>
            <li>{quanti(prova.watchlist.nuovi, '{0} annuncio nella watchlist', '{0} annunci nella watchlist')}{prova.watchlist.gia > 0 && `, ${quanti(prova.watchlist.gia, '{0} c\'è già', '{0} ci sono già')}`}</li>
            {prova.gruppi > 0 && <li>{quanti(prova.gruppi, '{0} gruppo', '{0} gruppi')}</li>}
          </ul>
          {prova.ricerche.rifiutate.length > 0 && <p className="testo-male">{tx('Non si possono leggere: {0}', prova.ricerche.rifiutate.join(', '))}</p>}
          {prova.preferenze && <label className="spunta"><input type="checkbox" checked={preferenze} onChange={(e) => scegli(e.target.checked)} /><span>{tx('Anche orari, lingua, tema e silenzi')}<small>{tx('Sostituiscono quelli di adesso.')}</small></span></label>}
          <p className="tenue">{tx('I canali non si importano: vanno ricollegati, perché li devi confermare tu.')}</p>
        </Finestra>
      )}
    </>
  );
}

function Account({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  const [nome, imposta] = useState(io.nome);
  const [cancella, chiedi] = useState(false);
  const [subito, adesso] = useState(false);
  const [scritto, scrivi] = useState('');
  const parola = tx('cancella');
  return (
    <>
      <Blocco titolo={tx('Tu')}>
        <form className="in-riga" onSubmit={(e) => { e.preventDefault(); void fai('nome', () => salvaIo({ nome }), tx('Salvato')); }}>
          <Campo nome={tx('Come ti chiamo')}>{(id) => <Testo id={id} maxLength={80} autoComplete="given-name" value={nome} onChange={(e) => imposta(e.target.value)} />}</Campo>
          <Bottone type="submit" tono="primo" disabled={nome.trim() === io.nome} carica={occupato === 'nome'}>{tx('Salva')}</Bottone>
        </form>
        {io.email && <p className="tenue">{ric('Entri con {0}', io.email)}. {tx('Se perdi l\'accesso a Google, il recupero si fa da Google.')}</p>}
        {io.piano && <p className="tenue">{tx('Piano {0}: {1} ricerche su {2}, {3} annunci seguiti, {4} anteprime all\'ora. Nessun pagamento.', io.piano.nome, io.piano.ricerche, io.piano.limiti.ricerche, numero(io.piano.limiti.seguiti), io.piano.limiti.anteprimeOra)}</p>}
        {io.modo === 'server' && <Bottone icona={LogOut} onClick={esci}>{tx('Esci')}</Bottone>}
      </Blocco>
      {io.modo === 'server' && <Blocco titolo={tx('Dispositivi collegati')} sotto={tx('Uscire da un dispositivo non ferma le ricerche e non scollega i canali.')}><Dispositivi /></Blocco>}
      {io.modo === 'server' && <Blocco titolo={tx('Verifica in due passaggi')} id="due-fattori"><DueFattori io={io} /></Blocco>}
      <Blocco titolo={tx('I tuoi dati')} sotto={tx('Ricerche, preferenze, watchlist e note, in un file JSON che si può rimettere dentro.')}>
        <span className="in-riga-stretta"><a className="bottone bottone-secondo" href="/api/io/esporta" download="scoutly-dati.json"><Download size={18} aria-hidden="true" /><span>{tx('Scarica i miei dati')}</span></a><Importa /></span>
        <p className="tenue">{ric('Le ricerche eliminate per sbaglio sono nel <0>cestino</0>.', <Vai a="/ricerche?parte=cestino" />)}</p>
      </Blocco>
      <Blocco titolo={tx('Avvio guidato')} sotto={tx('La visita dell\'interfaccia e i sette passi per cominciare.')}>
        <span className="in-riga-stretta"><Vai a="/avvio" className="bottone bottone-secondo"><Rocket size={18} aria-hidden="true" /><span>{tx('Riprendi i passi')}</span></Vai><Bottone carica={occupato === 'capo'} onClick={() => void fai('capo', async () => { await salvaAvvio({ daCapo: true }); vai('/'); })}>{tx('Ricomincia l\'avvio guidato')}</Bottone></span>
      </Blocco>
      <Blocco titolo={tx('Cancella il conto')} sotto={tx('Le ricerche si fermano subito e l\'accesso ai gruppi Telegram si chiude.')}><Bottone icona={Trash2} onClick={() => chiedi(true)}>{tx('Cancella il mio conto')}</Bottone></Blocco>
      {cancella && <Finestra titolo={tx('Cancella il tuo conto')} chiudi={() => chiedi(false)} piede={<><Bottone onClick={() => chiedi(false)}>{tx('Annulla')}</Bottone><Bottone tono="pericolo" icona={Trash2} disabled={scritto.trim().toLowerCase() !== parola} carica={occupato === 'via'} onClick={() => void fai('via', async () => { await api('/io', 'DELETE', { conferma: 'cancella', subito }); svuota(); location.assign('/'); })}>{subito ? tx('Cancella tutto adesso') : tx('Cancella il conto')}</Bottone></>}>
        <div className="pila-stretta">
          <fieldset className="gruppo modi"><legend>{tx('Quando')}</legend>
            <label className="modo"><input type="radio" name="quando" checked={!subito} onChange={() => adesso(false)} /><span><strong>{tx('Tra quattordici giorni')}</strong><small>{tx('Tutto si ferma adesso. Se ci ripensi, entri di nuovo e ritrovi ogni cosa.')}</small></span></label>
            <label className="modo"><input type="radio" name="quando" checked={subito} onChange={() => adesso(true)} /><span><strong>{tx('Subito')}</strong><small>{tx('Ricerche, annunci, canali e accesso spariscono adesso. Non si può annullare.')}</small></span></label></fieldset>
          <p>{ric('Se vuoi tenerne una copia, <0>scarica prima i dati</0>.', <a href="/api/io/esporta" download="scoutly-dati.json" />)}</p>
          <Campo nome={tx('Scrivi «{0}» per confermare', parola)}>{(id) => <Testo id={id} value={scritto} onChange={(e) => scrivi(e.target.value)} />}</Campo>
        </div>
      </Finestra>}
    </>
  );
}

function ComeAppare({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  return (
    <>
      <Blocco titolo={tx('Lingua')} sotto={tx('Vale per l\'interfaccia, gli avvisi, le email e il bot.')}><SceltaLingua /></Blocco>
      <Blocco titolo={tx('Tema')} sotto={tx('«Automatico» segue il dispositivo.')}><SceltaTema tema={io.tema} /></Blocco>
      <Blocco titolo={tx('Disposizione')}>
        <div className="riga-interruttore"><span>{tx('Annunci in righe strette')}<small>{tx('Più annunci sullo schermo, foto più piccole')}</small></span><Interruttore nome={tx('Annunci in righe strette')} acceso={io.aspetto.annunci === 'elenco'} disabled={occupato !== null} cambia={(si) => void fai('a', () => salvaAspetto({ aspetto: { ...io.aspetto, annunci: si ? 'elenco' : 'griglia' } }))} /></div>
        <div className="riga-interruttore"><span>{tx('Dashboard compatta')}<small>{tx('I riquadri e il loro ordine si scelgono dalla dashboard, con «Personalizza»')}</small></span><Interruttore nome={tx('Dashboard compatta')} acceso={io.aspetto.compatto} disabled={occupato !== null} cambia={(compatto) => void fai('c', () => salvaAspetto({ aspetto: { ...io.aspetto, compatto } }))} /></div>
      </Blocco>
    </>
  );
}

function Informazioni() {
  const link = useLink();
  const { occupato, fai } = useAzione();
  return (
    <>
      <Blocco titolo={tx('Scoutly {0}', VERSIONE)}><p><CercaAggiornamento /></p><p className="tenue">{tx('Quando il server viene aggiornato questa pagina se ne accorge da sola e ti chiede di ricaricare.')}</p><p><Vai a="/novita">{tx('Cosa è cambiato, versione per versione')}</Vai></p></Blocco>
      <Blocco titolo={tx('Qualcosa non va?')} sotto={tx('Il report contiene versione, stato e numeri. Mai indirizzi, titoli, parole cercate o chiavi.')}><Bottone icona={ClipboardCopy} carica={occupato === 'report'} onClick={() => void fai('report', copiaReport, tx('Report copiato: incollalo dove segnali il problema'))}>{tx('Copia il report')}</Bottone><p>{ric('Oppure fai le <0>prove della diagnostica</0> e <1>segnala il problema</1>.', <Vai a="/diagnostica" />, <Vai a="/supporto" />)}</p></Blocco>
      <Blocco titolo={tx('Contatti')}><p className="in-riga">{link.map((l) => <a key={l.id} className="bottone bottone-secondo" href={l.url} target="_blank" rel="noreferrer noopener"><span>{l.nome}</span></a>)}</p><p><Vai a="/privacy">{tx('Privacy')}</Vai>, <Vai a="/cookie">{tx('cookie')}</Vai>, <Vai a="/termini">{tx('condizioni d\'uso')}</Vai></p></Blocco>
    </>
  );
}

export function Impostazioni({ io }: { io: Io }) {
  const { ancora } = usePercorso();
  const voci: { id: Scheda; nome: string }[] = [{ id: 'avvisi', nome: tx('Avvisi') }, { id: 'orari', nome: tx('Orari') }, { id: 'marketplace', nome: tx('Marketplace') }, { id: 'aspetto', nome: tx('Lingua e aspetto') }, { id: 'account', nome: tx('Account') }, { id: 'informazioni', nome: tx('Informazioni') }];
  // «Gestione» adesso ha il suo pannello: i link vecchi ci portano, e il pulsante in alto è dove fino alla 0.6.0 c'era la scheda.
  useEffect(() => { if (ancora === 'gestione' && io.ruolo !== 'utente') vai('/gestione/collegamenti', true); }, [ancora, io.ruolo]);
  const scheda = ancora === 'due-fattori' ? 'account' : ancora === 'subito' || ancora === 'telegram' ? 'marketplace' : voci.find((v) => v.id === ancora)?.id ?? 'avvisi';
  return (
    <>
      <Testata titolo={tx('Impostazioni')}>{io.ruolo !== 'utente' && <Vai a="/gestione" className="bottone bottone-secondo"><ShieldCheck size={18} aria-hidden="true" /><span>{tx('Gestione')}</span></Vai>}</Testata>
      <Linguette nome={tx('Impostazioni')} voci={voci} scelta={scheda} cambia={(s) => vai(`/impostazioni#${s}`, true)} />
      <div className="blocchi">
        {scheda === 'avvisi' && <Avvisi io={io} />}
        {scheda === 'orari' && <QuandoGuardare io={io} />}
        {scheda === 'marketplace' && <Marketplace io={io} />}
        {scheda === 'account' && <Account io={io} />}
        {scheda === 'aspetto' && <ComeAppare io={io} />}
        {scheda === 'informazioni' && <Informazioni />}
      </div>
    </>
  );
}

