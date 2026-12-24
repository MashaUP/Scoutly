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
| `src/condiviso` | Regole pure, usate dal server e dalla pagina: confronto, frasi e formule, sinonimi, modelli, qualità, convenienza, prezzi, orari, distanze, lingue (`lingue/` le tabelle), bandierine, piani, conservazione |
| `src/server/fonti` | Chi legge un marketplace: `connettori.ts` (forma comune), `vinted.ts`, `ebay-pagine.ts` (dal sito), `ebay.ts` (con le chiavi), `subito-pagine.ts` (dal sito), `subito.ts` (avvisi email inoltrati), `telegram-*.ts` (gruppi), `robots.ts`, `errori.ts`; `assistente.ts` (facoltativo) |
| `src/server/motore` | Ricerche e piani di lettura, lettore, giudizi, circuito e stato delle fonti, watchlist, condivisioni, centro notifiche, posta, gruppi Telegram, importazione, pulizia |
| `src/server/avvisi` | Canali, coda di consegna, Telegram e bot, email (SMTP e via web), WhatsApp, notifiche del browser, testi, riepilogo, avvisi a chi gestisce |
| `src/server/gestione` | Il lavoro di chi gestisce: panoramica, persone, bandierine e manutenzione, comunicazioni, segnalazioni, copie, turni, sorveglianza, traffico, registro |
| `src/server/http` | Accesso, ruoli e verifica in due passaggi, API, dati delle pagine, esportazioni, report e diagnostica |
| `src/web` | Interfaccia React: `pagine/`, `componenti/`, `guide/` e `legali/` (un file per lingua, caricato quando serve), `sw.ts` per le notifiche |
| `migrazioni` | Schema del database, un file per versione, applicati alla partenza |
| `deploy` | Docker, Caddy, installazione, aggiornamento, copie |
| `scripts` | Controlli del repository, traduzioni, pacchetto, prove vere di Vinted ed eBay, ripristino, carico, Discord |
| `test` | Prove; in `test/finti` i servizi finti |

## Dal prodotto all'avviso

1. **Ricerca.** Quello che scrive la persona diventa una `Spec` (`src/condiviso/tipi.ts`, schema 2): regole comuni più `mercati`, le regole di ogni marketplace che cambiano solo quello che dicono (un campo assente vale come le comuni, `null` vuol dire «nessun limite»). `specPer(spec, fonte)` dà le regole effettive; `aggiornaSpec` legge anche lo schema 1 della 0.2.0. `richiesteDi` traduce la ricerca in pagine di Vinted e di Subito e in chiamate a eBay: una per ogni nome. Wallapop non ha richieste: link pronto. Gli avvisi email di Subito inoltrati entrano come annunci letti, con lo stesso numero di quelli della pagina.
2. **Piano.** Due persone che cercano la stessa cosa condividono la pagina letta: il `piano` è unico per indirizzo. Privati restano la ricerca e gli esiti.
3. **Quando.** Le ore scelte dicono quando si può guardare, `intervallo` ogni quanti minuti (da 5 a 240, di serie 60). `prossimaFascia()` conta dall'inizio di ogni gruppo di ore vicine. `prossimo_il` è il momento più vicino tra quelli di chi segue il piano. Se tutte insieme le ricerche chiedono più di 950 letture al giorno (1.000 meno 50 per le anteprime), `livello()` divide il tetto: chi chiede poco ha tutto, le più fitte allargano l'intervallo.
4. **Lettura.** Ogni marketplace che si legge ha il suo ciclo: `passo(ctx, connettore)` legge una pagina alla volta, con il suo ritmo (di serie 30 secondi per Vinted, eBay e Subito) e il suo tetto del giorno. Prima le anteprime, poi i piani più seguiti, poi, solo con il margine che resta, le pagine dei singoli annunci: descrizioni da leggere e preferiti da ricontrollare.
5. **Giudizio.** `giudicaPer()` applica le regole del marketplace e `giudica()` dà un punteggio su 100 e un motivo per ogni decisione. Se la ricerca guarda anche nella descrizione e il titolo non basta, l'annuncio aspetta in `attese_descrizione` finché la pagina non è letta (al massimo un giorno). La prima lettura, o l'anteprima fresca, è il punto di partenza: niente avvisi per quello che c'era già.
6. **Avvisi.** Uno per canale e per annuncio, anche se lo trovano due ricerche, con la priorità. Niente avvisi se sono spenti per la ricerca o per il marketplace, se la persona li ha messi in pausa, o per annunci ignorati o acquistati: gli annunci si salvano lo stesso. Partono subito, ogni ora, ogni tre ore o una volta al giorno (`cadenza`), o alla fine delle ore di silenzio; le email raccolte, al massimo una all'ora per indirizzo. Come si evitano i doppioni e le raffiche: «La consegna», più sotto.
7. **Urgenti (0.6.0).** `spec.urgenza` dice quando un annuncio è urgente: ogni annuncio, oppure parole, prezzo massimo, «prezzo basso» (sotto il 75% della mediana di 60 giorni, almeno 8 annunci, mai eBay), tutte o una (`src/condiviso/urgenza.ts`). `registraGiudizi` segna `riscontri.urgente`; `accodaAvvisi` mette l'avviso con `urgente`, `volte` e `ogni_min` e lo fa passare sopra silenzio e pausa. In `coda.ts` gli urgenti vanno prima, da soli; `segnaInviati` li rimette in fila finché non sono visti (`visto_il`, il pulsante «Visto» del bot, «salvato», «non c'entra») o finite le ripetizioni. Su Telegram il primo invio si fissa in cima alla chat e si stacca quando l'annuncio è chiuso o dopo 3 giorni (`staccaFissati`). Le email non si ripetono.

## La consegna

È una *transactional outbox*, dentro PostgreSQL:

- `registraGiudizi` scrive nella stessa transazione l'annuncio, l'esito, il **fatto** (`eventi`, unico per persona, ricerca, annuncio e tipo) e gli avvisi (`avvisi`, uno per canale). Solo un fatto nuovo mette in fila qualcosa: un riavvio, un secondo processo o una lettura ripetuta non creano un secondo avviso, e un avviso non può esistere senza il suo annuncio.
- `coda.ts` consegna. Un avviso resta «in attesa» finché il canale non conferma. Se fallisce riprova dopo 1, 5 e 24 minuti; poi è «fallito»: si vede nel pannello, si può rimandare, e la persona lo trova nel centro notifiche. È la *dead letter queue*, in una colonna.
- **Niente raffiche:** oltre `avvisi_giro` annunci insieme (di serie 5) parte un messaggio solo con i più rilevanti; oltre `avvisi_ora` messaggi in un'ora (di serie 30) si aspetta. Ogni messaggio partito o no è una riga di `invii`, senza testo.
- **Avvisi in ritardo:** prima di mandare un avviso vecchio di mezz'ora il lettore riapre la pagina dell'annuncio (`ritardi.ts`); se è venduto non parte.
- **Un canale che non può spedire** (l'hosting chiude l'SMTP) non accumula avvisi falliti: la persona lo sa una volta, e gli annunci restano in Alert.
- Su Telegram il ritmo lo tiene `telegram()`: 1,1 secondi tra due messaggi nella stessa chat, 3,1 nei gruppi, circa 25 al secondo in tutto. A un 429 tace tutta la chat per il tempo indicato in `retry_after`, senza consumare tentativi per dodici ore.

**Perché non Redis, code esterne o microservizi:** un database basta (vedi «Quanto regge»), e una coda nello stesso database è l'unico modo semplice di avere annuncio e avviso nella stessa transazione. Ogni pezzo in più sarebbe un costo e un guasto possibile in più.

## Un solo lavoratore

`lavoro.ts` tiene un ciclo per compito: se uno si inceppa gli altri continuano. Lavora un processo solo per volta, quello che ha il **turno** (tabella `turni`, un affitto di 60 secondi rinnovato ogni 15, con l'orologio del database): durante un deploy il contenitore nuovo aspetta che il vecchio finisca, e se un processo muore subentra un altro entro un minuto. Le letture rimaste a metà si riprendono. All'avvio Scoutly aspetta fino a due minuti un database in ritardo; se il database cade mentre gira, i cicli rallentano da soli e ripartono quando torna.

## L'anteprima e i consigli

L'anteprima usa la stessa `giudica()` nel browser: per questo i numeri cambiano mentre si ritoccano le regole, senza altre letture. `coperta()` dice quando la pagina letta non basta più. È una prova a vuoto: non crea ricerche, annunci o avvisi. `qualita.ts` guarda le regole e i risultati e propone gesti già pronti (troppo generica, troppo stretta, nomi mancanti). `frase.ts` e `formula.ts` trasformano una frase o `AND`/`OR`/`NOT` in regole visibili, con regole scritte a mano; l'assistente esterno (`AI_INDIRIZZO`) è facoltativo, spento di serie, e il suo risultato passa dagli stessi controlli.

## Punteggio

Nome per intero 60, parole sparse o scritte male 40, solo una parte 15, nome solo nella descrizione 40; categoria 15, variante 15, condizione 10. Variante diversa −30; possibile accessorio, altro modello («iPhone 14 Pro» cercando «iPhone 14»), riproduzione, oggetto rotto o «qualcosa per l'oggetto» −40 ciascuno. Escludono: parole escluse o mancanti, prezzo fuori dai limiti, scatole vuote, ricambi, richieste d'acquisto.

Precisa da 90, parziale da 50. Avvisa da 90 («Solo sicuri»), 70 («Equilibrato») o 50 («Anche i dubbi»). La priorità segue le stesse soglie: alta da 90, media da 70, bassa sotto. Chi non nomina l'oggetto è «estraneo»: Vinted aggiunge annunci simili, e non si contano.

Le parole: obbligatorie (tutte), alternative (almeno una), escluse (nessuna; nella descrizione non contano se negate, «senza espansioni»). `esatta` vuole il nome come frase, `tolleranza` accetta errori di battitura, `varianti` plurali e traduzioni. `ambito` dice dove cercare: titolo, descrizione o entrambi.

## Quando un marketplace dice di no

Ogni marketplace ha il suo stato nella tabella `fonti` e il suo **circuito** (`motore/circuito.ts`): uno che si ferma non ferma gli altri.

| Stato | Cosa succede |
| --- | --- |
| Chiuso | si legge, con il ritmo e il tetto del giorno |
| Aperto | nessuna richiesta. La prima sospensione dura 12 ore (`SCOUTLY_SOSPENSIONE_ORE`), o quanto chiede `Retry-After` se è di più; a ogni apertura di fila raddoppia, fino a 7 giorni, con un po' di caso per non ripartire tutti insieme |
| Semiaperto | finita la sospensione, **una lettura sola**. Riesce: si richiude. Fallisce: si riapre per il doppio |

| Cosa succede | Classe | Cosa fa Scoutly |
| --- | --- | --- |
| Rete, tempo scaduto, 5xx | temporaneo | riprova dopo 1, 5 e 25 minuti; dopo 5 errori di fila si ferma 30 minuti |
| Vinted, eBay e Subito dal sito: 401, 403, 429, verifica, richiesta di accesso; per Vinted e Subito anche robots.txt | blocco | apre il circuito. Non cambia nome, non cambia indirizzo, non insiste |
| eBay con le chiavi: chiavi rifiutate (401, 403) | autenticazione | si ferma finché non si sistemano le chiavi |
| eBay con le chiavi: 429, chiamate del giorno finite | limite | pausa fino al giorno dopo |
| Pagina o risposta irriconoscibile | contratto | come un blocco: meglio niente che annunci letti a metà |
| Ricerca non accettata | richiesta | si ferma solo quella ricerca |

Le pagine dei singoli annunci sono più morbide: dopo 5 errori di fila, o se robots.txt le chiude, si fermano solo loro fino al giorno dopo. Chi gestisce riceve un messaggio, può sospendere un marketplace dal pannello (resta spento anche dopo un riavvio) e riprenderlo. Un proxy non c'è nel codice: chi ne ha uno autorizzato usa le variabili standard di Node (`NODE_USE_ENV_PROXY`, `HTTPS_PROXY`).

## eBay: dal sito o con le chiavi

Le richieste di eBay hanno sempre la forma dell'interfaccia ufficiale (`richiesteEbay`), così i piani non cambiano quando cambia il modo di leggere.

- **Senza chiavi** (di serie): `paginaEbay` trasforma la richiesta nella pagina dei risultati del sito, `ebay-pagine.ts` la legge con lo stesso scaricatore di Vinted (nome onesto, niente cookie, rinvii solo sullo stesso sito) e riconosce le carte anche con gli attributi senza virgolette. Le pagine degli annunci danno disponibilità (JSON-LD) e, se serve, la descrizione (`itm.ebaydesc.com`); le due richieste contano come un dettaglio. Il robots.txt di eBay non si legge, per scelta (`docs/SITE_NOTES.md`). Gli id sono `v1|<numero>|0`, come quelli dell'interfaccia: un annuncio non si sdoppia se un giorno arrivano le chiavi.
- **Con le chiavi:** interfaccia ufficiale Browse con token «client credentials», tenuto solo in memoria. `pulisciEbay` toglie titolo, prezzo, foto e descrizione agli annunci fermi da più di 6 ore (resta il link), come chiede la licenza. Non si legge il venditore. L'indirizzo `/api/ebay/notifiche` risponde alla prova di eBay per la cancellazione degli account ed è l'unico POST senza controllo dell'origine.

In tutti e due i casi eBay è escluso da statistiche, mediane, «prezzo basso», confronti, storico dei prezzi ed esportazioni.

Salvare le chiavi in «Gestione › Collegamenti» chiama `riprendiFonte`: uno stop delle pagine del sito (per esempio un 403 dal server) si azzera e eBay riparte subito con l'interfaccia.

## Subito: dal sito, email facoltative

- **Pagina dei risultati** (`subito-pagine.ts`, dalla 0.5.0): `richiesteSubito` fa un indirizzo per nome (`q`, `qso=true` se si guarda solo il titolo, `order=datedesc`); i dati si leggono da `__NEXT_DATA__` (`items.originalList`), con la descrizione intera. Per questo un annuncio di Subito aspetta in `attese_descrizione` solo se la lista lo dà senza descrizione (una lettura della sua pagina, poi si decide con quello che c'è). Solo la prima pagina: le altre le chiude il robots.txt, che si legge una volta al giorno per sito e si tiene in `fonti.dati.robots`.
- **Pagina dell'annuncio:** solo per ricontrollare i preferiti, una volta al giorno al massimo (`ricontrolloMs`). 410 o 404 vuol dire «Rimosso»; altrimenti il JSON-LD `Product` dà prezzo e, se c'è, disponibilità.
- **Avvisi email inoltrati** (`subito.ts`): restano. Lo stato della casella sta in `fonti.dati.posta_ok_il`, `posta_errore` e `posta_errore_il`, non in `stato` e `motivo`: un problema della posta non ferma la lettura delle pagine.

## Gruppi Telegram (0.6.0)

Non un marketplace con pagine: i messaggi dei gruppi e dei canali dove la persona è già, letti con il suo account.

- **App e accesso.** Chi gestisce registra una volta un'app su my.telegram.org (`TELEGRAM_APP_ID` e `TELEGRAM_APP_HASH`, o «Gestione › Collegamenti», hash cifrato). Ogni persona entra da Impostazioni con numero, codice ed eventuale password: i passi a metà stanno in memoria 10 minuti (`motore/gruppi.ts`), la sessione finale cifrata in `telegram_account`. Il numero e la password non si salvano.
- **Client.** `telegram-client.ts` è l'interfaccia senza libreria; `telegram-gruppi.ts` la realizza con teleproto (MIT, il seguito mantenuto di GramJS, che è archiviata), caricata solo quando c'è un accesso da fare o un account da leggere (`ctx.gruppiTelegram()`: circa 60 MB di memoria in più), con un limite di tempo su ogni chiamata e una connessione per giro, chiusa alla fine. Nelle prove il client è finto (`test/finti/gruppi.ts`). `scripts/check.mjs` vieta la libreria fuori da quel file.
- **Lettura.** Il ciclo `gruppi-telegram` guarda ogni 15 secondi chi tocca (`telegram_account.prossimo_il`) e legge ogni account ogni `TELEGRAM_GRUPPI_OGNI_SEC` (di serie 120). Per ogni gruppo scelto (`telegram_chat`) chiede i messaggi dopo `ultimo`, al massimo 100 per giro: un gruppo nuovo parte dall'ultimo messaggio, niente storico. Senza ricerche su Telegram si tiene solo il segno. Sessione chiusa: `da_rifare`, i gruppi restano. Attesa chiesta da Telegram: si rispetta. Un gruppo da cui si è usciti: errore suo, gli altri continuano.
- **Messaggi.** `telegram-messaggi.ts`, funzioni pure: salta chi cerca, nei gruppi vuole un segno di vendita, divide le liste con un prezzo per riga, toglie spedizione e «vendo» dal titolo, fa il link al messaggio. Poi `giudicaPer(spec, 'telegram')` come per gli avvisi email di Subito: si salva solo quello che corrisponde a una ricerca, con la descrizione già letta.

## Persone, ruoli e pannello

- `http/accesso.ts` legge la sessione, `http/duefattori.ts` la verifica in due passaggi, `http/gestione.ts` è un gruppo di rotte solo, con il controllo del ruolo davanti a tutte. Ogni modifica scrive `registro_gestione` nella stessa transazione.
- **Bandierine** (`condiviso/bandiere.ts`, tabella `bandierine`): si controllano sul server e nella pagina; un cambio vale entro pochi secondi, senza deploy. «Bacheca pubblica» esiste solo come voce bloccata, con il motivo.
- **Manutenzione:** aperto, sola lettura o chiuso. Programmata dal pannello con preavviso; a chiuso le API rispondono 503 con il messaggio e il lavoro si ferma, tranne copie e sorveglianza.
- **Cestino e archivio:** ricerche (`cestinata_il`) e conti (`cestinato_il`) spariscono davvero solo alla fine del periodo di ripensamento. Le letture passano dalle viste `ricerche_vive` e `riscontri_vivi`. Gli annunci salvati di una ricerca eliminata passano al contenitore «seguiti».
- **Condivisioni:** una copia, un annuncio, o una ricerca in comune: copie collegate da `collabora_id` con le stesse regole, risultati e avvisi di ognuno.
- **Piani** (`condiviso/piani.ts`): Free, Pro e Premium sono limiti diversi, assegnati a mano dal pannello. Nessun pagamento.
- **Sorveglianza:** ogni due minuti guarda compiti fermi, code, consegne, spazio, memoria, copie e circuiti, e avvisa chi gestisce una volta ogni sei ore per problema. Il database che non risponde lo dice `sentinella.ts`, che tiene a mente bot e chat di chi gestisce proprio per quando non può chiederli.

`/health` dice che il processo risponde; `/ready` controlla anche database, compiti e turno (503 se qualcosa manca); `/salute` resta per chi lo usava già.

## Lingue

La chiave di ogni testo è la frase italiana: se manca una traduzione si vede l'italiano, mai un codice. `src/condiviso/lingue` ha una riga per frase (italiano, inglese, francese, tedesco); `npm run lingue` raccoglie dal codice ogni frase mostrata e si ferma se ne manca una o se i segnaposto non tornano. Nel database i testi delle notifiche restano in italiano con i segnaposto, così cambiando lingua cambiano anche quelle vecchie. Gli errori dell'API viaggiano in italiano e li traduce la pagina. Messaggi ed esportazioni usano la lingua di chi li riceve. Nel registro del pannello i nomi delle azioni restano in italiano.

## Copie di sicurezza

`gestione/copie.ts`: ogni tabella (tranne sessioni, codici e dati che si rifanno) in un file JSON a righe, compresso e cifrato, scritto a flusso in una transazione che vede il database fermo. Va in una cartella o in un deposito S3 e si rilegge subito per confrontare l'impronta. Una volta alla settimana, e a richiesta, la copia si **ripristina davvero** in un database vuoto e si confrontano i conteggi: lo fa un processo a parte, perché chiede circa 700 MB per qualche secondo e così li restituisce. Prima di applicare migrazioni a un database che ha già dati se ne fa una copia. Il ripristino sul database vero non parte mai dal pannello: `npm run ripristina` ([RELEASE.md](RELEASE.md)).

## Quanto regge

`npm run carico`, 23 dicembre 2026: persone finte con 3 ricerche ciascuna, PostgreSQL 16 e Scoutly sulla stessa macchina con 2 processori, Node 22.23.5. Tempi in millisecondi, metà delle richieste sotto il primo numero e 95 su 100 sotto il secondo. Non è una misura di Railway.

| Persone | 10 | 100 | 1.000 | 10.000 |
| --- | ---: | ---: | ---: | ---: |
| Ricerche attive | 30 | 300 | 3.000 | 30.000 |
| Letture diverse | 21 | 210 | 2.100 | 21.000 |
| Righe nel database | 2.507 | 10.361 | 79.590 | 774.316 |
| Dashboard | 74 / 114 | 86 / 113 | 69 / 95 | 69 / 99 |
| Ricerche | 25 / 38 | 34 / 53 | 21 / 30 | 22 / 34 |
| Annunci trovati | 18 / 32 | 19 / 36 | 17 / 39 | 18 / 33 |
| Analytics | 35 / 51 | 40 / 55 | 40 / 70 | 38 / 53 |
| Elaborare una pagina di 96 annunci | 65 / 118 | 72 / 108 | 48 / 82 | 57 / 99 |
| Avvisi consegnati al secondo (Telegram finto, senza attese) | 5.218 | 3.947 | 4.606 | 3.793 |
| **Quanto spesso si guarda ogni ricerca, tutte su un marketplace** | quanto chiesto | quanto chiesto | ogni 3 giorni | ogni 23 giorni |
| Copia di sicurezza | 0,1 s, 0,1 MB | 0,2 s, 0,4 MB | 0,9 s, 3,1 MB | 10 s, 30 MB |
| Prova di ripristino (processo a parte) | 3,3 s, 700 MB | 3,8 s, 742 MB | 6,7 s, 704 MB | 43 s, 775 MB |
| Spazio nel database | 3 MB | 6 MB | 31 MB | 284 MB |
| Memoria del processo | 190 MB | 201 MB | 202 MB | 242 MB |

**Il limite vero non è il server, sono le 1.000 letture al giorno per marketplace.** Con quattro controlli al giorno bastano per circa 240 ricerche diverse. Oltre, le ricerche si guardano meno spesso, le più fitte rallentano per prime e la pagina Orari lo dice. Le strade per crescere sono permessi e interfacce ufficiali, non un server più grande. Le chiavi di eBay ne danno fino a 5.000 al giorno.

Misurando si sono corretti: il calcolo del ritmo, che rileggeva tutte le ricerche a ogni pagina (1,2 s con 10.000 persone, ora 0,07); quattro indici mancanti; la prova di ripristino, che teneva occupati 3 GB nel processo principale.

## Aggiungere un marketplace

1. Un file in `src/server/fonti` che legge e restituisce `AnnuncioLetto[]`, alzando `ErroreFonte` con la classe giusta.
2. Un `Connettore` in `connettori.ts`: ritmo, tetto del giorno, tetto delle pagine dei singoli annunci, `nonPronto` (per esempio senza chiavi), `cerca` e `dettaglio`. Un ciclo suo in `lavoro.ts`.
3. La voce in `FONTI`, `NOME_FONTE`, `ACCESSO` e `SITO_FONTE` (`src/condiviso/tipi.ts`), le richieste in `richieste.ts`, una riga in `fonti` con una migrazione.
4. Se chiama la rete, il file va nell'elenco chiuso di `scripts/check.mjs`; un server finto in `test/finti` e le prove come per eBay. Il circuito, il pannello e le statistiche lo prendono da soli.

Giudizio, regole per marketplace, avvisi e interfaccia non cambiano. Un marketplace che non si può leggere in modo permesso diventa «solo link», come Wallapop.

## Differenze dagli standard della cartella

- Ha dipendenze e una costruzione (G8): servono un database, la posta e l'interfaccia. Dalla 0.6.0 anche `teleproto` (MIT, versione bloccata): parlare con Telegram come un utente (MTProto) non si fa con poche righe. La 0.7.0 non ne aggiunge: codici QR, TOTP, firma S3, WhatsApp, email via web ed Excel sono poche righe ciascuno, provate con gli esempi ufficiali dove ci sono.
- `version.json` e `links.json` li serve l'app: la scelta risale a quando il repository era privato (G7) e resta valida. Si cambiano senza una versione nuova con il workflow `server.yml`.
- Licenza «tutti i diritti riservati» invece di MIT (G8): il codice è pubblico, ma il progetto potrebbe diventare a pagamento.
