import type { Guide } from './indice.ts';

const guide: Guide = {
  introduzione: {
    titolo: 'Come funziona Scoutly', sunto: 'Dici una volta cosa cerchi; Scoutly controlla i marketplace al posto tuo e ti scrive solo per gli annunci giusti.',
    passi: ['Scrivi cosa cerchi nella barra in alto, oppure premi «Nuova ricerca».', 'Scegli i marketplace, il prezzo massimo e le parole da escludere.', 'Guarda l\'anteprima: sono annunci veri, letti adesso.', 'Attiva la ricerca. Da quel momento gira sul server, anche a pagina chiusa e a telefono spento.', 'Collega Telegram, le notifiche del browser o un\'email in Impostazioni › Avvisi, e manda una prova.', 'Gli annunci trovati restano in «Alert»; quelli che ti interessano mettili nella watchlist con «Salva».'],
    errori: [['Ho attivato una ricerca e non arriva niente', 'Ti avviso solo per gli annunci usciti dopo l\'attivazione. Quelli che c\'erano già li vedi nella pagina della ricerca.'], ['Voglio rivedere la visita iniziale', 'Impostazioni › Account › «Ricomincia l\'avvio guidato».']],
  },
  creare: {
    titolo: 'Creare una ricerca', sunto: 'Il nome che scrive chi vende conta più di tutto. Il resto serve a togliere quello che non c\'entra.',
    passi: ['In «Cosa cerchi» scrivi marca e modello, come lo scriverebbe chi vende: «Nintendo Switch OLED».', 'In «Altri nomi» aggiungi il titolo in un\'altra lingua o la sigla. I nomi equivalenti più comuni li conosco già.', 'Nelle parole da escludere metti quello che arriva per sbaglio: «cerco», «per ricambi», «cover».', '«Parole alternative» e gli altri gruppi vogliono dire «almeno una tra». In una riga: Nintendo Switch AND (OLED OR versione bianca) NOT rotto.', 'Metti il prezzo massimo. «Se costa poco di più» lascia passare chi lo supera di qualche punto, dicendolo.', 'Se ti serve vicino, scegli un comune e una distanza.', 'Premi «Anteprima risultati», leggi l\'indicatore e attiva.'],
    errori: [['L\'indicatore dice «Troppo generica»', 'Aggiungi il modello al nome, un prezzo massimo o una parola obbligatoria.'], ['L\'indicatore dice «Troppo restrittiva»', 'Sotto c\'è la regola che scarta di più, con un tocco per allentarla.'], ['AND e OR non funzionano', 'Gli operatori vanno in maiuscolo, e un «NOT» non può stare dentro un «OR».']],
  },
  multi: {
    titolo: 'Cercare su più marketplace', sunto: 'La stessa ricerca può girare su Vinted, eBay, Subito e nei tuoi gruppi Telegram, con regole diverse per ognuno.',
    passi: ['Nella ricerca, alla sezione «Marketplace», accendi quelli che vuoi.', 'Apri «Regole per…» per dare a uno un prezzo, un intervallo o avvisi suoi.', 'In Impostazioni › Marketplace vedi per ognuno stato, ultimo e prossimo controllo, letture riuscite e fallite.', 'Lo stesso oggetto trovato in due posti compare nel dettaglio come «Forse lo stesso oggetto altrove».'],
    errori: [['Un marketplace è fermo', 'Gli altri continuano. La riga dice perché e quando riprova da solo.'], ['Vedo prezzi in sterline o dollari', 'Resta la valuta originale dell\'annuncio: Scoutly non converte.']],
  },
  vinted: {
    titolo: 'Vinted', sunto: 'Si legge da solo, senza il tuo account: Scoutly apre la pagina pubblica dei risultati, con calma.',
    passi: ['Scegli Vinted nella ricerca: non c\'è niente da collegare.', 'Per marca, taglia e colore, imposta i filtri su vinted.it, copia l\'indirizzo della pagina e incollalo in «Link Vinted».', 'Se cerchi una parola nella descrizione, scegli «Titolo e descrizione»: apro l\'annuncio solo quando il titolo non basta.', 'Le condizioni («Nuovo con cartellino», «Ottime»…) sono quelle di Vinted.'],
    errori: [['Vinted è «In pausa»', 'Ha chiesto di rallentare. Riprende all\'ora indicata: insistere allungherebbe la pausa.'], ['Manca il luogo', 'Vinted di solito non lo mostra nei risultati: la distanza conta poco qui.']],
  },
  subito: {
    titolo: 'Subito', sunto: 'Dal computer di casa si legge come Vinted. Da molti server Subito rifiuta la lettura: allora si usano i suoi avvisi email.',
    passi: ['Guarda in Impostazioni › Marketplace: se Subito dice «Rifiutato», il server su cui gira Scoutly è bloccato da Subito, non il tuo account.', 'Su subito.it salva la tua ricerca e tieni acceso «Avvisami via email».', 'In Impostazioni › Marketplace, al riquadro «Avvisi email di Subito», copia il tuo indirizzo personale.', 'In Gmail aggiungi quell\'indirizzo per l\'inoltro e conferma: codice o link compaiono nel riquadro.', 'Crea in Gmail un filtro per la posta da noreply@email.subito.it e scegli «Inoltra a» quell\'indirizzo.', 'Da quel momento gli annunci passano dalle regole delle tue ricerche come tutti gli altri.'],
    errori: [['Non trovo l\'indirizzo da copiare', 'Serve la posta di Scoutly, che collega chi lo gestisce.'], ['Arriva tutta la mia posta', 'Lascia «Disattiva inoltro» e usa solo il filtro.'], ['Perché non si aggira il blocco?', 'Subito ha detto di no a quel server. Scoutly non usa trucchi per far finta di essere un\'altra persona.']],
  },
  ebay: {
    titolo: 'eBay', sunto: 'Funziona senza il tuo account. Se chi gestisce Scoutly ha messo le chiavi ufficiali, usa l\'interfaccia di eBay.',
    passi: ['Scegli eBay nella ricerca.', 'In «Regole per eBay» scegli aste o «Compralo subito», nuovo o usato, solo dall\'Italia, spedizione gratuita.', 'Il prezzo delle aste è l\'offerta di adesso: può salire.', 'Con le chiavi ufficiali c\'è anche la ricerca da una foto.'],
    errori: [['Titolo e prezzo sono spariti da un salvato', 'eBay chiede di non tenere i suoi dati più di 6 ore: resta il link, e i dati tornano al prossimo controllo.'], ['eBay non compare nelle statistiche', 'La sua licenza non permette di ricavarne prezzi medi o di esportarli.']],
  },
  wallapop: {
    titolo: 'Wallapop', sunto: 'Non è un collegamento automatico: le condizioni di Wallapop vietano i programmi che leggono il sito.',
    passi: ['Scegli Wallapop nella ricerca: Scoutly prepara il link con parole e prezzo.', 'Aprilo dalla pagina della ricerca quando vuoi guardare.', 'Con il riepilogo del giorno acceso, il link ti arriva insieme agli altri annunci.', 'Per gli avvisi automatici usa l\'app di Wallapop: salva lì la ricerca e accendi le notifiche.'],
    errori: [['Non arrivano annunci da Wallapop', 'È normale: Scoutly non lo legge. Se Wallapop offrirà un modo ufficiale, si potrà aggiungere.']],
  },
  telegram: {
    titolo: 'Telegram', sunto: 'Due cose diverse: il bot che ti manda gli avvisi, e i gruppi in cui cercare annunci.',
    passi: ['Per gli avvisi: Impostazioni › Avvisi › «Telegram», poi «Prepara il link».', 'Si apre il bot: premi «Avvia». Questa pagina se ne accorge da sola.', 'Premi «Prova» e controlla che il messaggio arrivi.', 'Al bot puoi scrivere cosa cerchi: crea la ricerca con l\'anteprima.', 'Per cercare nei gruppi: Impostazioni › Marketplace › «Gruppi Telegram», entra con il tuo numero e scegli i gruppi.'],
    errori: [['Il codice non funziona', 'Vale dieci minuti e una volta sola: preparane un altro.'], ['Il messaggio non arriva', 'Se hai bloccato il bot, sbloccalo e scrivi /start. Controlla anche che la chat non sia silenziata.'], ['Si è collegata un\'altra persona', 'Togli il canale con il cestino: il codice usato non vale più.'], ['«Accesso da rifare» sui gruppi', 'Hai chiuso la sessione da Telegram: rientra, i gruppi scelti restano.']],
  },
  whatsapp: {
    titolo: 'WhatsApp', sunto: 'C\'è solo se chi gestisce Scoutly ha attivato il servizio ufficiale di Meta, che si paga a messaggio.',
    passi: ['In Impostazioni › Avvisi scegli «WhatsApp».', 'Scrivi il tuo numero con il prefisso e accetta di ricevere gli avvisi.', 'Ti arriva un codice: scrivilo in Scoutly.', 'Premi «Prova».'],
    errori: [['WhatsApp non compare', 'Non è attivo su questo Scoutly: usa Telegram, il browser o l\'email.'], ['Il codice non arriva', 'Controlla il prefisso (+39 per l\'Italia) e che il numero abbia WhatsApp.'], ['Voglio smettere', 'Scrivi STOP nella chat, o togli il canale da Scoutly.']],
  },
  notifiche: {
    titolo: 'Decidere come farsi avvisare', sunto: 'Subito, a riepiloghi, solo per i prezzi bassi, mai di notte: si sceglie per tutto o per una ricerca.',
    passi: ['In Impostazioni › Avvisi scegli quando: subito, ogni ora, ogni tre ore o una volta al giorno.', 'Metti le ore di silenzio: gli avvisi aspettano e arrivano alla fine.', '«Solo occasioni» avvisa se il prezzo è basso rispetto agli altri annunci della ricerca.', 'Se escono molti annunci insieme ricevi i primi e poi un riepilogo unico.', 'Per una ricerca importante accendi «Avvisi urgenti»: passano il silenzio e si ripetono finché non li vedi.', 'In ogni ricerca puoi scegliere su quali canali avvisarti.'],
    errori: [['Compare «avvisi non partiti»', 'Dice su quale canale e perché. Sistemato il motivo premi «Riprova»; con la X il riquadro torna solo se ne fallisce uno nuovo.'], ['Ho perso un messaggio', 'È nella campana, «Notifiche», e l\'annuncio è in «Alert».'], ['Su iPhone non riesco ad accendere il browser', 'Prima aggiungi Scoutly alla schermata Home e aprilo da lì.']],
  },
  gestire: {
    titolo: 'Gestire le ricerche', sunto: 'Mettere in ordine, in pausa, in comune, in archivio o nel cestino, senza perdere niente.',
    passi: ['La stella mette una ricerca tra le preferite, sulla dashboard.', '«Riordina» sposta le ricerche con le frecce; i gruppi le dividono per argomento.', 'Scegline più di una per metterle in pausa, spostarle o archiviarle insieme.', '«Archivia» mette via una ricerca finita: regole e annunci restano.', '«Elimina» la manda nel cestino: da lì si riprende com\'era fino alla data indicata.', '«Condividi» crea un link: una copia, oppure una ricerca in comune con le stesse regole.', '«Da una lista» crea tante ricerche insieme, una riga ciascuna.'],
    errori: [['Ho eliminato una ricerca per sbaglio', 'Ricerche › Cestino › «Riprendi».'], ['Non posso modificare una ricerca', 'È in comune e la segui soltanto. Puoi uscirne tenendo la tua copia.'], ['Ho raggiunto il limite', 'Archivia o elimina quelle che non servono più.']],
  },
  annunci: {
    titolo: 'Leggere gli annunci trovati', sunto: 'Ogni annuncio dice perché te lo mostro, e ogni tua scelta migliora i prossimi.',
    passi: ['«Priorità alta» vuol dire che il titolo nomina proprio quello che cerchi; «da controllare» che ho un dubbio.', 'Se non c\'entra, premi «Non c\'entra» e scegli la parola di troppo: d\'ora in poi la evito.', '«Ignora» lo toglie senza insegnare niente alla ricerca.', 'Nel menu con i tre puntini: da valutare, contattato, acquistato, nota, etichette, archivio, condivisione.', 'Il voto di convenienza confronta il prezzo con almeno otto annunci simili della stessa ricerca. Sono prezzi chiesti, non di vendita.', 'Con «Scegli più annunci» ne confronti fino a quattro fianco a fianco.'],
    errori: [['Il voto non c\'è', 'Mancano annunci da confrontare, oppure è eBay: la sua licenza non lo permette.'], ['Un prezzo sembra troppo bello', 'Se costa molto meno degli altri lo dico: controlla foto e descrizione, e paga solo dal marketplace.'], ['L\'annuncio è già venduto', 'Prima di mandarti un avviso in ritardo lo ricontrollo, ma tra la lettura e il tuo clic può cambiare.']],
  },
  accesso: {
    titolo: 'Problemi di accesso', sunto: 'Si entra con Google. Uscire non scollega niente: ricerche e canali continuano.',
    passi: ['Premi «Entra con Google» e scegli l\'account con cui ti sei iscritto.', 'In Impostazioni › Account vedi i dispositivi collegati: chiudine uno, o tutti gli altri.', 'Se non riesci più a entrare in Google, recupera l\'account da Google: Scoutly non ha una password sua.', 'Puoi accendere la verifica in due passaggi con un\'app di codici.'],
    errori: [['«Le iscrizioni sono chiuse»', 'Chi gestisce Scoutly in questo momento non accetta persone nuove.'], ['Sono entrato ma non trovo le mie ricerche', 'Hai usato un altro account Google: esci ed entra con quello giusto.'], ['«Il tuo conto è sospeso»', 'La pagina dice il motivo. Scrivi a chi gestisce dai contatti in fondo.'], ['Ho perso il telefono con i codici', 'Chi gestisce Scoutly può togliere la verifica dopo aver controllato che sei tu.']],
  },
  letture: {
    titolo: 'Quando una lettura non riesce', sunto: 'Un marketplace può rallentare, rifiutare o cambiare pagina. Scoutly si ferma, aspetta e riprova con calma.',
    passi: ['Apri Diagnostica account: dice quale marketplace non risponde e perché.', '«In pausa» o «Temporaneamente non disponibile»: non fare niente, riprende da solo all\'ora indicata.', '«Fermo»: dopo più rifiuti di fila riparte solo a mano, da chi gestisce Scoutly.', 'Nella pagina della ricerca «Le ricerche attive chiedono più letture del massimo» vuol dire che si guarda meno spesso: allunga l\'intervallo o archivia quelle vecchie.'],
    errori: [['Lo stesso annuncio sul sito c\'è, qui no', 'Forse è uscito tra due controlli ed è finito oltre la prima pagina: accorcia l\'intervallo o rendi la ricerca più precisa.'], ['«La pagina è cambiata»', 'Il sito ha cambiato forma: serve un aggiornamento di Scoutly. Segnalalo.']],
  },
  privacy: {
    titolo: 'Conto e privacy', sunto: 'I dati sono tuoi: li scarichi, li riporti dentro, li cancelli.',
    passi: ['«Scarica i miei dati» crea un file con ricerche, canali, annunci salvati e note.', '«Importa» lo rilegge, anche in un altro conto: prima ti dico cosa cambia.', '«Cancella il mio conto» ferma tutto subito; hai quattordici giorni per ripensarci, oppure scegli di cancellare adesso.', 'Se colleghi i gruppi Telegram, «Scollega» chiude l\'accesso anche su Telegram.', 'La pagina Privacy dice cosa si conserva, per quanto e chi lo tratta.'],
    errori: [['L\'importazione salta qualcosa', 'I canali non si importano: vanno ricollegati, perché li devi confermare tu.'], ['Voglio sapere chi vede le mie ricerche', 'Nessun altro utente. I marketplace ricevono le parole cercate, senza sapere di chi sono.']],
  },
  diagnostica: {
    titolo: 'Diagnostica account', sunto: 'Prove vere, fatte in quel momento: database, lavoro in sottofondo, canali, marketplace, ricerche.',
    passi: ['Apri «Diagnostica account» dalle guide o da «Segnala un problema».', 'Premi «Fai le prove»: ci vogliono pochi secondi.', 'Per ogni cosa in rosso leggi il rimedio e il collegamento per arrivarci.', 'Scarica il risultato in TXT o JSON, oppure allegalo a una segnalazione.'],
    errori: [['Le prove sono tutte verdi ma gli avvisi non arrivano', 'Il messaggio parte dal server ma il telefono non lo mostra: controlla silenziamento e «Non disturbare».'], ['Contiene dati miei?', 'No: niente password, chiavi, indirizzi o parole cercate.']],
  },
  watchlist: {
    titolo: 'Watchlist', sunto: 'Gli annunci che segui, con o senza una ricerca.',
    passi: ['Tocca «Salva» su un annuncio, oppure incolla il suo link nella pagina Watchlist.', 'Una volta al giorno controllo prezzo e disponibilità.', 'Se scende di prezzo ti avviso; se viene venduto o tolto lo trovi tra le notifiche.', 'Nel dettaglio vedi il grafico del prezzo e la storia dei cambiamenti.', 'Aggiungi note ed etichette, segna chi hai contattato, confronta fino a quattro annunci.'],
    errori: [['Il link non viene riconosciuto', 'Va bene l\'indirizzo di un annuncio di Vinted, eBay o Subito, non quello di una ricerca o di un profilo.'], ['«Da verificare»', 'La pagina non ha risposto: non vuol dire che è stato venduto. Riprovo.'], ['Ho eliminato la ricerca', 'Gli annunci salvati restano nella watchlist.']],
  },
  anteprima: {
    titolo: 'Anteprima risultati', sunto: 'Una prova a vuoto: vedi cosa troverebbe la ricerca adesso, senza salvarla e senza avvisi.',
    passi: ['Nel modulo premi «Anteprima risultati».', 'Leggi i numeri: individuati, precisi, parziali, esclusi. Toccali per filtrare l\'elenco.', 'Ogni annuncio escluso dice il motivo.', '«Cosa ho guardato» mostra marketplace, pagine, tempi ed eventuali errori.', 'Cambia una regola: i numeri si aggiornano subito sugli stessi annunci.', 'Quando va bene, attiva la ricerca.'],
    errori: [['«Hai già fatto molte anteprime»', 'C\'è un limite all\'ora, separato dai controlli: puoi attivare la ricerca anche senza.'], ['Zero risultati', 'Può essere un oggetto raro: attivala, ti avviso quando esce. Oppure accorcia il nome.']],
  },
};
export default guide;
