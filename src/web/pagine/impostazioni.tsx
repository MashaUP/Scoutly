import { ClipboardCopy, Copy, Download, ExternalLink, LogOut, Mail, Play, Send, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Attesa, Bottone, Campo, Finestra, Guasto, Interruttore, Linguette, Testo, useAzione, useMessaggi } from '../componenti/base.tsx';
import { Canali } from '../componenti/canali.tsx';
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

const salvaIo = async (cambi: Partial<Io>): Promise<void> => { await api('/io', 'PUT', cambi); aggiorna('/io', '/dashboard', '/ricerche'); };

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
      <Blocco titolo="Quando guardare su Vinted" sotto="Vale per tutte le ricerche che non hanno una scelta loro: si cambia anche dentro ogni ricerca.">
        <Intervallo valore={intervallo} cambia={(n, definitivo) => { mettiIntervallo(n ?? io.intervallo); if (definitivo && n !== null && n !== io.intervallo) void fai('intervallo', () => salvaIo({ intervallo: n }), 'Salvato'); }} />
        <p className="etichetta-campo">In quali ore</p>
        <Orari scelti={orari} cambia={(o) => { imposta(o); void fai('orari', () => salvaIo({ orari: o })); }} />
        <Riepilogo orari={orari} intervallo={intervallo} perTutte />
        {m && <p className="tenue">Tra una pagina e l'altra aspetto {m.ritmo.intervalloSec} secondi e mi fermo a {m.ritmo.pagineGiorno.toLocaleString('it-IT')} al giorno, per tutti insieme.{m.ritmo.previste > 0 && <> Le ricerche attive ne chiedono {m.ritmo.previste.toLocaleString('it-IT')}{m.ritmo.giri === null ? ': c\'è posto per tutte.' : `, più di quante ce ne stanno: ognuna ne avrà al massimo ${m.ritmo.giri}, quindi quelle più fitte rallentano.`}</>}</p>}
      </Blocco>
      <Blocco titolo="Fuso orario"><Campo nome="Gli orari sono di">{(id) => <select id={id} value={io.fuso} onChange={(e) => void fai('fuso', () => salvaIo({ fuso: e.target.value }), 'Salvato')}>{!fusi.includes(io.fuso) && <option>{io.fuso}</option>}{fusi.map((f) => <option key={f} value={f}>{f.replace(/_/g, ' ')}</option>)}</select>}</Campo></Blocco>
    </>
  );
}

function GuidaSubito({ s }: { s: DatiMarketplace['subito'] }) {
  const di = useMessaggi();
  const [visto, imposta] = useState(false);
  const conferma = s.posta.find((p) => p.tipo === 'conferma');
  if (!s.indirizzo) return <p>Subito funziona con le email, quindi prima va configurata la posta di Scoutly, in «Gestione».</p>;
  return (
    <>
      <ol className="passaggi">
        <li><strong>Su Subito salva la tua ricerca</strong> e tieni accesi gli avvisi via email.</li>
        <li><strong>Copia il tuo indirizzo personale.</strong> Non darlo ad altri: chi lo conosce può mandarti annunci finti.
          <span className="copia"><code>{visto ? s.indirizzo : s.indirizzo.replace(/\+[0-9a-f]{12}/, '+············')}</code><Bottone piccolo icona={Copy} onClick={() => void copia(s.indirizzo!).then((ok) => { if (ok) di('Indirizzo copiato'); else { imposta(true); di('Copialo a mano: il browser non me lo lascia fare', { male: true }); } })}>Copia</Bottone><Bottone piccolo tono="lieve" onClick={() => imposta(!visto)}>{visto ? 'Nascondi' : 'Mostra'}</Bottone></span></li>
        <li><strong>In Gmail crea un filtro</strong> per la posta che arriva da subito.it e scegli «Inoltra a» quell'indirizzo. <a href="https://mail.google.com/mail/u/0/#settings/fwdandpop" target="_blank" rel="noreferrer noopener">Apri l'inoltro di Gmail<ExternalLink size={14} aria-hidden="true" /></a></li>
        <li><strong>Gmail manda un codice di conferma.</strong> {conferma?.codice ? <>È arrivato: <code>{conferma.codice}</code></> : 'Appena arriva lo trovi qui.'}</li>
      </ol>
      <p className="tenue">Scoutly non apre mai il sito di Subito: legge solo queste email.</p>
      {s.posta.length > 0 && <ul className="posta">{s.posta.map((p) => <li key={p.quando}><span>{fa(p.quando)}</span><span>{p.tipo === 'annunci' ? quanti(p.quanti ?? 0, 'annuncio letto', 'annunci letti') : p.tipo === 'conferma' ? 'Codice di Gmail' : p.tipo === 'non_riconosciuta' ? 'Email di Subito che non so leggere: copia il report e segnalamelo' : 'Email che non riguarda Subito'}</span></li>)}</ul>}
    </>
  );
}

function Marketplace() {
  const { dati: m, errore, ricarica } = useDati<DatiMarketplace>('/marketplace', 20_000);
  if (!m) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />;
  return (
    <>
      <Blocco titolo="Marketplace" sotto="Spegnerne uno ferma le letture. Le ricerche restano."><ul className="lista-market">{m.voci.map((v) => <RigaMarketplace key={v.id} m={v} lungo />)}</ul></Blocco>
      <Blocco titolo="Collegare Subito" id="subito"><GuidaSubito s={m.subito} /></Blocco>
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
  telegram: { pronto: boolean; daAmbiente: boolean; bot: string | null }; gmail: { pronto: boolean; daAmbiente: boolean; indirizzo: string | null };
  vinted: { stato: string; motivo: string | null; finoA: string | null; oggi: number; massimo: number; stop: { quando: string; motivo: string }[] }; numeri: { utenti: number; ricerche: number; riuscite: number; fallite: number };
};

function Gestione() {
  const { dati: s, errore, ricarica } = useDati<Stato>('/gestione/stato', 20_000);
  const { occupato, fai } = useAzione();
  const [token, mettiToken] = useState('');
  const [indirizzo, mettiIndirizzo] = useState('');
  const [password, mettiPassword] = useState('');
  if (!s) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />;
  const dopo = (): void => aggiorna('/gestione', '/io', '/dashboard', '/marketplace', '/canali');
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
        {s.gmail.pronto ? <div className="pronto"><p><span className="bollo bollo-bene">Collegata</span> {s.gmail.indirizzo}</p>{s.gmail.daAmbiente ? <p className="tenue">Impostata sul server.</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-gmail'} onClick={() => togli('gmail')}>Scollega</Bottone>}</div> : (
          <form onSubmit={(e) => { e.preventDefault(); void fai('gmail', async () => { await api('/gestione/gmail', 'PUT', { indirizzo, password }); mettiPassword(''); dopo(); }, 'Posta collegata'); }}>
            <ol className="passaggi"><li>Crea un Gmail nuovo, non il tuo personale.</li><li>Attiva la <a href="https://myaccount.google.com/signinoptions/twosv" target="_blank" rel="noreferrer noopener">verifica in due passaggi<ExternalLink size={14} aria-hidden="true" /></a>.</li><li>Crea una <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer noopener">password per le app<ExternalLink size={14} aria-hidden="true" /></a>: sono 16 lettere.</li></ol>
            <Campo nome="Indirizzo Gmail">{(id) => <Testo id={id} type="email" autoComplete="off" value={indirizzo} onChange={(e) => mettiIndirizzo(e.target.value)} />}</Campo>
            <Campo nome="Password per le app" aiuto="Resta cifrata sul server e non si rivede più.">{(id, d) => <Testo id={id} aria-describedby={d} type="password" autoComplete="off" value={password} onChange={(e) => mettiPassword(e.target.value)} />}</Campo>
            <Bottone type="submit" tono="primo" icona={Mail} disabled={!indirizzo.trim() || !password.trim()} carica={occupato === 'gmail'}>Collega la posta</Bottone>
          </form>
        )}
      </Blocco>
      <Blocco titolo="Lettura di Vinted" sotto={`${s.vinted.oggi} pagine oggi, massimo ${s.vinted.massimo.toLocaleString('it-IT')}.`}>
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
  const scheda = ancora === 'subito' ? 'marketplace' : voci.find((v) => v.id === ancora)?.id ?? 'avvisi';
  return (
    <>
      <Testata titolo="Impostazioni" />
      <Linguette nome="Impostazioni" voci={voci} scelta={scheda} cambia={(s) => vai(`/impostazioni#${s}`, true)} />
      <div className="blocchi">
        {scheda === 'avvisi' && <Avvisi io={io} />}
        {scheda === 'orari' && <QuandoGuardare io={io} />}
        {scheda === 'marketplace' && <Marketplace />}
        {scheda === 'account' && <Account io={io} />}
        {scheda === 'gestione' && <Gestione />}
        {scheda === 'informazioni' && <Informazioni />}
      </div>
    </>
  );
}

