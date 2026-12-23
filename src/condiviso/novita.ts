// Le novità di ogni versione, dette per chi usa Scoutly. La pagina le traduce; il dettaglio tecnico sta in CHANGELOG.md.

export type TipoNovita = 'nuovo' | 'migliorato' | 'corretto' | 'importante' | 'noto';
export type Rilascio = { versione: string; data: string; voci: { tipo: TipoNovita; testo: string }[] };

export const NOVITA: readonly Rilascio[] = [
  { versione: '0.7.1', data: '2026-12-23', voci: [
    { tipo: 'migliorato', testo: 'Per chi gestisce: «Gestione» si apre anche dalle Impostazioni, e se sei entrato con l\'email sbagliata la pagina lo dice e ti fa cambiare account.' },
    { tipo: 'corretto', testo: 'Un riavvio del server poteva togliere «Gestione» all\'unica persona che ce l\'aveva.' },
  ] },
  { versione: '0.7.0', data: '2026-12-23', voci: [
    { tipo: 'importante', testo: 'Uscire, aggiornare o cambiare dispositivo non cancella niente: ricerche, canali e collegamenti restano. Le ricerche eliminate passano prima dal cestino.' },
    { tipo: 'nuovo', testo: 'Ricerca avanzata: condizioni AND, OR e NOT, nomi equivalenti («PS5» vale «PlayStation 5»), marche e tipi da escludere, prezzo flessibile, distanza da un comune.' },
    { tipo: 'nuovo', testo: 'Scrivi cosa cerchi come lo diresti a voce, parti da un modello, da una foto o da una lista dei desideri.' },
    { tipo: 'nuovo', testo: 'L\'anteprima dice cosa ha guardato, quanto ci ha messo e se la ricerca è troppo generica o troppo restrittiva, con i consigli da applicare.' },
    { tipo: 'nuovo', testo: 'Watchlist: segui un annuncio anche solo dal link. Storia dei cambiamenti, grafico del prezzo, note, stati, archivio, confronto e voto di convenienza.' },
    { tipo: 'nuovo', testo: 'Centro notifiche dentro Scoutly, riepiloghi al posto delle raffiche, avvisi solo per i prezzi bassi se vuoi così.' },
    { tipo: 'nuovo', testo: 'Italiano, inglese, francese e tedesco. Tema chiaro, scuro o come il dispositivo.' },
    { tipo: 'nuovo', testo: 'Avvio guidato, diciotto guide, diagnostica del conto e segnalazioni con risposta.' },
    { tipo: 'nuovo', testo: 'Ricerche in comune con altre persone e link per condividere ricerche e annunci.' },
    { tipo: 'migliorato', testo: 'I marketplace che rifiutano le letture si fermano da soli e riprendono con calma. Se chi gestisce fa manutenzione, lo sai prima.' },
    { tipo: 'migliorato', testo: 'Sicurezza del conto: elenco dei dispositivi collegati, uscita da tutti, verifica in due passaggi.' },
    { tipo: 'corretto', testo: 'Il messaggio «avvisi non partiti» compariva a chi non poteva ricevere email da questo server. Adesso si chiude con la X e torna solo se ne fallisce uno nuovo.' },
    { tipo: 'corretto', testo: '«Scheda video con scatola» veniva scambiata per una scatola vuota.' },
    { tipo: 'noto', testo: 'Subito rifiuta le letture da molti server: gli annunci arrivano inoltrando i suoi avvisi email, o usando Scoutly sul computer di casa.' },
    { tipo: 'noto', testo: 'Wallapop resta un link da aprire a mano: le sue condizioni vietano i programmi che leggono il sito.' },
  ] },
  { versione: '0.6.0', data: '2026-12-19', voci: [
    { tipo: 'nuovo', testo: 'Gruppi Telegram come fonte: scegli i gruppi dove sei già e Scoutly ci cerca dentro.' },
    { tipo: 'nuovo', testo: 'Avvisi urgenti: passano il silenzio e si ripetono finché non li vedi.' },
    { tipo: 'nuovo', testo: 'Le ricerche si riordinano con le frecce.' },
    { tipo: 'corretto', testo: 'Il codice di verifica di eBay si può copiare dopo averlo salvato, e la conferma di Gmail compare nel riquadro di Subito.' },
  ] },
  { versione: '0.5.0', data: '2026-12-19', voci: [{ tipo: 'nuovo', testo: 'Subito senza collegare niente: Scoutly legge la pagina pubblica dei risultati.' }] },
  { versione: '0.4.0', data: '2026-12-18', voci: [{ tipo: 'nuovo', testo: 'eBay senza collegare niente, o con le chiavi ufficiali se chi gestisce le mette.' }] },
  { versione: '0.3.0', data: '2026-12-18', voci: [{ tipo: 'importante', testo: 'Più marketplace in ogni ricerca, regole proprie per ognuno, gruppi di ricerche, preferiti ed esportazione.' }] },
  { versione: '0.2.0', data: '2026-12-16', voci: [{ tipo: 'migliorato', testo: 'Intervallo a piacere tra un controllo e l\'altro, versione per il server con accesso Google.' }] },
  { versione: '0.1.0', data: '2026-12-15', voci: [{ tipo: 'nuovo', testo: 'La prima versione: ricerche su Vinted, anteprima, avvisi su Telegram, email e browser.' }] },
];
