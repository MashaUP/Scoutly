# Cosa è provato e cosa no

Numeri del 23 dicembre 2026, versione 0.7.1, su Linux con Node 22.23.5 e 26.15.0 (stessi risultati). Tutte le prove usano servizi finti: nessuna apre Vinted, eBay, Subito, Wallapop, Telegram, Google, Meta, Resend, Brevo o un deposito S3 vero.

## Come si lanciano

```sh
npm test                 # controlli, traduzioni, lint, tipi, unità, integrazione
npm run build && npm run test:e2e    # nel browser, serve Chromium
TEST_DATABASE_URL=postgres://… npm run integrazione    # le stesse su PostgreSQL vero
CARICO_DATABASE_URL=postgres://… npm run carico        # misure, non prove: docs/ARCHITECTURE.md
```

`TEST_DATABASE_URL` e `CARICO_DATABASE_URL` devono essere un database solo per questo: ogni prova usa uno schema usa e getta, ma non rischiare quello vero.

## Risultati

| Gruppo | Superate | Cosa dimostra |
| --- | --- | --- |
| Unità: base | 12/12 | ore, intervallo a scelta, silenzio, cifratura, link firmati, configurazione |
| Unità: confronto | 19/19 | titoli in più lingue, scatole vuote, ricambi, accessori, altri modelli, prezzi, frasi del bot |
| Unità: ricerca avanzata | 24/24 | titolo, descrizione o entrambi, alternative, frase esatta, negazioni, priorità, regole per marketplace, schema, link di annunci |
| Unità: ricerca della 0.7.0 | 25/25 | `AND`/`OR`/`NOT`, nomi equivalenti, esclusioni, frasi come si parlano, distanza, prezzo flessibile, qualità, convenienza, nome da una foto |
| Unità: Vinted, eBay, Subito | 36/36 | link e filtri, lettura delle pagine con le forme viste sui siti, robots.txt, interfaccia ufficiale di eBay (dalla documentazione), email di Subito (forma dedotta) |
| Unità: gruppi Telegram, urgenti, Discord | 19/19 | messaggi di vendita (forma dedotta), quando un annuncio è urgente; Discord avvisa per la release e per gli errori, mai al caricamento |
| Integrazione: aggiornamento | 3/3 | un database della 0.5.0 e uno della 0.6.0 restano uguali riga per riga; chi era dentro resta dentro; le chiavi si aprono ancora; prima di aggiornare si fa una copia che si riapre; i vecchi avvisi email mai partiti si archiviano; ordine delle ricerche |
| Integrazione: avvio | 6/6 | dati dalla 0.1, due processi insieme, database in ritardo, configurazione sbagliata, traffico contato davvero |
| Integrazione: motore | 23/23 | punto di partenza, letture condivise, pausa tra le pagine, ribassi, riavvio a metà; circuito: si ferma, prova una volta, si richiude o raddoppia, `Retry-After` |
| Integrazione: marketplace | 28/28 | aggiornamento dalla 0.2.0; eBay con le chiavi e dalle pagine, Subito, descrizioni e «venduto» con i loro tetti, un blocco ferma solo il suo marketplace, gruppi, duplicati, esportazioni senza eBay |
| Integrazione: annunci | 17/17 | dalla frase alla ricerca, anteprima a vuoto, watchlist e link, note e stati, ribassi, storia, condivisioni e ricerche in comune, statistiche, diagnostica |
| Integrazione: avvisi | 27/27 | conferme, Telegram e gruppi, riepilogo oltre la soglia, limite all'ora, cadenza, silenzio, nessun doppione, falliti e rimandati, ricontrollo di quelli in ritardo |
| Integrazione: urgenti e gruppi Telegram | 13/13 | ripetizioni, messaggio fissato, «Visto»; accesso, scelta, lettura, uscita, errori |
| Integrazione: servizi esterni | 16/16 | Gmail via web, Resend, Brevo e WhatsApp con le forme delle documentazioni ufficiali; email dove l'SMTP è chiuso; posta inoltrata, anche una lettera scritta per bloccarla; notifiche del browser cifrate; lingua di chi riceve |
| Integrazione: conto | 14/14 | dispositivi, preferenze, cestino, esporta e importa, centro notifiche, codici a sei cifre |
| Integrazione: pannello | 22/22 | ruoli rotta per rotta, un riavvio non toglie il pannello all'unico gestore, verifica in due passaggi, persone, bandierine, manutenzione, comunicazioni, segnalazioni, sorveglianza, database che non risponde, consumi, `/health` e `/ready` |
| Integrazione: copie e turno | 8/8 | copia, ripristino in un database vuoto, cartella e S3 (firma con l'esempio di AWS), un solo lavoratore tra dieci |
| Integrazione: pagina e accesso | 19/19 | Google, ognuno vede solo il suo (tutte le porte, due conti), richieste cattive, cancellazione, report |
| **Unità e integrazione** | **331/331** | con PGlite, il database di casa |
| Integrazione su PostgreSQL 16 | 196/196 | il database del server |
| Nel browser (Chromium) | 97/97 | sotto |

Nel browser, con clic veri sulla pagina:

| Gruppo | Superate | Percorso |
| --- | --- | --- |
| Ricerca | 10/10 | accesso, barra, anteprima, ritocchi, attivazione, email, «+1» nel menu, «Non c'entra», dettaglio, modifica, link |
| Più marketplace | 15/15 | regole per eBay, link di Wallapop, duplica, gruppi, azioni insieme, storico, esportazione, etichette, pausa, chiavi di eBay, Subito con le email, link di Gmail |
| Cercare e seguire | 10/10 | frase, modelli, consigli, prova a vuoto, liste lunghe, azioni e stati su più annunci, esporta e togli, confronto, watchlist da un link, ribasso, X sugli avvisi non partiti, ricerca in comune, lista dei desideri |
| Conto | 11/11 | visita guidata, avvio, lingue e temi, dispositivi, verifica in due passaggi, guide, segnalazione, diagnostica, notifiche, cestino, esportazione |
| Pannello | 14/14 | chi è entrato con l'email sbagliata, verifica, marketplace sospeso e ripreso, segnalazione da capo a fine, persone, bandierine, manutenzione, comunicazione, copie, consumi, registri |
| Gruppi Telegram e urgenti | 6/6 | codice, password, scelta dei gruppi, fascia e scheda «Urgenti» |
| Ordine delle ricerche | 4/4 | frecce e tastiera, telefono |
| Canali | 9/9 | email con codice, Telegram, gruppo, notifiche, silenzio, ogni quanto guardare |
| Senza entrare | 5/5 | conferma dall'email, privacy, Google che dice di no, cancellazione |
| A casa | 6/6 | avvio senza accesso, bot dalla pagina, report, altri siti respinti |
| Schermi | 7/7 | 62 schermate da 320×640 a 3840×2160, chiaro e scuro: niente che esce di lato, niente errori nella console |

**Prove fatte a mano, una volta, il 23 dicembre:**

- **Tornare indietro:** le 114 prove d'integrazione della 0.6.0 passano sullo schema della 0.7.0, e la 0.6.0 si accende su un database già aggiornato.
- **Database che cade:** con PostgreSQL vero, spento prima dell'avvio e poi durante il lavoro. Scoutly aspetta, `/health` resta 200, `/ready` dice 503, e riprende da solo.
- **Difetti riprodotti:** «avvisi non partiti» e «Scheda video con scatola» falliscono sulla 0.6.0 e passano qui; il riavvio che toglie il pannello all'unico gestore e il messaggio di Discord al caricamento falliscono sulla 0.7.0 e passano qui.
- **Sul vero:** la 0.7.0 è andata online su Railway con «Wait for CI» acceso, dopo la CI verde su GitHub (13 minuti); `/health` ha risposto 0.7.0.
- **Carico:** 10, 100, 1.000 e 10.000 persone finte ([ARCHITECTURE.md](ARCHITECTURE.md#quanto-regge)).
- **Schermate** guardate in quattro lingue, chiaro e scuro, su telefono, tablet, computer e TV.

## Titoli veri

Il confronto è stato provato anche sui titoli letti su Vinted il 15 dicembre (non sono nel repository):

- «Terrorscape» fino a 60 €: 17 annunci che lo nominano, 6 avvisi, tutti giusti. Le 4 scatole vuote restano fuori.
- «iPhone 14» fino a 350 €: 68 annunci che lo nominano, 13 avvisi, nessuna cover e nessun altro modello. Uno costa 1 €: serve il prezzo minimo.

## Cosa NON è provato

| Cosa | Perché | Come si prova |
| --- | --- | --- |
| La 0.7.1 su Railway | si pubblica dopo la consegna (la 0.7.0 è online dal 23/12) | prova 1 |
| L'annuncio di una release su Discord | il webhook funziona (23/12), ma nessuna release è ancora uscita da quando c'è | prova 2 |
| Copie su un deposito S3 vero (Railway, R2) | serve un conto | prova 3 |
| Email via Gmail web, Resend, Brevo | servono i loro conti; forme dalle documentazioni | prova 4 |
| Vinted letto dal server a lungo | si vede solo in produzione | Gestione › Marketplace dopo due giorni |
| Subito letto dal server | da Railway rifiuta (403, 19/12) | non si insiste: email inoltrate |
| Forma vera delle email di Subito; link di conferma di Gmail | dedotte | prova 5 |
| eBay con chiavi vere oltre il «Collegato»; ricerca da una foto | forme dalla documentazione | prova 6 |
| Gruppi Telegram con un account vero | la libreria non ha mai parlato con Telegram | prova 7 |
| WhatsApp | a pagamento, servono i modelli approvati | dopo averli creati |
| Assistente esterno | serve un servizio a scelta | accendere la bandierina e scrivere una frase |
| Traduzioni | nessun madrelingua le ha rilette | farle leggere |
| Testi legali | nessun professionista li ha rivisti | [PRIVACY.md](PRIVACY.md) |
| Notifiche e urgenti su telefoni veri | provato in Chromium | prova 8 |
| Edge, Brave, Firefox, Safari, iPhone | provato solo Chromium | aprire la pagina e attivare le notifiche |
| Windows, Mac, Docker, Caddy, Oracle, Azure | nessuna macchina vera collegata | README e RELEASE |

## Prove dal vero, in quest'ordine

1. **Aggiornamento.** Prima crea il bucket e le sue variabili ([RELEASE.md](RELEASE.md), «Copie di sicurezza»), poi carica i file. `/health` dice 0.7.0, e in **Gestione › Copie di sicurezza** c'è una copia «Prima di un aggiornamento». Sei ancora dentro senza rientrare; ricerche, canali, eBay «Collegato», posta e preferiti ci sono; il riquadro degli avvisi non partiti è sparito. In **Gestione** collega la verifica in due passaggi e **salva i codici di riserva**.
2. **Discord.** Carica i file: non deve arrivare niente. Pubblica la release: arriva un messaggio solo, finito il workflow **Release**.
3. **Copie.** «Verifica» sulla copia fatta prima dell'aggiornamento: deve riaprirla e contare le righe. Poi «Fai una copia adesso».
4. **Email.** Collega Gmail per l'invio, «Mandami una prova», poi aggiungi un indirizzo nei canali.
5. **Subito.** Inoltra un avviso vero: l'annuncio compare in Alert. Se dice «Email di Subito che non so leggere», manda il report.
6. **eBay.** L'anteprima di «Terrorscape max 60» deve mostrare annunci che su eBay.it ci sono, con quel prezzo.
7. **Gruppi Telegram.** Registra l'app su my.telegram.org, collega l'account, scegli un gruppo dove puoi scrivere e scrivi «Vendo Prova Scoutly 10€» con una ricerca «Prova Scoutly»: entro 2 minuti arriva l'avviso.
8. **Urgenti sul telefono.** Una ricerca con «Avvisi urgenti», 2 volte ogni 5 minuti: messaggio fissato, ripetuto, fermato da «👀 Visto».
9. **Marketplace fermo.** Se Vinted finisce in pausa, la pagina deve dire quando riprende, e riprovare con una lettura sola.
10. **Tornare indietro.** Una volta, quando non serve a nessuno: *Rollback* su Railway, controllo, poi di nuovo avanti.

Dopo due giorni: gli avvisi arrivati sono giusti? Ne manca qualcuno che sul sito c'è? **Gestione › Marketplace** dice quante letture sono fallite.
