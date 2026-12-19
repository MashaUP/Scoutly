# Scoutly

Dici una volta cosa cerchi e quanto vuoi spendere. Scoutly guarda su Vinted, eBay e Subito negli orari che scegli, legge i gruppi Telegram dove si vende quello che cerchi, ti prepara la ricerca su Wallapop e ti scrive quando esce l'annuncio giusto: su Telegram, via email o con una notifica del browser.

![La dashboard, con annunci di prova](docs/img/dashboard.png)

Versione attuale e novità: [CHANGELOG.md](CHANGELOG.md). Repository privato, pagina aperta a tutti, gratis.

## Cosa fa

- **Cerca da solo** su Vinted ed eBay, senza account e senza chiavi, nelle ore che scegli (di serie 8, 13, 18 e 22) e ogni quanti minuti vuoi, da 5 a 240.
- **Regole per marketplace:** prezzo, dove cercare le parole, ogni quanto e avvisi diversi per ognuno, sopra le regole comuni.
- **Titolo, descrizione o entrambi**, parole alternative, frase esatta, errori di battitura e traduzioni a scelta.
- **Anteprima prima di attivare:** vedi quali annunci ti avrebbe segnalato e quali no, con il motivo e il conto per marketplace.
- **Capisce i titoli:** nomi in più lingue, errori di scrittura, scatole vuote, ricambi, accessori, espansioni, chi cerca invece di vendere.
- **Avvisa dove vuoi,** con la priorità: Telegram, gruppi Telegram, quanti indirizzi email vuoi (ognuno confermato), browser. Pausa fino a 30 giorni e riepilogo del giorno.
- **Avvisi urgenti** per le cose da non perdere: per ogni ricerca scegli quando (ogni annuncio, certe parole, sotto un prezzo, a prezzo basso) e quante volte ripeterli. Passano il silenzio e la pausa, vanno prima degli altri e smettono appena li vedi.
- **«Non c'entra»** sotto ogni avviso: propone la parola da escludere e la ricerca impara.
- **Ordine:** le ricerche si spostano su e giù («Riordina»), gruppi, azioni su più ricerche insieme, storico delle modifiche, etichette, ignorati, acquistati, ricerca in tutti gli annunci, esportazione CSV ed Excel.

Non compra, non scrive a chi vende, non conserva niente su chi vende.

## I marketplace

| | Come | Cosa serve | Limiti |
| --- | --- | --- | --- |
| **Vinted** | Legge le pagine pubbliche dei risultati | Niente | Al massimo 1.000 letture al giorno; la descrizione si legge aprendo l'annuncio (150 al giorno) |
| **eBay** | Legge le pagine pubbliche dei risultati, come Vinted; con le chiavi facoltative usa l'interfaccia ufficiale | Niente | Al massimo 1.000 letture al giorno; niente statistiche né esportazioni sugli annunci di eBay |
| **Subito** | Legge le pagine pubbliche dei risultati, come Vinted; gli avvisi email inoltrati sono facoltativi | Niente | Al massimo 1.000 letture al giorno; una pagina di risultati per ricerca (le altre le chiude il suo robots.txt). Da alcuni server Subito rifiuta le pagine: lì servono gli avvisi email |
| **Telegram** | Legge con il tuo account i gruppi e i canali che scegli | Il tuo account Telegram; chi gestisce Scoutly registra una volta un'app | Solo i messaggi che arrivano dopo; titolo e prezzo letti dal testo, senza foto |
| **Wallapop** | Solo link: prepara la ricerca, la apri tu | Niente | Scoutly non legge Wallapop |

In **Impostazioni > Marketplace** vedi lo stato di ognuno e quando ha guardato l'ultima volta. Se uno si ferma, gli altri vanno avanti.

## Provarlo sul tuo computer

Serve [Node.js](https://nodejs.org) 22.18 o più nuovo (scarica la versione «LTS»).

1. Scarica lo zip della release ed estrailo in una cartella tua.
2. **Windows:** doppio clic su `Avvia-Scoutly.cmd`. Se Windows avvisa: «Ulteriori informazioni», poi «Esegui comunque».
   **Mac e Linux:** apri il Terminale nella cartella e scrivi `sh avvia-scoutly.sh`.
3. La prima volta ci vuole qualche minuto, poi si apre `http://localhost:3100`. Non c'è da entrare: è solo tuo.

Guarda su Vinted solo finché la finestra nera è aperta. Per farlo lavorare a computer spento va messo online.

Poi, in **Impostazioni > Gestione**, colleghi il bot di Telegram e la posta: ci sono i passi e i link.

## Metterlo online

Tutto in [docs/RELEASE.md](docs/RELEASE.md): macchina gratuita, dominio, accesso con Google, aggiornamenti automatici e copie.

## Cercare da Telegram

Dopo aver collegato il bot scrivigli come a una persona:

| Scrivi | Cosa fa |
| --- | --- |
| `Terrorscape max 60` | cerca e ti mostra l'anteprima; decidi tu se attivarla |
| `Le Case della Follia / Mansions of Madness max 70 -espansione` | due nomi, prezzo massimo, una parola da escludere |
| il link di una ricerca Vinted | usa i filtri che hai scelto sul sito: marca, taglia, condizioni |
| `/ricerche` | le tue ricerche, con quanti annunci nuovi |

In un gruppo le ricerche le crea chi ha collegato il bot, con `/nuova Terrorscape max 60`. Gli altri leggono gli avvisi.

## eBay con le chiavi (facoltativo)

eBay funziona già senza niente. Le chiavi servono solo se preferisci l'interfaccia ufficiale: serve un account gratuito su [developer.ebay.com](https://developer.ebay.com). In **Impostazioni > Gestione > eBay**:

1. genera il codice di verifica e salvalo;
2. sul portale di eBay, in «Alerts & Notifications», incolla l'indirizzo che vedi (`…/api/ebay/notifiche`) e il codice: eBay lo prova e Scoutly risponde da solo;
3. copia App ID e Cert ID **di produzione** e premi «Prova e salva le chiavi».

Sul server puoi anche usare le variabili `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` ed `EBAY_TOKEN_VERIFICA`. Dettagli in [docs/RELEASE.md](docs/RELEASE.md).

## Avvisi email di Subito (facoltativi)

Subito di solito non ha bisogno di niente: Scoutly legge da solo la pagina dei risultati. Se dal tuo server Subito rifiuta le pagine, o se vuoi, puoi inoltrargli gli avvisi delle ricerche salvate su Subito: in **Impostazioni > Marketplace** trovi il tuo indirizzo personale e i passi (salvi la ricerca su Subito con «Avvisami via email», aggiungi l'indirizzo in Gmail e apri il link di conferma che compare nella pagina, fai un filtro per `noreply@email.subito.it`). Lo stesso annuncio arrivato due volte resta uno solo.

La forma delle email di Subito non è ancora stata vista dal vero: se compare «Email di Subito che non so leggere», copia il report e segnalalo.

## Gruppi Telegram (facoltativi)

Per i gruppi e i canali dove si vende quello che cerchi, anche privati, purché tu ci sia dentro.

1. Chi gestisce Scoutly registra una volta un'app su my.telegram.org e la scrive in **Impostazioni > Gestione** ([RELEASE.md](docs/RELEASE.md), passo 6d).
2. In **Impostazioni > Marketplace > Gruppi Telegram** scrivi il tuo numero, il codice che arriva nell'app Telegram ed eventualmente la password della verifica in due passaggi.
3. Scegli i gruppi, poi «Cerca nei gruppi con tutte le ricerche attive» (o aggiungi Telegram a una ricerca quando la modifichi).

Scoutly legge solo i messaggi nuovi, ogni 2 minuti, e tiene solo quelli che corrispondono a una ricerca: «Cerco…» e le chiacchiere senza prezzo non contano, una lista con un prezzo per riga diventa un annuncio per riga. Non scrive e non apre le chat private. «Scollega» chiude l'accesso anche su Telegram.

## Quando qualcosa non va

| Cosa vedi | Cosa vuol dire | Cosa fare |
| --- | --- | --- |
| «Vinted è in pausa, riprende domani» | Vinted ha rifiutato una lettura | Niente: Scoutly si ferma e riparte il mattino dopo. Dopo tre stop in sette giorni riparte solo a mano |
| «Riparte solo a mano» | Tre stop in sette giorni | Apri Vinted dallo stesso collegamento. Se si vede, **Gestione > Riprendi adesso** |
| «Non sta guardando» | Il lavoro in sottofondo è fermo | A casa: chiudi e riapri Scoutly. Sul server: `./deploy/scoutly.sh stato` |
| eBay o Subito fermo fino a domani | Ha rifiutato le letture (403, 429 o verifica) | Niente: riprende da solo. Non insistere: se succede ogni giorno, da quel server non si legge. Per eBay ci sono le chiavi ufficiali: salvate in **Gestione > eBay**, riparte subito |
| eBay «Accesso da rifare» | Con le chiavi: eBay non le accetta | **Gestione > eBay**: controlla che siano di produzione, poi «Riprendi adesso» |
| Subito «Legge gli avvisi email · le pagine le rifiuta questo server» | Le pagine no, le email inoltrate sì | Niente: gli avvisi arrivano dalle email. Scoutly riprova le pagine una volta al giorno |
| Telegram «Accesso da rifare» | Telegram ha chiuso l'accesso di Scoutly (per esempio da Dispositivi) | **Impostazioni > Marketplace > Gruppi Telegram**: entra di nuovo. I gruppi restano e si riparte da dove eri |
| «Questo gruppo non si può più leggere» | Sei uscito dal gruppo, o è stato chiuso | Toglilo con «Cambia i gruppi» |
| Gmail «solo lettura» | Il server non può spedire email (su Railway i piani gratuiti bloccano SMTP) | Gli inoltri di Subito funzionano lo stesso; per gli avvisi usa Telegram o il browser |
| «Qualcuno potrebbe essermi sfuggito» | Escono più annunci di quanti ne stanno in una pagina | Guarda più spesso o rendi la ricerca più precisa |
| Su Brave le notifiche non partono | Brave tiene spento il servizio di Google per i messaggi push | Impostazioni di Brave, Privacy e sicurezza: accendilo e riprova |
| Su iPhone non ci sono le notifiche | Servono dall'icona, non da Safari | Condividi > Aggiungi alla schermata Home, poi apri da lì |

Per segnalare un problema premi **Copia il report** in fondo alla pagina: contiene versione, stato e numeri, mai indirizzi, titoli, parole cercate o chiavi.

## Cosa sapere prima

- Le condizioni d'uso di Vinted vietano i programmi esterni senza permesso. Scoutly legge piano (30 secondi tra una pagina e l'altra, al massimo 1.000 al giorno in tutto), si presenta con il suo nome e si ferma al primo rifiuto, ma il rischio resta. Dettagli in [docs/SITE_NOTES.md](docs/SITE_NOTES.md).
- Un annuncio può sfuggire, essere già venduto o descritto male. I prezzi sono quelli chiesti, non quelli di vendita. «Venduto» compare solo quando il marketplace lo dice.
- eBay: il suo robots.txt chiude ai programmi la pagina dei risultati e le sue condizioni vietano l'accesso automatico. Scoutly la legge lo stesso, con calma e fermandosi a ogni rifiuto: è una scelta di chi gestisce Scoutly. Con le chiavi ufficiali vale invece la licenza (dati per 6 ore). In ogni caso gli annunci di eBay restano fuori da Analytics e dai file esportati.
- Nessun limite di ricerche o di indirizzi. Se tutte insieme chiedono più di 950 letture al giorno, le più fitte rallentano: lo dice la pagina Orari.
- Guardare spesso aumenta il rischio che Vinted rifiuti. Sotto i 15 minuti la pagina te lo ricorda.

## Per chi sviluppa

```sh
npm ci
npm run build        # interfaccia in sito/
npm run avvia        # server e lavoro in sottofondo
npm test             # controlli, lint, tipi, unità, integrazione
npm run test:e2e     # prove nel browser (serve Chromium)
npm run prova:vinted -- terrorscape max 60   # una lettura vera, una sola
npm run prova:ebay -- terrorscape max 60     # lo stesso per eBay, senza chiavi
npm run pacchetto    # dist/Scoutly_GitHub.zip
```

Come è fatto: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Cosa è provato e cosa no: [docs/TEST_PLAN.md](docs/TEST_PLAN.md). Dati e sicurezza: [SECURITY.md](SECURITY.md).
