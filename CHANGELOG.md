# Novità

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
