// Dove arrivano gli avvisi: quelli che ci sono e come aggiungerne.

import { BellRing, Mail, Send, Trash2, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { TipoCanale } from '../../condiviso/tipi.ts';
import { fa } from '../date.ts';
import { attivaBrowser, impedimento, nomeBrowser, scordaBrowser, useQuestoBrowser } from '../notifiche.ts';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Canale, Io } from '../tipi.ts';
import { Attesa, Bottone, Campo, Guasto, Interruttore, Testo, useAzione } from './base.tsx';

export const ICONA_CANALE: Record<TipoCanale, LucideIcon> = { email: Mail, telegram: Send, gruppo: Users, browser: BellRing };
const NOME: Record<TipoCanale, string> = { email: 'Email', telegram: 'Telegram', gruppo: 'Gruppo Telegram', browser: 'Browser' };

const dopo = (): void => aggiorna('/canali', '/dashboard', '/ricerche');

/** Il collegamento a Telegram: si apre il bot, si preme Avvia, e questa pagina se ne accorge. */
function CollegaTelegram({ gruppo, quanti, chiudi }: { gruppo: boolean; quanti: number; chiudi: () => void }) {
  const { occupato, fai } = useAzione();
  const [dati, imposta] = useState<{ link: string; codice: string; bot: string } | null>(null);
  const prima = useRef(quanti);
  const { dati: canali } = useDati<{ voci: Canale[] }>('/canali', dati ? 2500 : 0);
  const adesso = canali?.voci.filter((c) => c.tipo === (gruppo ? 'gruppo' : 'telegram') && c.stato === 'attivo').length ?? 0;
  useEffect(() => { if (dati && adesso > prima.current) { dopo(); chiudi(); } }, [dati, adesso, chiudi]);
  const chiedi = (): void => void fai('codice', async () => imposta(await api('/canali/telegram', 'POST', { gruppo })));
  if (!dati) {
    return (
      <div className="aggiunta">
        <p>{gruppo ? 'Scegli il gruppo e aggiungi il bot di Scoutly. Ti servono i permessi per aggiungere persone.' : 'Si apre il bot di Scoutly: premi «Avvia» e torna qui.'}</p>
        <div className="aggiunta-azioni"><Bottone tono="primo" icona={Send} carica={occupato === 'codice'} onClick={chiedi}>{gruppo ? 'Prepara il link per il gruppo' : 'Prepara il link'}</Bottone><Bottone tono="lieve" onClick={chiudi}>Annulla</Bottone></div>
      </div>
    );
  }
  return (
    <div className="aggiunta">
      <a className="bottone bottone-primo" href={dati.link} target="_blank" rel="noreferrer noopener"><Send size={18} aria-hidden="true" /><span>Apri Telegram</span></a>
      <p className="con-rotella" role="status"><span className="rotella" aria-hidden="true" />{gruppo ? 'Aspetto che tu aggiunga il bot al gruppo.' : 'Aspetto che tu prema «Avvia».'}</p>
      <p className="campo-aiuto">{gruppo ? 'Se il bot è già nel gruppo, scrivi lì:' : `Da un altro dispositivo: cerca @${dati.bot} e scrivi:`} <code>/start {dati.codice}</code> Il codice vale dieci minuti.</p>
      <Bottone tono="lieve" piccolo onClick={chiudi}>Annulla</Bottone>
    </div>
  );
}

function AggiungiEmail({ chiudi }: { chiudi: () => void }) {
  const [indirizzo, imposta] = useState('');
  const { occupato, fai } = useAzione();
  return (
    <form className="aggiunta" onSubmit={(e) => { e.preventDefault(); void fai('email', async () => { await api('/canali/email', 'POST', { indirizzo }); dopo(); chiudi(); }, 'Indirizzo aggiunto'); }}>
      <Campo nome="Indirizzo" aiuto="Può essere anche di un'altra persona: le arriva un codice per dire sì.">{(id, d) => <Testo id={id} aria-describedby={d} type="email" autoComplete="email" required autoFocus value={indirizzo} onChange={(e) => imposta(e.target.value)} />}</Campo>
      <div className="aggiunta-azioni"><Bottone tono="primo" type="submit" carica={occupato === 'email'} disabled={!indirizzo.trim()}>Aggiungi</Bottone><Bottone tono="lieve" onClick={chiudi}>Annulla</Bottone></div>
    </form>
  );
}

function RigaCanale({ c }: { c: Canale }) {
  const { occupato, fai } = useAzione();
  const [codice, imposta] = useState('');
  const I = ICONA_CANALE[c.tipo];
  const titolo = c.tipo === 'email' ? c.indirizzo : c.etichetta;
  return (
    <li className={`canale${c.stato === 'attivo' ? '' : ' canale-fermo'}`}>
      <span className="canale-icona"><I size={20} aria-hidden="true" /></span>
      <div className="canale-testi">
        <strong>{titolo}</strong>
        <small>{NOME[c.tipo]}{c.stato === 'attivo' ? `, ${c.ultimo ? `ultimo avviso ${fa(c.ultimo)}` : 'ancora nessun avviso'}` : ''}</small>
      </div>
      <div className="canale-azioni">
        {['attivo', 'guasto'].includes(c.stato) && <Bottone piccolo tono="lieve" carica={occupato === 'prova'} onClick={() => void fai('prova', async () => { await api(`/canali/${c.id}/prova`, 'POST', {}); dopo(); }, 'Avviso di prova mandato')}>Prova</Bottone>}
        <button type="button" className="icona-sola" aria-label={`Togli ${titolo}`} disabled={occupato !== null} onClick={() => void fai('togli', async () => { await api(`/canali/${c.id}`, 'DELETE'); if (c.tipo === 'browser') await scordaBrowser(c.id); dopo(); }, 'Tolto')}><Trash2 size={18} aria-hidden="true" /></button>
      </div>
      {c.stato === 'attivo' && <div className="canale-sotto riga-interruttore"><span>Vale per ogni ricerca, se non scegli altro</span><Interruttore nome={`Usa ${titolo} di serie`} acceso={c.diSerie} disabled={occupato !== null} cambia={(diSerie) => void fai('serie', async () => { await api(`/canali/${c.id}`, 'PUT', { diSerie }); dopo(); })} /></div>}
      {c.stato === 'da_confermare' && (
        <form className="canale-sotto conferma" onSubmit={(e) => { e.preventDefault(); void fai('conferma', async () => { await api(`/canali/${c.id}/conferma`, 'POST', { codice }); dopo(); }, 'Indirizzo confermato'); }}>
          <Campo nome="Codice di conferma" aiuto={c.motivo ?? 'Sei cifre, nell\'email appena mandata a questo indirizzo. Guarda anche nello spam.'}>{(id, d) => <Testo id={id} aria-describedby={d} inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={codice} onChange={(e) => imposta(e.target.value)} />}</Campo>
          <div className="aggiunta-azioni"><Bottone tono="primo" piccolo type="submit" disabled={codice.replace(/\D/g, '').length !== 6} carica={occupato === 'conferma'}>Conferma</Bottone><Bottone tono="lieve" piccolo carica={occupato === 'rimanda'} onClick={() => void fai('rimanda', async () => { await api(`/canali/${c.id}/rimanda`, 'POST', {}); dopo(); }, 'Codice mandato di nuovo')}>Manda un altro codice</Bottone></div>
        </form>
      )}
      {['guasto', 'rifiutato'].includes(c.stato) && c.motivo && <p className="canale-sotto nota nota-male">{c.motivo}</p>}
    </li>
  );
}

export function Canali({ io }: { io: Io }) {
  const { dati, errore, ricarica } = useDati<{ voci: Canale[] }>('/canali');
  const [aperta, imposta] = useState<'telegram' | 'gruppo' | 'email' | null>(null);
  const { occupato, fai } = useAzione();
  const voci = dati?.voci ?? [];
  const { acceso, rileggi } = useQuestoBrowser(voci.map((c) => c.id));
  const no = impedimento();
  if (errore && !dati) return <Guasto errore={errore} riprova={ricarica} />;
  if (!dati) return <Attesa righe={3} />;
  const chiudi = (): void => imposta(null);
  const manca = io.gestore ? 'Da configurare in «Gestione»' : 'Non ancora disponibile';
  const scelte: { id: string; nome: string; testo: string; icona: LucideIcon; spento: boolean; fai: () => void }[] = [
    { id: 'telegram', nome: 'Telegram', testo: io.servizi.telegram ? 'Subito, e puoi creare ricerche da lì' : manca, icona: Send, spento: !io.servizi.telegram, fai: () => imposta('telegram') },
    { id: 'gruppo', nome: 'Gruppo Telegram', testo: io.servizi.telegram ? 'Per cercare insieme ad altri' : manca, icona: Users, spento: !io.servizi.telegram, fai: () => imposta('gruppo') },
    { id: 'email', nome: 'Email', testo: io.servizi.email ? 'Quanti indirizzi vuoi' : manca, icona: Mail, spento: !io.servizi.email, fai: () => imposta('email') },
    { id: 'browser', nome: 'Questo browser', testo: acceso ? 'Già attivo' : no ? 'Qui non si può ancora' : nomeBrowser(), icona: BellRing, spento: acceso, fai: () => void fai('browser', async () => { await attivaBrowser(io.push); rileggi(); }, 'Notifiche attive su questo browser') },
  ];
  return (
    <div className="canali">
      {voci.length > 0 ? <ul className="lista-canali">{voci.map((c) => <RigaCanale key={c.id} c={c} />)}</ul> : <p className="campo-aiuto">Per ora gli avvisi li vedi solo dentro Scoutly. Aggiungi dove vuoi riceverli.</p>}
      <div className="scelte-canale">
        {scelte.map((s) => <button key={s.id} type="button" disabled={s.spento || occupato !== null} aria-expanded={['telegram', 'gruppo', 'email'].includes(s.id) ? aperta === s.id : undefined} onClick={s.fai}><s.icona size={20} aria-hidden="true" /><span><strong>{s.nome}</strong><small>{s.testo}</small></span></button>)}
      </div>
      {no && !acceso && <p className="campo-aiuto">{no}</p>}
      {aperta === 'email' && <AggiungiEmail chiudi={chiudi} />}
      {(aperta === 'telegram' || aperta === 'gruppo') && <CollegaTelegram key={aperta} gruppo={aperta === 'gruppo'} quanti={voci.filter((c) => c.tipo === aperta && c.stato === 'attivo').length} chiudi={chiudi} />}
    </div>
  );
}
