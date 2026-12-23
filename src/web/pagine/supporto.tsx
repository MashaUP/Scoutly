// Quando qualcosa non va: la segnalazione, il suo storico, e la diagnostica con le prove vere del tuo conto.

import { ArrowLeft, CircleAlert, CircleCheck, CircleMinus, ClipboardCopy, Download, ImagePlus, LifeBuoy, Send, Stethoscope, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { CATEGORIE_SEGNALAZIONE, NOME_CATEGORIA, NOME_PRIORITA_SEGNALAZIONE, NOME_STATO_SEGNALAZIONE, type CategoriaSegnalazione, type StatoSegnalazione } from '../../condiviso/segnalazioni.ts';
import { NOME_FONTE, type Fonte } from '../../condiviso/tipi.ts';
import { Attesa, Bottone, Campo, Guasto, Testo, Vuoto, useAzione, useMessaggi } from '../componenti/base.tsx';
import { copia } from '../componenti/condividi.tsx';
import { Testata } from '../componenti/cornice.tsx';
import { rimpicciolisci } from '../componenti/modulo-aiuti.tsx';
import { VERSIONE } from '../componenti/piede.tsx';
import { fa, quandoIntero, quanti } from '../date.ts';
import { k, numero, ric, tr, tx } from '../lingua.ts';
import { Vai, vai } from '../percorso.tsx';
import { aggiorna, api, useDati } from '../rete.ts';
import type { Io } from '../tipi.ts';

type Riga = { id: string; codice: string; categoria: CategoriaSegnalazione; titolo: string; stato: StatoSegnalazione; priorita: string; versione: string; creataIl: string; aggiornataIl: string; risposte: number };
type Messaggio = { id: string; quando: string; da: 'persona' | 'gestione' | 'sistema'; testo: string | null; stato: StatoSegnalazione | null };
export type Segnalazione = Riga & { testo: string; diagnostica: object | null; conImmagine: boolean; chiusaIl: string | null; messaggi: Messaggio[]; email?: string; nome?: string; utente?: string };

type Esito = 'bene' | 'attenzione' | 'male' | 'spento';
type Prova = { area: 'servizio' | 'avvisi' | 'marketplace' | 'ricerche'; nome: string; esito: Esito; testo: string; rimedio?: string; dove?: string };
type Diagnosi = {
  quando: string; versione: string; modo: string; durataMs: number; prove: Prova[];
  scansioni: { fonte: Fonte; quando: string; esito: 'riuscita' | 'fallita'; annunci: number | null; nuovi: number | null; durataMs: number | null; errore: string | null }[]; errori: { quando: string; dove: string; testo: string }[];
};
/** Quello che si allega: le prove del server e com'è questo browser. Niente nomi, indirizzi o parole cercate. */
const conBrowser = (d: Diagnosi): object => ({ ...d, pagina: VERSIONE, browser: navigator.userAgent, schermo: `${innerWidth}x${innerHeight}`, lingua: navigator.language, fusoBrowser: Intl.DateTimeFormat().resolvedOptions().timeZone, notifiche: 'Notification' in window ? Notification.permission : 'assenti' });

const TONO_STATO: Record<StatoSegnalazione, string> = { ricevuta: 'chip', in_lavorazione: 'chip chip-attesa', in_attesa: 'chip chip-attesa', risolta: 'chip chip-bene', chiusa: 'chip' };
export const StatoTicket = ({ s }: { s: StatoSegnalazione }) => <span className={TONO_STATO[s]}>{tx(NOME_STATO_SEGNALAZIONE[s])}</span>;

function Nuova({ io, fatta }: { io: Io; fatta: (id: string) => void }) {
  const { occupato, fai } = useAzione();
  const [categoria, scegli] = useState<CategoriaSegnalazione | ''>('');
  const [titolo, mettiTitolo] = useState('');
  const [testo, scrivi] = useState('');
  const [conDati, allega] = useState(true);
  const [immagine, mettiImmagine] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const manda = (): void => void fai('manda', async () => {
    const diagnostica = conDati ? conBrowser(await api<Diagnosi>('/diagnostica/prove', 'POST', {})) : null;
    const { id } = await api<{ id: string }>('/segnalazioni', 'POST', { categoria, titolo, testo, immagine, diagnostica });
    aggiorna('/segnalazioni');
    fatta(id);
  }, tx('Ricevuta: la risposta arriva qui e tra le notifiche'));
  return (
    <form className="riquadro" onSubmit={(e) => { e.preventDefault(); manda(); }}>
      <h2>{tx('Raccontami cosa succede')}</h2>
      <Campo nome={tx('Di cosa si tratta')}>{(id) => <select id={id} required value={categoria} onChange={(e) => scegli(e.target.value as CategoriaSegnalazione)}><option value="" disabled>{tx('Scegli')}</option>{CATEGORIE_SEGNALAZIONE.filter((c) => c !== 'whatsapp' || io.bandiere.whatsapp).map((c) => <option key={c} value={c}>{tx(NOME_CATEGORIA[c])}</option>)}</select>}</Campo>
      <Campo nome={tx('In poche parole')}>{(id) => <Testo id={id} required maxLength={140} placeholder={tx('Gli avvisi su Telegram arrivano in ritardo')} value={titolo} onChange={(e) => mettiTitolo(e.target.value)} />}</Campo>
      <Campo nome={tx('Cosa hai fatto, cosa ti aspettavi, cosa è successo')} aiuto={tx('Non scrivere password, codici o numeri di carta: non servono mai.')}>{(id, d) => <textarea id={id} aria-describedby={d} className="testo" required rows={6} maxLength={5000} value={testo} onChange={(e) => scrivi(e.target.value)} />}</Campo>
      <label className="spunta"><input type="checkbox" checked={conDati} onChange={(e) => allega(e.target.checked)} /><span>{tx('Allega la diagnostica')}<small>{tx('Versione, stato di canali e marketplace, ultimi errori, browser. Mai chiavi, indirizzi o parole cercate.')}{' '}<Vai a="/diagnostica">{tx('Guarda prima cosa contiene')}</Vai></small></span></label>
      <div className="in-riga-stretta">
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void fai('foto', async () => mettiImmagine(await rimpicciolisci(f, 1600))); }} />
        <Bottone icona={ImagePlus} carica={occupato === 'foto'} onClick={() => file.current?.click()}>{immagine ? tx('Cambia immagine') : tx('Aggiungi uno screenshot')}</Bottone>
        {immagine && <><img className="miniatura" src={immagine} alt={tx('L\'immagine che allego')} /><Bottone tono="lieve" piccolo onClick={() => mettiImmagine(null)}>{tx('Togli')}</Bottone></>}
      </div>
      <p className="tenue">{tx('La segnalazione la legge solo chi gestisce Scoutly e si cancella dopo la chiusura, secondo i tempi scritti nella privacy.')}</p>
      <span><Bottone tono="primo" type="submit" icona={Send} disabled={!categoria || !titolo.trim() || !testo.trim()} carica={occupato === 'manda'}>{tx('Invia')}</Bottone></span>
    </form>
  );
}

/** La conversazione di una segnalazione: la usano la persona e, dal pannello, chi gestisce. */
export function Messaggi({ s, immagine }: { s: Segnalazione; immagine: string }) {
  return (
    <ol className="messaggi-ticket">
      <li className="da-persona"><small>{quandoIntero(s.creataIl)}</small><p>{s.testo}</p>{s.conImmagine && <a href={immagine} target="_blank" rel="noreferrer"><img src={immagine} alt={tx('Screenshot allegato')} loading="lazy" /></a>}</li>
      {s.messaggi.filter((m) => m.testo || (m.stato && m.stato !== 'ricevuta')).map((m) => <li key={m.id} className={`da-${m.da}`}><small>{m.da === 'gestione' ? tx('Chi gestisce Scoutly') : m.da === 'persona' ? '' : tx('Scoutly')} {quandoIntero(m.quando)}</small>{m.testo && <p>{m.testo}</p>}{m.stato && <p className="tenue">{ric('Stato: {0}', tx(NOME_STATO_SEGNALAZIONE[m.stato]))}</p>}</li>)}
    </ol>
  );
}

function Una({ id }: { id: string }) {
  const { dati: s, errore, ricarica } = useDati<Segnalazione>(`/segnalazioni/${id}`, 30_000);
  const [testo, scrivi] = useState('');
  const { occupato, fai } = useAzione();
  if (!s) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={4} />;
  return (
    <>
      <Vai a="/supporto" className="indietro"><ArrowLeft size={18} aria-hidden="true" />{tx('Le mie segnalazioni')}</Vai>
      <Testata titolo={s.titolo} sotto={<><StatoTicket s={s.stato} /><span>{s.codice}</span><span>{tx(NOME_CATEGORIA[s.categoria])}</span></>} />
      <section className="riquadro">
        <Messaggi s={s} immagine={`/api/segnalazioni/${id}/immagine`} />
        {s.stato !== 'chiusa' ? (
          <form className="pila-stretta" onSubmit={(e) => { e.preventDefault(); void fai('m', async () => { await api(`/segnalazioni/${id}/messaggi`, 'POST', { testo }); scrivi(''); aggiorna('/segnalazioni'); }, tx('Messaggio aggiunto')); }}>
            <textarea className="testo" rows={3} maxLength={5000} required aria-label={tx('Aggiungi un messaggio')} placeholder={s.stato === 'risolta' ? tx('Succede ancora? Scrivilo qui: la segnalazione si riapre') : tx('Aggiungi un messaggio')} value={testo} onChange={(e) => scrivi(e.target.value)} />
            <span><Bottone tono="primo" type="submit" icona={Send} disabled={!testo.trim()} carica={occupato === 'm'}>{tx('Invia')}</Bottone></span>
          </form>
        ) : <p className="tenue">{tx('È chiusa. Se succede ancora, aprine una nuova.')}</p>}
      </section>
    </>
  );
}

export function Supporto({ io, id }: { io: Io; id: string | null }) {
  const { dati, errore, ricarica } = useDati<{ voci: Riga[] }>(id ? null : '/segnalazioni');
  if (id) return <Una id={id} />;
  return (
    <>
      <Testata titolo={tx('Segnala un problema')} sotto={tx('Arriva a chi gestisce Scoutly. Spesso la soluzione è già nelle guide o nella diagnostica.')}>
        <Vai a="/diagnostica" className="bottone bottone-secondo"><Stethoscope size={18} aria-hidden="true" /><span>{tx('Diagnostica account')}</span></Vai>
      </Testata>
      <Nuova io={io} fatta={(x) => vai(`/supporto/${x}`)} />
      <h2>{tx('Le mie segnalazioni')}</h2>
      {!dati ? (errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={2} />) : dati.voci.length ? (
        <ul className="riquadro verifiche">{dati.voci.map((s) => <li key={s.id}><Vai a={`/supporto/${s.id}`}><strong>{s.titolo}</strong></Vai><StatoTicket s={s.stato} /><small className="tenue">{[s.codice, tx(NOME_CATEGORIA[s.categoria]), tx('aggiornata {0}', fa(s.aggiornataIl)), s.risposte ? quanti(s.risposte, '{0} risposta', '{0} risposte') : ''].filter(Boolean).join(' · ')}</small></li>)}</ul>
      ) : <Vuoto icona={LifeBuoy} titolo={tx('Nessuna segnalazione')}><p>{tx('Quando ne apri una, qui vedi le risposte e a che punto è.')}</p></Vuoto>}
    </>
  );
}
export const nomePriorita = (p: string): string => tx(NOME_PRIORITA_SEGNALAZIONE[p] ?? p);

const SEGNO: Record<Esito, LucideIcon> = { bene: CircleCheck, attenzione: TriangleAlert, male: CircleAlert, spento: CircleMinus };
const NOME_ESITO: Record<Esito, string> = { bene: k('A posto'), attenzione: k('Da guardare'), male: k('Non funziona'), spento: k('Non attivo') };
const AREE = [{ id: 'servizio', nome: k('Scoutly') }, { id: 'avvisi', nome: k('Avvisi') }, { id: 'marketplace', nome: k('Marketplace') }, { id: 'ricerche', nome: k('Ricerche') }] as const;

/** Il report come testo leggibile, con le stesse cose del JSON. */
function inTesto(d: Diagnosi): string {
  const b = conBrowser(d) as Record<string, unknown>;
  return [`Scoutly ${d.versione} (${d.modo}), ${d.quando}`, `${tx('Pagina')} ${b.pagina} · ${b.browser} · ${b.schermo} · ${tx('notifiche')}: ${b.notifiche}`, '',
    ...AREE.flatMap((a) => [`${tx(a.nome).toUpperCase()}`, ...d.prove.filter((p) => p.area === a.id).map((p) => `[${tx(NOME_ESITO[p.esito])}] ${tr(p.nome)}: ${tr(p.testo)}${p.rimedio ? ` ${tr(p.rimedio)}` : ''}`), '']),
    tx('Ultime letture'), ...d.scansioni.map((s) => `${s.quando} ${NOME_FONTE[s.fonte]} ${s.esito}${s.annunci !== null ? ` ${s.annunci}` : ''}${s.durataMs !== null ? ` ${s.durataMs} ms` : ''}${s.errore ? ` ${s.errore}` : ''}`), '',
    tx('Errori della settimana'), ...(d.errori.length ? d.errori.map((e) => `${e.quando} ${e.dove}: ${e.testo}`) : [tx('Nessuno')])].join('\n');
}
function scarica(testo: string, nome: string, tipo: string): void {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([testo], { type: tipo })), download: nome });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Diagnostica({ io }: { io: Io }) {
  const [d, imposta] = useState<Diagnosi | null>(null);
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const prova = (): void => void fai('prova', async () => imposta(await api<Diagnosi>('/diagnostica/prove', 'POST', {})));
  const nome = `scoutly-diagnostica-${new Date().toISOString().slice(0, 10)}`;
  const guai = d?.prove.filter((p) => p.esito === 'male').length ?? 0;
  return (
    <>
      <Testata titolo={tx('Diagnostica account')} sotto={tx('Prove vere, fatte adesso: il server, i tuoi canali, i marketplace e le tue ricerche.')}>
        <Bottone tono="primo" icona={Stethoscope} carica={occupato === 'prova'} onClick={prova}>{d ? tx('Rifai le prove') : tx('Fai le prove')}</Bottone>
      </Testata>
      {!d ? <Vuoto icona={Stethoscope} titolo={occupato ? tx('Sto provando…') : tx('Scopri cosa non va')}><p>{occupato ? tx('Interrogo il server, il bot di Telegram e i marketplace: ci vogliono pochi secondi.') : tx('Per ogni cosa che non funziona ti dico cosa fare. Il risultato si può scaricare o allegare a una segnalazione.')}</p></Vuoto> : (
        <>
          <p className={`nota${guai ? ' nota-male' : ' nota-bene'}`} role="status">{guai ? quanti(guai, '{0} cosa non funziona: sotto trovi come rimediare.', '{0} cose non funzionano: sotto trovi come rimediare.') : tx('Non ho trovato niente di rotto.')} {quanti(Math.max(1, Math.round(d.durataMs / 1000)), 'Prove finite in {0} secondo.', 'Prove finite in {0} secondi.')}</p>
          {AREE.map((a) => { const voci = d.prove.filter((p) => p.area === a.id); return voci.length > 0 && (
            <section key={a.id} className="riquadro"><h2>{tx(a.nome)}</h2>
              <ul className="prove">{voci.map((p, i) => { const I = SEGNO[p.esito]; return <li key={`${p.nome}${i}`} className={`prova-esito-${p.esito}`}><I size={20} aria-label={tx(NOME_ESITO[p.esito])} /><span><strong>{tr(p.nome)}</strong><span>{tr(p.testo)}</span>{p.rimedio && <span className="rimedio">{tr(p.rimedio)}</span>}</span>{p.dove && <Vai a={p.dove}>{tx('Vai lì')}</Vai>}</li>; })}</ul>
            </section>); })}
          <section className="riquadro"><h2>{tx('Ultime letture')}</h2>
            {d.scansioni.length ? <div className="scorri"><table className="tabella tabella-diario"><thead><tr><th scope="col">{tx('Quando')}</th><th scope="col">{tx('Marketplace')}</th><th scope="col">{tx('Annunci letti')}</th><th scope="col">{tx('Durata')}</th></tr></thead><tbody>{d.scansioni.map((s) => <tr key={`${s.quando}${s.fonte}`}><td>{fa(s.quando)}</td><td>{NOME_FONTE[s.fonte]}</td>{s.esito === 'riuscita' ? <td>{numero(s.annunci ?? 0)}</td> : <td className="testo-male">{tr(s.errore) || tx('Non riuscita')}</td>}<td>{s.durataMs === null ? '' : tx('{0} ms', numero(s.durataMs))}</td></tr>)}</tbody></table></div> : <p className="tenue">{tx('Ancora nessuna lettura.')}</p>}
          </section>
          {d.errori.length > 0 && <section className="riquadro"><h2>{tx('Errori della settimana')}</h2><ul className="posta">{d.errori.map((e, i) => <li key={i}><span>{fa(e.quando)}, {tr(e.dove)}</span><span>{tr(e.testo)}</span></li>)}</ul></section>}
          <section className="riquadro"><h2>{tx('Porta via il risultato')}</h2>
            <p className="tenue">{tx('Contiene quello che vedi qui, più il tipo di browser. Mai password, chiavi, indirizzi o parole cercate.')}</p>
            <span className="in-riga-stretta"><Bottone icona={ClipboardCopy} onClick={() => void copia(inTesto(d)).then((si) => di(si ? tx('Copiato') : tx('Copialo dal file: il browser non me lo lascia fare'), { male: !si }))}>{tx('Copia')}</Bottone>
              <Bottone icona={Download} onClick={() => scarica(inTesto(d), `${nome}.txt`, 'text/plain;charset=utf-8')}>TXT</Bottone><Bottone icona={Download} onClick={() => scarica(JSON.stringify(conBrowser(d), null, 2), `${nome}.json`, 'application/json')}>JSON</Bottone>
              <Vai a="/supporto" className="bottone bottone-primo"><LifeBuoy size={18} aria-hidden="true" /><span>{tx('Segnala un problema')}</span></Vai></span>
          </section>
          {io.modo === 'casa' && <p className="tenue">{tx('Questo Scoutly gira sul tuo computer: chi lo gestisce sei tu.')}</p>}
        </>
      )}
    </>
  );
}
