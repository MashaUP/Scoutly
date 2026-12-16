# Cosa è provato e cosa no

Numeri del 16 dicembre 2026, versione 0.2.0, su Linux con Node 22.23.5. Tutte le prove usano servizi finti: nessuna apre Vinted, Subito, Telegram o Google.

## Come si lanciano

```sh
npm test                 # controlli, lint, tipi, unità, integrazione
npm run build && npm run test:e2e    # nel browser, serve Chromium
TEST_DATABASE_URL=postgres://… npm run integrazione    # le stesse su PostgreSQL vero
```

`TEST_DATABASE_URL` deve essere un database solo per le prove: viene svuotato.

## Risultati

| Gruppo | Superate | Cosa dimostra |
| --- | --- | --- |
| Unità: confronto | 19/19 | titoli in più lingue, scatole vuote, ricambi, accessori, altri modelli, prezzi, conteggi dell'anteprima, frasi del bot |
| Unità: Vinted e Subito | 17/17 | link e filtri, lettura della pagina, robots.txt, email di Subito (forma dedotta) |
| Unità: base | 12/12 | ore, intervallo a scelta e ore di silenzio, cifratura, link firmati, configurazione |
| Integrazione: motore | 21/21 | punto di partenza, letture condivise, pausa di 30 secondi, stop ai blocchi, ribassi, riavvio a metà |
| Integrazione: avvisi | 24/24 | più email, conferme, Telegram e gruppi, messaggi distanziati, «troppi messaggi», ore di silenzio, nessun doppione, «Non c'entra» |
| Integrazione: pagina e accesso | 18/18 | Google, ognuno vede solo il suo, richieste cattive, cancellazione dell'account |
| Integrazione: casella e notifiche | 4/4 | lettura della posta inoltrata, notifiche cifrate |
| Integrazione: avvio | 4/4 | aggiornamento dei dati dalla 0.1, due processi insieme, due Scoutly sugli stessi dati, configurazione sbagliata |
| **Unità e integrazione** | **119/119** | con PGlite, il database di casa |
| Integrazione su PostgreSQL 16 | 71/71 | il database del server (in Docker sarà il 17) |
| Nel browser (Chromium) | 37/37 | vedi sotto |

Nel browser, con clic veri sulla pagina:

| Gruppo | Superate | Percorso |
| --- | --- | --- |
| Ricerca | 10/10 | accesso, barra, anteprima, ritocchi, attivazione, email, «+1» nel menu, «Non c'entra», dettaglio, modifica, link |
| Canali | 9/9 | email con codice, Telegram, gruppo, notifiche, ore di silenzio, ogni quanto guardare |
| Senza entrare | 5/5 | conferma dall'email, privacy, Google che dice di no, cancellazione dell'account |
| A casa | 6/6 | avvio senza accesso, bot collegato dalla pagina, categoria, report, altri siti respinti |
| Schermi | 7/7 | da 320×640 a 3840×2160: niente che esce di lato, niente errori nella console |

## Titoli veri

Il confronto è stato provato anche sui titoli letti su Vinted il 15 dicembre (non sono nel repository):

- «Terrorscape» fino a 60 €: 17 annunci che lo nominano, 6 avvisi, tutti giusti. Le 4 scatole vuote restano fuori.
- «iPhone 14» fino a 350 €: 68 annunci che lo nominano, 13 avvisi, nessuna cover e nessun altro modello. Uno costa 1 €: serve il prezzo minimo.

## Cosa NON è provato

| Cosa | Perché | Come si prova |
| --- | --- | --- |
| Vinted letto da Scoutly, da casa o da un server | finora le pagine le ha aperte solo il Chrome di Andrea | prova 1 |
| Telegram, Gmail, notifiche e Google veri | servono le chiavi di chi lo usa | prove 2, 3 e 4 |
| Email di Subito | la forma è dedotta | prova 5 |
| `Avvia-Scoutly.cmd` su Windows, Mac | nessun computer collegato | prova 1, oppure *Actions > CI > Run workflow* |
| Docker, Caddy, `installa.sh`, Oracle, Azure | nessuna macchina vera | prova 4 |
| I workflow di GitHub | partono con il primo caricamento | guardare la scheda Actions |
| Edge, Brave, Firefox, Safari, iPhone | provato solo Chromium | aprire la pagina e attivare le notifiche |
| Il menu «+» di Vinted dal vivo | si vede solo da collegati | confronto a occhio |

## Prove dal vero, in quest'ordine

Se la prima non passa, le altre non servono.

1. **Vinted.** Sul tuo computer apri `Avvia-Scoutly`, cerca «Terrorscape max 60» e guarda l'anteprima. Deve mostrare annunci che su Vinted ci sono davvero.
2. **Telegram e posta.** In *Impostazioni > Gestione* collega il bot e il Gmail dedicato, poi in *Impostazioni > Avvisi* aggiungi i canali e premi «Prova» su ognuno. Scrivi al bot `Terrorscape max 60`.
3. **Notifiche del browser.** Attivale, premi «Prova», chiudi la pagina e aspetta la fascia oraria successiva.
4. **Online.** Segui [RELEASE.md](RELEASE.md). Prima di tutto `./deploy/prova-vinted.sh terrorscape max 60`: se Vinted rifiuta, quella macchina non va bene. Poi entra con due account Google diversi e controlla che ognuno veda solo le sue ricerche.
5. **Subito.** Inoltra un avviso vero e guarda *Impostazioni > Marketplace*.

Dopo due giorni: gli avvisi arrivati sono giusti? Ne manca qualcuno che su Vinted c'è? Il report dice se ci sono stati rifiuti.
