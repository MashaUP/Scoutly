# Novità

## 0.7.1 (23 dicembre 2026)

Correzioni (PATCH). Nessuna migrazione e nessuna variabile nuova: il database resta quello della 0.7.0.

**Corretto: Discord avvisava al caricamento dei file.** Sintomo: a ogni caricamento su `main` arrivavano due messaggi, «pubblicazione in corso» e poi «è online», prima della release. Causa: il workflow `discord.yml` partiva al push e a ogni deployment riuscito. Correzione: l'annuncio è uno solo e lo manda `release.yml` quando la release è pubblicata, finite le prove. Al caricamento Discord tace; resta un messaggio se un workflow o un deployment fallisce. La variabile `SCOUTLY_URL` su GitHub non serve più.

**Corretto: un riavvio poteva togliere «Gestione» all'unico gestore.** Sintomo: il pannello spariva e nessuno poteva più aprirlo. Causa: dalla 0.7.0 i ruoli si ricontrollano a ogni avvio, e con `SCOUTLY_GESTORI` vuota, o con dentro un'email senza account, chi gestiva diventava una persona come le altre. Correzione: finché non c'è un altro gestore che può entrare, chi gestiva resta gestore, anche uscendo e rientrando; nei registri del server un avviso dice cosa sistemare.

**Migliorato**
- Chi apriva `/gestione` senza esserne gestore leggeva «Pagina non trovata». Adesso legge con quale email è entrato, può cambiare account e sa quale variabile controllare. Sul server di Andrea era questo: in `SCOUTLY_GESTORI` c'era un'altra sua email.
- «Gestione» si apre anche dalle Impostazioni, dove stava fino alla 0.6.0.

**Documenti:** `SCOUTLY_GESTORI` accetta più email, separate da una virgola; il Bucket di Railway costa circa 0,015 $ al mese, perché si paga sempre un gigabyte intero; alla fine della prova gratuita di Railway i servizi si fermano.

## 0.7.0 (23 dicembre 2026)

Funzioni nuove, compatibili (MINOR). Migrazione 005: aggiunge tabelle, colonne e indici, non toglie e non riscrive niente. Ricerche, canali, chiavi, preferiti, impostazioni e accessi restano: due test partono da un database della 0.5.0 e della 0.6.0 e confrontano riga per riga, e chi era dentro resta dentro. **Tornare alla 0.6.0 si può:** le sue 114 prove d'integrazione passano sul database della 0.7.0 (`docs/RELEASE.md`). Nessuna dipendenza nuova.

**Cercare**
- Una frase, un link, una lista di desideri, un modello o una foto (con le chiavi di eBay) riempiono il modulo. `AND`, `OR`, `NOT`, nomi equivalenti, marche e tipi da escludere, prezzo flessibile, distanza da un comune.
- L'anteprima è una prova a vuoto con i numeri veri, e dice se la ricerca è troppo generica o troppo stretta, con i consigli da applicare.
- Ricerche preferite, con priorità, archivio e cestino; in comune con altre persone o condivise con un link.

**Annunci**
- Watchlist, anche da un link senza ricerca. Storia di prezzi, titolo, descrizione, foto e disponibilità; avviso se scende di prezzo o non c'è più.
- Note, stati, archivio, confronto fino a quattro annunci, voto di convenienza sui prezzi trovati (mai eBay), lo stesso oggetto su altri marketplace.
- Azioni su più annunci insieme: confronta, salva, cambia lo stato, archivia, scarta, togli (con conferma), esporta. Esportazione anche in JSON.

**Avvisi**
- Subito, ogni ora, ogni tre ore o una volta al giorno; solo prezzi bassi, se vuoi. Con tanti annunci insieme parte un messaggio solo, e c'è un limite all'ora.
- Centro notifiche dentro Scoutly. Email via web (Gmail, Resend, Brevo) dove l'SMTP è chiuso. WhatsApp con l'interfaccia ufficiale di Meta, spento finché chi gestisce non lo accende.
- Prima di mandare un avviso in ritardo si ricontrolla l'annuncio: se è venduto non parte.

**Interfaccia**
- Italiano, inglese, francese e tedesco, anche negli avvisi, nelle guide e nelle esportazioni. Tema chiaro, scuro o come il dispositivo. Riquadri della dashboard a scelta.
- Avvio guidato, 18 guide, diagnostica del conto, segnalazioni con codice e risposta, pagina delle novità.
- Pagine nuove per errori, sessione scaduta, senza rete, manutenzione.

**Per chi gestisce** (`/gestione`, anche `/admin`)
- Panoramica, segnalazioni, marketplace, persone, funzioni e manutenzione programmata, comunicazioni, collegamenti, copie, consumi, registri, conservazione. Tre ruoli, verifica in due passaggi, registro di ogni azione. Non mostra mai cosa cerca una persona.
- `INITIAL_ADMIN_EMAIL`, oltre a `SCOUTLY_GESTORI`, indica il primo gestore.
- Copie di sicurezza cifrate, automatiche, fatte anche prima di ogni aggiornamento del database e provate una volta alla settimana ripristinandole altrove. Finché non scegli un posto (cartella o deposito S3) restano spente, e il pannello dice come accenderle.
- Avvisi su Discord dalle GitHub Actions per release, versioni, deployment ed errori (`DISCORD_WEBHOOK_URL`).

**Sotto**
- Ogni marketplace ha un circuito: rifiutata una lettura si ferma 12 ore, poi riprova con una sola; se fallisce aspetta il doppio, fino a una settimana. Prima, al terzo rifiuto in sette giorni, ripartiva solo a mano.
- Un processo solo legge e avvisa, anche quando un deploy ne tiene accesi due.
- `/health` e `/ready`. Se il database è in ritardo all'avvio, o cade, Scoutly aspetta, avvisa chi gestisce su Telegram e riprende da solo.
- `npm run lingue`, `npm run ripristina`, `npm run carico`.

**Corretto: «41 avvisi non sono partiti».** Sintomo: la dashboard mostrava decine di avvisi falliti a chi entrava con Google, e la X non li toglieva. Causa: a ogni persona nuova si attivava l'avviso via email, ma quel server (Railway) non può spedire via SMTP: ogni annuncio diventava un avviso fallito. In più la chiusura del riquadro non si salvava. Correzione: se il server non può spedire non si accumula niente e la persona lo sa una volta; i vecchi avvisi di questo tipo si archiviano con l'aggiornamento (gli annunci sono sempre rimasti in Alert); la X resta, e il riquadro torna solo per un avviso fallito dopo. Riprodotto sulla 0.6.0.

**Corretto: «Scheda video con scatola» scartata come scatola vuota.** Causa: il confronto riduce le parole alla radice, e «video» diventava «vide», che in francese vuol dire vuoto. Ora le parole di «vuoto» si confrontano intere. Riprodotto sulla 0.6.0.

**Corretto: con Docker molte variabili non arrivavano a Scoutly.** Sintomo: chiavi di eBay, app Telegram, ritmi di eBay e Subito e `GMAIL_SOLO_LETTURA` scritti in `.env` non avevano effetto. Causa: `deploy/compose.yml` non le passava ai contenitori. Ora le passa tutte e `npm run check` si ferma se ne manca una. Railway non era toccato.

**Corretto: pagine lente con tante persone.** Il calcolo del ritmo rileggeva tutte le ricerche a ogni apertura della dashboard: 1,2 secondi con 10.000 persone finte, ora 0,07. Aggiunti gli indici mancanti.

**Sicurezza:** una lettera con l'HTML annidato apposta, mandata alla casella di Scoutly, poteva rallentarne la lettura (`domutils`, dipendenza di `mailparser`, segnalata da `npm audit`). Ora quella parte della libreria non si usa, e una lettera che non si apre non ferma le altre.

**Cambiato:** «Gestione» ora è una voce del menu con le sue sezioni; i collegamenti sono in «Gestione › Collegamenti». «Preferiti» si chiama «Watchlist». Una ricerca eliminata va nel cestino per 30 giorni.

**Non provato sul vero:** Gmail via web, Resend, Brevo, WhatsApp, deposito S3, ricerca da una foto, assistente esterno, workflow di Discord (forme dalle documentazioni ufficiali, provate con servizi finti); traduzioni non riviste da madrelingua; testi legali non rivisti da un professionista. Restano aperti quelli della 0.6.0: gruppi Telegram con un account vero, urgenti su telefoni veri.

## 0.6.0 (19 dicembre 2026)

Funzioni nuove, compatibili (MINOR). Migrazione 004: aggiunge colonne con valori di serie e tabelle nuove, non cambia i dati che ci sono. Chiavi, codici, canali, posta, ricerche e preferiti restano: c'è un test che parte da un database della 0.5.0 e li confronta riga per riga. Su Railway non va toccato niente: stesso database, stessa `SCOUTLY_CHIAVE`.

- **Gruppi Telegram.** In «Impostazioni › Marketplace › Gruppi Telegram» colleghi il tuo account (numero, codice dall'app Telegram, eventuale password della verifica in due passaggi) e scegli i gruppi e i canali, anche privati purché tu ci sia. Scoutly li legge ogni 2 minuti con le ricerche che hanno Telegram tra i marketplace («Cerca nei gruppi con tutte le ricerche attive» lo aggiunge a tutte, con la riga nella storia). Solo i messaggi che arrivano dopo la scelta: niente raffica per quelli vecchi.
  - Dai messaggi: salta «cerco» e «compro»; nei gruppi vuole un segno di vendita (prezzo in euro, «vendo», «spedizione»…), nei canali no; una lista con un prezzo per riga diventa un annuncio per riga; spedizione e totale non sono giochi. Il link porta al messaggio (`t.me/…`); i gruppi piccoli non hanno link ai messaggi e aprono la chat.
  - Si salva solo quello che corrisponde a una ricerca (testo e link, niente autore). Il numero di telefono e la password non si salvano; l'accesso sì, cifrato. «Scollega» lo chiude anche su Telegram, e così «Cancella il mio account».
  - Accesso chiuso da Telegram: «Accesso da rifare», i gruppi restano e si riparte da dove ci si era fermati. Telegram chiede di aspettare: si aspetta. Un gruppo da cui sei uscito: errore suo, gli altri continuano.
  - Serve un'app registrata una volta da chi gestisce Scoutly su my.telegram.org: «Gestione › App Telegram per i gruppi», oppure `TELEGRAM_APP_ID` e `TELEGRAM_APP_HASH` (`docs/RELEASE.md`, passo 6d). Ritmo: `TELEGRAM_GRUPPI_OGNI_SEC` (di serie 120, minimo 60).
  - **Dipendenza nuova dichiarata (G8):** `teleproto` 1.237.0, licenza MIT, 11 pacchetti, circa 8 MB, versione bloccata. È il seguito mantenuto di GramJS: GramJS (`telegram`) è archiviata dai suoi autori da luglio 2026, con l'ultima versione di febbraio 2025, e rimanda a teleproto. Si carica solo se l'app Telegram è registrata; `npm run check` vieta di usarla fuori da `src/server/fonti/telegram-gruppi.ts`. Rischio: progetto giovane, un solo autore.
- **Avvisi urgenti.** Nel modulo della ricerca, «Avvisi urgenti»: ogni annuncio, oppure solo se contiene certe parole, costa al massimo una cifra o è a prezzo basso (sotto il 75% della mediana degli ultimi 60 giorni, mai eBay); servono tutte le condizioni o ne basta una; da 1 a 10 invii, ogni 1-60 minuti.
  - Passano le ore di silenzio e la pausa degli avvisi, vanno prima degli altri e da soli, e si ripetono finché non li vedi: aprirli in Scoutly, «👀 Visto» in Telegram, «Salva» o «Non c'entra» li fermano.
  - Come si vedono: 🚨 e «URGENTE (1 di 3)» in testa; su Telegram il primo messaggio si fissa in cima alla chat e si stacca quando l'hai visto (o dopo 3 giorni); email subito e da sola, oggetto «🚨 URGENTE»; notifica del browser che resta sullo schermo e vibra, con priorità alta; nella pagina 🚨 nel titolo della scheda del browser, una fascia «Guardali», l'etichetta «🚨 Urgente» e la scheda «Urgenti» negli Alert.
  - Le email non si ripetono: una sola, subito.
- **Ricerche in ordine.** «Riordina» nella pagina Ricerche: frecce su e giù per ogni ricerca, anche con la tastiera, dentro il suo gruppo. Le ricerche nuove vanno in cima. Chi aggiorna trova le attive prima, dalla più recente.
- **Subito con le email quando le pagine sono rifiutate.** Se il server non può leggere le pagine ma gli avvisi email arrivano, la riga di Subito dice «Legge gli avvisi email… · le pagine le rifiuta questo server» ed è «Attivo»; la guida alle email diventa «Consigliato».
- **Il report** dice anche lo stato di eBay (accesso, chiavi, codice di verifica: sì o no), di Subito (pagine e posta) e dei gruppi Telegram (quanti, mai nomi o numeri).

**Corretto: il codice di verifica di eBay spariva appena salvato.** Sintomo: dopo «Salva solo il codice» la pagina diceva solo «Il codice di verifica è già salvato», senza modo di rivederlo o copiarlo per il portale di eBay. Causa: la pagina cancellava il codice al salvataggio, e il server, giustamente, non lo rimanda. Correzione: il codice resta visibile con «Copia il codice» finché resti nella pagina; dopo, «Cambia il codice» ne crea uno nuovo da salvare e da mettere anche su eBay. Il test end-to-end falliva sulla 0.5.0 e passa ora.

**Corretto: la conferma dell'inoltro di Gmail non compariva.** Sintomo: nel riquadro degli avvisi email di Subito il passo 4 restava in attesa del codice. Causa: Gmail ora manda un link di conferma invece di un codice, e Scoutly cercava solo il codice. Correzione: se la lettera contiene un link di Gmail (solo `mail.google.com` o `mail-settings.google.com`), la pagina mostra «Apri il link di conferma». Test end-to-end: falliva sulla 0.5.0, passa ora. La forma del link è dedotta.

**Corretto: il report non diceva niente di eBay e Subito.** Sintomo: «Copia il report» mostrava solo Vinted. Causa: il report aveva una voce sola, per Vinted; eBay e Subito sono arrivati dopo e non erano stati aggiunti. Correzione: una voce per ogni marketplace letto. Test d'integrazione: falliva sulla 0.5.0, passa ora.

**Corretto: «Apri su Vinted» su ogni annuncio dopo «Salva» in Telegram.** Sintomo: su un avviso di eBay o Subito, premendo «☆ Salva» o «Non c'entra», il primo pulsante diventava «Apri su Vinted» (il link restava giusto). Causa: il bot ridisegnava i pulsanti con una scritta fissa, rimasta da quando c'era solo Vinted. Correzione: usa il nome del marketplace dell'annuncio. Test d'integrazione: falliva sulla 0.5.0, passa ora.

**Non provato sul vero:** l'accesso a Telegram e la lettura dei gruppi con un account vero (la libreria non ha mai parlato con Telegram: tutto il resto è provato con un Telegram finto); la forma dei messaggi di vendita nei gruppi (dedotta); il link di conferma di Gmail (dedotto); notifica fissata, vibrazione e priorità alta su telefoni veri.

## 0.5.0 (19 dicembre 2026)

Funzione nuova, compatibile (MINOR). Nessuna migrazione nuova.

- **Subito senza collegare niente.** Scoutly legge la pagina pubblica dei risultati di subito.it come fa con Vinted ed eBay: si presenta con il suo nome, senza cookie, almeno 20 secondi tra una pagina e l'altra (di serie 30), al massimo 1.000 al giorno, la prima pagina di ogni ricerca, dai più recenti. La descrizione arriva insieme ai risultati, quindi «nel titolo e nella descrizione» vale anche per Subito. La pagina dell'annuncio si apre solo per ricontrollare i preferiti, al massimo 150 al giorno: se Subito risponde 410, l'annuncio è «Rimosso». Su 403, 429 o una verifica si ferma fino al giorno dopo, e gli altri marketplace vanno avanti.
- **robots.txt:** quello di Subito permette la pagina dei risultati e chiude le pagine successive. Scoutly lo legge una volta al giorno e lo rispetta. Il commento in testa al file vieta l'accesso automatico: rischio accettato come per Vinted.
- **Avvisi email di Subito facoltativi.** Chi li inoltra può continuare: lo stesso annuncio arrivato dalla pagina e dall'email resta uno solo. Lo stato della casella di posta non ferma più Subito.
- **eBay con le chiavi dopo un blocco delle pagine.** Salvare le chiavi in «Gestione › eBay» fa ripartire eBay subito con l'interfaccia ufficiale, anche se le pagine del sito l'avevano fermato fino al giorno dopo. Il codice lo faceva già; ora c'è un test.
- **CSP:** le foto di Subito arrivano solo da `images.sbito.it`, l'unico indirizzo aggiunto.
- **Valori di serie di Subito:** 30 secondi tra due letture, 1.000 letture al giorno, 150 pagine di annunci al giorno e 4 per giro (`SUBITO_*` in `.env.esempio`).
- **Testi:** nella ricerca Subito mostra l'ultimo controllo come gli altri; la privacy dice che degli annunci si conservano anche descrizione e luogo (succedeva già per Vinted ed eBay).

**Corretto: un test end-to-end falliva a volte su GitHub.** Sintomo: «ricerca globale: testo, marketplace, ordine; esportazione senza eBay» falliva su GitHub Actions (`1 !== 0`) e passava in locale. Causa: il test contava le schede subito dopo aver scritto nel filtro, prima che la lista si aggiornasse; sulla macchina di GitHub, più lenta, vedeva ancora la lista vecchia. Correzione: il test aspetta che l'indirizzo e la lista cambino. Riprodotto rallentando il processore di 25 volte: il test vecchio falliva 2 volte su 3, quello nuovo è passato 3 su 3. Scoutly funzionava: era sbagliato solo il test.

**Non provato sul vero:** letture di Subito dal server di Railway (decide Subito); la pagina di verifica di Subito e il «venduto» nella pagina dell'annuncio (forme dedotte: Scoutly si basa sul 410 e sulla disponibilità nel JSON-LD).

## 0.4.0 (18 dicembre 2026)

Funzione nuova, compatibile (MINOR). La 0.3.0 non è stata pubblicata: chi aggiorna dalla 0.2.0 trova le sue novità nella sezione sotto. Nessuna migrazione nuova.

- **eBay senza collegare niente.** Scoutly legge la pagina pubblica dei risultati di eBay.it come fa con Vinted: si presenta con il suo nome, senza cookie, almeno 20 secondi tra una pagina e l'altra (di serie 30), al massimo 1.000 al giorno. Per la descrizione e per ricontrollare i preferiti apre la pagina dell'annuncio, al massimo 150 al giorno. Su 403, 429 o una verifica si ferma fino al giorno dopo, e Vinted va avanti.
- **robots.txt:** quello di eBay chiude ai programmi la pagina dei risultati, e le condizioni di eBay vietano l'accesso automatico. Per eBay Scoutly non lo legge (scelta di Andrea, 18/12). Per Vinted continua a rispettarlo.
- **Chiavi ufficiali facoltative.** Se ci sono, Scoutly usa l'interfaccia ufficiale con le regole della sua licenza (dati per 6 ore). Senza chiavi legge le pagine, e la pulizia dopo 6 ore non serve. Gli annunci di eBay restano comunque fuori da statistiche ed esportazioni.
- **Valori di serie di eBay:** 30 secondi tra due letture, 1.000 letture al giorno, 150 pagine di annunci al giorno e 4 per giro (`EBAY_*` in `.env.esempio`).
- `npm run prova:ebay -- terrorscape max 60` (e `deploy/prova-ebay.sh`): una lettura sola, per sapere se da un server eBay si legge.
- **Corretto:** senza chiavi, il messaggio diceva di metterle in «Impostazioni › Marketplace», ma stanno in «Gestione». Ora senza chiavi non manca niente.

**Non provato sul vero:** letture dal server di Railway (decide eBay); la pagina di verifica e le inserzioni finite (forme dedotte); il parametro della spedizione gratuita (`LH_FS`, dedotto: Scoutly controlla anche la spedizione scritta sulla carta).

## 0.3.0 (18 dicembre 2026, non pubblicata)

Funzioni nuove, compatibili con i dati di prima (MINOR). Ricerche, annunci e storico restano: la migrazione 003 aggiunge solo tabelle e colonne, e le ricerche della 0.2.0 passano allo schema 2 con i valori di serie (stesso comportamento di prima).

**Marketplace**
- **eBay** con l'interfaccia ufficiale (Browse API), con le chiavi gratuite di produzione: in *Impostazioni > Gestione* oppure con le variabili `EBAY_*`. Filtri: prezzo, asta o «Compralo subito», nuovo o usato, oggetti in Italia, spedizione gratuita, parole anche nella descrizione. Non ancora provato con chiavi vere.
- **Wallapop** come link pronto: Scoutly non lo legge (nessuna interfaccia pubblica), prepara la ricerca con nome e prezzo. Il link è nella ricerca e nel riepilogo del giorno.
- **Subito** resta con gli avvisi email inoltrati. Se il server non può spedire email (su Railway i piani Free, Trial e Hobby bloccano SMTP), Gmail si collega in sola lettura.
- Ogni marketplace ha uno stato (attivo, in pausa, sta controllando, temporaneamente non disponibile, errore di connessione, accesso da rifare, non configurato, solo link) e l'ultimo controllo. Se uno si ferma, gli altri vanno avanti.

**Ricerche**
- Regole per marketplace sopra quelle comuni: prezzo minimo e massimo, dove cercare le parole, ogni quanto guardare, avvisi accesi o spenti; per eBay anche tipo di vendita, condizione, paese e spedizione gratuita.
- Dove cercare: solo nel titolo (come prima), nel titolo e nella descrizione, solo nella descrizione. Su Vinted la descrizione si legge aprendo l'annuncio, con un tetto suo (150 al giorno, 4 per giro) e solo con le letture avanzate.
- Parole alternative (basta una), frase esatta, interruttori per errori di battitura e per plurali e traduzioni. Le escluse valgono anche nella descrizione, ma «senza espansioni» non esclude.
- Si può partire dal link di un annuncio di Vinted, Subito, Wallapop o eBay: il nome si prende dall'indirizzo.
- Modulo a sezioni con il riepilogo delle regole; l'anteprima conta per marketplace.
- Modifica, duplica (la copia nasce in pausa), gruppi, azioni su più ricerche insieme (pausa, ripresa, gruppo, avvisi, eliminazione) e storico delle modifiche.

**Annunci**
- Priorità alta, media o bassa, con il motivo, nelle schede e negli avvisi.
- Ignora, «Segna come acquistato» ed etichette (Interessante, Da valutare, Da acquistare, Da confrontare o tue), con le viste Ignorati e Acquistati.
- «Venduto o chiuso», «Rimosso» o «Riservato» solo quando il marketplace lo dice: si controlla sui preferiti e sugli annunci aperti per la descrizione.
- Storico dei prezzi, confronto tra marketplace, «forse ripubblicato» e «prezzo basso» (al massimo il 75% della mediana di almeno 8 annunci della stessa ricerca, negli ultimi 60 giorni).
- In *Alert* si cerca in tutti gli annunci: testo, ricerca, marketplace, gruppo, priorità, stato, etichetta, prezzo, ordine. I filtri restano nell'indirizzo.
- Esportazione in CSV o Excel (.xlsx), senza gli annunci di eBay.

**Avvisi**
- Spenti per una ricerca o per un marketplace: gli annunci si salvano lo stesso.
- Pausa per un'ora, fino a domattina, per tre giorni o fino a una data (al massimo 30 giorni).
- Riepilogo del giorno all'ora scelta. I ribassi dei preferiti avvisano ogni volta che il prezzo scende.

**Dashboard e statistiche:** stato del sistema e dei marketplace, prezzi e gruppi. eBay resta fuori da statistiche, confronti, «prezzo basso» ed esportazioni, come chiede la sua licenza.

**Comportamenti che cambiano**
- Una ricerca con eBay ora è accettata (prima era rifiutata).
- L'esportazione dei dati personali in JSON passa allo schema 2.
- Su Vinted le pagine degli annunci aperte per la descrizione contano nelle letture del giorno, con un tetto loro.
- Le foto di eBay arrivano solo da `*.ebayimg.com`, l'unico indirizzo aggiunto alla CSP.

**Licenza di eBay:** dati di eBay cancellati dopo 6 ore (resta il link), nessun dato dei venditori, indirizzo per le notifiche di cancellazione degli account (`/api/ebay/notifiche`) con il codice di verifica.

**Non provato sul vero:** eBay con chiavi vere; descrizioni e «venduto» di Vinted dal server (pagina misurata il 18/12, il venduto è dedotto); Gmail in sola lettura su Railway; riepilogo e pausa su canali veri.

## 0.2.0 (16 dicembre 2026)

Funzione nuova, compatibile con i dati di prima (MINOR).

- **Ogni quanto guardare.** In *Impostazioni > Orari*, o dentro una singola ricerca: ogni 5, 15, 30 o 60 minuti, oppure un numero tuo da 5 a 240. Vale dentro le ore scelte. Chi aggiorna resta a ogni ora, come prima.
- Sotto la scelta si legge cosa vuol dire («Ogni 15 minuti, dalle 7:00 all'1:45») e quante letture fa al giorno. Sotto i 15 minuti compare un avviso: più spesso si guarda, più è facile che Vinted rifiuti.
- Il tetto di 1.000 letture al giorno resta. Se le ricerche ne chiedono di più, rallentano solo quelle più fitte, e la pagina lo dice. 50 letture restano libere per le anteprime.
- Con giri fitti le email restano raccolte: al massimo una all'ora per indirizzo. Telegram e notifiche del browser restano immediati.
- Nel modulo «Orari solo per questa ricerca» si capisce meglio: prima, da spento, mostrava tutte le ore una per una.

## 0.1.1 (16 dicembre 2026)

Correzione (PATCH): avvisi su Telegram quando ne escono tanti insieme.

- **Sintomo:** se Telegram rispondeva quattro volte di fila «troppi messaggi», l'avviso andava perso. **Causa:** quel rifiuto contava come un guasto. **Correzione:** Scoutly aspetta quanto chiede Telegram e non consuma i tentativi.
- **Sintomo:** durante l'attesa gli avvisi nuovi partivano lo stesso, allungando il blocco. **Causa:** l'attesa valeva per i singoli avvisi, non per la chat. **Correzione:** tace tutta la chat, le altre vanno avanti.
- **Sintomo:** l'anteprima chiesta al bot poteva restare ferma su «Guardo su Vinted…». **Correzione:** arriva quando Telegram torna disponibile.
- I messaggi nella stessa chat ora sono distanziati: 1,1 secondi, 3,1 nei gruppi. Le chat vanno in parallelo.
- Se Scoutly si spegne a metà di una fila, il resto parte subito alla riapertura.

## 0.1.0 (15 dicembre 2026)

Prima versione. È una 0.x perché la lettura di Vinted da un server, Telegram, la posta e l'accesso con Google non sono ancora stati provati sul vero.

- Ricerche su Vinted senza account, nelle fasce orarie scelte: per nome, per categoria o da un link con i filtri.
- Anteprima prima di attivare: risultati individuati, corrispondenze precise, parziali ed esclusi, con il motivo di ognuno.
- Menu delle ricerche nella barra in alto, con «+N» quando esce qualcosa di nuovo.
- Avvisi su Telegram, in un gruppo Telegram, via email a più indirizzi confermati e nel browser. Ore di silenzio.
- Ricerche create scrivendo al bot di Telegram.
- «Non c'entra» nell'app, su Telegram, nelle email e nelle notifiche: propone la parola da escludere.
- Avviso quando un annuncio già visto scende sotto il prezzo massimo.
- Subito tramite i suoi avvisi email inoltrati. La forma delle email è dedotta: va completata con una vera.
- Dashboard, Alert, Preferiti, Analytics e Impostazioni nello stile del mockup.
- Prova sul proprio computer con un doppio clic, oppure online con accesso Google.
