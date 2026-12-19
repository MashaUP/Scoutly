# Come è fatto Scoutly

TypeScript eseguito direttamente da Node (22.18 o più nuovo): nessuna costruzione per il server, solo per l'interfaccia. Un database PostgreSQL fa da archivio, coda e pianificatore.

## Due modi di girare

| | Casa | Server |
| --- | --- | --- |
| Si accende con | `Avvia-Scoutly.cmd` o `avvia-scoutly.sh` | `deploy/compose.yml` |
| Accesso | nessuno, solo `localhost` | Google |
| Database | PGlite (PostgreSQL dentro Node), cartella `dati/` | PostgreSQL 17 |
| Processi | uno | `web` (pagina e API) e `lavoro` (letture, avvisi, bot, posta, gruppi Telegram) |

Il codice è lo stesso: cambia `SCOUTLY_MODO`. Le stesse prove girano sui due database.

## Cartelle

| Cartella | Cosa c'è |
| --- | --- |
| `src/condiviso` | Regole pure, usate dal server e dalla pagina: confronto, parole, prezzi, orari, indirizzi di Vinted, frasi del bot |
| `src/server/fonti` | Chi legge un marketplace: `connettori.ts` (forma comune), `vinted.ts`, `ebay-pagine.ts` (eBay dal sito), `ebay.ts` (eBay con le chiavi), `subito-pagine.ts` (Subito dal sito), `subito.ts` (avvisi email di Subito inoltrati), `telegram-client.ts`, `telegram-gruppi.ts` e `telegram-messaggi.ts` (gruppi Telegram), `robots.ts`, `errori.ts` (le classi di errore) |
| `src/server/motore` | Ricerche e piani di lettura, lettore, giudizi, stato delle fonti, posta, gruppi Telegram, pulizia |
| `src/server/avvisi` | Canali, coda di consegna, Telegram e bot, email, notifiche del browser, testi, riepilogo del giorno |
| `src/server/http` | Accesso, API, dati delle pagine, esportazione CSV ed Excel, report |
| `src/web` | Interfaccia React, `sw.ts` per le notifiche |
| `migrazioni` | Schema del database, un file per versione, applicati alla partenza |
| `deploy` | Docker, Caddy, installazione, aggiornamento, copie |
| `test` | Prove; in `test/finti` i servizi finti (Vinted, eBay, Subito, Telegram, gruppi Telegram, Google, SMTP, IMAP, notifiche) |

## Dal prodotto all'avviso

1. **Ricerca.** Quello che scrive la persona diventa una `Spec` (`src/condiviso/tipi.ts`, schema 2): regole comuni più `mercati`, le regole di ogni marketplace che cambiano solo quello che dicono (un campo assente vale come le comuni, `null` vuol dire «nessun limite»). `specPer(spec, fonte)` dà le regole effettive; `aggiornaSpec` legge anche lo schema 1 della 0.2.0. `richiesteDi` traduce la ricerca in pagine di Vinted e di Subito e in chiamate a eBay: una per ogni nome. Wallapop non ha richieste: link pronto. Gli avvisi email di Subito inoltrati entrano come annunci letti, con lo stesso numero di quelli della pagina.
2. **Piano.** Due persone che cercano la stessa cosa condividono la pagina letta: il `piano` è unico per indirizzo. Privati restano la ricerca e gli esiti.
3. **Quando.** Le ore scelte dicono quando si può guardare, `intervallo` ogni quanti minuti (da 5 a 240, di serie 60). `prossimaFascia()` conta dall'inizio di ogni gruppo di ore vicine. `prossimo_il` è il momento più vicino tra quelli di chi segue il piano. Se tutte insieme le ricerche chiedono più di 950 letture al giorno (1.000 meno 50 per le anteprime), `livello()` divide il tetto: chi chiede poco ha tutto, le più fitte allargano l'intervallo.
4. **Lettura.** Ogni marketplace che si legge ha il suo ciclo: `passo(ctx, connettore)` legge una pagina alla volta, con il suo ritmo (di serie 30 secondi per Vinted, eBay e Subito) e il suo tetto del giorno. Prima le anteprime, poi i piani più seguiti, poi, solo con il margine che resta, le pagine dei singoli annunci: descrizioni da leggere e preferiti da ricontrollare.
5. **Giudizio.** `giudicaPer()` applica le regole del marketplace e `giudica()` dà un punteggio su 100 e un motivo per ogni decisione. Se la ricerca guarda anche nella descrizione e il titolo non basta, l'annuncio aspetta in `attese_descrizione` finché la pagina non è letta (al massimo un giorno). La prima lettura, o l'anteprima fresca, è il punto di partenza: niente avvisi per quello che c'era già.
6. **Avvisi.** Uno per canale e per annuncio, anche se lo trovano due ricerche, con la priorità. Niente avvisi se sono spenti per la ricerca o per il marketplace, se la persona li ha messi in pausa, o per annunci ignorati o acquistati: gli annunci si salvano lo stesso. Telegram e browser subito (o alla fine delle ore di silenzio), le email raccolte in un messaggio per giro, e al massimo una all'ora per indirizzo. Il riepilogo del giorno parte una volta all'ora scelta (tabella `riepiloghi`).
7. **Urgenti (0.6.0).** `spec.urgenza` dice quando un annuncio è urgente: ogni annuncio, oppure parole, prezzo massimo, «prezzo basso» (sotto il 75% della mediana di 60 giorni, almeno 8 annunci, mai eBay), tutte o una (`src/condiviso/urgenza.ts`). `registraGiudizi` segna `riscontri.urgente`; `accodaAvvisi` mette l'avviso con `urgente`, `volte` e `ogni_min` e lo fa passare sopra silenzio e pausa. In `coda.ts` gli urgenti vanno prima, da soli; `segnaInviati` li rimette in fila finché non sono visti (`visto_il`, il pulsante «Visto» del bot, «salvato», «non c'entra») o finite le ripetizioni. Su Telegram il primo invio si fissa in cima alla chat e si stacca quando l'annuncio è chiuso o dopo 3 giorni (`staccaFissati`). Le email non si ripetono.

La coda sta nella tabella `avvisi`: un avviso resta «in attesa» finché il canale non conferma, quindi un riavvio non lo perde. Su Telegram il ritmo lo tiene `telegram()`: 1,1 secondi tra due messaggi nella stessa chat, 3,1 nei gruppi (il limite è venti al minuto), circa 25 al secondo in tutto. A un 429 tace tutta la chat per il tempo indicato in `retry_after`, senza consumare tentativi per dodici ore. Il ritmo è in memoria: deve consegnare un solo processo `lavoro`.

L'anteprima usa la stessa `giudica()` nel browser: per questo i numeri cambiano mentre si ritoccano le regole, senza altre letture. `coperta()` dice quando la pagina letta non basta più.

## Punteggio

Nome per intero 60, parole sparse o scritte male 40, solo una parte 15, nome solo nella descrizione 40; categoria 15, variante 15, condizione 10. Variante diversa −30; possibile accessorio, altro modello («iPhone 14 Pro» cercando «iPhone 14»), riproduzione, oggetto rotto o «qualcosa per l'oggetto» −40 ciascuno. Escludono: parole escluse o mancanti, prezzo fuori dai limiti, scatole vuote, ricambi, richieste d'acquisto.

Precisa da 90, parziale da 50. Avvisa da 90 («Solo sicuri»), 70 («Equilibrato») o 50 («Anche i dubbi»). La priorità segue le stesse soglie: alta da 90, media da 70, bassa sotto. Chi non nomina l'oggetto è «estraneo»: Vinted aggiunge annunci simili, e non si contano.

Le parole: obbligatorie (tutte), alternative (almeno una), escluse (nessuna; nella descrizione non contano se negate, «senza espansioni»). `esatta` vuole il nome come frase, `tolleranza` accetta errori di battitura, `varianti` plurali e traduzioni. `ambito` dice dove cercare: titolo, descrizione o entrambi.

## Quando un marketplace dice di no

Ogni marketplace ha il suo stato nella tabella `fonti`: uno che si ferma non ferma gli altri.

| Cosa succede | Classe | Cosa fa Scoutly |
| --- | --- | --- |
| Rete, tempo scaduto, 5xx | temporaneo | riprova dopo 1, 5 e 30 minuti; dopo 5 errori di fila pausa di 30 minuti |
| Vinted, eBay e Subito dal sito: 401, 403, 429, verifica, richiesta di accesso; per Vinted e Subito anche robots.txt | blocco | si ferma fino al mattino dopo; al terzo in 7 giorni, finché qualcuno non preme «Riprendi» |
| eBay con le chiavi: chiavi rifiutate (401, 403) | autenticazione | si ferma finché non si sistemano le chiavi; nessun conteggio di stop |
| eBay con le chiavi: 429, chiamate del giorno finite | limite | pausa fino al giorno dopo |
| Pagina o risposta irriconoscibile | contratto | come un blocco: meglio niente che annunci letti a metà |
| Ricerca non accettata | richiesta | si ferma solo quella ricerca |

Le pagine dei singoli annunci sono più morbide: dopo 5 errori di fila, o se robots.txt le chiude, si fermano solo loro fino al giorno dopo e chi gestisce riceve un messaggio. Le ricerche continuano.

## eBay: dal sito o con le chiavi

Le richieste di eBay hanno sempre la forma dell'interfaccia ufficiale (`richiesteEbay`), così i piani non cambiano quando cambia il modo di leggere.

- **Senza chiavi** (di serie): `paginaEbay` trasforma la richiesta nella pagina dei risultati del sito, `ebay-pagine.ts` la legge con lo stesso scaricatore di Vinted (nome onesto, niente cookie, rinvii solo sullo stesso sito) e riconosce le carte anche con gli attributi senza virgolette. Le pagine degli annunci danno disponibilità (JSON-LD) e, se serve, la descrizione (`itm.ebaydesc.com`); le due richieste contano come un dettaglio. Il robots.txt di eBay non si legge, per scelta (`docs/SITE_NOTES.md`). Gli id sono `v1|<numero>|0`, come quelli dell'interfaccia: un annuncio non si sdoppia se un giorno arrivano le chiavi.
- **Con le chiavi:** interfaccia ufficiale Browse con token «client credentials», tenuto solo in memoria. `pulisciEbay` toglie titolo, prezzo, foto e descrizione agli annunci fermi da più di 6 ore (resta il link), come chiede la licenza. Non si legge il venditore. L'indirizzo `/api/ebay/notifiche` risponde alla prova di eBay per la cancellazione degli account ed è l'unico POST senza controllo dell'origine.

In tutti e due i casi eBay è escluso da statistiche, mediane, «prezzo basso», confronti, storico dei prezzi ed esportazioni.

Salvare le chiavi in «Gestione › eBay» chiama `riprendiFonte`: uno stop delle pagine del sito (per esempio un 403 dal server) si azzera e eBay riparte subito con l'interfaccia.

## Subito: dal sito, email facoltative

- **Pagina dei risultati** (`subito-pagine.ts`, dalla 0.5.0): `richiesteSubito` fa un indirizzo per nome (`q`, `qso=true` se si guarda solo il titolo, `order=datedesc`); i dati si leggono da `__NEXT_DATA__` (`items.originalList`), con la descrizione intera. Per questo un annuncio di Subito aspetta in `attese_descrizione` solo se la lista lo dà senza descrizione (una lettura della sua pagina, poi si decide con quello che c'è). Solo la prima pagina: le altre le chiude il robots.txt, che si legge una volta al giorno per sito e si tiene in `fonti.dati.robots`.
- **Pagina dell'annuncio:** solo per ricontrollare i preferiti, una volta al giorno al massimo (`ricontrolloMs`). 410 o 404 vuol dire «Rimosso»; altrimenti il JSON-LD `Product` dà prezzo e, se c'è, disponibilità.
- **Avvisi email inoltrati** (`subito.ts`): restano. Lo stato della casella sta in `fonti.dati.posta_ok_il`, `posta_errore` e `posta_errore_il`, non in `stato` e `motivo`: un problema della posta non ferma la lettura delle pagine.

## Gruppi Telegram (0.6.0)

Non un marketplace con pagine: i messaggi dei gruppi e dei canali dove la persona è già, letti con il suo account.

- **App e accesso.** Chi gestisce registra una volta un'app su my.telegram.org (`TELEGRAM_APP_ID` e `TELEGRAM_APP_HASH`, o «Gestione», hash cifrato). Ogni persona entra da Impostazioni con numero, codice ed eventuale password: i passi a metà stanno in memoria 10 minuti (`motore/gruppi.ts`), la sessione finale cifrata in `telegram_account`. Il numero e la password non si salvano.
- **Client.** `telegram-client.ts` è l'interfaccia senza libreria; `telegram-gruppi.ts` la realizza con teleproto (MIT, il seguito mantenuto di GramJS, che è archiviata), caricata solo quando c'è un accesso da fare o un account da leggere (`ctx.gruppiTelegram()`: circa 60 MB di memoria in più), con un limite di tempo su ogni chiamata e una connessione per giro, chiusa alla fine. Nelle prove il client è finto (`test/finti/gruppi.ts`). `scripts/check.mjs` vieta la libreria fuori da quel file.
- **Lettura.** Il ciclo `gruppi-telegram` guarda ogni 15 secondi chi tocca (`telegram_account.prossimo_il`) e legge ogni account ogni `TELEGRAM_GRUPPI_OGNI_SEC` (di serie 120). Per ogni gruppo scelto (`telegram_chat`) chiede i messaggi dopo `ultimo`, al massimo 100 per giro: un gruppo nuovo parte dall'ultimo messaggio, niente storico. Senza ricerche su Telegram si tiene solo il segno. Sessione chiusa: `da_rifare`, i gruppi restano. Attesa chiesta da Telegram: si rispetta. Un gruppo da cui si è usciti: errore suo, gli altri continuano.
- **Messaggi.** `telegram-messaggi.ts`, funzioni pure: salta chi cerca, nei gruppi vuole un segno di vendita, divide le liste con un prezzo per riga, toglie spedizione e «vendo» dal titolo, fa il link al messaggio. Poi `giudicaPer(spec, 'telegram')` come per gli avvisi email di Subito: si salva solo quello che corrisponde a una ricerca, con la descrizione già letta.

## Aggiungere un marketplace

1. Un file in `src/server/fonti` che legge e restituisce `AnnuncioLetto[]`, alzando `ErroreFonte` con la classe giusta.
2. Un `Connettore` in `connettori.ts`: ritmo, tetto del giorno, tetto delle pagine dei singoli annunci, `nonPronto` (per esempio senza chiavi), `cerca` e `dettaglio`. Un ciclo suo in `lavoro.ts`.
3. La voce in `FONTI`, `NOME_FONTE`, `ACCESSO` e `SITO_FONTE` (`src/condiviso/tipi.ts`), le richieste in `richieste.ts`, una riga in `fonti` con una migrazione.
4. Se chiama la rete, il file va nell'elenco chiuso di `scripts/check.mjs`; un server finto in `test/finti` e le prove come per eBay.

Giudizio, regole per marketplace, avvisi e interfaccia non cambiano. Un marketplace che non si può leggere in modo permesso diventa «solo link», come Wallapop.

## Differenze dagli standard della cartella

- Ha dipendenze e una costruzione (G8): servono un database, la posta e l'interfaccia. Dalla 0.6.0 anche `teleproto` (MIT, versione bloccata): parlare con Telegram come un utente (MTProto) non si fa con poche righe.
- `version.json` e `links.json` li serve l'app, perché il repository è privato (G7). Si cambiano senza una versione nuova con il workflow `server.yml`.
- Licenza «tutti i diritti riservati» invece di MIT (G8): il repository è privato e potrebbe diventare a pagamento.
