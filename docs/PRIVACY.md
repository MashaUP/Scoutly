# Dati personali: registro tecnico

Bozza tecnica del 23 dicembre 2026, versione 0.7.0. Descrive cosa fa il codice, non è un parere legale. Le pagine `/privacy`, `/cookie` e `/termini` (testi in `src/web/legali`, quattro lingue) e questo registro vanno riletti da un professionista prima di aprire Scoutly a persone che non conosci.

## Prima di aprire al pubblico

Cose che il codice non può sapere e che servono per completare i documenti:

- [ ] **Titolare del trattamento:** nome o ragione sociale e indirizzo. Oggi le pagine dicono «chi gestisce questo Scoutly» e mostrano solo `SCOUTLY_CONTATTO`.
- [ ] **Accordi sul trattamento** (articolo 28 GDPR) con i fornitori usati davvero, e base per i trasferimenti fuori dall'Unione europea: vedi la tabella dei fornitori.
- [ ] **Regione del database e delle copie:** scegliere una regione europea e scriverla qui.
- [ ] **Basi giuridiche:** quelle indicate sotto sono una proposta.
- [ ] **Valutazione d'impatto:** da decidere con il professionista. Punti da portare: lettura di gruppi Telegram con l'account della persona; nessuna decisione automatica sulle persone.
- [ ] **Età minima:** le condizioni non la indicano.
- [ ] **Condizioni dei marketplace:** vedi «Rischi noti» in fondo.

## Trattamenti

| Trattamento | Dati | Perché | Base proposta | Dove |
| --- | --- | --- | --- | --- |
| Accesso | nome, email e identificativo dell'account Google; ultimo accesso; tipo di browser («Chrome su Windows») | far entrare la persona giusta | contratto | `utenti`, `sessioni` (del codice di sessione solo l'impronta) |
| Ricerche e annunci trovati | parole cercate, regole, orari, note, etichette, stati, watchlist | il servizio | contratto | `ricerche`, `riscontri`, `gruppi` |
| Avvisi | indirizzi email confermati, chat e gruppi Telegram, notifiche del browser, numero WhatsApp; registro dei messaggi mandati (senza testo) | avvisare dove la persona vuole | consenso, dato canale per canale | `canali`, `avvisi`, `invii`, `eventi`, `notifiche` |
| Gruppi Telegram (facoltativo) | accesso all'account Telegram, nome su Telegram, nomi dei gruppi scelti; dei messaggi solo quelli che corrispondono a una ricerca, senza autore | cercare anche lì | consenso | `telegram_account` (accesso cifrato), `telegram_chat`, `annunci` |
| Avvisi email di Subito (facoltativo) | le email che la persona inoltra | leggere gli annunci | consenso | casella Gmail di Scoutly; nel database solo quanti annunci c'erano |
| Supporto | testo della segnalazione, immagine e diagnostica scelte dalla persona | rispondere | contratto | `segnalazioni`, `segnalazioni_messaggi` |
| Sicurezza e funzionamento | errori tecnici senza dati personali, limiti contro gli abusi (in memoria), azioni di chi gestisce | tenere il servizio sicuro | legittimo interesse | `errori`, `registro_gestione` |
| Copie di sicurezza | tutto quello sopra, tranne sessioni e codici | poter ripristinare | legittimo interesse | file cifrato, nel posto scelto da chi gestisce |

**Annunci.** Titolo, prezzo, marca, taglia, condizione, luogo, foto, descrizione e link: su chi vende non si conserva niente, né nome, né numero, né profilo. Una descrizione scritta dal venditore può comunque contenere dati personali: si conserva come il resto dell'annuncio e sparisce con lui.

**Categorie particolari:** non sono chieste. Le parole cercate potrebbero rivelarle: chi gestisce vede quante ricerche ha una persona, mai cosa cerca.

## Quanto si conservano

Valori di serie. Chi gestisce li cambia in *Gestione › Conservazione*, entro limiti fissi; la pagina Privacy mostra quelli veri.

| Cosa | Giorni | Limiti |
| --- | --- | --- |
| Annunci non salvati, da quando il marketplace non li mostra più | 30, poi solo il numero | 7-180 |
| Annunci scartati dalle regole | 7 | 2-30 |
| Storico di prezzi e modifiche degli annunci non salvati | 180 | 30-730 |
| Ricerche nel cestino | 30 | 7-90 |
| Centro notifiche | 90 | 14-365 |
| Avvisi mandati | 90 | 14-365 |
| Segnalazioni chiuse | 365 | 30-730 |
| Errori tecnici | 30 | 7-90 |
| Registro del pannello | 730 | 180-1825 |
| Conto eliminato | 14 di ripensamento, o subito | fisso |
| Sessioni | 60 dall'ultimo uso | fisso |
| Letture e registro dei messaggi per i limiti | 30 e 35 | fisso |
| Storico delle modifiche alle ricerche | 730 | fisso |
| Email inoltrate da Subito, già lette | 7 | fisso |
| Dati di eBay con le chiavi ufficiali | 6 ore | licenza di eBay |
| Copie di sicurezza | le ultime 14 (`COPIE_TIENI`) | 1-365 |

Annunci salvati, seguiti o acquistati, ricerche, canali e preferenze restano finché la persona li toglie o elimina il conto. Un conto eliminato resta nelle copie finché queste non si rinnovano.

## Fornitori

La pagina Privacy nomina solo quelli che questo Scoutly usa davvero. Ricevono dati solo se la funzione è accesa.

| Fornitore | Cosa riceve | Quando | Dove è scritto |
| --- | --- | --- | --- |
| Hosting e database (nella produzione di Andrea: Railway) | tutto | sempre | scelto da chi gestisce |
| Google (accesso) | che la persona entra in Scoutly | sempre, online | `accesso.ts` |
| Telegram | testo degli avvisi, comandi al bot; per i gruppi, l'accesso con l'account della persona | se collegato | `avvisi/telegram.ts`, `fonti/telegram-gruppi.ts` |
| Google (Gmail) | email mandate e avvisi di Subito inoltrati | se collegato | `avvisi/email.ts`, `email-web.ts`, `motore/posta.ts` |
| Resend o Brevo | indirizzo e testo delle email | se scelto | `avvisi/email-web.ts` |
| Meta (WhatsApp Cloud API) | numero e testo degli avvisi | se acceso | `avvisi/whatsapp.ts` |
| Google, Mozilla, Apple, Microsoft (notifiche del browser) | un messaggio cifrato | se la persona le accende | `avvisi/push.ts` |
| Deposito S3 delle copie | un file cifrato che non può aprire | se configurato | `gestione/s3.ts` |
| Assistente esterno | la frase scritta in «Dillo a parole», senza nome né email | se acceso | `fonti/assistente.ts` |
| Marketplace | parole e filtri cercati, senza sapere chi cerca; con la ricerca da foto, eBay riceve la foto | sempre | `fonti/` |

I marketplace vedono anche l'indirizzo IP di chi guarda le foto degli annunci, come per qualsiasi immagine sul web: la pagina non manda la provenienza (`Referrer-Policy`). Discord riceve solo notizie sulle versioni dalle GitHub Actions, nessun dato delle persone.

## Diritti delle persone

| Diritto | Come |
| --- | --- |
| Accesso e portabilità | *Impostazioni › Account › Scarica i tuoi dati*: un file JSON che si può rimettere in un altro Scoutly |
| Rettifica | dalle Impostazioni |
| Cancellazione | «Cancella il mio conto»: tutto si ferma subito, accessi esterni chiusi, eliminazione dopo 14 giorni o immediata |
| Revoca del consenso | canale per canale dalle Impostazioni; link per disiscriversi in ogni email, «STOP» su WhatsApp, bloccare il bot su Telegram |
| Opposizione, limitazione | a mano: chi gestisce può sospendere un conto da *Gestione › Persone* |

## Misure

Accessi ai servizi, chiavi e copie cifrati (AES-256-GCM); codici di sessione, inviti e codici di riserva conservati come impronta; isolamento tra utenti provato su ogni rotta; verifica in due passaggi per chi gestisce; nessuna funzione per entrare nel conto di un altro; registro delle azioni di chi gestisce; nessun dato personale nei registri tecnici e nei report. Dettagli in [SECURITY.md](../SECURITY.md).

**Se succede una violazione:** isolare (spegnere il servizio, revocare le chiavi dei servizi collegati, cambiare `SCOUTLY_CHIAVE` solo dopo aver salvato una copia: con quella nuova i collegamenti vanno rifatti), capire quali tabelle sono state lette, decidere con un professionista la notifica al Garante, che va fatta entro 72 ore da quando lo si sa se c'è un rischio per le persone.

## Rischi noti

- Le condizioni di Vinted, Subito ed eBay vietano i programmi automatici senza permesso, e il robots.txt di eBay chiude la pagina dei risultati: [SITE_NOTES.md](SITE_NOTES.md). Con le chiavi ufficiali eBay si legge in modo permesso.
- Le foto degli annunci si mostrano dai server dei marketplace, non si copiano.
- «Bacheca pubblica» delle occasioni: non realizzata, perché pubblicherebbe titoli e foto di altri siti.
- Pagamenti: spenti. Attivarli cambia obblighi fiscali, contrattuali e di informazione ai consumatori: prima un commercialista e un legale.
