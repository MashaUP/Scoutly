# Scoutly

Dici una volta cosa cerchi e quanto vuoi spendere. Scoutly guarda su Vinted negli orari che scegli e ti scrive quando esce l'annuncio giusto: su Telegram, via email o con una notifica del browser.

![La dashboard, con annunci di prova](docs/img/dashboard.png)

Versione attuale e novità: [CHANGELOG.md](CHANGELOG.md). Repository privato, pagina aperta a tutti, gratis.

## Cosa fa

- **Cerca su Vinted da solo**, senza account e senza estensioni, nelle ore che scegli (di serie 8, 13, 18 e 22) e ogni quanti minuti vuoi, da 5 a 240.
- **Anteprima prima di attivare:** vedi quali annunci ti avrebbe segnalato e quali no, con il motivo. Ritocchi le regole e i numeri cambiano subito.
- **Capisce i titoli:** nomi in più lingue, errori di scrittura, scatole vuote, ricambi, accessori, espansioni, chi cerca invece di vendere.
- **Avvisa dove vuoi:** Telegram, gruppi Telegram, quanti indirizzi email vuoi (ognuno confermato), browser.
- **«Non c'entra»** sotto ogni avviso: propone la parola da escludere e la ricerca impara.
- **Le tue ricerche con il «+N»**, come nel menu di Vinted: clicca la barra in alto.
- **Subito** tramite i suoi avvisi email, se glieli inoltri. Scoutly non apre mai quel sito.

Non compra, non scrive a chi vende, non conserva niente su chi vende.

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

## Collegare Subito

In **Impostazioni > Marketplace** trovi il tuo indirizzo personale e quattro passi: salvi la ricerca su Subito, fai un filtro in Gmail che inoltra quegli avvisi, confermi il codice che compare nella pagina.

La forma delle email di Subito non è ancora stata vista dal vero: se compare «Email di Subito che non so leggere», copia il report e segnalalo.

## Quando qualcosa non va

| Cosa vedi | Cosa vuol dire | Cosa fare |
| --- | --- | --- |
| «Vinted è in pausa, riprende domani» | Vinted ha rifiutato una lettura | Niente: Scoutly si ferma e riparte il mattino dopo. Dopo tre stop in sette giorni riparte solo a mano |
| «Riparte solo a mano» | Tre stop in sette giorni | Apri Vinted dallo stesso collegamento. Se si vede, **Gestione > Riprendi adesso** |
| «Non sta guardando» | Il lavoro in sottofondo è fermo | A casa: chiudi e riapri Scoutly. Sul server: `./deploy/scoutly.sh stato` |
| «Qualcuno potrebbe essermi sfuggito» | Escono più annunci di quanti ne stanno in una pagina | Guarda più spesso o rendi la ricerca più precisa |
| Su Brave le notifiche non partono | Brave tiene spento il servizio di Google per i messaggi push | Impostazioni di Brave, Privacy e sicurezza: accendilo e riprova |
| Su iPhone non ci sono le notifiche | Servono dall'icona, non da Safari | Condividi > Aggiungi alla schermata Home, poi apri da lì |

Per segnalare un problema premi **Copia il report** in fondo alla pagina: contiene versione, stato e numeri, mai indirizzi, titoli, parole cercate o chiavi.

## Cosa sapere prima

- Le condizioni d'uso di Vinted vietano i programmi esterni senza permesso. Scoutly legge piano (30 secondi tra una pagina e l'altra, al massimo 1.000 al giorno in tutto), si presenta con il suo nome e si ferma al primo rifiuto, ma il rischio resta. Dettagli in [docs/SITE_NOTES.md](docs/SITE_NOTES.md).
- Un annuncio può sfuggire, essere già venduto o descritto male. I prezzi sono quelli chiesti, non quelli di vendita.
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
npm run pacchetto    # dist/Scoutly_GitHub.zip
```

Come è fatto: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Cosa è provato e cosa no: [docs/TEST_PLAN.md](docs/TEST_PLAN.md). Dati e sicurezza: [SECURITY.md](SECURITY.md).
