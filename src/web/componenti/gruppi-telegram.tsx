// I gruppi Telegram (0.6.0): accesso con l'account della persona (numero, codice, eventuale password), poi la scelta
// dei gruppi. Il numero non resta salvato; la sessione sì, cifrata, finché non scolleghi.

import { Check, KeyRound, LogIn, LogOut, Search, Send, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fa, quanti } from '../date.ts';
import { Vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { ChatScelta, StatoGruppi, TipoChat } from '../tipi.ts';
import { Attesa, Bottone, Campo, Finestra, Guasto, Testo, useAzione, useMessaggi } from './base.tsx';

const NOME_TIPO: Record<TipoChat, string> = { gruppo: 'Gruppo', supergruppo: 'Gruppo', canale: 'Canale' };
const dopo = (): void => aggiorna('/telegram-gruppi', '/marketplace', '/dashboard', '/ricerche', '/io');

export function GruppiTelegram({ gestore }: { gestore: boolean }) {
  const { dati: s, errore, ricarica } = useDati<StatoGruppi>('/telegram-gruppi', 30_000);
  const [scegli, apriScelta] = useState(false);
  const { occupato, fai } = useAzione();
  if (!s) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={2} />;
  if (!s.app) {
    return <p>Per leggere i gruppi Scoutly ha bisogno di un'app Telegram, che registra una volta sola chi gestisce Scoutly{gestore ? <>: la trovi in <Vai a="/impostazioni#gestione">Gestione</Vai>.</> : '. Chiedilo a chi te l\'ha dato.'}</p>;
  }
  if (!s.account || s.account.stato === 'da_rifare') return <Accesso s={s} />;
  const minuti = Math.max(1, Math.round(s.ogniSec / 60));
  return (
    <div className="gruppi-telegram">
      <div className="pronto"><p><span className="bollo bollo-bene">Collegato</span><span>{s.account.nome ?? 'Il tuo account'}{s.account.lettoIl ? <span className="tenue"> · gruppi letti {fa(s.account.lettoIl)}, poi ogni {minuti === 1 ? 'minuto' : `${minuti} minuti`}</span> : null}</span></p></div>
      {s.account.motivo && <p className="nota">{s.account.motivo}</p>}
      {s.chat.length ? (
        <ul className="gruppi-scelti">{s.chat.map((c) => <li key={c.id}><Users size={16} aria-hidden="true" /><span>{c.titolo}<small className="tenue"> · {NOME_TIPO[c.tipo]}</small>{c.errore && <small className="testo-male"> · {c.errore}</small>}</span></li>)}</ul>
      ) : <p className="tenue">Nessun gruppo scelto: Scoutly non legge niente finché non ne scegli almeno uno.</p>}
      <p className="in-riga">
        <Bottone tono={s.chat.length ? 'secondo' : 'primo'} icona={Check} onClick={() => apriScelta(true)}>{s.chat.length ? 'Cambia i gruppi' : 'Scegli i gruppi'}</Bottone>
        <Bottone icona={LogOut} carica={occupato === 'esci'} onClick={() => void fai('esci', async () => { await api('/telegram-gruppi', 'DELETE'); dopo(); }, 'Telegram scollegato: accesso chiuso anche su Telegram')}>Scollega</Bottone>
      </p>
      {s.chat.length > 0 && s.ricerche.senza > 0 && (
        <div className="nota">
          <p>{s.ricerche.con ? `${quanti(s.ricerche.con, 'ricerca guarda', 'ricerche guardano')} già nei gruppi; ${quanti(s.ricerche.senza, 'altra no', 'altre no')}.` : 'Nessuna ricerca guarda ancora nei gruppi.'} Puoi aggiungere Telegram a una ricerca quando la modifichi, oppure a tutte insieme.</p>
          <Bottone piccolo icona={Search} carica={occupato === 'tutte'} onClick={() => void fai('tutte', async () => { const r = await api<{ fatte: number }>('/telegram-gruppi/ricerche', 'POST', {}); dopo(); return r; }, 'Telegram aggiunto alle ricerche attive')}>Cerca nei gruppi con tutte le ricerche attive</Bottone>
        </div>
      )}
      {scegli && <SceltaGruppi chiudi={() => apriScelta(false)} />}
    </div>
  );
}

function Accesso({ s }: { s: StatoGruppi }) {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const [telefono, mettiTelefono] = useState('');
  const [codice, mettiCodice] = useState('');
  const [pw, mettiPw] = useState('');
  const annulla = (): void => void fai('annulla', async () => { await api('/telegram-gruppi/annulla', 'POST', {}); mettiCodice(''); mettiPw(''); dopo(); });
  const rifare = s.account?.stato === 'da_rifare';
  return (
    <div className="gruppi-telegram">
      {rifare && <p className="nota nota-male"><KeyRound size={16} aria-hidden="true" /> {s.account!.motivo ?? 'Telegram ha chiuso l\'accesso di Scoutly.'} I gruppi scelti restano: entra di nuovo e si riparte da dove eri.</p>}
      {!s.attesa && (
        <form onSubmit={(e) => { e.preventDefault(); void fai('codice', async () => { await api('/telegram-gruppi/codice', 'POST', { telefono }); dopo(); }, 'Codice mandato: guardalo nell\'app Telegram'); }}>
          <ul className="elenco-semplice">
            <li>Scoutly entra con il tuo account e legge solo i gruppi e i canali che scegli. Non scrive, non apre le chat private.</li>
            <li>Dei messaggi tiene solo quelli che corrispondono a una ricerca. Il numero di telefono non resta salvato.</li>
            <li>Puoi chiudere l'accesso da qui o da Telegram › Impostazioni › Dispositivi.</li>
          </ul>
          <Campo nome="Il tuo numero di Telegram" aiuto="Con il prefisso: +39 per l'Italia.">{(id, d) => <Testo id={id} aria-describedby={d} type="tel" inputMode="tel" autoComplete="tel" placeholder="+39 333 1234567" value={telefono} onChange={(e) => mettiTelefono(e.target.value)} />}</Campo>
          <Bottone type="submit" tono="primo" icona={Send} disabled={telefono.replace(/\D/g, '').length < 8} carica={occupato === 'codice'}>Manda il codice</Bottone>
        </form>
      )}
      {s.attesa?.fase === 'codice' && (
        <form onSubmit={(e) => { e.preventDefault(); void fai('accedi', async () => { const r = await api<{ serve?: string; nome?: string }>('/telegram-gruppi/accedi', 'POST', { codice }); mettiCodice(''); dopo(); if (r.nome) di(`Collegato come ${r.nome}: ora scegli i gruppi`); }); }}>
          <p>Telegram ha mandato un codice al tuo account ({s.attesa.telefono}): lo trovi nell'app, nella chat «Telegram». Non inoltrarlo a nessuno.</p>
          <Campo nome="Codice">{(id) => <Testo id={id} inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codice} onChange={(e) => mettiCodice(e.target.value)} />}</Campo>
          <p className="in-riga">
            <Bottone type="submit" tono="primo" icona={LogIn} disabled={codice.replace(/\D/g, '').length < 5} carica={occupato === 'accedi'}>Entra</Bottone>
            <Bottone type="button" icona={X} carica={occupato === 'annulla'} onClick={annulla}>Annulla</Bottone>
          </p>
        </form>
      )}
      {s.attesa?.fase === 'password' && (
        <form onSubmit={(e) => { e.preventDefault(); void fai('password', async () => { const r = await api<{ nome: string }>('/telegram-gruppi/password', 'POST', { password: pw }); mettiPw(''); dopo(); di(`Collegato come ${r.nome}: ora scegli i gruppi`); }); }}>
          <p>Il tuo account ha la verifica in due passaggi: serve anche la sua password. Scoutly la usa per entrare e non la conserva.</p>
          <Campo nome="Password di Telegram" aiuto={s.attesa.suggerimento ? `Suggerimento: ${s.attesa.suggerimento}` : undefined}>{(id, d) => <Testo id={id} aria-describedby={d} type="password" autoComplete="off" value={pw} onChange={(e) => mettiPw(e.target.value)} />}</Campo>
          <p className="in-riga">
            <Bottone type="submit" tono="primo" icona={LogIn} disabled={!pw} carica={occupato === 'password'}>Entra</Bottone>
            <Bottone type="button" icona={X} carica={occupato === 'annulla'} onClick={annulla}>Annulla</Bottone>
          </p>
        </form>
      )}
    </div>
  );
}

/** Tutti i gruppi e i canali dell'account: si spuntano quelli da leggere. */
function SceltaGruppi({ chiudi }: { chiudi: () => void }) {
  const { dati, errore, ricarica } = useDati<{ voci: ChatScelta[] }>('/telegram-gruppi/chat');
  const [scelte, imposta] = useState<Set<string> | null>(null);
  const [filtro, filtra] = useState('');
  const { occupato, fai } = useAzione();
  const attuali = scelte ?? new Set(dati?.voci.filter((v) => v.scelta).map((v) => v.id) ?? []);
  const visibili = useMemo(() => {
    const f = filtro.trim().toLocaleLowerCase('it');
    return (dati?.voci ?? []).filter((v) => !f || v.titolo.toLocaleLowerCase('it').includes(f));
  }, [dati, filtro]);
  const cambia = (id: string, si: boolean): void => {
    const n = new Set(attuali);
    if (si) n.add(id); else n.delete(id);
    imposta(n);
  };
  const salva = (): void => void fai('salva', async () => { await api('/telegram-gruppi/chat', 'PUT', { ids: [...attuali] }); dopo(); chiudi(); }, attuali.size ? `${quanti(attuali.size, 'gruppo scelto', 'gruppi scelti')}: si parte dai prossimi messaggi` : 'Nessun gruppo: Scoutly non legge più niente');
  return (
    <Finestra titolo="Scegli i gruppi da leggere" chiudi={chiudi} piede={<><Bottone onClick={chiudi}>Annulla</Bottone><Bottone tono="primo" icona={Check} disabled={!dati} carica={occupato === 'salva'} onClick={salva}>Salva {attuali.size ? `(${attuali.size})` : ''}</Bottone></>}>
      {!dati ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} />) : (
        <>
          <div className="scelta-gruppi-testa">
            <p className="tenue">Si leggono solo i messaggi che arrivano da adesso: per quelli vecchi niente avvisi.</p>
            <Campo nome="Cerca tra i tuoi gruppi">{(id) => <Testo id={id} type="search" value={filtro} onChange={(e) => filtra(e.target.value)} />}</Campo>
          </div>
          {visibili.length ? (
            <ul className="scelta-gruppi">{visibili.map((v) => (
              <li key={v.id}><label><input type="checkbox" checked={attuali.has(v.id)} onChange={(e) => cambia(v.id, e.target.checked)} /><span>{v.titolo}<small className="tenue"> · {NOME_TIPO[v.tipo]}{v.pubblico ? ', pubblico' : ''}</small></span></label></li>
            ))}</ul>
          ) : <p className="tenue">{dati.voci.length ? 'Nessun gruppo con questo nome.' : 'Il tuo account non è in nessun gruppo o canale.'}</p>}
        </>
      )}
    </Finestra>
  );
}
