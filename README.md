# Scoutly

Dici una volta cosa cerchi e quanto vuoi spendere. Scoutly guarda su Vinted, eBay e Subito negli orari che scegli, legge i gruppi Telegram dove si vende quello che cerchi, ti prepara la ricerca su Wallapop e ti scrive quando esce l'annuncio giusto: su Telegram, via email, su WhatsApp o con una notifica del browser. In italiano, inglese, francese e tedesco.

![La dashboard, con annunci di prova](docs/img/dashboard.png)

Versione attuale e novità: [CHANGELOG.md](CHANGELOG.md). Pagina aperta a tutti, gratis. Il codice si può leggere, non riusare: vedi [LICENSE](LICENSE).

## Cosa fa

- **Capisce cosa cerchi:** scrivi «Nintendo Switch OLED sotto i 150 euro, buone condizioni, vicino a Roma», incolla un link o una lista di desideri, parti da un modello o da una foto (serve l'interfaccia ufficiale di eBay). Il modulo si riempie e lo correggi.
- **Regole precise:** titolo o descrizione, parole alternative, frase esatta, sinonimi, errori di battitura, `AND`/`OR`/`NOT`, distanza, regole diverse per ogni marketplace.
- **Anteprima prima di attivare:** quali annunci ti avrebbe segnalato e quali no, con il motivo. È una prova a vuoto: non salva niente e non avvisa nessuno.
- **Cerca da solo** nelle ore che scegli, ogni quanto vuoi (da 5 a 240 minuti).
- **Avvisa dove vuoi:** Telegram, gruppi Telegram, più indirizzi email, browser, WhatsApp (se chi gestisce lo accende). Subito, ogni ora, ogni tre ore o una volta al giorno; con tanti annunci insieme parte un messaggio solo. Gli urgenti passano silenzio e pausa e si ripetono finché non li vedi.
- **Segue gli annunci:** watchlist (anche da un link, senza ricerca), storico di prezzi e modifiche, avviso se scende o sparisce, note, stati, confronto, voto di convenienza calcolato sui prezzi trovati.
- **Tiene in ordine:** gruppi, preferite, archivio, cestino, azioni su più ricerche e annunci insieme, ricerche condivise o in comune con altre persone, esportazione CSV, Excel e JSON.
- **Aiuta:** avvio guidato, 18 guide, diagnostica del conto, segnalazioni con codice e risposta dentro Scoutly.

Non compra, non scrive a chi vende, non conserva niente su chi vende.

## I marketplace

| | Come | Cosa serve | Limiti |
| --- | --- | --- | --- |
| **Vinted** | Legge le pagine pubbliche dei risultati | Niente | Al massimo 1.000 letture al giorno in tutto; la descrizione si legge aprendo l'annuncio (150 al giorno) |
| **eBay** | Legge le pagine pubbliche dei risultati; con le chiavi facoltative usa l'interfaccia ufficiale | Niente | Al massimo 1.000 letture al giorno; niente statistiche né esportazioni sugli annunci di eBay |
| **Subito** | Legge la pagina pubblica dei risultati; gli avvisi email inoltrati sono facoltativi | Niente | Al massimo 1.000 letture al giorno, una pagina per ricerca. Da alcuni server rifiuta le pagine: lì servono gli avvisi email |
| **Telegram** | Legge con il tuo account i gruppi e i canali che scegli | Il tuo account Telegram; chi gestisce Scoutly registra una volta un'app | Solo i messaggi che arrivano dopo; titolo e prezzo letti dal testo, senza foto |
| **Wallapop** | Solo link: prepara la ricerca, la apri tu | Niente | Scoutly non legge Wallapop: non offre un modo permesso ([SITE_NOTES](docs/SITE_NOTES.md)) |

In **Impostazioni › Marketplace** vedi lo stato di ognuno e quando ha guardato l'ultima volta. Se uno si ferma, gli altri vanno avanti.

## Provarlo sul tuo computer

Serve [Node.js](https://nodejs.org) 22.18 o più nuovo (scarica la versione «LTS»).

1. Scarica lo zip della release ed estrailo in una cartella tua.
2. **Windows:** doppio clic su `Avvia-Scoutly.cmd`. Se Windows avvisa: «Ulteriori informazioni», poi «Esegui comunque».
   **Mac e Linux:** apri il Terminale nella cartella e scrivi `sh avvia-scoutly.sh`.
3. La prima volta ci vuole qualche minuto, poi si apre `http://localhost:3100`. Non c'è da entrare: è solo tuo.

Guarda i marketplace solo finché la finestra nera è aperta. Per farlo lavorare a computer spento va messo online: [docs/RELEASE.md](docs/RELEASE.md).

Poi, in **Gestione › Collegamenti**, colleghi il bot di Telegram, la posta e i servizi facoltativi: ci sono i passi e i link.

## Cercare da Telegram

Dopo aver collegato il bot scrivigli come a una persona:

| Scrivi | Cosa fa |
| --- | --- |
| `Terrorscape max 60` | cerca e ti mostra l'anteprima; decidi tu se attivarla |
| `Le Case della Follia / Mansions of Madness max 70 -espansione` | due nomi, prezzo massimo, una parola da escludere |
| il link di una ricerca Vinted | usa i filtri che hai scelto sul sito: marca, taglia, condizioni |
| `/ricerche` | le tue ricerche, con quanti annunci nuovi |

In un gruppo le ricerche le crea chi ha collegato il bot, con `/nuova Terrorscape max 60`. Gli altri leggono gli avvisi.

## Per chi lo gestisce

**Gestione** (anche all'indirizzo `/admin`) la vede solo chi ha l'indirizzo Google scritto in `SCOUTLY_GESTORI` o `INITIAL_ADMIN_EMAIL`, o il ruolo dato da un altro gestore. Per cambiare qualcosa serve la verifica in due passaggi.

Panoramica, segnalazioni, marketplace (letture fallite, sospendi e riprendi), persone, funzioni e manutenzione, comunicazioni, collegamenti, copie di sicurezza, consumi, registri, conservazione dei dati. Non mostra mai cosa cerca una persona, e nessuno può entrare nel conto di un altro.

Tutte le variabili d'ambiente sono spiegate in [.env.esempio](.env.esempio); come si collegano eBay, email, WhatsApp, gruppi Telegram e copie è in [docs/RELEASE.md](docs/RELEASE.md).

## Quando qualcosa non va

| Cosa vedi | Cosa vuol dire | Cosa fare |
| --- | --- | --- |
| «Vinted è in pausa, riprende …» (o eBay, o Subito) | Ha rifiutato una lettura (403, 429 o verifica) | Niente: Scoutly aspetta e riprova da solo con una lettura. Se rifiuta ancora, aspetta il doppio, fino a una settimana. Se succede sempre, da quel server non si legge: per eBay ci sono le chiavi ufficiali, per Subito gli avvisi email |
| «Vinted è spento» | L'ha spento chi gestisce, con il motivo | **Gestione › Marketplace** |
| Manca «Gestione» | Sei entrato con un'email che non è in `SCOUTLY_GESTORI` | Entra con l'altra, oppure aggiungi questa dopo una virgola e riavvia |
| «Non sta guardando» | Il lavoro in sottofondo è fermo | A casa: chiudi e riapri Scoutly. Online: guarda **Gestione › Panoramica** |
| eBay «Accesso da rifare» | Con le chiavi: eBay non le accetta | **Gestione › Collegamenti**: controlla che siano di produzione e salvale di nuovo |
| Subito «Legge gli avvisi email · le pagine le rifiuta questo server» | Le pagine no, le email inoltrate sì | Niente: gli avvisi arrivano dalle email |
| Telegram «Accesso da rifare» | Telegram ha chiuso l'accesso di Scoutly (per esempio da Dispositivi) | **Impostazioni › Marketplace › Gruppi Telegram**: entra di nuovo. I gruppi restano e si riparte da dove eri |
| «Da qui le email non partono» | L'hosting chiude la posta normale (Railway sotto il piano Pro) | **Gestione › Collegamenti › Invio delle email**: Gmail via web, Resend o Brevo |
| «Copie automatiche spente» | Manca un posto dove metterle | **Gestione › Copie di sicurezza**: ci sono i passi |
| «Qualcuno potrebbe essermi sfuggito» | Escono più annunci di quanti ne stanno in una pagina | Guarda più spesso o rendi la ricerca più precisa |
| Su Brave le notifiche non partono | Brave tiene spento il servizio di Google per i messaggi push | Impostazioni di Brave, Privacy e sicurezza: accendilo e riprova |
| Su iPhone non ci sono le notifiche | Servono dall'icona, non da Safari | Condividi › Aggiungi alla schermata Home, poi apri da lì |

**Supporto › Diagnostica** prova davvero ogni pezzo e dice cosa non va. **Copia il report**, in fondo a ogni pagina, contiene versione, stato e numeri, mai indirizzi, titoli, parole cercate o chiavi.

## Cosa sapere prima

- Le condizioni d'uso di Vinted e Subito vietano i programmi esterni senza permesso. Scoutly legge piano (30 secondi tra una pagina e l'altra, al massimo 1.000 al giorno in tutto), si presenta con il suo nome e si ferma a ogni rifiuto, ma il rischio resta. Dettagli in [docs/SITE_NOTES.md](docs/SITE_NOTES.md).
- eBay: il suo robots.txt chiude ai programmi la pagina dei risultati e le sue condizioni vietano l'accesso automatico. Senza chiavi Scoutly la legge lo stesso, con calma: è una scelta di chi gestisce Scoutly. Con le chiavi ufficiali vale la licenza (dati per 6 ore).
- Un annuncio può sfuggire, essere già venduto o descritto male. I prezzi sono quelli chiesti, non quelli di vendita. «Venduto» compare solo quando il marketplace lo dice.
- Le 1.000 letture al giorno per marketplace sono di tutti: chi cerca la stessa cosa condivide la lettura, ma oltre qualche centinaio di ricerche diverse ognuna viene guardata meno spesso ([numeri](docs/ARCHITECTURE.md#quanto-regge)).
- Privacy, cookie e condizioni sono bozze da far rivedere: [docs/PRIVACY.md](docs/PRIVACY.md).

## Per chi sviluppa

```sh
npm ci
npm run build        # interfaccia in sito/
npm run avvia        # server e lavoro in sottofondo
npm test             # controlli, traduzioni, lint, tipi, unità, integrazione
npm run test:e2e     # prove nel browser (serve Chromium)
npm run prova:vinted -- terrorscape max 60   # una lettura vera, una sola (anche prova:ebay)
npm run ripristina -- scoutly-….copia        # prova una copia di sicurezza, senza toccare il database vero
CARICO_DATABASE_URL=postgres://… npm run carico   # misure con 10, 100, 1.000 e 10.000 persone finte
npm run pacchetto    # dist/Scoutly_GitHub.zip
```

Come è fatto: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Cosa è provato e cosa no: [docs/TEST_PLAN.md](docs/TEST_PLAN.md). Dati e sicurezza: [SECURITY.md](SECURITY.md), [docs/PRIVACY.md](docs/PRIVACY.md).

L'elenco dei comuni per la distanza viene da [GeoNames](https://www.geonames.org), licenza [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Carattere Figtree, licenza SIL OFL.
