import { voci, type Pagine } from './indice.ts';

const pagine: Pagine = {
  privacy: (i) => [
    { titolo: '', testo: ['Scoutly conserva solo quello che serve per cercare al posto tuo e avvisarti. Niente pubblicità, niente statistiche di terzi, niente vendita di dati.'] },
    { titolo: 'Chi tratta i dati', testo: [i.modo === 'casa' ? 'Questo Scoutly gira sul tuo computer: i dati restano lì e il titolare sei tu.' : `Il titolare è chi gestisce questo Scoutly.${i.contatto ? ` Per qualsiasi richiesta: ${i.contatto}.` : ' Per qualsiasi richiesta usa i contatti in fondo alla pagina.'}`] },
    { titolo: 'Cosa conserva', testo: [voci(
      i.esterni.google && 'Di te: nome e indirizzo email dell\'account Google con cui entri, data degli accessi e tipo di dispositivo («Chrome su Windows»). La password di Google non passa mai da qui.',
      'Le tue ricerche, gli orari, le preferenze, i canali dove vuoi gli avvisi, gli annunci salvati, le note e le etichette.',
      'Degli annunci: titolo, descrizione, prezzo, marca, taglia, condizione, luogo, foto e link. Niente su chi vende.',
      'Il registro degli avvisi mandati: quando, su quale canale, se è partito.',
      i.esterni.posta && 'Se inoltri gli avvisi email di Subito: il numero di annunci letti in ogni email. Il testo non si conserva nel database; l\'email resta nella casella di Scoutly al massimo una settimana dopo la lettura.',
      i.esterni.gruppi && 'Se colleghi i gruppi Telegram: l\'accesso al tuo account, cifrato, il tuo nome su Telegram e i nomi dei gruppi scelti. Dei messaggi resta solo quello che corrisponde a una tua ricerca, senza chi l\'ha scritto. Il numero di telefono serve per entrare e non si conserva.',
      i.esterni.whatsapp && 'Se scegli WhatsApp: il numero di telefono su cui vuoi gli avvisi.',
      'Se apri una segnalazione: quello che scrivi, l\'immagine e la diagnostica che scegli di allegare.')] },
    { titolo: 'Perché', testo: [voci('Per darti il servizio che hai chiesto: cercare, avvisarti, ricordare le tue scelte.', 'Con il tuo consenso: notifiche del browser, Telegram, WhatsApp, email a indirizzi confermati. Lo togli quando vuoi, dal canale stesso o dalle Impostazioni.', 'Per tenere il servizio sicuro e funzionante: accessi, errori tecnici, limiti contro gli abusi.')] },
    { titolo: 'Per quanto', testo: [voci(
      `Annunci scartati dalle regole: ${i.conservazione.scartati} giorni. Annunci che il marketplace non mostra più: ${i.conservazione.annunci} giorni, poi resta solo il numero per non avvisarti due volte. Quelli salvati restano finché non li togli.`,
      `Ricerche nel cestino: ${i.conservazione.cestino} giorni. Notifiche: ${i.conservazione.notifiche}. Avvisi mandati: ${i.conservazione.avvisi}. Segnalazioni chiuse: ${i.conservazione.segnalazioni}. Errori tecnici: ${i.conservazione.errori}.`,
      i.esterni.ebay && 'Dati degli annunci di eBay: al massimo 6 ore, come chiede eBay.',
      'Il resto finché tieni il conto. «Cancella il mio conto» ferma tutto e lo elimina dopo quattordici giorni, o subito se lo scegli. Le copie di sicurezza, cifrate, si rinnovano con il tempo e i dati spariscono anche da lì.')] },
    { titolo: 'Chi altro li vede', testo: ['Nessun altro utente, tranne quello che condividi tu con un link. Questi servizi ricevono solo quello che serve, e solo se usati:', voci(
      i.modo !== 'casa' && 'Il fornitore del server e del database su cui gira Scoutly.',
      i.esterni.copie && `Il deposito delle copie di sicurezza (${i.esterni.copie}): conserva file cifrati che non può aprire.`,
      i.esterni.google && 'Google: per farti entrare.',
      (i.esterni.posta || i.esterni.email === 'gmail') && 'Google (Gmail): riceve gli avvisi di Subito che inoltri e, se attivo, spedisce le email.',
      i.esterni.email === 'resend' && 'Resend: spedisce le email.', i.esterni.email === 'brevo' && 'Brevo: spedisce le email.',
      i.esterni.telegram && 'Telegram: consegna gli avvisi al bot; per i gruppi vede che Scoutly legge con il tuo account, come un dispositivo in più.',
      i.esterni.whatsapp && 'Meta (WhatsApp Business): consegna gli avvisi al numero che hai confermato.',
      'Il servizio di notifica del tuo browser (Google, Mozilla, Apple o Microsoft): consegna le notifiche, cifrate.',
      'I marketplace: ricevono le parole cercate, senza sapere chi le cerca.',
      i.esterni.ebay && 'eBay: se cerchi con una foto riceve la foto, che Scoutly non conserva.',
      i.esterni.assistente && `Assistente (${i.esterni.assistente}): riceve la frase che scrivi in «Dillo a parole», senza il tuo nome né la tua email.`), 'Alcuni di questi servizi possono trattare dati fuori dall\'Unione europea, con le garanzie che dichiarano nelle loro condizioni.'] },
    { titolo: 'I tuoi diritti', testo: ['Da Impostazioni › Account scarichi i tuoi dati, li correggi e li cancelli. Puoi anche chiedere accesso, correzione, limitazione, portabilità e opporti, e rivolgerti al Garante per la protezione dei dati personali.', 'Scoutly non prende decisioni automatiche che ti riguardano: giudica gli annunci, non le persone.'] },
    { titolo: 'Come sono protetti', testo: ['Collegamenti cifrati, accessi e chiavi cifrati nel database, copie di sicurezza cifrate, nessuna password conservata. Chi gestisce vede quante ricerche hai, non cosa cerchi; ogni sua azione resta in un registro.'] },
  ],
  cookie: () => [
    { titolo: '', testo: ['Scoutly usa solo cookie e memoria del browser necessari a funzionare. Non ci sono cookie di profilazione, pubblicità o statistiche di terzi: per questo non vedi un banner da accettare.'] },
    { titolo: 'Cookie', testo: [['__Host-scoutly: ti tiene dentro. Dura 60 giorni dall\'ultimo uso e sparisce quando esci.', 'scoutly_giro: esiste per pochi minuti mentre entri con Google e serve a riconoscere il tuo ritorno.']] },
    { titolo: 'Memoria del browser', testo: [['scoutly:lingua e scoutly:tema: lingua e tema su questo dispositivo.', 'scoutly:browser: il numero del canale di notifica di questo browser, se le accendi.', 'scoutly:ricaricata: per una sola sessione, evita di ricaricare la pagina due volte dopo un aggiornamento.']] },
    { titolo: 'Contenuti di altri siti', testo: ['Le foto degli annunci arrivano dai server dei marketplace, che vedono l\'indirizzo IP di chi le guarda come per qualsiasi immagine sul web. La pagina non dice loro da dove arrivi.'] },
    { titolo: 'Come toglierli', testo: ['Esci da Scoutly o cancella i dati del sito dalle impostazioni del browser. Senza il primo cookie non si può restare dentro.'] },
  ],
  termini: () => [
    { titolo: 'Cosa fa', testo: ['Scoutly controlla annunci pubblici per te, e se li colleghi i gruppi Telegram dove sei già, e ti avvisa. Non compra, non vende, non tratta e non scrive a nessuno. Il link porta sempre all\'annuncio originale.', 'Non è collegato a Vinted, eBay, Subito, Wallapop, Telegram o WhatsApp, e non è approvato o sponsorizzato da loro. I nomi appartengono ai rispettivi proprietari.'] },
    { titolo: 'Cosa non può garantire', testo: ['Un annuncio può sfuggire, arrivare in ritardo, essere già venduto o descritto male. Prezzo e disponibilità che contano sono quelli sul marketplace. Se un marketplace chiede di fermarsi o di rallentare, Scoutly lo fa: per questo una fonte può mancare anche a lungo.', 'Voto di convenienza e prezzi medi sono stime sugli annunci letti, non valutazioni. L\'acquisto lo decidi e lo concludi tu, con le regole e le tutele del marketplace.'] },
    { titolo: 'Cosa ti chiede', testo: ['Di usarlo per cercare oggetti, non per controllare persone; di aggiungere solo indirizzi, numeri e gruppi di chi è d\'accordo; di rispettare le condizioni dei marketplace che usi; di non provare ad aggirare limiti e protezioni.'] },
    { titolo: 'Costo', testo: ['Adesso è gratuito, con limiti che servono a fermare gli abusi. Se un giorno ci saranno piani a pagamento lo saprai prima, e potrai andartene con i tuoi dati.'] },
    { titolo: 'Se smetti, o se smette lui', testo: ['Cancelli il conto quando vuoi, da Impostazioni. Chi gestisce Scoutly può sospendere un conto usato contro queste regole, dicendoti il motivo, o chiudere il servizio, avvisandoti se può.'] },
    { titolo: 'Responsabilità', testo: ['Il servizio è offerto così com\'è. Nei limiti permessi dalla legge, chi lo gestisce non risponde di occasioni perse, acquisti andati male o interruzioni dei marketplace. Restano i diritti che la legge ti riconosce e che non si possono escludere.'] },
  ],
};
export default pagine;
