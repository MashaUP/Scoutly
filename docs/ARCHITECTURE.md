# Come è fatto Scoutly

TypeScript eseguito direttamente da Node (22.18 o più nuovo): nessuna costruzione per il server, solo per l'interfaccia. Un database PostgreSQL fa da archivio, coda e pianificatore.

## Due modi di girare

| | Casa | Server |
| --- | --- | --- |
| Si accende con | `Avvia-Scoutly.cmd` o `avvia-scoutly.sh` | `deploy/compose.yml` |
| Accesso | nessuno, solo `localhost` | Google |
| Database | PGlite (PostgreSQL dentro Node), cartella `dati/` | PostgreSQL 17 |
| Processi | uno | `web` (pagina e API) e `lavoro` (letture, avvisi, bot, posta) |

Il codice è lo stesso: cambia `SCOUTLY_MODO`. Le stesse prove girano sui due database.

## Cartelle

| Cartella | Cosa c'è |
| --- | --- |
| `src/condiviso` | Regole pure, usate dal server e dalla pagina: confronto, parole, prezzi, orari, indirizzi di Vinted, frasi del bot |
| `src/server/fonti` | Chi legge un marketplace: `vinted.ts`, `subito.ts`, `robots.ts`, `errori.ts` (le quattro classi di errore) |
| `src/server/motore` | Ricerche e piani di lettura, lettore, giudizi, stato delle fonti, posta, pulizia |
| `src/server/avvisi` | Canali, coda di consegna, Telegram e bot, email, notifiche del browser, testi |
| `src/server/http` | Accesso, API, dati delle pagine, report |
| `src/web` | Interfaccia React, `sw.ts` per le notifiche |
| `migrazioni` | Schema del database, un file per versione, applicati alla partenza |
| `deploy` | Docker, Caddy, installazione, aggiornamento, copie |
| `test` | Prove; in `test/finti` i servizi finti (Vinted, Telegram, Google, SMTP, IMAP, notifiche) |

## Dal prodotto all'avviso

1. **Ricerca.** Quello che scrive la persona diventa una `Spec` (`src/condiviso/tipi.ts`). `richiesteDi` la traduce in pagine di Vinted: una per ogni nome.
2. **Piano.** Due persone che cercano la stessa cosa condividono la pagina letta: il `piano` è unico per indirizzo. Privati restano la ricerca e gli esiti.
3. **Quando.** Le ore scelte dicono quando si può guardare, `intervallo` ogni quanti minuti (da 5 a 240, di serie 60). `prossimaFascia()` conta dall'inizio di ogni gruppo di ore vicine. `prossimo_il` è il momento più vicino tra quelli di chi segue il piano. Se tutte insieme le ricerche chiedono più di 950 letture al giorno (1.000 meno 50 per le anteprime), `livello()` divide il tetto: chi chiede poco ha tutto, le più fitte allargano l'intervallo.
4. **Lettura.** `passo()` legge una pagina alla volta, con 30 secondi tra l'una e l'altra. Prima le anteprime, poi i piani più seguiti.
5. **Giudizio.** `giudica()` dà un punteggio su 100 e un motivo per ogni decisione. La prima lettura, o l'anteprima fresca, è il punto di partenza: niente avvisi per quello che c'era già.
6. **Avvisi.** Uno per canale e per annuncio, anche se lo trovano due ricerche. Telegram e browser subito (o alla fine delle ore di silenzio), le email raccolte in un messaggio per giro, e al massimo una all'ora per indirizzo.

La coda sta nella tabella `avvisi`: un avviso resta «in attesa» finché il canale non conferma, quindi un riavvio non lo perde. Su Telegram il ritmo lo tiene `telegram()`: 1,1 secondi tra due messaggi nella stessa chat, 3,1 nei gruppi (il limite è venti al minuto), circa 25 al secondo in tutto. A un 429 tace tutta la chat per il tempo indicato in `retry_after`, senza consumare tentativi per dodici ore. Il ritmo è in memoria: deve consegnare un solo processo `lavoro`.

L'anteprima usa la stessa `giudica()` nel browser: per questo i numeri cambiano mentre si ritoccano le regole, senza altre letture. `coperta()` dice quando la pagina letta non basta più.

## Punteggio

Nome per intero 60, parole sparse o scritte male 40, solo una parte 15; categoria 15, variante 15, condizione 10. Variante diversa −30; possibile accessorio, altro modello («iPhone 14 Pro» cercando «iPhone 14»), riproduzione, oggetto rotto o «qualcosa per l'oggetto» −40 ciascuno. Escludono: parole escluse o mancanti, prezzo fuori dai limiti, scatole vuote, ricambi, richieste d'acquisto.

Precisa da 90, parziale da 50. Avvisa da 90 («Solo sicuri»), 70 («Equilibrato») o 50 («Anche i dubbi»). Chi non nomina l'oggetto è «estraneo»: Vinted aggiunge annunci simili, e non si contano.

## Quando Vinted dice di no

| Cosa succede | Classe | Cosa fa Scoutly |
| --- | --- | --- |
| Rete, tempo scaduto, 5xx | temporaneo | riprova dopo 1, 5 e 30 minuti; dopo 5 errori di fila pausa di 30 minuti |
| 401, 403, 429, verifica, richiesta di accesso, robots.txt | blocco | si ferma fino al mattino dopo; al terzo in 7 giorni, finché qualcuno non preme «Riprendi» |
| Pagina irriconoscibile | contratto | come un blocco: meglio niente che annunci letti a metà |
| Ricerca non accettata | richiesta | si ferma solo quella ricerca |

## Aggiungere un marketplace

Un file in `src/server/fonti` che restituisce `AnnuncioLetto[]` e alza `ErroreFonte`; la voce in `FONTI` e `NOME_FONTE`; una riga in `fonti` con una migrazione. Giudizio, avvisi e interfaccia non cambiano. Se chiama la rete va aggiunto all'elenco chiuso di `scripts/check.mjs`.

Il prossimo previsto è eBay, con la sua API ufficiale: serve un account sviluppatore.

## Differenze dagli standard della cartella

- Ha dipendenze e una costruzione (G8): servono un database, la posta e l'interfaccia.
- `version.json` e `links.json` li serve l'app, perché il repository è privato (G7). Si cambiano senza una versione nuova con il workflow `server.yml`.
- Licenza «tutti i diritti riservati» invece di MIT (G8): il repository è privato e potrebbe diventare a pagamento.
