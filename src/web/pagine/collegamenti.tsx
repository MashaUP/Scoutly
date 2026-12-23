// I collegamenti di tutto Scoutly, che mette chi lo gestisce: bot di Telegram, posta, email via HTTPS, WhatsApp, eBay, app per i gruppi.
// Le chiavi si scrivono e basta: il server non le rimanda mai indietro.

import { Copy, ExternalLink, KeyRound, Mail, MessageCircle, Play, RefreshCw, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Attesa, Bottone, Campo, Guasto, Testo, useAzione, useMessaggi } from '../componenti/base.tsx';
import { Blocco } from '../componenti/blocco.tsx';
import { copia } from '../componenti/condividi.tsx';
import { fa, quanti, tra } from '../date.ts';
import { numero, ric, tr, tx } from '../lingua.ts';
import { aggiorna, api, useDati } from '../rete.ts';

type Stato = {
  telegram: { pronto: boolean; daAmbiente: boolean; bot: string | null }; gmail: { pronto: boolean; daAmbiente: boolean; indirizzo: string | null; soloLettura: boolean };
  vinted: { stato: string; motivo: string | null; finoA: string | null; oggi: number; dettagli: number; massimo: number; dettagliMassimo: number; stop: { quando: string; motivo: string }[] }; numeri: { utenti: number; ricerche: number; riuscite: number; fallite: number };
  ebay: { pronto: boolean; daAmbiente: boolean; idCliente: string | null; verifica: boolean; verificaDaAmbiente: boolean; endpoint: string; stato: string; motivo: string | null; finoA: string | null; pagine: number; dettagli: number; massimo: number };
  telegramApp: { pronta: boolean; daAmbiente: boolean; id: string | null; account: number };
  email: { parte: boolean; fornitore: 'gmail' | 'resend' | 'brevo' | null; mittente: string | null; daAmbiente: boolean; googlePronto: boolean; permessoTolto: boolean; ritorno: string };
  whatsapp: { pronto: boolean; acceso: boolean; daAmbiente: boolean; numeroId: string | null; verifica: boolean; firma: boolean; webhook: string };
  assistente: { servizio: string; modello: string } | null; proxy: boolean;
};

export const Copiabile = ({ testo, soloPulsante = false }: { testo: string; soloPulsante?: boolean }) => { const di = useMessaggi(); return <span className="copia">{!soloPulsante && <code>{testo}</code>}<Bottone piccolo icona={Copy} onClick={() => void copia(testo).then((ok) => di(ok ? tx('Copiato') : tx('Copialo a mano'), { male: !ok }))}>{tx('Copia')}</Bottone></span>; };

/** Le email via HTTPS: servono dove il server non può usare la posta normale, come su Railway sotto il piano Pro. */
function EmailWeb({ s, dopo }: { s: Stato['email']; dopo: () => void }) {
  const { occupato, fai } = useAzione();
  const [d, imposta] = useState({ fornitore: 'resend', mittente: '', chiave: '' });
  return (
    <Blocco titolo={tx('Invio delle email')} sotto={tx('Su molti hosting la posta normale (SMTP) è chiusa: queste strade passano dal web.')}>
      <p>{s.parte ? <span className="bollo bollo-bene">{tx('Le email partono')}</span> : <span className="bollo bollo-cosi">{tx('Da qui le email non partono')}</span>} {s.fornitore && <span className="tenue">{s.fornitore === 'gmail' ? tx('con Gmail, da {0}', s.mittente ?? '') : tx('con {0}, da {1}', s.fornitore, s.mittente ?? '')}</span>}</p>
      {s.permessoTolto && <p className="testo-male">{tx('Google ha tolto il permesso: ridallo con il pulsante qui sotto. Con l\'app Google in prova scade ogni sette giorni.')}</p>}
      <span className="in-riga-stretta">{s.parte && <Bottone piccolo icona={Send} carica={occupato === 'prova'} onClick={() => void fai('prova', async () => { await api('/gestione/email-prova', 'POST', {}); }, tx('Email di prova partita: guarda la tua posta'))}>{tx('Mandami una prova')}</Bottone>}
        {s.fornitore && !s.daAmbiente && <Bottone piccolo icona={Trash2} carica={occupato === 'via'} onClick={() => void fai('via', async () => { await api('/gestione/email-web', 'DELETE'); dopo(); }, tx('Scollegato'))}>{tx('Scollega')}</Bottone>}</span>
      {s.daAmbiente ? <p className="tenue">{tx('Impostate sul server.')}</p> : (
        <>
          {s.googlePronto && <details className="numeri" open={s.permessoTolto}><summary>{tx('Con il Gmail di Scoutly (gratis)')}</summary><div className="pila-stretta">
            <ol className="passaggi"><li>{tx('Nella console di Google Cloud, nello stesso progetto dell\'accesso, accendi la «Gmail API».')}</li><li>{tx('Tra gli «URI di reindirizzamento autorizzati» aggiungi questo indirizzo.')}<Copiabile testo={s.ritorno} /></li><li>{tx('Premi qui sotto, scegli il Gmail di Scoutly e dai solo il permesso di inviare.')}</li></ol>
            <span><a className="bottone bottone-primo" href="/accesso/gmail"><Mail size={18} aria-hidden="true" /><span>{tx('Collega Gmail per l\'invio')}</span></a></span></div></details>}
          <details className="numeri"><summary>{tx('Con Resend o Brevo')}</summary>
            <form className="pila-stretta" onSubmit={(e) => { e.preventDefault(); void fai('salva', async () => { await api('/gestione/email-web', 'PUT', d); imposta({ ...d, chiave: '' }); dopo(); }, tx('Collegato: ti ho mandato una prova')); }}>
              <p className="tenue">{tx('Servono un conto da loro e un indirizzo mittente verificato (con Resend, un tuo dominio). Hanno piani gratuiti con un limite al giorno: controlla quello attuale sul loro sito.')}</p>
              <Campo nome={tx('Servizio')}>{(i) => <select id={i} value={d.fornitore} onChange={(e) => imposta({ ...d, fornitore: e.target.value })}><option value="resend">Resend</option><option value="brevo">Brevo</option></select>}</Campo>
              <Campo nome={tx('Indirizzo mittente')}>{(i) => <Testo id={i} type="email" value={d.mittente} onChange={(e) => imposta({ ...d, mittente: e.target.value })} />}</Campo>
              <Campo nome={tx('Chiave API')} aiuto={tx('Resta cifrata sul server e non si rivede più.')}>{(i, x) => <Testo id={i} aria-describedby={x} type="password" autoComplete="off" value={d.chiave} onChange={(e) => imposta({ ...d, chiave: e.target.value })} />}</Campo>
              <span><Bottone type="submit" tono="primo" icona={KeyRound} disabled={!d.mittente.trim() || !d.chiave.trim()} carica={occupato === 'salva'}>{tx('Prova e salva')}</Bottone></span>
            </form></details>
        </>
      )}
    </Blocco>
  );
}

/** WhatsApp Business Cloud API, quella ufficiale. Niente librerie che si fingono un telefono: farebbero bloccare il numero. */
function WhatsAppMeta({ s, dopo }: { s: Stato['whatsapp']; dopo: () => void }) {
  const { occupato, fai } = useAzione();
  const [d, imposta] = useState({ numeroId: '', token: '', segretoApp: '', verifica: '' });
  const riga = (chiave: keyof typeof d, nome: string, aiuto: string, segreta = false) => <Campo nome={nome} aiuto={aiuto}>{(i, x) => <Testo id={i} aria-describedby={x} type={segreta ? 'password' : 'text'} autoComplete="off" spellCheck={false} value={d[chiave]} onChange={(e) => imposta({ ...d, [chiave]: e.target.value })} />}</Campo>;
  return (
    <Blocco titolo="WhatsApp" sotto={tx('Solo con l\'interfaccia ufficiale di Meta, che si paga a messaggio. Resta spento finché non lo accendi in «Funzioni».')}>
      {s.pronto ? <div className="pronto"><p><span className={`bollo bollo-${s.acceso ? 'bene' : 'cosi'}`}>{s.acceso ? tx('Collegato e acceso') : tx('Collegato, ma la funzione è spenta')}</span> {s.numeroId}</p>
        {!s.firma && <p className="testo-male">{tx('Manca l\'App secret: senza, le conferme di consegna e gli STOP non si possono controllare e vengono rifiutati.')}</p>}
        <p className="tenue">{tx('Indirizzo del webhook, da mettere su Meta con il codice di verifica scelto da te:')}</p><Copiabile testo={s.webhook} />
        {s.daAmbiente ? <p className="tenue">{tx('Impostato sul server.')}</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via'} onClick={() => void fai('via', async () => { await api('/gestione/whatsapp', 'DELETE'); dopo(); }, tx('Scollegato'))}>{tx('Scollega')}</Bottone>}</div> : (
        <details className="numeri"><summary>{tx('Come si collega')}</summary>
          <form className="pila-stretta" onSubmit={(e) => { e.preventDefault(); void fai('wa', async () => { await api('/gestione/whatsapp', 'PUT', d); dopo(); }, tx('Collegato: ora accendilo in «Funzioni»')); }}>
            <ol className="passaggi"><li>{ric('Su <0>developers.facebook.com<1/></0> crea un\'app «Business» e aggiungi WhatsApp. Serve un numero che non usi già su WhatsApp.', <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />)}</li>
              <li>{ric('Crea e fai approvare tre modelli di messaggio: <0>scoutly_conferma</0>, categoria «Authentication» con il pulsante «Copy code»; <0>scoutly_annuncio</0> e <0>scoutly_riepilogo</0>, categoria «Utility». I testi pronti sono in docs/RELEASE.md.', <code />)}</li>
              <li>{tx('Aggiungi un metodo di pagamento e crea un token permanente per un utente di sistema.')}</li><li>{tx('Copia qui i valori e metti su Meta l\'indirizzo del webhook.')}<Copiabile testo={s.webhook} /></li></ol>
            {riga('numeroId', 'Phone number ID', tx('Solo cifre, da Meta › WhatsApp › API Setup'))}
            {riga('token', tx('Token permanente'), tx('Resta cifrato sul server e non si rivede più.'), true)}
            {riga('segretoApp', 'App secret', tx('Serve a controllare che i messaggi arrivino davvero da Meta'), true)}
            {riga('verifica', tx('Codice di verifica del webhook'), tx('Una parola lunga scelta da te, la stessa su Meta'))}
            <span><Bottone type="submit" tono="primo" icona={MessageCircle} disabled={!d.numeroId.trim() || !d.token.trim()} carica={occupato === 'wa'}>{tx('Prova e salva')}</Bottone></span>
          </form></details>
      )}
    </Blocco>
  );
}

/** L'app Telegram per i gruppi: si registra una volta su my.telegram.org. Ogni persona poi entra con il suo account. */
function AppTelegram({ s, dopo }: { s: Stato['telegramApp']; dopo: () => void }) {
  const { occupato, fai } = useAzione();
  const [id, mettiId] = useState('');
  const [hash, mettiHash] = useState('');
  return (
    <Blocco titolo={tx('App Telegram per i gruppi')} sotto={tx('Serve a leggere i gruppi Telegram con l\'account di ogni persona. Gratis, una per tutto Scoutly.')}>
      {s.pronta ? (
        <div className="pronto">
          <p>{ric('<0>Registrata</0> api_id {1} · {2}', <span className="bollo bollo-bene" />, s.id, quanti(s.account, 'persona collegata', 'persone collegate'))}</p>
          {s.daAmbiente ? <p className="tenue">{tx('Impostata sul server.')}</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-app'} onClick={() => void fai('via-app', async () => { await api('/gestione/telegram-app', 'DELETE'); dopo(); }, tx('App tolta: i gruppi non si leggono più'))}>{tx('Togli')}</Bottone>}
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void fai('app', async () => { await api('/gestione/telegram-app', 'PUT', { id, hash }); mettiHash(''); dopo(); }, tx('App Telegram salvata')); }}>
          <ol className="passaggi">
            <li>{ric('Entra in <0>my.telegram.org<1/></0> con il tuo numero: il codice arriva nell\'app Telegram.', <a href="https://my.telegram.org/apps" target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />)}</li>
            <li>{tx('In «API development tools» crea un\'app: titolo e nome breve a piacere (per esempio Scoutly), piattaforma «Web».')}</li>
            <li>{tx('Copia qui «App api_id» e «App api_hash». Non pubblicarli da nessuna parte.')}</li>
          </ol>
          <div className="due-colonne">
            <Campo nome={tx('App api_id')}>{(i) => <Testo id={i} inputMode="numeric" autoComplete="off" value={id} onChange={(e) => mettiId(e.target.value)} />}</Campo>
            <Campo nome={tx('App api_hash')} aiuto={tx('Resta cifrato sul server e non si rivede più.')}>{(i, d) => <Testo id={i} aria-describedby={d} type="password" autoComplete="off" spellCheck={false} value={hash} onChange={(e) => mettiHash(e.target.value)} />}</Campo>
          </div>
          <Bottone type="submit" tono="primo" icona={KeyRound} disabled={!id.trim() || !hash.trim()} carica={occupato === 'app'}>{tx('Salva l\'app')}</Bottone>
        </form>
      )}
    </Blocco>
  );
}

/** L'indirizzo per le notifiche di cancellazione degli account eBay, da incollare sul portale, con il pulsante per copiarlo. */
function IndirizzoEbay({ endpoint }: { endpoint: string }) {
  const di = useMessaggi();
  return <span className="copia"><code>{endpoint}</code><Bottone piccolo icona={Copy} onClick={() => void copia(endpoint).then((ok) => di(ok ? tx('Indirizzo copiato') : tx('Copialo a mano'), { male: !ok }))}>{tx('Copia')}</Bottone></span>;
}

/**
 * Il codice con cui eBay verifica l'indirizzo: si genera, si copia, si salva qui e si incolla sul portale.
 * Dopo il salvataggio resta a schermo finché la pagina è aperta: il server non lo rimanda mai indietro.
 */
function CodiceEbay({ salvato, daAmbiente, verifica, mettiVerifica, dopo }: { salvato: boolean; daAmbiente: boolean; verifica: string; mettiVerifica: (v: string) => void; dopo: () => void }) {
  const { occupato, fai } = useAzione();
  const di = useMessaggi();
  const nuovoCodice = (): void => { const v = Array.from(crypto.getRandomValues(new Uint8Array(30)), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 48); mettiVerifica(v); };
  if (daAmbiente) return <p className="tenue">{tx('Codice di verifica impostato sul server: eBay può confermare l\'indirizzo.')}</p>;
  if (salvato && !verifica) {
    return (
      <p className="in-riga"><span className="tenue">{tx('Codice di verifica salvato: eBay può confermare l\'indirizzo. Scoutly non lo mostra più: se non l\'hai copiato, fanne uno nuovo.')}</span>
        <Bottone piccolo tono="lieve" icona={RefreshCw} onClick={nuovoCodice}>{tx('Cambia il codice')}</Bottone></p>
    );
  }
  return (
    <>
      <Campo nome={tx('Codice di verifica')} aiuto={tx('Da 32 a 80 caratteri. Copialo e incollalo su eBay: quando lasci questa pagina Scoutly non lo mostra più.')}>{(i, d) => <span className="con-azione"><Testo id={i} aria-describedby={d} spellCheck={false} value={verifica} onChange={(e) => mettiVerifica(e.target.value.trim())} /><Bottone piccolo tono="lieve" onClick={nuovoCodice}>{tx('Genera')}</Bottone></span>}</Campo>
      {verifica.length >= 32 && <p className="in-riga"><Bottone piccolo icona={Copy} onClick={() => void copia(verifica).then((ok) => di(ok ? tx('Codice copiato') : tx('Copialo a mano'), { male: !ok }))}>{tx('Copia il codice')}</Bottone>
        <Bottone piccolo carica={occupato === 'verifica'} onClick={() => void fai('verifica', async () => { await api('/gestione/ebay/verifica', 'PUT', { verifica }); dopo(); }, salvato ? tx('Codice cambiato: mettilo anche su eBay') : tx('Codice salvato: incollalo su eBay'))}>{tx('Salva solo il codice')}</Bottone></p>}
      {salvato && verifica.length >= 32 && <p className="tenue">{tx('Se l\'avevi già messo su eBay e lo cambi, cambialo anche lì.')}</p>}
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
    <Blocco titolo={'eBay'} sotto={tx('Facoltativo. Senza chiavi Scoutly legge le pagine pubbliche del sito, come per Vinted. Con le chiavi gratuite di produzione usa l\'interfaccia ufficiale.')}>
      {s.pronto ? (
        <div className="pronto">
          <p>{ric('<0/> App ID {1} · oggi {2} chiamate di {3}', <span className={`bollo bollo-${fermo ? 'male' : 'bene'}`}>{fermo ? tx('Fermo') : tx('Collegato')}</span>, s.idCliente, numero(s.pagine), numero(s.massimo))}</p>
          {fermo && <p className="testo-male">{tr(s.motivo)}{s.finoA ? tx('. Riprende {0}.', tra(s.finoA)) : ''}</p>}
          {s.daAmbiente ? <p className="tenue">{tx('Chiavi impostate sul server.')}</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-ebay'} onClick={() => void fai('via-ebay', async () => { await api('/gestione/ebay', 'DELETE'); dopo(); }, tx('Chiavi di eBay tolte'))}>{tx('Togli le chiavi')}</Bottone>}
          {fermo && <Bottone piccolo icona={Play} carica={occupato === 'riprendi-ebay'} onClick={() => void fai('riprendi-ebay', async () => { await api('/gestione/ebay/riprendi', 'POST', {}); dopo(); }, tx('eBay ripreso'))}>{tx('Riprendi adesso')}</Bottone>}
          <p className="tenue">{tx('Indirizzo per le notifiche di cancellazione degli account (portale di eBay, «Alerts & Notifications»):')}</p>
          <IndirizzoEbay endpoint={s.endpoint} />
          {!s.verifica && <p className="testo-male">{tx('Manca il codice di verifica: eBay non può confermare l\'indirizzo e potrebbe sospendere le chiavi.')}</p>}
          <CodiceEbay salvato={s.verifica} daAmbiente={s.verificaDaAmbiente} verifica={verifica} mettiVerifica={mettiVerifica} dopo={dopo} />
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void fai('ebay', async () => { await api('/gestione/ebay', 'PUT', { id, segreto, verifica }); mettiSegreto(''); dopo(); }, tx('Chiavi di eBay salvate')); }}>
          <ol className="passaggi">
            <li>{ric('Crea un account su <0>developer.ebay.com<1/></0> e un keyset <2>Production</2>. Resta disattivato finché non fai il passo 2.', <a href="https://developer.ebay.com/signin" target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />, <strong />)}</li>
            <li>{ric('Qui sotto premi «Genera», «Copia il codice» e «Salva solo il codice». Sul portale apri «Notifications» sotto l\'App ID e scegli «Marketplace Account Deletion»: la tua email (Save), poi «Edit», l\'indirizzo e il codice, e salva. Scoutly risponde da solo alla prova di eBay.<0/>', <IndirizzoEbay endpoint={s.endpoint} />)}</li>
            <li>{ric('In «Application Keys» copia App ID (Client ID) e Cert ID (Client Secret) di <0>produzione</0>.', <strong />)}</li>
          </ol>
          <CodiceEbay salvato={s.verifica} daAmbiente={s.verificaDaAmbiente} verifica={verifica} mettiVerifica={mettiVerifica} dopo={dopo} />
          <Campo nome={tx('App ID (Client ID)')}>{(i) => <Testo id={i} spellCheck={false} autoComplete="off" value={id} onChange={(e) => mettiId(e.target.value)} />}</Campo>
          <Campo nome={tx('Cert ID (Client Secret)')} aiuto={tx('Resta cifrato sul server e non si rivede più.')}>{(i, d) => <Testo id={i} aria-describedby={d} type="password" autoComplete="off" spellCheck={false} value={segreto} onChange={(e) => mettiSegreto(e.target.value)} />}</Campo>
          <Bottone type="submit" tono="primo" icona={KeyRound} disabled={!id.trim() || !segreto.trim()} carica={occupato === 'ebay'}>{tx('Prova e salva le chiavi')}</Bottone>
        </form>
      )}
    </Blocco>
  );
}

export function Collegamenti() {
  const { dati: s, errore, ricarica } = useDati<Stato>('/gestione/stato', 20_000);
  const { occupato, fai } = useAzione();
  const [token, mettiToken] = useState('');
  const [indirizzo, mettiIndirizzo] = useState('');
  const [password, mettiPassword] = useState('');
  if (!s) return errore ? <Guasto errore={errore} riprova={ricarica} /> : <Attesa righe={3} alta />;
  const dopo = (): void => aggiorna('/gestione', '/io', '/dashboard', '/marketplace', '/canali', '/telegram-gruppi');
  const togli = (cosa: 'telegram' | 'gmail'): void => void fai(`via-${cosa}`, async () => { await api(`/gestione/${cosa}`, 'DELETE'); dopo(); }, tx('Scollegato'));
  const fermo = s.vinted.stato !== 'attiva';
  return (
    <>
      <Blocco titolo={tx('Bot di Telegram')} sotto={tx('Uno per tutto Scoutly. Gratis, si crea in un minuto.')}>
        {s.telegram.pronto ? <div className="pronto"><p><span className="bollo bollo-bene">{tx('Collegato')}</span> {s.telegram.bot ? <a href={`https://t.me/${s.telegram.bot}`} target="_blank" rel="noreferrer noopener">@{s.telegram.bot}</a> : tx('Il bot adesso non risponde')}</p>{s.telegram.daAmbiente ? <p className="tenue">{tx('Impostato sul server.')}</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-telegram'} onClick={() => togli('telegram')}>{tx('Scollega')}</Bottone>}</div> : (
          <form onSubmit={(e) => { e.preventDefault(); void fai('telegram', async () => { await api('/gestione/telegram', 'PUT', { token }); mettiToken(''); dopo(); }, tx('Bot collegato')); }}>
            <ol className="passaggi"><li>{ric('Apri <0>@BotFather<1/></0> e scrivi <2>/newbot</2>.', <a href="https://t.me/BotFather" target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />, <code />)}</li><li>{tx('Scegli un nome, poi un nome utente che finisce con «bot».')}</li><li>{tx('Copia il codice che ti dà e incollalo qui.')}</li></ol>
            <Campo nome={tx('Codice del bot')} aiuto={tx('Resta cifrato sul server e non si rivede più.')}>{(id, d) => <Testo id={id} aria-describedby={d} type="password" autoComplete="off" spellCheck={false} placeholder={'123456789:AA…'} value={token} onChange={(e) => mettiToken(e.target.value)} />}</Campo>
            <Bottone type="submit" tono="primo" icona={Send} disabled={!token.trim()} carica={occupato === 'telegram'}>{tx('Collega il bot')}</Bottone>
          </form>
        )}
      </Blocco>
      <Blocco titolo={tx('Posta di Scoutly')} sotto={tx('Un Gmail creato apposta: riceve gli avvisi di Subito e, dove si può, manda le email.')}>
        {s.gmail.pronto ? <div className="pronto"><p><span className={`bollo bollo-${s.gmail.soloLettura ? 'cosi' : 'bene'}`}>{s.gmail.soloLettura ? tx('Solo lettura') : tx('Collegata')}</span> {s.gmail.indirizzo}</p>
          {s.gmail.soloLettura && <p className="tenue">{tx('Da questo server l\'invio di email è chiuso (su Railway gratuito succede): Scoutly legge gli avvisi di Subito ma non può mandare email. Gli avvisi arrivano su Telegram e nel browser.')}</p>}{s.gmail.daAmbiente ? <p className="tenue">{tx('Impostata sul server.')}</p> : <Bottone piccolo icona={Trash2} carica={occupato === 'via-gmail'} onClick={() => togli('gmail')}>{tx('Scollega')}</Bottone>}</div> : (
          <form onSubmit={(e) => { e.preventDefault(); void fai('gmail', async () => { await api('/gestione/gmail', 'PUT', { indirizzo, password }); mettiPassword(''); dopo(); }, tx('Posta collegata')); }}>
            <ol className="passaggi"><li>{tx('Crea un Gmail nuovo, non il tuo personale.')}</li><li>{ric('Attiva la <0>verifica in due passaggi<1/></0>.', <a href="https://myaccount.google.com/signinoptions/twosv" target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />)}</li><li>{ric('Crea una <0>password per le app<1/></0>: sono 16 lettere.', <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer noopener" />, <ExternalLink size={14} aria-hidden="true" />)}</li></ol>
            <Campo nome={tx('Indirizzo Gmail')}>{(id) => <Testo id={id} type="email" autoComplete="off" value={indirizzo} onChange={(e) => mettiIndirizzo(e.target.value)} />}</Campo>
            <Campo nome={tx('Password per le app')} aiuto={tx('Resta cifrata sul server e non si rivede più.')}>{(id, d) => <Testo id={id} aria-describedby={d} type="password" autoComplete="off" value={password} onChange={(e) => mettiPassword(e.target.value)} />}</Campo>
            <Bottone type="submit" tono="primo" icona={Mail} disabled={!indirizzo.trim() || !password.trim()} carica={occupato === 'gmail'}>{tx('Collega la posta')}</Bottone>
          </form>
        )}
      </Blocco>
      <EmailWeb s={s.email} dopo={dopo} />
      <ChiaviEbay s={s.ebay} dopo={dopo} />
      <AppTelegram s={s.telegramApp} dopo={dopo} />
      <WhatsAppMeta s={s.whatsapp} dopo={dopo} />
      <Blocco titolo={tx('Impostati sul server')}><ul className="elenco-semplice"><li>{s.assistente ? tx('Assistente: {0}, modello {1}. Si accende in «Funzioni».', s.assistente.servizio, s.assistente.modello) : tx('Assistente esterno: nessuno. Le frasi si leggono con le regole di Scoutly (variabili AI_INDIRIZZO, AI_MODELLO, AI_CHIAVE).')}</li><li>{s.proxy ? tx('Uscita su internet attraverso il proxy del server (HTTPS_PROXY).') : tx('Uscita su internet diretta, senza proxy.')}</li></ul></Blocco>
      <Blocco titolo={tx('Lettura di Vinted')} sotto={tx('{0} pagine oggi ({1} di singoli annunci), massimo {2}.', s.vinted.oggi, s.vinted.dettagli, numero(s.vinted.massimo))}>
        <p><span className={`bollo bollo-${fermo ? 'male' : 'bene'}`}>{fermo ? tx('Ferma') : tx('Attiva')}</span> {fermo ? `${tr(s.vinted.motivo)}. ${s.vinted.finoA ? tx('Riprende da sola {0}.', tra(s.vinted.finoA)) : tx('Dopo tre stop in una settimana riparte solo a mano.')}` : tx('Tutto regolare.')}</p>
        {fermo && <><p className="tenue">{tx('Prima apri Vinted dallo stesso collegamento e controlla che si veda normalmente. Se Vinted ha fermato le letture, insistere peggiora le cose.')}</p><Bottone icona={Play} carica={occupato === 'riprendi'} onClick={() => void fai('riprendi', async () => { await api('/gestione/vinted/riprendi', 'POST', {}); dopo(); }, tx('Lettura ripresa'))}>{tx('Riprendi adesso')}</Bottone></>}
        {s.vinted.stop.length > 0 && <details className="numeri"><summary>{tx('Ultimi stop')}</summary><ul className="posta">{s.vinted.stop.map((x) => <li key={x.quando}><span>{fa(x.quando)}</span><span>{x.motivo}</span></li>)}</ul></details>}
      </Blocco>
      <Blocco titolo={tx('In numeri')}><p>{ric('{0}, {1}. Negli ultimi sette giorni {2} e {3}.', quanti(s.numeri.utenti, 'persona', 'persone'), quanti(s.numeri.ricerche, 'ricerca attiva', 'ricerche attive'), quanti(s.numeri.riuscite, 'lettura riuscita', 'letture riuscite'), quanti(s.numeri.fallite, 'fallita', 'fallite'))}</p></Blocco>
    </>
  );
}

