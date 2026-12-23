// Dove arrivano gli avvisi: quelli che ci sono e come aggiungerne.

import { BellRing, Mail, MessageCircle, Send, Trash2, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { TipoCanale } from '../../condiviso/tipi.ts';
import { fa } from '../date.ts';
import { attivaBrowser, impedimento, nomeBrowser, scordaBrowser, useQuestoBrowser } from '../notifiche.ts';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Canale, Io } from '../tipi.ts';
import { Attesa, Bottone, Campo, Guasto, Interruttore, Testo, useAzione } from './base.tsx';
import { k, ric, tr, tx } from '../lingua.ts';

export const ICONA_CANALE: Record<TipoCanale, LucideIcon> = { email: Mail, telegram: Send, gruppo: Users, browser: BellRing, whatsapp: MessageCircle };
const NOME: Record<TipoCanale, string> = { email: k('Email'), telegram: 'Telegram', gruppo: k('Gruppo Telegram'), browser: k('Browser'), whatsapp: 'WhatsApp' };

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
        <p>{gruppo ? tx('Scegli il gruppo e aggiungi il bot di Scoutly. Ti servono i permessi per aggiungere persone.') : tx('Si apre il bot di Scoutly: premi «Avvia» e torna qui.')}</p>
        <div className="aggiunta-azioni"><Bottone tono="primo" icona={Send} carica={occupato === 'codice'} onClick={chiedi}>{gruppo ? tx('Prepara il link per il gruppo') : tx('Prepara il link')}</Bottone><Bottone tono="lieve" onClick={chiudi}>{tx('Annulla')}</Bottone></div>
      </div>
    );
  }
  return (
    <div className="aggiunta">
      <a className="bottone bottone-primo" href={dati.link} target="_blank" rel="noreferrer noopener"><Send size={18} aria-hidden="true" /><span>{tx('Apri Telegram')}</span></a>
      <p className="con-rotella" role="status"><span className="rotella" aria-hidden="true" />{gruppo ? tx('Aspetto che tu aggiunga il bot al gruppo.') : tx('Aspetto che tu prema «Avvia».')}</p>
      <p className="campo-aiuto">{ric('{0} <1>/start {2}</1> Il codice vale dieci minuti.', gruppo ? tx('Se il bot è già nel gruppo, scrivi lì:') : tx('Da un altro dispositivo: cerca @{0} e scrivi:', dati.bot), <code />, dati.codice)}</p>
      <Bottone tono="lieve" piccolo onClick={chiudi}>{tx('Annulla')}</Bottone>
    </div>
  );
}

function AggiungiEmail({ chiudi }: { chiudi: () => void }) {
  const [indirizzo, imposta] = useState('');
  const { occupato, fai } = useAzione();
  return (
    <form className="aggiunta" onSubmit={(e) => { e.preventDefault(); void fai('email', async () => { await api('/canali/email', 'POST', { indirizzo }); dopo(); chiudi(); }, tx('Indirizzo aggiunto')); }}>
      <Campo nome={tx('Indirizzo')} aiuto={tx('Può essere anche di un\'altra persona: le arriva un codice per dire sì.')}>{(id, d) => <Testo id={id} aria-describedby={d} type="email" autoComplete="email" required autoFocus value={indirizzo} onChange={(e) => imposta(e.target.value)} />}</Campo>
      <div className="aggiunta-azioni"><Bottone tono="primo" type="submit" carica={occupato === 'email'} disabled={!indirizzo.trim()}>{tx('Aggiungi')}</Bottone><Bottone tono="lieve" onClick={chiudi}>{tx('Annulla')}</Bottone></div>
    </form>
  );
}

/** WhatsApp: solo l'interfaccia ufficiale di Meta. Il numero si conferma con un codice, come le email: nessuno può iscrivere il telefono di un altro. */
function AggiungiWhatsApp({ chiudi }: { chiudi: () => void }) {
  const [numero, imposta] = useState('');
  const [si, accetta] = useState(false);
  const { occupato, fai } = useAzione();
  return (
    <form className="aggiunta" onSubmit={(e) => { e.preventDefault(); void fai('wa', async () => { await api('/canali/whatsapp', 'POST', { numero }); dopo(); chiudi(); }, tx('Codice mandato: guarda WhatsApp')); }}>
      <Campo nome={tx('Numero di telefono')} aiuto={tx('Con il prefisso, per esempio +39 333 1234567. Ti arriva un codice da scrivere qui.')}>{(id, d) => <Testo id={id} aria-describedby={d} type="tel" autoComplete="tel" required autoFocus value={numero} onChange={(e) => imposta(e.target.value)} />}</Campo>
      <label className="spunta"><input type="checkbox" checked={si} onChange={(e) => accetta(e.target.checked)} /><span>{tx('Voglio ricevere gli avvisi di Scoutly su questo numero')}<small>{tx('Smetti quando vuoi: scrivi STOP nella chat, o toglilo da qui.')}</small></span></label>
      <div className="aggiunta-azioni"><Bottone tono="primo" type="submit" carica={occupato === 'wa'} disabled={!numero.trim() || !si}>{tx('Manda il codice')}</Bottone><Bottone tono="lieve" onClick={chiudi}>{tx('Annulla')}</Bottone></div>
    </form>
  );
}

function RigaCanale({ c }: { c: Canale }) {
  const { occupato, fai } = useAzione();
  const [codice, imposta] = useState('');
  const I = ICONA_CANALE[c.tipo];
  const titolo = c.tipo === 'email' ? c.indirizzo : tr(c.etichetta);
  return (
    <li className={`canale${c.stato === 'attivo' ? '' : ' canale-fermo'}`}>
      <span className="canale-icona"><I size={20} aria-hidden="true" /></span>
      <div className="canale-testi">
        <strong>{titolo}</strong>
        <small>{tx(NOME[c.tipo])}{c.stato === 'attivo' ? `, ${c.ultimo ? tx('ultimo avviso {0}', fa(c.ultimo)) : tx('ancora nessun avviso')}` : ''}</small>
      </div>
      <div className="canale-azioni">
        {['attivo', 'guasto'].includes(c.stato) && <Bottone piccolo tono="lieve" carica={occupato === 'prova'} onClick={() => void fai('prova', async () => { await api(`/canali/${c.id}/prova`, 'POST', {}); dopo(); }, tx('Avviso di prova mandato'))}>{tx('Prova')}</Bottone>}
        <button type="button" className="icona-sola" aria-label={tx('Togli {0}', titolo)} disabled={occupato !== null} onClick={() => void fai('togli', async () => { await api(`/canali/${c.id}`, 'DELETE'); if (c.tipo === 'browser') await scordaBrowser(c.id); dopo(); }, tx('Tolto'))}><Trash2 size={18} aria-hidden="true" /></button>
      </div>
      {c.stato === 'attivo' && <div className="canale-sotto riga-interruttore"><span>{tx('Vale per ogni ricerca, se non scegli altro')}</span><Interruttore nome={tx('Usa {0} di serie', titolo)} acceso={c.diSerie} disabled={occupato !== null} cambia={(diSerie) => void fai('serie', async () => { await api(`/canali/${c.id}`, 'PUT', { diSerie }); dopo(); })} /></div>}
      {c.stato === 'da_confermare' && (
        <form className="canale-sotto conferma" onSubmit={(e) => { e.preventDefault(); void fai('conferma', async () => { await api(`/canali/${c.id}/conferma`, 'POST', { codice }); dopo(); }, c.tipo === 'whatsapp' ? tx('Numero confermato') : tx('Indirizzo confermato')); }}>
          <Campo nome={tx('Codice di conferma')} aiuto={tr(c.motivo) || (c.tipo === 'whatsapp' ? tx('Sei cifre, nel messaggio appena arrivato su WhatsApp.') : tx('Sei cifre, nell\'email appena mandata a questo indirizzo. Guarda anche nello spam.'))}>{(id, d) => <Testo id={id} aria-describedby={d} inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={codice} onChange={(e) => imposta(e.target.value)} />}</Campo>
          <div className="aggiunta-azioni"><Bottone tono="primo" piccolo type="submit" disabled={codice.replace(/\D/g, '').length !== 6} carica={occupato === 'conferma'}>{tx('Conferma')}</Bottone><Bottone tono="lieve" piccolo carica={occupato === 'rimanda'} onClick={() => void fai('rimanda', async () => { await api(`/canali/${c.id}/rimanda`, 'POST', {}); dopo(); }, tx('Codice mandato di nuovo'))}>{tx('Manda un altro codice')}</Bottone></div>
        </form>
      )}
      {['guasto', 'rifiutato'].includes(c.stato) && c.motivo && <p className="canale-sotto nota nota-male">{tr(c.motivo)}</p>}
    </li>
  );
}

export function Canali({ io }: { io: Io }) {
  const { dati, errore, ricarica } = useDati<{ voci: Canale[] }>('/canali');
  const [aperta, imposta] = useState<'telegram' | 'gruppo' | 'email' | 'whatsapp' | null>(null);
  const { occupato, fai } = useAzione();
  const voci = dati?.voci ?? [];
  const { acceso, rileggi } = useQuestoBrowser(voci.map((c) => c.id));
  const no = impedimento();
  if (errore && !dati) return <Guasto errore={errore} riprova={ricarica} />;
  if (!dati) return <Attesa righe={3} />;
  const chiudi = (): void => imposta(null);
  const manca = io.gestore ? tx('Da configurare in «Gestione»') : tx('Non ancora disponibile');
  const scelte: { id: string; nome: string; testo: string; icona: LucideIcon; spento: boolean; fai: () => void }[] = [
    { id: 'telegram', nome: 'Telegram', testo: io.servizi.telegram ? tx('Subito, e puoi creare ricerche da lì') : manca, icona: Send, spento: !io.servizi.telegram, fai: () => imposta('telegram') },
    { id: 'gruppo', nome: tx('Gruppo Telegram'), testo: io.servizi.telegram ? tx('Per cercare insieme ad altri') : manca, icona: Users, spento: !io.servizi.telegram, fai: () => imposta('gruppo') },
    { id: 'email', nome: tx('Email'), testo: io.servizi.email ? tx('Quanti indirizzi vuoi') : manca, icona: Mail, spento: !io.servizi.email, fai: () => imposta('email') },
    // WhatsApp si vede solo dove chi gestisce l'ha acceso: è un servizio a pagamento di Meta.
    ...(io.bandiere.whatsapp ? [{ id: 'whatsapp', nome: 'WhatsApp', testo: io.servizi.whatsapp ? tx('Con l\'interfaccia ufficiale di Meta') : manca, icona: MessageCircle, spento: !io.servizi.whatsapp, fai: () => imposta('whatsapp') }] : []),
    { id: 'browser', nome: tx('Questo browser'), testo: acceso ? tx('Già attivo') : no ? tx('Qui non si può ancora') : tr(nomeBrowser()), icona: BellRing, spento: acceso, fai: () => void fai('browser', async () => { await attivaBrowser(io.push); rileggi(); }, tx('Notifiche attive su questo browser')) },
  ];
  return (
    <div className="canali">
      {voci.length > 0 ? <ul className="lista-canali">{voci.map((c) => <RigaCanale key={c.id} c={c} />)}</ul> : <p className="campo-aiuto">{tx('Per ora gli avvisi li vedi solo dentro Scoutly. Aggiungi dove vuoi riceverli.')}</p>}
      <div className="scelte-canale">
        {scelte.map((s) => <button key={s.id} type="button" disabled={s.spento || occupato !== null} aria-expanded={['telegram', 'gruppo', 'email', 'whatsapp'].includes(s.id) ? aperta === s.id : undefined} onClick={s.fai}><s.icona size={20} aria-hidden="true" /><span><strong>{s.nome}</strong><small>{s.testo}</small></span></button>)}
      </div>
      {no && !acceso && <p className="campo-aiuto">{no}</p>}
      {aperta === 'email' && <AggiungiEmail chiudi={chiudi} />}
      {aperta === 'whatsapp' && <AggiungiWhatsApp chiudi={chiudi} />}
      {(aperta === 'telegram' || aperta === 'gruppo') && <CollegaTelegram key={aperta} gruppo={aperta === 'gruppo'} quanti={voci.filter((c) => c.tipo === aperta && c.stato === 'attivo').length} chiudi={chiudi} />}
    </div>
  );
}
