import { BellOff, ClipboardCopy, Copy, Download, ExternalLink, KeyRound, LogOut, Mail, Play, RefreshCw, Send, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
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

type Scheda = 'avvisi' | 'orari' | 'marketplace' | 'account' | 'gestione' | 'informazioni';
const ORE = Array.from({ length: 24 }, (_, h) => h);

const Blocco = ({ titolo, sotto, id, children }: { titolo: string; sotto?: ReactNode; id?: string; children: ReactNode }) => <section className="riquadro blocco" id={id}><h2>{titolo}</h2>{sotto && <p className="tenue">{sotto}</p>}{children}</section>;

const salvaIo = async (cambi: Record<string, unknown>): Promise<void> => { await api('/io', 'PUT', cambi); aggiorna('/io', '/dashboard', '/ricerche'); };

/** Pausa degli avvisi, riepilogo del giorno e ribassi dei preferiti. */
function PausaERiepilogo({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  const [quando, scegli] = useState('');
  const n = io.notifiche;
  const pausa = (fino: Date | null): void => void fai('pausa', () => salvaIo({ notificheFermeFino: fino ? fino.toISOString() : null }), fino ? 'Avvisi in pausa' : 'Avvisi ripresi');
  const domattina = (): Date => { const d = new Date(); d.setDate(d.getDate() + (d.getHours() >= 8 ? 1 : 0)); d.setHours(8, 0, 0, 0); return d; };
  return (
    <>
      <Blocco titolo="Pausa degli avvisi" sotto="In pausa Scoutly continua a cercare: gli annunci li trovi qui, ma non ti scrive. Al massimo 30 giorni.">
        {n.fermeFino ? <div className="pronto"><p><span className="bollo bollo-cosi"><BellOff size={14} aria-hidden="true" /> In pausa</span> fino {tra(n.fermeFino)}</p><Bottone icona={Play} carica={occupato === 'pausa'} onClick={() => pausa(null)}>Riprendi adesso</Bottone></div> : (
          <div className="in-riga">
            <Bottone piccolo onClick={() => pausa(new Date(Date.now() + 3600_000))}>Per un'ora</Bottone>
            <Bottone piccolo onClick={() => pausa(domattina())}>Fino a domattina</Bottone>
            <Bottone piccolo onClick={() => pausa(new Date(Date.now() + 3 * 86_400_000))}>Per tre giorni</Bottone>
            <span className="con-azione"><input className="testo" type="datetime-local" aria-label="Fino a quando" value={quando} onChange={(e) => scegli(e.target.value)} />
              <Bottone piccolo disabled={!quando} carica={occupato === 'pausa'} onClick={() => pausa(new Date(quando))}>Metti in pausa</Bottone></span>
          </div>
        )}
      </Blocco>
      <Blocco titolo="Riepilogo del giorno" sotto="Una volta al giorno, sui canali di serie: quanti annunci nuovi per ricerca, i migliori e le ricerche da guardare a mano su Wallapop.">
        <div className="silenzio">
          <Interruttore nome="Riepilogo del giorno" acceso={n.riepilogoOra !== null} disabled={occupato !== null} cambia={(si) => void fai('r', () => salvaIo({ riepilogoOra: si ? 21 : null }), 'Salvato')} />
          {n.riepilogoOra === null ? <span className="tenue">Spento</span> : <label>alle <select value={n.riepilogoOra} onChange={(e) => void fai('r', () => salvaIo({ riepilogoOra: Number(e.target.value) }), 'Salvato')}>{ORE.map((h) => <option key={h} value={h}>{h}:00</option>)}</select></label>}
        </div>
      </Blocco>
      <Blocco titolo="Ribassi dei preferiti" sotto="Quando un annuncio salvato scende di prezzo, ti avviso ogni volta.">
        <div className="silenzio"><Interruttore nome="Ribassi dei preferiti" acceso={n.avvisaRibassi} disabled={occupato !== null} cambia={(si) => void fai('rb', () => salvaIo({ avvisaRibassi: si }), 'Salvato')} /><span className="tenue">{n.avvisaRibassi ? 'Accesi' : 'Spenti'}</span></div>
      </Blocco>
    </>
  );
}

export async function copia(testo: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(testo); return true; } catch { return false; }
}

function Avvisi({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  const acceso = io.silenzioDa !== null && io.silenzioA !== null;
  const salva = (silenzioDa: number | null, silenzioA: number | null): void => void fai('s', () => salvaIo({ silenzioDa, silenzioA }), 'Salvato');
  return (
    <>
      <Blocco titolo="Dove arrivano gli avvisi" sotto="Puoi usarne quanti vuoi. Per ogni ricerca puoi sceglierne solo alcuni."><Canali io={io} /></Blocco>
      <Blocco titolo="Ore di silenzio" sotto="In queste ore Telegram e browser stanno zitti: gli avvisi arrivano alla fine. Le email partono sempre.">
        <div className="silenzio">
          <Interruttore nome="Ore di silenzio" acceso={acceso} disabled={occupato !== null} cambia={(si) => (si ? salva(23, 8) : salva(null, null))} />
          {!acceso && <span className="tenue">Spente</span>}
          {acceso && <>
            <label>dalle <select value={io.silenzioDa!} onChange={(e) => salva(Number(e.target.value), io.silenzioA)}>{ORE.map((h) => <option key={h} value={h}>{h}:00</option>)}</select></label>
            <label>alle <select value={io.silenzioA!} onChange={(e) => salva(io.silenzioDa, Number(e.target.value))}>{ORE.map((h) => <option key={h} value={h}>{h}:00</option>)}</select></label>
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
      <Blocco titolo="Quando guardare su Vinted ed eBay" sotto="Vale per tutte le ricerche che non hanno una scelta loro: si cambia anche dentro ogni ricerca, e per ogni marketplace.">
        <Intervallo valore={intervallo} cambia={(n, definitivo) => { mettiIntervallo(n ?? io.intervallo); if (definitivo && n !== null && n !== io.intervallo) void fai('intervallo', () => salvaIo({ intervallo: n }), 'Salvato'); }} />
        <p className="etichetta-campo">In quali ore</p>
        <Orari scelti={orari} cambia={(o) => { imposta(o); void fai('orari', () => salvaIo({ orari: o })); }} />
        <Riepilogo orari={orari} intervallo={intervallo} perTutte />
        {m?.ritmi?.ebay && <p className="tenue">eBay: una richiesta ogni {m.ritmi.ebay.intervalloSec} secondi, al massimo {m.ritmi.ebay.pagineGiorno.toLocaleString('it-IT')} al giorno (oggi {m.ritmi.ebay.pagine.toLocaleString('it-IT')}).</p>}
        {m && <p className="tenue">Vinted: tra una pagina e l'altra aspetto {m.ritmo.intervalloSec} secondi e mi fermo a {m.ritmo.pagineGiorno.toLocaleString('it-IT')} al giorno, per tutti insieme.{m.ritmo.previste > 0 && <> Le ricerche attive ne chiedono {m.ritmo.previste.toLocaleString('it-IT')}{m.ritmo.giri === null ? ': c\'è posto per tutte.' : `, più di quante ce ne stanno: ognuna ne avrà al massimo ${m.ritmo.giri}, quindi quelle più fitte rallentano.`}</>}</p>}
      </Blocco>
      <Blocco titolo="Fuso orario"><Campo nome="Gli orari sono di">{(id) => <select id={id} value={io.fuso} onChange={(e) => void fai('fuso', () => salvaIo({ fuso: e.target.value }), 'Salvato')}>{!fusi.includes(io.fuso) && <option>{io.fuso}</option>}{fusi.map((f) => <option key={f} value={f}>{f.replace(/_/g, ' ')}</option>)}</select>}</Campo></Blocco>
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
  if (!s.indirizzo) return <p>{fermo ? 'Per avere comunque gli annunci di Subito, inoltra i suoi avvisi email: serve prima la posta di Scoutly, in «Gestione».' : 'Facoltativo. Per inoltrare gli avvisi email di Subito serve prima la posta di Scoutly, in «Gestione».'}</p>;
  return (
    <>
      <ol className="passaggi">
        <li><strong>Su Subito salva la tua ricerca</strong> e tieni acceso «Avvisami via email».</li>
        <li><strong>Copia il tuo indirizzo personale.</strong> Non darlo ad altri: chi lo conosce può mandarti annunci finti.
          <span className="copia"><code>{visto ? s.indirizzo : s.indirizzo.replace(/\+[0-9a-f]{12}/, '+············')}</code><Bottone piccolo icona={Copy} onClick={() => void copia(s.indirizzo!).then((ok) => { if (ok) di('Indirizzo copiato'); else { imposta(true); di('Copialo a mano: il browser non me lo lascia fare', { male: true }); } })}>Copia</Bottone><Bottone piccolo tono="lieve" onClick={() => imposta(!visto)}>{visto ? 'Nascondi' : 'Mostra'}</Bottone></span></li>
        <li><strong>In Gmail aggiungi quell'indirizzo per l'inoltro</strong>, in «Inoltro e POP/IMAP». Lascia «Disattiva inoltro»: l'inoltro di tutta la posta manderebbe a Scoutly anche le tue email personali. <a href="https://mail.google.com/mail/u/0/#settings/fwdandpop" target="_blank" rel="noreferrer noopener">Apri l'inoltro di Gmail<ExternalLink size={14} aria-hidden="true" /></a></li>
        <li><strong>Gmail manda una conferma.</strong> {conferma?.codice ? <>È arrivato il codice: <code>{conferma.codice}</code></>
          : link ? <>È arrivato il link: <a href={link} target="_blank" rel="noreferrer noopener">Apri il link di conferma<ExternalLink size={14} aria-hidden="true" /></a> e nella pagina premi «Conferma».</>
            : 'Appena arriva la trovi qui.'}</li>
        <li><strong>Crea un filtro</strong> per la posta da <code>noreply@email.subito.it</code> e scegli «Inoltra a» quell'indirizzo. <a href="https://mail.google.com/mail/u/0/#settings/filters" target="_blank" rel="noreferrer noopener">Apri i filtri di Gmail<ExternalLink size={14} aria-hidden="true" /></a></li>
      </ol>
      <p className="tenue">{fermo ? 'Da questo server Subito rifiuta la lettura delle pagine: con le email inoltrate gli annunci arrivano lo stesso.' : 'Facoltativo: Scoutly legge già da solo la pagina dei risultati di Subito. Le email inoltrate si aggiungono.'}</p>
      {s.posta.length > 0 && <ul className="posta">{s.posta.map((p) => <li key={p.quando}><span>{fa(p.quando)}</span><span>{p.tipo === 'annunci' ? quanti(p.quanti ?? 0, 'annuncio letto', 'annunci letti') : p.tipo === 'conferma' ? (p.codice ? 'Codice di Gmail' : 'Conferma di Gmail') : p.tipo === 'non_riconosciuta' ? 'Email di Subito che non so leggere: copia il report e segnalamelo' : 'Email che non riguarda Subito'}</span></li>)}</ul>}
    </>
  );
}

function Marketplace({ io }: { io: Io }) {
  const { dati: m, errore, ricarica } = useDati<DatiMarketplace>('/marketplace', 20_000);
  if (!m) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />;
  const subitoFermo = ['ferma', 'manuale'].includes(m.voci.find((v) => v.id === 'subito')?.stato ?? '');
  return (
    <>
      <Blocco titolo="Marketplace" sotto="Spegnerne uno vale solo per te: le tue ricerche restano, ma lì non si guarda."><ul className="lista-market">{m.voci.map((v) => <RigaMarketplace key={v.id} m={v} lungo />)}</ul></Blocco>
      <Blocco titolo="Come funziona ogni marketplace">
        <dl className="come-funziona">
          <dt>Vinted</dt><dd>Scoutly apre la pagina pubblica dei risultati, con calma. Per cercare nella descrizione apre anche la pagina dell'annuncio, solo quando serve.</dd>
          <dt>eBay</dt><dd>Come per Vinted: Scoutly apre la pagina pubblica dei risultati, con calma, e la pagina dell'annuncio solo quando serve. Se chi gestisce Scoutly mette le chiavi dell'interfaccia ufficiale, usa quella. Gli annunci di eBay restano fuori da statistiche ed esportazioni.</dd>
          <dt>Subito</dt><dd>Come per Vinted: Scoutly apre la pagina pubblica dei risultati, con calma, e rispetta il suo robots.txt. La descrizione arriva con i risultati; la pagina dell'annuncio si apre solo per i preferiti. Puoi anche inoltrargli gli avvisi email delle ricerche salvate su Subito.</dd>
          <dt>Telegram</dt><dd>Scoutly entra con il tuo account e legge i gruppi e i canali che scegli, a intervalli di qualche minuto e a ogni ora: sono messaggi che arrivano a te. Non scrive e non apre le chat private. Dei messaggi tiene solo quelli che corrispondono a una ricerca.</dd>
          <dt>Wallapop</dt><dd>Le sue condizioni vietano i programmi che leggono il sito: Scoutly prepara il link della ricerca con i filtri e te lo ricorda nel riepilogo del giorno.</dd>
        </dl>
      </Blocco>
      <Blocco titolo="Gruppi Telegram" sotto="Facoltativo. Per i gruppi e i canali dove si vendono le cose che cerchi." id="telegram"><GruppiTelegram gestore={io.gestore} /></Blocco>
      <Blocco titolo="Avvisi email di Subito" sotto={subitoFermo ? 'Consigliato: da questo server Subito rifiuta la lettura delle pagine.' : 'Facoltativo.'} id="subito"><GuidaSubito s={m.subito} fermo={subitoFermo} /></Blocco>
      <Blocco titolo="Ultimi sguardi"><Diario voci={m.diario} /></Blocco>
    </>
  );
}

function Account({ io }: { io: Io }) {
  const { occupato, fai } = useAzione();
  const [nome, imposta] = useState(io.nome);
  const [cancella, chiedi] = useState(false);
  return (
    <>
      <Blocco titolo="Tu">
        <form className="in-riga" onSubmit={(e) => { e.preventDefault(); void fai('nome', () => salvaIo({ nome }), 'Salvato'); }}>
          <Campo nome="Come ti chiamo">{(id) => <Testo id={id} maxLength={80} autoComplete="given-name" value={nome} onChange={(e) => imposta(e.target.value)} />}</Campo>
          <Bottone type="submit" tono="primo" disabled={nome.trim() === io.nome} carica={occupato === 'nome'}>Salva</Bottone>
        </form>
        {io.email && <p className="tenue">Entri con {io.email}</p>}
        {io.modo === 'server' && <Bottone icona={LogOut} onClick={esci}>Esci</Bottone>}
      </Blocco>
      <Blocco titolo="I tuoi dati" sotto="Ricerche, canali e annunci trovati, in un file JSON."><a className="bottone bottone-secondo" href="/api/io/esporta" download="scoutly-dati.json"><Download size={18} aria-hidden="true" /><span>Scarica i miei dati</span></a></Blocco>
      <Blocco titolo="Cancella tutto" sotto="Spariscono subito ricerche, annunci trovati, canali e accesso. Non si può annullare."><Bottone icona={Trash2} onClick={() => chiedi(true)}>Cancella il mio account</Bottone></Blocco>
      {cancella && <Finestra titolo="Cancella il tuo account" chiudi={() => chiedi(false)} piede={<><Bottone onClick={() => chiedi(false)}>Annulla</Bottone><Bottone tono="pericolo" icona={Trash2} carica={occupato === 'via'} onClick={() => void fai('via', async () => { await api('/io', 'DELETE', { conferma: 'cancella' }); svuota(); location.assign('/'); })}>Cancella tutto</Bottone></>}>
        <p>Le tue ricerche si fermano e tutto quello che Scoutly ha di te viene cancellato. Se vuoi tenerne una copia, prima scarica i dati.</p>
      </Finestra>}
    </>
  );
}

type Stato = {
  telegram: { pronto: boolean; daAmbiente: boolean; bot: string | null }; gmail: { pronto: boolean; daAmbiente: boolean; indirizzo: string | null; soloLettura: boolean };
  vinted: { stato: string; motivo: string | null; finoA: string | null; oggi: number; dettagli: number; massimo: number; dettagliMassimo: number; stop: { quando: string; motivo: string }[] }; numeri: { utenti: number; ricerche: number; riuscite: number; fallite: number };
  ebay: { pronto: boolean; daAmbiente: boolean; idCliente: string | null; verifica: boolean; verificaDaAmbiente: boolean; endpoint: string; stato: string; motivo: string | null; finoA: string | null; pagine: number; dettagli: number; massimo: number };
  telegramApp: { pronta: boolean; daAmbiente: boolean; id: string | null; account: number };
};

/** L'app Telegram per i gruppi: si registra una volta su my.telegram.org. Ogni persona poi entra con il suo account. */
function AppTelegram({ s, dopo }: { s: Stato['telegramApp']; dopo: () => void }) {
  const { occupato, fai } = useAzione();
  const [id, mettiId] = useState('');
  const [hash, mettiHash] = useState('');
  return (
    <Blocco titolo="App Telegram per i gruppi" sotto="Serve a leggere i gruppi Telegram con l'account di ogni persona. Gratis, una per tutto Scoutly.">
      {s.pronta ? (
        <div className="pronto">
          <p><span className="bollo bollo-bene">Registrata</span> api_id {s.id} · {quanti(s.account, 'persona collegata', 'persone collegate')}</p>
          {s.daAmbiente ? <p className="tenue">Impostata sul server.</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-app'} onClick={() => void fai('via-app', async () => { await api('/gestione/telegram-app', 'DELETE'); dopo(); }, 'App tolta: i gruppi non si leggono più')}>Togli</Bottone>}
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void fai('app', async () => { await api('/gestione/telegram-app', 'PUT', { id, hash }); mettiHash(''); dopo(); }, 'App Telegram salvata'); }}>
          <ol className="passaggi">
            <li>Entra in <a href="https://my.telegram.org/apps" target="_blank" rel="noreferrer noopener">my.telegram.org<ExternalLink size={14} aria-hidden="true" /></a> con il tuo numero: il codice arriva nell'app Telegram.</li>
            <li>In «API development tools» crea un'app: titolo e nome breve a piacere (per esempio Scoutly), piattaforma «Web».</li>
            <li>Copia qui «App api_id» e «App api_hash». Non pubblicarli da nessuna parte.</li>
          </ol>
          <div className="due-colonne">
            <Campo nome="App api_id">{(i) => <Testo id={i} inputMode="numeric" autoComplete="off" value={id} onChange={(e) => mettiId(e.target.value)} />}</Campo>
            <Campo nome="App api_hash" aiuto="Resta cifrato sul server e non si rivede più.">{(i, d) => <Testo id={i} aria-describedby={d} type="password" autoComplete="off" spellCheck={false} value={hash} onChange={(e) => mettiHash(e.target.value)} />}</Campo>
          </div>
          <Bottone type="submit" tono="primo" icona={KeyRound} disabled={!id.trim() || !hash.trim()} carica={occupato === 'app'}>Salva l'app</Bottone>
        </form>
      )}
    </Blocco>
  );
}

/** L'indirizzo per le notifiche di cancellazione degli account eBay, da incollare sul portale, con il pulsante per copiarlo. */
function IndirizzoEbay({ endpoint }: { endpoint: string }) {
  const di = useMessaggi();
  return <span className="copia"><code>{endpoint}</code><Bottone piccolo icona={Copy} onClick={() => void copia(endpoint).then((ok) => di(ok ? 'Indirizzo copiato' : 'Copialo a mano', { male: !ok }))}>Copia</Bottone></span>;
}

/**
 * Il codice con cui eBay verifica l'indirizzo: si genera, si copia, si salva qui e si incolla sul portale.
 * Dopo il salvataggio resta a schermo finché la pagina è aperta: il server non lo rimanda mai indietro.
 */
function CodiceEbay({ salvato, daAmbiente, verifica, mettiVerifica, dopo }: { salvato: boolean; daAmbiente: boolean; verifica: string; mettiVerifica: (v: string) => void; dopo: () => void }) {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const nuovoCodice = (): void => { const v = Array.from(crypto.getRandomValues(new Uint8Array(30)), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 48); mettiVerifica(v); };
  if (daAmbiente) return <p className="tenue">Codice di verifica impostato sul server: eBay può confermare l'indirizzo.</p>;
  if (salvato && !verifica) {
    return (
      <p className="in-riga"><span className="tenue">Codice di verifica salvato: eBay può confermare l'indirizzo. Scoutly non lo mostra più: se non l'hai copiato, fanne uno nuovo.</span>
        <Bottone piccolo tono="lieve" icona={RefreshCw} onClick={nuovoCodice}>Cambia il codice</Bottone></p>
    );
  }
  return (
    <>
      <Campo nome="Codice di verifica" aiuto="Da 32 a 80 caratteri. Copialo e incollalo su eBay: quando lasci questa pagina Scoutly non lo mostra più.">{(i, d) => <span className="con-azione"><Testo id={i} aria-describedby={d} spellCheck={false} value={verifica} onChange={(e) => mettiVerifica(e.target.value.trim())} /><Bottone piccolo tono="lieve" onClick={nuovoCodice}>Genera</Bottone></span>}</Campo>
      {verifica.length >= 32 && <p className="in-riga"><Bottone piccolo icona={Copy} onClick={() => void copia(verifica).then((ok) => di(ok ? 'Codice copiato' : 'Copialo a mano', { male: !ok }))}>Copia il codice</Bottone>
        <Bottone piccolo carica={occupato === 'verifica'} onClick={() => void fai('verifica', async () => { await api('/gestione/ebay/verifica', 'PUT', { verifica }); dopo(); }, salvato ? 'Codice cambiato: mettilo anche su eBay' : 'Codice salvato: incollalo su eBay')}>Salva solo il codice</Bottone></p>}
      {salvato && verifica.length >= 32 && <p className="tenue">Se l'avevi già messo su eBay e lo cambi, cambialo anche lì.</p>}
    </>
  );
}

/** Le chiavi di eBay: guida breve, endpoint da copiare sul portale, prova delle chiavi prima di salvarle. */
function ChiaviEbay({ s, dopo }: { s: Stato['ebay']; dopo: () => void }) {
  const { occupato, fai } = useAzione();
  const [id, mettiId] = useState('');
  const [segreto, mettiSegreto] = useState('');
  const [verifica, mettiVerifica] = useState('');
  const fermo = s.stato !== 'attiva';
  return (
    <Blocco titolo="eBay" sotto="Facoltativo. Senza chiavi Scoutly legge le pagine pubbliche del sito, come per Vinted. Con le chiavi gratuite di produzione usa l'interfaccia ufficiale.">
      {s.pronto ? (
        <div className="pronto">
          <p><span className={`bollo bollo-${fermo ? 'male' : 'bene'}`}>{fermo ? 'Fermo' : 'Collegato'}</span> App ID {s.idCliente} · oggi {s.pagine.toLocaleString('it-IT')} chiamate di {s.massimo.toLocaleString('it-IT')}</p>
          {fermo && <p className="testo-male">{s.motivo}{s.finoA ? `. Riprende ${tra(s.finoA)}.` : ''}</p>}
          {s.daAmbiente ? <p className="tenue">Chiavi impostate sul server.</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-ebay'} onClick={() => void fai('via-ebay', async () => { await api('/gestione/ebay', 'DELETE'); dopo(); }, 'Chiavi di eBay tolte')}>Togli le chiavi</Bottone>}
          {fermo && <Bottone piccolo icona={Play} carica={occupato === 'riprendi-ebay'} onClick={() => void fai('riprendi-ebay', async () => { await api('/gestione/ebay/riprendi', 'POST', {}); dopo(); }, 'eBay ripreso')}>Riprendi adesso</Bottone>}
          <p className="tenue">Indirizzo per le notifiche di cancellazione degli account (portale di eBay, «Alerts &amp; Notifications»):</p>
          <IndirizzoEbay endpoint={s.endpoint} />
          {!s.verifica && <p className="testo-male">Manca il codice di verifica: eBay non può confermare l'indirizzo e potrebbe sospendere le chiavi.</p>}
          <CodiceEbay salvato={s.verifica} daAmbiente={s.verificaDaAmbiente} verifica={verifica} mettiVerifica={mettiVerifica} dopo={dopo} />
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void fai('ebay', async () => { await api('/gestione/ebay', 'PUT', { id, segreto, verifica }); mettiSegreto(''); dopo(); }, 'Chiavi di eBay salvate'); }}>
          <ol className="passaggi">
            <li>Crea un account su <a href="https://developer.ebay.com/signin" target="_blank" rel="noreferrer noopener">developer.ebay.com<ExternalLink size={14} aria-hidden="true" /></a> e un keyset <strong>Production</strong>. Resta disattivato finché non fai il passo 2.</li>
            <li>Qui sotto premi «Genera», «Copia il codice» e «Salva solo il codice». Sul portale apri «Notifications» sotto l'App ID e scegli «Marketplace Account Deletion»: la tua email (Save), poi «Edit», l'indirizzo e il codice, e salva. Scoutly risponde da solo alla prova di eBay.
              <IndirizzoEbay endpoint={s.endpoint} /></li>
            <li>In «Application Keys» copia App ID (Client ID) e Cert ID (Client Secret) di <strong>produzione</strong>.</li>
          </ol>
          <CodiceEbay salvato={s.verifica} daAmbiente={s.verificaDaAmbiente} verifica={verifica} mettiVerifica={mettiVerifica} dopo={dopo} />
          <Campo nome="App ID (Client ID)">{(i) => <Testo id={i} spellCheck={false} autoComplete="off" value={id} onChange={(e) => mettiId(e.target.value)} />}</Campo>
          <Campo nome="Cert ID (Client Secret)" aiuto="Resta cifrato sul server e non si rivede più.">{(i, d) => <Testo id={i} aria-describedby={d} type="password" autoComplete="off" spellCheck={false} value={segreto} onChange={(e) => mettiSegreto(e.target.value)} />}</Campo>
          <Bottone type="submit" tono="primo" icona={KeyRound} disabled={!id.trim() || !segreto.trim()} carica={occupato === 'ebay'}>Prova e salva le chiavi</Bottone>
        </form>
      )}
    </Blocco>
  );
}

function Gestione() {
  const { dati: s, errore, ricarica } = useDati<Stato>('/gestione/stato', 20_000);
  const { occupato, fai } = useAzione();
  const [token, mettiToken] = useState('');
  const [indirizzo, mettiIndirizzo] = useState('');
  const [password, mettiPassword] = useState('');
  if (!s) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />;
  const dopo = (): void => aggiorna('/gestione', '/io', '/dashboard', '/marketplace', '/canali', '/telegram-gruppi');
  const togli = (cosa: 'telegram' | 'gmail'): void => void fai(`via-${cosa}`, async () => { await api(`/gestione/${cosa}`, 'DELETE'); dopo(); }, 'Scollegato');
  const fermo = s.vinted.stato !== 'attiva';
  return (
    <>
      <Blocco titolo="Bot di Telegram" sotto="Uno per tutto Scoutly. Gratis, si crea in un minuto.">
        {s.telegram.pronto ? <div className="pronto"><p><span className="bollo bollo-bene">Collegato</span> {s.telegram.bot ? <a href={`https://t.me/${s.telegram.bot}`} target="_blank" rel="noreferrer noopener">@{s.telegram.bot}</a> : 'Il bot adesso non risponde'}</p>{s.telegram.daAmbiente ? <p className="tenue">Impostato sul server.</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-telegram'} onClick={() => togli('telegram')}>Scollega</Bottone>}</div> : (
          <form onSubmit={(e) => { e.preventDefault(); void fai('telegram', async () => { await api('/gestione/telegram', 'PUT', { token }); mettiToken(''); dopo(); }, 'Bot collegato'); }}>
            <ol className="passaggi"><li>Apri <a href="https://t.me/BotFather" target="_blank" rel="noreferrer noopener">@BotFather<ExternalLink size={14} aria-hidden="true" /></a> e scrivi <code>/newbot</code>.</li><li>Scegli un nome, poi un nome utente che finisce con «bot».</li><li>Copia il codice che ti dà e incollalo qui.</li></ol>
            <Campo nome="Codice del bot" aiuto="Resta cifrato sul server e non si rivede più.">{(id, d) => <Testo id={id} aria-describedby={d} type="password" autoComplete="off" spellCheck={false} placeholder="123456789:AA…" value={token} onChange={(e) => mettiToken(e.target.value)} />}</Campo>
            <Bottone type="submit" tono="primo" icona={Send} disabled={!token.trim()} carica={occupato === 'telegram'}>Collega il bot</Bottone>
          </form>
        )}
      </Blocco>
      <Blocco titolo="Posta di Scoutly" sotto="Un Gmail creato apposta: manda gli avvisi (500 al giorno) e riceve quelli di Subito.">
        {s.gmail.pronto ? <div className="pronto"><p><span className={`bollo bollo-${s.gmail.soloLettura ? 'cosi' : 'bene'}`}>{s.gmail.soloLettura ? 'Solo lettura' : 'Collegata'}</span> {s.gmail.indirizzo}</p>
          {s.gmail.soloLettura && <p className="tenue">Da questo server l'invio di email è chiuso (su Railway gratuito succede): Scoutly legge gli avvisi di Subito ma non può mandare email. Gli avvisi arrivano su Telegram e nel browser.</p>}{s.gmail.daAmbiente ? <p className="tenue">Impostata sul server.</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-gmail'} onClick={() => togli('gmail')}>Scollega</Bottone>}</div> : (
          <form onSubmit={(e) => { e.preventDefault(); void fai('gmail', async () => { await api('/gestione/gmail', 'PUT', { indirizzo, password }); mettiPassword(''); dopo(); }, 'Posta collegata'); }}>
            <ol className="passaggi"><li>Crea un Gmail nuovo, non il tuo personale.</li><li>Attiva la <a href="https://myaccount.google.com/signinoptions/twosv" target="_blank" rel="noreferrer noopener">verifica in due passaggi<ExternalLink size={14} aria-hidden="true" /></a>.</li><li>Crea una <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer noopener">password per le app<ExternalLink size={14} aria-hidden="true" /></a>: sono 16 lettere.</li></ol>
            <Campo nome="Indirizzo Gmail">{(id) => <Testo id={id} type="email" autoComplete="off" value={indirizzo} onChange={(e) => mettiIndirizzo(e.target.value)} />}</Campo>
            <Campo nome="Password per le app" aiuto="Resta cifrata sul server e non si rivede più.">{(id, d) => <Testo id={id} aria-describedby={d} type="password" autoComplete="off" value={password} onChange={(e) => mettiPassword(e.target.value)} />}</Campo>
            <Bottone type="submit" tono="primo" icona={Mail} disabled={!indirizzo.trim() || !password.trim()} carica={occupato === 'gmail'}>Collega la posta</Bottone>
          </form>
        )}
      </Blocco>
      <ChiaviEbay s={s.ebay} dopo={dopo} />
      <AppTelegram s={s.telegramApp} dopo={dopo} />
      <Blocco titolo="Lettura di Vinted" sotto={`${s.vinted.oggi} pagine oggi (${s.vinted.dettagli} di singoli annunci), massimo ${s.vinted.massimo.toLocaleString('it-IT')}.`}>
        <p><span className={`bollo bollo-${fermo ? 'male' : 'bene'}`}>{fermo ? 'Ferma' : 'Attiva'}</span> {fermo ? `${s.vinted.motivo ?? ''}. ${s.vinted.finoA ? `Riprende da sola ${tra(s.vinted.finoA)}.` : 'Dopo tre stop in una settimana riparte solo a mano.'}` : 'Tutto regolare.'}</p>
        {fermo && <><p className="tenue">Prima apri Vinted dallo stesso collegamento e controlla che si veda normalmente. Se Vinted ha fermato le letture, insistere peggiora le cose.</p><Bottone icona={Play} carica={occupato === 'riprendi'} onClick={() => void fai('riprendi', async () => { await api('/gestione/vinted/riprendi', 'POST', {}); dopo(); }, 'Lettura ripresa')}>Riprendi adesso</Bottone></>}
        {s.vinted.stop.length > 0 && <details className="numeri"><summary>Ultimi stop</summary><ul className="posta">{s.vinted.stop.map((x) => <li key={x.quando}><span>{fa(x.quando)}</span><span>{x.motivo}</span></li>)}</ul></details>}
      </Blocco>
      <Blocco titolo="In numeri"><p>{quanti(s.numeri.utenti, 'persona', 'persone')}, {quanti(s.numeri.ricerche, 'ricerca attiva', 'ricerche attive')}. Negli ultimi sette giorni {quanti(s.numeri.riuscite, 'lettura riuscita', 'letture riuscite')} e {quanti(s.numeri.fallite, 'fallita', 'fallite')}.</p></Blocco>
    </>
  );
}

function Informazioni() {
  const link = useLink();
  const { occupato, fai } = useAzione();
  return (
    <>
      <Blocco titolo={`Scoutly ${VERSIONE}`}><p><CercaAggiornamento /></p><p className="tenue">Quando il server viene aggiornato questa pagina se ne accorge da sola e ti chiede di ricaricare.</p></Blocco>
      <Blocco titolo="Qualcosa non va?" sotto="Il report contiene versione, stato e numeri. Mai indirizzi, titoli, parole cercate o chiavi."><Bottone icona={ClipboardCopy} carica={occupato === 'report'} onClick={() => void fai('report', copiaReport, 'Report copiato: incollalo dove segnali il problema')}>Copia il report</Bottone></Blocco>
      <Blocco titolo="Contatti"><p className="in-riga">{link.map((l) => <a key={l.id} className="bottone bottone-secondo" href={l.url} target="_blank" rel="noreferrer noopener"><span>{l.nome}</span></a>)}</p><p><Vai a="/privacy">Privacy</Vai>, <Vai a="/termini">condizioni d'uso</Vai></p></Blocco>
    </>
  );
}

export function Impostazioni({ io }: { io: Io }) {
  const { ancora } = usePercorso();
  const voci: { id: Scheda; nome: string }[] = [{ id: 'avvisi', nome: 'Avvisi' }, { id: 'orari', nome: 'Orari' }, { id: 'marketplace', nome: 'Marketplace' }, { id: 'account', nome: 'Account' }, ...(io.gestore ? [{ id: 'gestione' as const, nome: 'Gestione' }] : []), { id: 'informazioni', nome: 'Informazioni' }];
  const scheda = ancora === 'subito' || ancora === 'telegram' ? 'marketplace' : voci.find((v) => v.id === ancora)?.id ?? 'avvisi';
  return (
    <>
      <Testata titolo="Impostazioni" />
      <Linguette nome="Impostazioni" voci={voci} scelta={scheda} cambia={(s) => vai(`/impostazioni#${s}`, true)} />
      <div className="blocchi">
        {scheda === 'avvisi' && <Avvisi io={io} />}
        {scheda === 'orari' && <QuandoGuardare io={io} />}
        {scheda === 'marketplace' && <Marketplace io={io} />}
        {scheda === 'account' && <Account io={io} />}
        {scheda === 'gestione' && <Gestione />}
        {scheda === 'informazioni' && <Informazioni />}
      </div>
    </>
  );
}

