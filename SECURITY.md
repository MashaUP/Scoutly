# Sicurezza e dati

## Cosa conserva e per quanto

| Dato | Dove | Quanto resta |
| --- | --- | --- |
| Nome ed email dell'account Google | database | finché esiste l'account |
| Ricerche, orari, canali | database | finché esiste l'account |
| Annunci trovati (titolo, prezzo, marca, taglia, condizione, luogo, foto, link) | database | 30 giorni da quando il marketplace non li mostra più; poi resta solo il numero. Quelli salvati, finché li togli |
| Annunci di eBay (titolo, prezzo, foto, descrizione) | database | con le chiavi ufficiali, 6 ore dall'ultima lettura come chiede la licenza (poi resta il link); senza chiavi, come gli annunci di Vinted |
| Descrizioni degli annunci: di Vinted ed eBay lette per le ricerche «nella descrizione», di Subito arrivano con i risultati | database | come l'annuncio; le attese di lettura un giorno |
| Storico delle modifiche alle ricerche | database | 2 anni |
| Annunci scartati | database | 7 giorni |
| Email inoltrate da Subito (facoltative) | casella di Scoutly | 7 giorni dopo la lettura. Nel database solo quanti annunci conteneva |
| Codici di bot, posta, notifiche, chiavi di eBay | database, cifrati | finché li scolleghi |
| Errori tecnici, senza dati personali | database | 30 giorni |
| Copie del database, cifrate | server (7) e GitHub (30 giorni) | si rinnovano da sole |

Su chi vende non conserva niente: né nome, né numero, né profilo.

## Come li protegge

- Codici e chiavi sono cifrati con AES-256-GCM. La chiave (`SCOUTLY_CHIAVE`) sta solo nel file `.env` del server, o in `dati/chiave` a casa.
- L'accesso con Google usa PKCE, `state` e `nonce`. La sessione è un codice casuale: nel database c'è solo la sua impronta, nel browser un cookie `HttpOnly`, `Secure`, `SameSite=Lax`.
- Ogni richiesta parte dall'utente della sessione: con l'id di un altro si ottiene «non esiste». C'è una prova che tenta tutte le porte.
- Le modifiche si accettano solo dalle pagine di Scoutly (controllo di `Origin`). Unica eccezione: le notifiche di eBay in `/api/ebay/notifiche`, a cui Scoutly risponde senza fare niente. La pagina carica solo i propri file (Content-Security-Policy senza eccezioni) più le foto degli annunci, solo da Vinted (`*.vinted.net`), eBay (`*.ebayimg.com`) e Subito (`images.sbito.it`).
- I link nelle email sono firmati, scadono e valgono per una cosa sola. Nessuno fa qualcosa con la sola apertura: serve un clic.
- Un indirizzo email riceve solo dopo aver detto sì, e può dire basta per sempre.
- A casa Scoutly risponde solo a `localhost`, e rifiuta le richieste che arrivano da altri siti aperti nel browser.

## Cosa non fa mai

- Non chiede e non conserva password di marketplace. Per eBay usa le chiavi dell'interfaccia ufficiale, non un account.
- Non aggira blocchi, CAPTCHA o limiti: si ferma. Niente proxy e niente browser mascherati; `npm run check` lo controlla.
- Rispetta il robots.txt di Vinted e di Subito. Quello di eBay vieta ai programmi la pagina dei risultati: Scoutly la legge lo stesso, per scelta di chi lo gestisce (`docs/SITE_NOTES.md`).
- Non compra, non scrive a chi vende, non modifica niente sui marketplace: legge e basta.
- Non manda dati a servizi di statistica o pubblicità.

## Segnalare un problema

Apri una segnalazione nel repository, oppure scrivi su [Discord](https://discord.gg/EPsbQCuAkx) se riguarda la sicurezza chiedendo un messaggio privato. Non incollare codici, password o il file `.env`: il report di Scoutly non li contiene.
