# Mettere online e aggiornare Scoutly

## La prima volta

Circa un'ora. Prima conviene averlo provato sul proprio computer (README).

**1. La macchina.** Una delle due, con Ubuntu 24.04:
- *Oracle Cloud, Always Free*: `VM.Standard.A1.Flex`, 1 processore e 4 GB, in una regione europea. Serve una carta vera, non prepagata; non addebita niente finché non si passa al piano a pagamento. Con più memoria Oracle può riprendersi la macchina perché troppo ferma. Nella rete virtuale apri le porte TCP 80 e 443.
- *Azure for Students*: non chiede carte. Una macchina da 1 GB basta, lo script aggiunge la memoria di scambio. Apri le porte 80 e 443.

**2. Il dominio.** Un sottodominio gratuito di [DuckDNS](https://www.duckdns.org) che punta all'indirizzo pubblico della macchina, o un dominio tuo.

**3. Accesso con Google**, da [console.cloud.google.com](https://console.cloud.google.com/auth/overview): crea un progetto, poi in «Google Auth Platform»
- *Branding*: nome Scoutly, la tua email, pagina `https://DOMINIO`, privacy `https://DOMINIO/privacy`, condizioni `https://DOMINIO/termini`.
- *Pubblico*: esterno, e premi «Pubblica l'app»: in prova entrano solo gli indirizzi che elenchi, al massimo 100.
- *Client*: applicazione web, con URI di reindirizzamento `https://DOMINIO/accesso/google/ritorno`. Copia Client ID e Client secret.

Scoutly chiede solo nome ed email, quindi non serve la verifica di Google. Finché il marchio non è verificato, la schermata mostra il dominio invece del nome.

**4. L'installazione.** Copia lo zip sulla macchina, entra e lancia lo script:

```sh
scp Scoutly_GitHub.zip ubuntu@INDIRIZZO:
ssh ubuntu@INDIRIZZO
sudo apt-get update && sudo apt-get install -y unzip
unzip Scoutly_GitHub.zip && mv Scoutly_GitHub scoutly && cd scoutly
./deploy/installa.sh
```

Chiede dominio, la tua email e i due codici di Google. Alla fine **salva il file `.env` nel tuo gestore di password**: senza, le copie non si aprono.

**5. La prova che conta.** Vinted accetta letture da questa macchina?

```sh
./deploy/prova-vinted.sh terrorscape max 60
```

Se risponde che ha rifiutato, non insistere: il posto giusto è un computer di casa sempre acceso.

**6. Telegram e posta.** Entra nella pagina con la tua email: in **Impostazioni > Gestione** ci sono i passi per il bot e per il Gmail dedicato. Se la macchina non può spedire email (per esempio Railway gratuito, che blocca SMTP), Scoutly prova prima la lettura: se funziona, Gmail si collega in **sola lettura** e serve solo per gli avvisi di Subito inoltrati, che sono facoltativi. Con le variabili del server si dichiara con `GMAIL_SOLO_LETTURA=si`.

**6b. eBay.** Senza fare niente, Scoutly legge le pagine pubbliche dei risultati di eBay, come per Vinted. Prima di attivare le ricerche, prova da quella macchina: `./deploy/prova-ebay.sh terrorscape max 60`, oppure `npm run prova:ebay -- terrorscape max 60`. Se dice che eBay rifiuta, non insistere: con le chiavi ufficiali, qui sotto, eBay si legge in modo permesso.

*Chiavi ufficiali (facoltative).* Serve un account gratuito su [developer.ebay.com](https://developer.ebay.com) (l'approvazione richiede circa un giorno lavorativo).
1. In **Impostazioni > Gestione > eBay** premi «Genera» e «Salva solo il codice» (oppure metti il codice in `EBAY_TOKEN_VERIFICA`: 32-80 caratteri, lettere, numeri, `_` e `-`).
2. Sul portale di eBay, accanto al keyset **Production**, apri «Alerts & Notifications» e scegli «Marketplace account deletion»: la tua email, l'indirizzo `https://DOMINIO/api/ebay/notifiche` e lo stesso codice. Al salvataggio eBay manda una prova e Scoutly risponde da solo; con «Send Test Notification» Scoutly risponde 204. eBay chiede questa iscrizione a tutte le applicazioni.
3. Copia **App ID** e **Cert ID** di produzione e premi «Prova e salva le chiavi» (oppure `EBAY_CLIENT_ID` ed `EBAY_CLIENT_SECRET`).
4. In **Impostazioni > Marketplace** eBay deve risultare «Attivo»; poi fai l'anteprima di una ricerca con eBay. Se eBay era fermo perché le pagine del sito l'avevano rifiutato («Riprende domani…»), salvare le chiavi lo fa ripartire subito con l'interfaccia ufficiale.

Con le chiavi il limite di eBay è 5.000 chiamate al giorno; Scoutly ne fa al massimo 1.000 (`EBAY_CHIAMATE_GIORNO`, fino a 5.000). Se eBay rifiuta le chiavi compare «Accesso da rifare» e si ferma solo eBay.

**6c. Subito.** Senza fare niente, Scoutly legge la pagina pubblica dei risultati di Subito, come per Vinted, e rispetta il suo robots.txt. Prova con l'anteprima di una ricerca con Subito: gli annunci devono esistere su subito.it. Se Subito risulta fermo fino a domani, da quel server non si legge: non insistere. Gli avvisi email inoltrati (passo 6) restano facoltativi.

**7. Aggiornamenti automatici.** Sulla macchina crea una chiave solo per GitHub:

```sh
ssh-keygen -t ed25519 -N "" -f ~/scoutly_github && cat ~/scoutly_github.pub >> ~/.ssh/authorized_keys
cat ~/scoutly_github            # SERVER_SSH_KEY, poi cancella il file
ssh-keyscan -t ed25519 INDIRIZZO   # SERVER_KNOWN_HOSTS
```

Nel repository, *Settings > Secrets and variables > Actions*:

| Segreto | Cosa | Serve per |
| --- | --- | --- |
| `SERVER_HOST`, `SERVER_USER` | indirizzo della macchina e utente (`ubuntu`) | aggiornare il server, portare fuori le copie |
| `SERVER_SSH_KEY`, `SERVER_KNOWN_HOSTS` | l'uscita dei comandi qui sopra | idem |
| `DISCORD_WEBHOOK_URL` | webhook del canale degli annunci | annuncio delle release |

Senza segreti i workflow lo dicono e vanno avanti.

## Prima di aprirlo a tutti

- Fai leggere `/privacy` e `/termini` a chi se ne intende: sono una bozza seria, non un parere legale.
- Chiedi per iscritto il permesso a Vinted, o un parere legale, prima di crescere o di chiedere soldi.
- Cerca se «Scoutly» è già un marchio registrato.

## Una versione nuova

1. Carica i file sul repository.
2. *Releases > Draft a new release*, tag `vx.y.z` uguale a `version.json`, pubblica.
3. Il workflow **Release** controlla il tag, rifà le prove, allega `Scoutly_GitHub.zip`, aggiorna il server e annuncia su Discord. Se la versione nuova non risponde, il server rimette quella di prima.

A casa: estrai lo zip nuovo sopra la cartella vecchia e riapri `Avvia-Scoutly`. I dati sono in `dati/` e restano.

Su Railway: caricati i file sul ramo principale, Railway ricostruisce da solo. Le migrazioni partono all'avvio (nei registri «Scoutly x.y.z è pronto»); `https://DOMINIO/salute` dice la versione.

La versione si scrive in `version.json`, in `package.json` e nel CHANGELOG: `npm run check` si ferma se non coincidono.

## Cambiare un link senza versione nuova

Modifica `links.json` su `main` e aumenta `revision`. Il workflow **Server** lo porta sulla macchina. `"enabled": false` nasconde il link.

## Copie

- Ogni notte sul server, cifrate, le ultime sette in `~/scoutly/copie`.
- Ogni notte anche fuori, negli artefatti del workflow **Server**, per 30 giorni.
- Per tornare indietro: `./deploy/scoutly.sh ripristina copie/scoutly-….copia`. Su una macchina nuova prima rimetti il tuo `.env`.

## Comandi sul server

`./deploy/scoutly.sh stato`, `registro`, `avvia`, `ferma`, `aggiorna`, `copia`, `ripristina`.
