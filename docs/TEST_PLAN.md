# Cosa è provato e cosa no

Numeri del 19 dicembre 2026, versione 0.6.0, su Linux con Node 22.23.5 e 26.15.0 (stessi risultati). Tutte le prove usano servizi finti: nessuna apre Vinted, eBay, Subito, Wallapop, Telegram o Google.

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
| Unità: ricerca avanzata | 24/24 | titolo, descrizione o entrambi, alternative, frase esatta, interruttori, negazioni, priorità, regole per marketplace, schema 2 (con l'urgenza spenta di serie), link di un annuncio, link di Wallapop e Subito, pagine di Subito da leggere |
| Unità: avvisi urgenti | 6/6 | ogni annuncio, parole (anche al plurale, non se negate), prezzo massimo, prezzo basso mai per eBay, tutte o una, testi del riepilogo |
| Unità: gruppi Telegram | 8/8 | prezzi in euro in ogni forma, annuncio solo e liste con un prezzo per riga, spedizione e totale, «cerco» e chiacchiere saltati, link ai messaggi, errori di Telegram in parole anche con le classi della libreria (forme dei messaggi dedotte) |
| Unità: eBay | 14/14 | interfaccia ufficiale (forma dalla documentazione); pagine del sito con la forma vista il 18/12: parametri, carte senza virgolette, carta finta, prezzo barrato, aste, zero risultati, verifiche, pagina dell'annuncio, descrizione |
| Unità: Vinted e Subito | 17/17 | link e filtri, lettura della pagina, robots.txt, email di Subito (forma dedotta) |
| Unità: Subito dal sito | 5/5 | pagina dei risultati con la forma vista il 18/12: prezzo, condizione, luogo, foto, ora di Roma, annunci in evidenza saltati, pagina cambiata, verifica, 410 |
| Unità: base | 12/12 | ore, intervallo a scelta e ore di silenzio, cifratura, link firmati, configurazione |
| Integrazione: marketplace | 28/28 | aggiornamento dalla 0.2.0; eBay letto, errori, limite, asta, 6 ore, notifiche di cancellazione; descrizioni e «venduto» di Vinted con i loro tetti; avvisi spenti, pausa, ribassi dei preferiti, riepilogo; gruppi, duplicati, storico, ignora, acquistato, etichette, ricerca globale, CSV ed Excel; eBay senza chiavi dalle pagine del sito (nome onesto, niente robots.txt, 403 e verifica fermano solo eBay, pagina cambiata, descrizione, preferiti venduti o tolti); dopo un 403 le chiavi salvate fanno ripartire eBay subito; Subito dalle pagine del sito (robots.txt rispettato, solo titolo, descrizione dalla lista, 403 e pagina cambiata fermano solo Subito, email e pagina non sdoppiano un annuncio, preferito tolto); Gmail in sola lettura |
| Integrazione: motore | 21/21 | punto di partenza, letture condivise, pausa di 30 secondi, stop ai blocchi, ribassi, riavvio a metà |
| Integrazione: avvisi | 24/24 | più email, conferme, Telegram e gruppi, messaggi distanziati, «troppi messaggi», ore di silenzio, nessun doppione, «Non c'entra», «Apri su» giusto dopo «Salva» |
| Integrazione: avvisi urgenti | 4/4 | parole, prima in coda, ripetuti, fissati su Telegram e «Visto»; sopra silenzio e pausa; email subito e da sola, notifica che resta, stop quando visti; prezzo basso |
| Integrazione: gruppi Telegram | 9/9 | accesso con codice e password (sessione cifrata, numero mai salvato), limiti dei codici; solo messaggi nuovi dei gruppi scelti, solo quelli utili salvati, avviso con il link; senza ricerche solo il segno; spento; «tutte le ricerche» con la storia; urgenti; accesso chiuso e ripresa da dove ci si era fermati; attesa chiesta da Telegram, gruppo perso, rete; scollegare e cancellare l'account chiudono anche su Telegram; report senza nomi; senza app; app salvata cifrata |
| Integrazione: aggiornamento | 2/2 | un database della 0.5.0 (chiavi, codici, canali, posta, ricerche, preferiti, avvisi in fila) resta uguale riga per riga; ordine delle ricerche assegnato; urgenza spenta; ordine scelto solo per le proprie ricerche |
| Integrazione: pagina e accesso | 18/18 | Google, ognuno vede solo il suo, richieste cattive, cancellazione dell'account, report con eBay, Subito e Telegram |
| Integrazione: casella e notifiche | 4/4 | lettura della posta inoltrata, notifiche cifrate |
| Integrazione: avvio | 4/4 | aggiornamento dei dati dalla 0.1, due processi insieme, due Scoutly sugli stessi dati, configurazione sbagliata |
| **Unità e integrazione** | **219/219** | con PGlite, il database di casa |
| Integrazione su PostgreSQL 16 | 114/114 | il database del server (in Docker sarà il 17) |
| Nel browser (Chromium) | 62/62 | vedi sotto |

Nel browser, con clic veri sulla pagina:

| Gruppo | Superate | Percorso |
| --- | --- | --- |
| Ricerca | 10/10 | accesso, barra, anteprima, ritocchi, attivazione, email, «+1» nel menu, «Non c'entra», dettaglio, modifica, link |
| Più marketplace | 9/9 | ricerca su Vinted, eBay e Wallapop con regole per eBay e link di Wallapop; marketplace e priorità nelle schede; duplica, gruppi, azioni insieme, storico; ricerca globale ed esportazione senza eBay; etichette, ignora, acquistato; pausa e riepilogo; chiavi e indirizzo di eBay, Telegram tra i marketplace; telefono |
| eBay e Subito senza collegare niente | 6/6 | dalla ricerca all'annuncio trovato; chiavi facoltative; il codice di verifica di eBay resta e si cambia; il link di conferma di Gmail compare solo se è di Google; Subito con le email quando le pagine sono rifiutate |
| Gruppi Telegram e urgenti | 6/6 | numero, codice sbagliato e giusto, password; scelta dei gruppi con il filtro; «tutte le ricerche»; annuncio con «Apri su Telegram»; telefono 320 px; urgenza dal modulo, riepilogo, fascia, 🚨 nel titolo, scheda «Urgenti», fascia che sparisce quando l'hai visto; scollegare; app in Gestione |
| Ordine delle ricerche | 4/4 | le nuove in cima, «Riordina» con frecce e tastiera, ordine che resta, ricerche in pausa e gruppi, telefono |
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
| eBay letto dal server senza chiavi | la forma delle pagine è misurata il 18/12 dal browser di Andrea; come risponde eBay a un server non si sa | prova 6 |
| Subito letto dal server | la forma delle pagine è misurata il 18/12 dal browser di Andrea; come risponde Subito a un server non si sa | prova 5 |
| Pagina di verifica di Subito; annuncio venduto su Subito | forme dedotte (si conta sul 410 e sul JSON-LD) | si vedrà nel report |
| eBay con chiavi vere | forme e limiti vengono dalla documentazione di eBay | prova 6 |
| Pagine degli annunci di Vinted lette dal server; annuncio venduto | la pagina è misurata il 18/12, il «venduto» è dedotto | prova 7 |
| Gmail in sola lettura su Railway | IMAP su Railway non provato | prova 8 |
| Telegram, Gmail, notifiche e Google veri | servono le chiavi di chi lo usa | prove 2, 3 e 4 |
| Email di Subito inoltrate (facoltative); link di conferma di Gmail | forme dedotte | prova 8 |
| Gruppi Telegram con un account vero | la libreria (teleproto) non ha mai parlato con Telegram: accesso, elenco dei gruppi, lettura e uscita sono provati con un Telegram finto | prova 10 |
| Messaggi di vendita nei gruppi di Andrea | forma dedotta: prezzi, liste, «cerco» | prova 10, poi correggere le regole con esempi veri |
| Urgenti su telefoni veri: notifica che resta e vibra, messaggio fissato in Telegram | provato con servizi finti e Chromium | prova 11 |
| `Avvia-Scoutly.cmd` su Windows, Mac | nessun computer collegato | prova 1, oppure *Actions > CI > Run workflow* |
| Docker, Caddy, `installa.sh`, Oracle, Azure | nessuna macchina vera | prova 4 |
| I workflow di GitHub | partono con il primo caricamento | guardare la scheda Actions |
| Edge, Brave, Firefox, Safari, iPhone | provato solo Chromium | aprire la pagina e attivare le notifiche |
| Il menu «+» di Vinted dal vivo | si vede solo da collegati | confronto a occhio |

## Prove dal vero, in quest'ordine

Se la prima non passa, le altre non servono. Chi aggiorna dalla 0.5.0 parte da qui: `/salute` deve dire 0.6.0, e ricerche, canali, chiavi di eBay («Collegato»), posta e preferiti devono esserci ancora. Dopo la 0.6.0 le prove nuove sono la 11, la 12 e la 10, in quest'ordine.

1. **Vinted.** Sul tuo computer apri `Avvia-Scoutly`, cerca «Terrorscape max 60» e guarda l'anteprima. Deve mostrare annunci che su Vinted ci sono davvero.
2. **Telegram e posta.** In *Impostazioni > Gestione* collega il bot e il Gmail dedicato, poi in *Impostazioni > Avvisi* aggiungi i canali e premi «Prova» su ognuno. Scrivi al bot `Terrorscape max 60`.
3. **Notifiche del browser.** Attivale, premi «Prova», chiudi la pagina e aspetta la fascia oraria successiva.
4. **Online.** Segui [RELEASE.md](RELEASE.md). Prima di tutto `./deploy/prova-vinted.sh terrorscape max 60`: se Vinted rifiuta, quella macchina non va bene. Poi entra con due account Google diversi e controlla che ognuno veda solo le sue ricerche.
5. **Subito.** L'anteprima di una ricerca con Subito, per esempio «Root gioco da tavolo»: gli annunci devono esistere su subito.it. Se Subito risulta fermo fino a domani, da quel server non si legge: niente tentativi.
6. **eBay.** L'anteprima di una ricerca con eBay, per esempio «Terrorscape max 60»: gli annunci devono esistere su eBay.it con quel prezzo. Se eBay risulta fermo fino a domani, da quel server non si legge: niente tentativi, servono le chiavi ufficiali ([RELEASE.md](RELEASE.md), passo 6b). Appena salvate, eBay riparte e la stessa anteprima deve funzionare.
7. **Descrizione su Vinted.** Una ricerca «nel titolo e nella descrizione»: l'anteprima chiede di aspettare, poi decide. Nel report non devono comparire rifiuti di Vinted.
8. **Avvisi email di Subito (facoltativo).** Su Railway collega Gmail: deve risultare «Solo lettura». Poi inoltra un avviso vero di Subito: l'annuncio, se c'è già dalla pagina, resta uno solo.
9. **Avvisi.** Una ricerca con Wallapop: il link apre la ricerca giusta e compare nel riepilogo del giorno. Pausa per un'ora: niente messaggi, poi riprendono.
10. **Gruppi Telegram.** Registra l'app su my.telegram.org e salvala in Gestione ([RELEASE.md](RELEASE.md), passo 6d). Collega il tuo account, scegli un gruppo dove puoi scrivere e aggiungi Telegram a una ricerca, per esempio «Prova Scoutly». Scrivi nel gruppo «Vendo Prova Scoutly 10€»: entro 2 minuti arriva l'avviso, e «Apri su Telegram» porta al messaggio. In Telegram › Impostazioni › Dispositivi compare l'accesso di Scoutly; «Scollega» lo toglie. Poi manda il testo di qualche annuncio vero dei tuoi gruppi che Scoutly ha letto male.
11. **Urgenti.** Su una ricerca accendi «Avvisi urgenti», «Ogni annuncio», 2 volte ogni 5 minuti. Al primo annuncio: messaggio con 🚨 fissato in cima alla chat del bot, ripetuto dopo 5 minuti; «👀 Visto» lo stacca e ferma le ripetizioni. La notifica del browser resta sullo schermo.
12. **Ordine.** «Riordina» nella pagina Ricerche, sposta una ricerca, ricarica la pagina: resta dove l'hai messa.

Dopo due giorni: gli avvisi arrivati sono giusti? Ne manca qualcuno che su Vinted c'è? Il report dice se ci sono stati rifiuti.
