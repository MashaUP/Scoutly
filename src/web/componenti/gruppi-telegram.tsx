// I gruppi Telegram (0.6.0): accesso con l'account della persona (numero, codice, eventuale password), poi la scelta
// dei gruppi. Il numero non resta salvato; la sessione sì, cifrata, finché non scolleghi.

import { Check, KeyRound, LogIn, LogOut, Search, Send, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fa, quanti } from '../date.ts';
import { Vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { ChatScelta, StatoGruppi, TipoChat } from '../tipi.ts';
import { Attesa, Bottone, Campo, Finestra, Guasto, Testo, useAzione, useMessaggi } from './base.tsx';
import { k, ric, tr, tx } from '../lingua.ts';

const NOME_TIPO: Record<TipoChat, string> = { gruppo: k('Gruppo'), supergruppo: k('Gruppo'), canale: k('Canale') };
const dopo = (): void => aggiorna('/telegram-gruppi', '/marketplace', '/dashboard', '/ricerche', '/io');

export function GruppiTelegram({ gestore }: { gestore: boolean }) {
  const { dati: s, errore, ricarica } = useDati<StatoGruppi>('/telegram-gruppi', 30_000);
  const [scegli, apriScelta] = useState(false);
  const { occupato, fai } = useAzione();
  if (!s) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={2} />;
  if (!s.app) {
    return <p>{ric('Per leggere i gruppi Scoutly ha bisogno di un\'app Telegram, che registra una volta sola chi gestisce Scoutly{0}', gestore ? <>{ric(': la trovi in <0>Gestione</0>.', <Vai a="/impostazioni#gestione" />)}</> : tx('. Chiedilo a chi te l\'ha dato.'))}</p>;
  }
  if (!s.account || s.account.stato === 'da_rifare') return <Accesso s={s} />;
  const minuti = Math.max(1, Math.round(s.ogniSec / 60));
  return (
    <div className="gruppi-telegram">
      <div className="pronto"><p><span className="bollo bollo-bene">{tx('Collegato')}</span><span>{s.account.nome ?? tx('Il tuo account')}{s.account.lettoIl ? <span className="tenue">{' '}{ric('· gruppi letti {0}, poi ogni {1}', fa(s.account.lettoIl), minuti === 1 ? 'minuto' : tx('{0} minuti', minuti))}</span> : null}</span></p></div>
      {s.account.motivo && <p className="nota">{tr(s.account.motivo)}</p>}
      {s.chat.length ? (
        <ul className="gruppi-scelti">{s.chat.map((c) => <li key={c.id}><Users size={16} aria-hidden="true" /><span>{c.titolo}<small className="tenue"> · {tx(NOME_TIPO[c.tipo])}</small>{c.errore && <small className="testo-male"> · {c.errore}</small>}</span></li>)}</ul>
      ) : <p className="tenue">{tx('Nessun gruppo scelto: Scoutly non legge niente finché non ne scegli almeno uno.')}</p>}
      <p className="in-riga">
        <Bottone tono={s.chat.length ? 'secondo' : 'primo'} icona={Check} onClick={() => apriScelta(true)}>{s.chat.length ? tx('Cambia i gruppi') : tx('Scegli i gruppi')}</Bottone>
        <Bottone icona={LogOut} carica={occupato === 'esci'} onClick={() => void fai('esci', async () => { await api('/telegram-gruppi', 'DELETE'); dopo(); }, tx('Telegram scollegato: accesso chiuso anche su Telegram'))}>{tx('Scollega')}</Bottone>
      </p>
      {s.chat.length > 0 && s.ricerche.senza > 0 && (
        <div className="nota">
          <p>{ric('{0} Puoi aggiungere Telegram a una ricerca quando la modifichi, oppure a tutte insieme.', s.ricerche.con ? tx('{0} già nei gruppi; {1}.', quanti(s.ricerche.con, 'ricerca guarda', 'ricerche guardano'), quanti(s.ricerche.senza, 'altra no', 'altre no')) : tx('Nessuna ricerca guarda ancora nei gruppi.'))}</p>
          <Bottone piccolo icona={Search} carica={occupato === 'tutte'} onClick={() => void fai('tutte', async () => { const r = await api<{ fatte: number }>('/telegram-gruppi/ricerche', 'POST', {}); dopo(); return r; }, tx('Telegram aggiunto alle ricerche attive'))}>{tx('Cerca nei gruppi con tutte le ricerche attive')}</Bottone>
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
      {rifare && <p className="nota nota-male">{ric('<0/> {1} I gruppi scelti restano: entra di nuovo e si riparte da dove eri.', <KeyRound size={16} aria-hidden="true" />, s.account!.motivo ?? tx('Telegram ha chiuso l\'accesso di Scoutly.'))}</p>}
      {!s.attesa && (
        <form onSubmit={(e) => { e.preventDefault(); void fai('codice', async () => { await api('/telegram-gruppi/codice', 'POST', { telefono }); dopo(); }, tx('Codice mandato: guardalo nell\'app Telegram')); }}>
          <ul className="elenco-semplice">
            <li>{tx('Scoutly entra con il tuo account e legge solo i gruppi e i canali che scegli. Non scrive, non apre le chat private.')}</li>
            <li>{tx('Dei messaggi tiene solo quelli che corrispondono a una ricerca. Il numero di telefono non resta salvato.')}</li>
            <li>{tx('Puoi chiudere l\'accesso da qui o da Telegram › Impostazioni › Dispositivi.')}</li>
          </ul>
          <Campo nome={tx('Il tuo numero di Telegram')} aiuto={tx('Con il prefisso: +39 per l\'Italia.')}>{(id, d) => <Testo id={id} aria-describedby={d} type="tel" inputMode="tel" autoComplete="tel" placeholder="+39 333 1234567" value={telefono} onChange={(e) => mettiTelefono(e.target.value)} />}</Campo>
          <Bottone type="submit" tono="primo" icona={Send} disabled={telefono.replace(/\D/g, '').length < 8} carica={occupato === 'codice'}>{tx('Manda il codice')}</Bottone>
        </form>
      )}
      {s.attesa?.fase === 'codice' && (
        <form onSubmit={(e) => { e.preventDefault(); void fai('accedi', async () => { const r = await api<{ serve?: string; nome?: string }>('/telegram-gruppi/accedi', 'POST', { codice }); mettiCodice(''); dopo(); if (r.nome) di(tx('Collegato come {0}: ora scegli i gruppi', r.nome)); }); }}>
          <p>{ric('Telegram ha mandato un codice al tuo account ({0}): lo trovi nell\'app, nella chat «Telegram». Non inoltrarlo a nessuno.', s.attesa.telefono)}</p>
          <Campo nome={tx('Codice')}>{(id) => <Testo id={id} inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codice} onChange={(e) => mettiCodice(e.target.value)} />}</Campo>
          <p className="in-riga">
            <Bottone type="submit" tono="primo" icona={LogIn} disabled={codice.replace(/\D/g, '').length < 5} carica={occupato === 'accedi'}>{tx('Entra')}</Bottone>
            <Bottone type="button" icona={X} carica={occupato === 'annulla'} onClick={annulla}>{tx('Annulla')}</Bottone>
          </p>
        </form>
      )}
      {s.attesa?.fase === 'password' && (
        <form onSubmit={(e) => { e.preventDefault(); void fai('password', async () => { const r = await api<{ nome: string }>('/telegram-gruppi/password', 'POST', { password: pw }); mettiPw(''); dopo(); di(tx('Collegato come {0}: ora scegli i gruppi', r.nome)); }); }}>
          <p>{tx('Il tuo account ha la verifica in due passaggi: serve anche la sua password. Scoutly la usa per entrare e non la conserva.')}</p>
          <Campo nome={tx('Password di Telegram')} aiuto={s.attesa.suggerimento ? tx('Suggerimento: {0}', s.attesa.suggerimento) : undefined}>{(id, d) => <Testo id={id} aria-describedby={d} type="password" autoComplete="off" value={pw} onChange={(e) => mettiPw(e.target.value)} />}</Campo>
          <p className="in-riga">
            <Bottone type="submit" tono="primo" icona={LogIn} disabled={!pw} carica={occupato === 'password'}>{tx('Entra')}</Bottone>
            <Bottone type="button" icona={X} carica={occupato === 'annulla'} onClick={annulla}>{tx('Annulla')}</Bottone>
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
  const salva = (): void => void fai('salva', async () => { await api('/telegram-gruppi/chat', 'PUT', { ids: [...attuali] }); dopo(); chiudi(); }, attuali.size ? tx('{0}: si parte dai prossimi messaggi', quanti(attuali.size, 'gruppo scelto', 'gruppi scelti')) : tx('Nessun gruppo: Scoutly non legge più niente'));
  return (
    <Finestra titolo={tx('Scegli i gruppi da leggere')} chiudi={chiudi} piede={<><Bottone onClick={chiudi}>{tx('Annulla')}</Bottone><Bottone tono="primo" icona={Check} disabled={!dati} carica={occupato === 'salva'} onClick={salva}>{ric('Salva {0}', attuali.size ? `(${attuali.size})` : '')}</Bottone></>}>
      {!dati ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} />) : (
        <>
          <div className="scelta-gruppi-testa">
            <p className="tenue">{tx('Si leggono solo i messaggi che arrivano da adesso: per quelli vecchi niente avvisi.')}</p>
            <Campo nome={tx('Cerca tra i tuoi gruppi')}>{(id) => <Testo id={id} type="search" value={filtro} onChange={(e) => filtra(e.target.value)} />}</Campo>
          </div>
          {visibili.length ? (
            <ul className="scelta-gruppi">{visibili.map((v) => (
              <li key={v.id}><label><input type="checkbox" checked={attuali.has(v.id)} onChange={(e) => cambia(v.id, e.target.checked)} /><span>{v.titolo}<small className="tenue"> · {tx(NOME_TIPO[v.tipo])}{v.pubblico ? ', pubblico' : ''}</small></span></label></li>
            ))}</ul>
          ) : <p className="tenue">{dati.voci.length ? tx('Nessun gruppo con questo nome.') : tx('Il tuo account non è in nessun gruppo o canale.')}</p>}
        </>
      )}
    </Finestra>
  );
}
