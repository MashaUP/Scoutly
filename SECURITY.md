# Sicurezza e dati

Quali dati, perché, per quanto e a chi arrivano: [docs/PRIVACY.md](docs/PRIVACY.md). Qui come sono protetti.

## Accesso e ruoli

- Si entra solo con Google: PKCE, `state` e `nonce`. Scoutly non ha password, quindi non ne conserva e non ne recupera. Le iscrizioni nuove si chiudono da *Gestione › Funzioni*.
- La sessione è un codice casuale: nel database c'è solo la sua impronta, nel browser un cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`. In *Impostazioni › Account* si vedono i dispositivi e si chiudono uno per uno.
- **Tre ruoli:** utente (i suoi dati), moderatore (segnalazioni e panoramica), gestore (tutto). Li controlla il server a ogni richiesta; la pagina si limita a non mostrare i pulsanti.
- **Il primo gestore** nasce solo dalle variabili d'ambiente (`INITIAL_ADMIN_EMAIL`, `SCOUTLY_GESTORI`): non c'è una pagina o un indirizzo per diventarlo. Gli altri li nomina un gestore. Nessuno cambia il proprio ruolo, e chi è gestore per variabile d'ambiente non si toglie dal pannello.
- **Verifica in due passaggi** per chi gestisce: codici TOTP (RFC 6238), dieci codici di riserva usa e getta, conferma che scade. Di serie è obbligatoria per ogni modifica dal pannello (`SCOUTLY_2FA_GESTORI`).
- **Nessuno entra nel conto di un altro:** la funzione non esiste. Il pannello mostra quante ricerche ha una persona, mai cosa cerca.
- Ogni azione dal pannello finisce in un registro, nella stessa transazione. Nessuna rotta lo modifica.

## Isolamento e richieste

- Ogni lettura e ogni modifica parte dall'utente della sessione: con l'id di un altro si ottiene «non esiste». Una prova tenta tutte le porte con due conti.
- Le modifiche si accettano solo dalle pagine di Scoutly (controllo di `Origin`). Eccezioni, tutte verificate in altro modo: notifiche di eBay in `/api/ebay/notifiche` (risponde senza fare niente) e webhook di WhatsApp (firma HMAC di Meta).
- Content-Security-Policy senza eccezioni: solo i file di Scoutly, più le foto degli annunci da Vinted (`*.vinted.net`), eBay (`*.ebayimg.com`) e Subito (`images.sbito.it`). Niente cornici da altri siti, niente `Referer`.
- SQL solo con parametri. I link incollati si accettano solo dai domini dei marketplace e si ricostruiscono: Scoutly non apre indirizzi scelti dagli utenti. Le immagini allegate si riconoscono dal contenuto, non dal nome.
- Limiti: richieste al minuto per persona e per indirizzo, anteprime all'ora, codici, segnalazioni, link condivisi. Niente CAPTCHA: l'accesso passa da Google.
- I link nelle email sono firmati, scadono e valgono per una cosa sola; nessuno fa qualcosa con la sola apertura. I link condivisi valgono 30 giorni, si revocano, chiedono di entrare e nel database hanno solo l'impronta.
- A casa Scoutly risponde solo a `localhost` e rifiuta le richieste che arrivano da altri siti aperti nel browser.

- **Dipendenze:** poche e a versione bloccata; le Actions lanciano `npm audit` a ogni caricamento. Al 23 dicembre 2026 segnala `domutils` (lettere con HTML annidato apposta), che arriva da `mailparser` e non ha ancora una versione corretta compatibile. Scoutly non usa quella parte (`skipHtmlToText`), e una prova manda una lettera così.

## Segreti

- Le chiavi dei servizi scritte dalla pagina sono cifrate con AES-256-GCM. La chiave (`SCOUTLY_CHIAVE`) sta solo nelle variabili del server, o in `dati/chiave` a casa. Non tornano mai alla pagina.
- **Copie di sicurezza:** compresse e cifrate con una chiave ricavata da `SCOUTLY_CHIAVE`, provate una volta alla settimana ripristinandole altrove. Senza quella chiave non si aprono: tienila in un gestore di password.
- **Gruppi Telegram:** l'accesso all'account vale quanto la password di Telegram. È cifrato, lo apre solo il lavoro in sottofondo, non compare nel report né nei registri. Al massimo 5 codici l'ora e 5 tentativi per codice. Chi teme di averlo esposto chiude la sessione da Telegram › Impostazioni › Dispositivi.
- Registri tecnici, report ed errori non contengono indirizzi, titoli, parole cercate o chiavi. Ogni richiesta ha un numero (`x-request-id`) per ritrovarla.
- `npm run check` ferma la pubblicazione se nel repository compare qualcosa che somiglia a una chiave. Il webhook di Discord sta solo nei segreti di GitHub.

## Cosa non fa mai

- Non chiede e non conserva password di marketplace. Per eBay usa le chiavi dell'interfaccia ufficiale, non un account.
- Non aggira blocchi, CAPTCHA o limiti: si ferma e aspetta. Niente browser mascherati, niente servizi che risolvono verifiche, niente proxy nel codice; `npm run check` lo controlla. Un proxy autorizzato si imposta solo con le variabili standard di Node, e il pannello dice se c'è.
- Non usa le interfacce interne di Subito e di Wallapop.
- Rispetta il robots.txt di Vinted e di Subito. Quello di eBay vieta ai programmi la pagina dei risultati: senza chiavi Scoutly la legge lo stesso, per scelta di chi lo gestisce ([docs/SITE_NOTES.md](docs/SITE_NOTES.md)).
- Non compra, non scrive a chi vende, non modifica niente sui marketplace né nei gruppi Telegram.
- Non manda dati a servizi di statistica o pubblicità.

## Segnalare un problema

Apri una segnalazione nel repository, oppure scrivi su [Discord](https://discord.gg/EPsbQCuAkx) chiedendo un messaggio privato se riguarda la sicurezza. Non incollare codici, password o il file `.env`: il report di Scoutly non li contiene.
