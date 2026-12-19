// Pagine che si aprono senza entrare: i link delle email, privacy e condizioni.

import { useEffect, useState, type ReactNode } from 'react';
import { Bottone, useAzione } from '../componenti/base.tsx';
import { Impara } from '../componenti/annuncio.tsx';
import { Marchio } from '../componenti/logo.tsx';
import { Piede } from '../componenti/piede.tsx';
import { Vai } from '../percorso.tsx';
import { api, useDati, type Errore } from '../rete.ts';

const Foglio = ({ children, testo = false }: { children: ReactNode; testo?: boolean }) => (
  <div className="pubblica">
    <header className="pubblica-alto"><Vai a="/" aria-label="Scoutly"><Marchio lato={38} /></Vai></header>
    <main className={testo ? 'testo-lungo' : 'foglio'}>{children}</main>
    <Piede io={null} />
  </div>
);

/** Un pulsante e il suo esito. Serve un clic vero: i programmi che controllano la posta aprono i link da soli. */
function UnClic({ titolo, testo, bottone, percorso, biglietto, fatto }: { titolo: string; testo: string; bottone: string; percorso: string; biglietto: string; fatto: (indirizzo: string) => { titolo: string; testo: string } }) {
  const [esito, imposta] = useState<{ titolo: string; testo: string } | null>(null);
  const { occupato, fai } = useAzione();
  return (
    <Foglio>
      <h1>{esito?.titolo ?? titolo}</h1>
      <p role={esito ? 'status' : undefined}>{esito?.testo ?? testo}</p>
      {!esito && <Bottone tono="primo" carica={occupato !== null} onClick={() => void fai('si', async () => imposta(fatto((await api<{ indirizzo: string }>(percorso, 'POST', { biglietto })).indirizzo)))}>{bottone}</Bottone>}
    </Foglio>
  );
}

export const Conferma = ({ biglietto }: { biglietto: string }) => <UnClic biglietto={biglietto} percorso="/pubblico/conferma" titolo="Vuoi ricevere questi avvisi?" testo="Qualcuno ti ha aggiunto alle sue ricerche su Scoutly. Se dici di sì, ti arriva un'email quando esce un annuncio giusto." bottone="Sì, mandatemi gli avvisi"
  fatto={(i) => ({ titolo: 'Fatto', testo: `Gli avvisi arriveranno a ${i}. In ogni email c'è il link per smettere.` })} />;

export const Disiscrivi = ({ biglietto }: { biglietto: string }) => <UnClic biglietto={biglietto} percorso="/pubblico/disiscrivi" titolo="Vuoi smettere di ricevere email?" testo="Vale per tutte le persone che avevano aggiunto il tuo indirizzo, anche in futuro." bottone="Non mandatemi più email"
  fatto={(i) => ({ titolo: 'Fatto', testo: i ? `A ${i} non arriverà più niente da Scoutly.` : 'Non riceverai più email da Scoutly.' })} />;

type Proposta = { parola: string; evita: number; anche: string[] };

export function NonCentra({ biglietto }: { biglietto: string }) {
  const [a, imposta] = useState<{ titolo: string; ricerca: string; segnato: boolean } | null>(null);
  const [errore, mettiErrore] = useState<string | null>(null);
  const [proposte, mettiProposte] = useState<Proposta[] | null>(null);
  const [fine, concludi] = useState<string | null>(null);
  const { occupato, fai } = useAzione();
  useEffect(() => { api<{ titolo: string; ricerca: string; segnato: boolean }>('/pubblico/annuncio', 'POST', { biglietto }).then(imposta, (e: Errore) => mettiErrore(e.message)); }, [biglietto]);
  if (errore) return <Foglio><h1>Link non valido</h1><p>{errore}</p></Foglio>;
  if (!a) return <Foglio><p role="status">Un attimo…</p></Foglio>;
  return (
    <Foglio>
      <h1>{fine ? 'Fatto' : proposte ? 'Capito' : 'Questo annuncio non c\'entra?'}</h1>
      {fine ? <p role="status">{fine}</p> : <p><strong>{a.titolo}</strong><br />Ricerca: {a.ricerca}</p>}
      {!fine && !proposte && <Bottone tono="primo" carica={occupato !== null} onClick={() => void fai('no', async () => mettiProposte((await api<{ proposte: Proposta[] }>('/pubblico/non-centra', 'POST', { biglietto })).proposte))}>Non c'entra</Bottone>}
      {!fine && proposte && <Impara proposte={proposte} occupato={occupato} solo={() => concludi('Ho segnato solo questo annuncio.')} escludi={(parola) => void fai('escludi', async () => { const r = await api<{ tolti: number; parola: string }>('/pubblico/escludi', 'POST', { biglietto, parola }); concludi(`D'ora in poi «${a.ricerca}» ignora gli annunci con «${r.parola}».`); })} />}
    </Foglio>
  );
}

export function Privacy() {
  const { dati } = useDati<{ modo: string; contatto: string | null }>('/pubblico/info');
  const chi = dati?.contatto;
  return (
    <Foglio testo>
      <h1>Privacy</h1>
      <p>Scoutly conserva solo quello che serve per cercare al posto tuo e avvisarti. Niente pubblicità, niente statistiche di terzi, niente cookie oltre a quello che ti tiene dentro.</p>
      <h2>Chi tratta i dati</h2>
      <p>{dati?.modo === 'casa' ? 'Questo Scoutly gira sul tuo computer: i dati restano lì.' : chi ? <>Chi gestisce questo Scoutly. Per qualsiasi richiesta: <a href={`mailto:${chi}`}>{chi}</a>.</> : 'Chi gestisce questo Scoutly. Per qualsiasi richiesta usa i contatti in fondo alla pagina.'}</p>
      <h2>Cosa conserva</h2>
      <ul>
        <li>Di te: nome e indirizzo email dell'account Google con cui entri. La password di Google non passa mai da qui.</li>
        <li>Le tue ricerche, gli orari, i canali dove vuoi gli avvisi e gli annunci che hai salvato o segnato.</li>
        <li>Degli annunci: titolo, descrizione, prezzo, marca, taglia, condizione, luogo, foto e link. Niente su chi vende.</li>
        <li>Se inoltri gli avvisi email di Subito: il numero di annunci letti in ogni email inoltrata. Il testo dell'email non si conserva nel database; l'email resta nella casella di Scoutly al massimo una settimana dopo la lettura.</li>
        <li>Se colleghi i gruppi Telegram: l'accesso al tuo account Telegram, cifrato, il tuo nome su Telegram e i nomi dei gruppi che scegli. Dei messaggi resta solo quello che corrisponde a una tua ricerca: testo e link, niente su chi l'ha scritto. Il numero di telefono serve solo per entrare e non si conserva.</li>
      </ul>
      <h2>Per quanto</h2>
      <ul>
        <li>Annunci scartati: sette giorni. Annunci che il marketplace non mostra più: trenta giorni, poi resta solo il numero per non avvisarti due volte. Quelli salvati nei preferiti restano finché li togli.</li>
        <li>Tutto il resto finché tieni l'account. «Cancella il mio account» elimina tutto subito; le copie di sicurezza si rinnovano entro trenta giorni.</li>
        <li>L'accesso ai gruppi Telegram finché non scolleghi: «Scollega» lo chiude anche su Telegram e lo cancella. Puoi chiuderlo anche da Telegram, in Impostazioni › Dispositivi.</li>
      </ul>
      <h2>Chi altro li vede</h2>
      <p>Solo i servizi che servono a far arrivare gli avvisi, e solo se li usi: Google per entrare e per le email, Telegram, il servizio di notifica del tuo browser. I marketplace ricevono le parole cercate, senza sapere chi le cerca. Per i gruppi Telegram, Telegram vede che Scoutly legge con il tuo account, come un dispositivo in più.</p>
      <h2>I tuoi diritti</h2>
      <p>Da Impostazioni, Account puoi scaricare i tuoi dati e cancellarli. Puoi anche chiedere accesso, correzione e limitazione, e rivolgerti al Garante per la protezione dei dati personali.</p>
    </Foglio>
  );
}

export function Termini() {
  return (
    <Foglio testo>
      <h1>Condizioni d'uso</h1>
      <h2>Cosa fa</h2>
      <p>Scoutly controlla annunci pubblici per te, e se li colleghi i gruppi Telegram dove sei già, e ti avvisa. Non compra, non vende, non tratta e non scrive a nessuno. Non è collegato a Vinted, Subito, eBay, Telegram o altri marketplace, e non è approvato da loro.</p>
      <h2>Cosa non può garantire</h2>
      <p>Un annuncio può sfuggire, arrivare in ritardo, essere già venduto o descritto male. Prezzo e disponibilità che contano sono quelli sul marketplace. Se un marketplace chiede di fermarsi, Scoutly si ferma.</p>
      <h2>Cosa ti chiede</h2>
      <p>Di usarlo per cercare oggetti, non per controllare persone, e di aggiungere indirizzi email e gruppi solo di chi è d'accordo.</p>
      <h2>Costo</h2>
      <p>Adesso è gratuito e senza limiti. Se un giorno cambierà lo saprai prima, e potrai andartene con i tuoi dati.</p>
      <h2>Se vuoi smettere</h2>
      <p>Cancelli l'account quando vuoi, da Impostazioni. Chi gestisce Scoutly può sospendere un account usato contro queste regole o chiudere il servizio, avvisandoti se può.</p>
    </Foglio>
  );
}
