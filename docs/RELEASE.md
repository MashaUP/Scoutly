# Mettere online e aggiornare Scoutly

Dove gira: **Railway** (la produzione di Andrea) oppure **una macchina tua** con Docker. Il codice è lo stesso. Ogni variabile è spiegata in [.env.esempio](../.env.esempio).

## Una versione nuova

1. Carica i file sul repository, ramo `main`.
2. *Releases › Draft a new release*, tag `vx.y.z` uguale a `version.json`, pubblica.
3. Il workflow **Release** controlla il tag, rifà le prove, allega `Scoutly_GitHub.zip` e l'impronta SHA-256, aggiorna la macchina (se ci sono i segreti) e annuncia su Discord. Al caricamento dei file Discord tace: scrive solo per una release, o se un workflow o un deployment fallisce.

La versione si scrive in `version.json`, in `package.json` e nel CHANGELOG: `npm run check` si ferma se non coincidono.

- **Railway** ricostruisce da solo a ogni caricamento su `main`. Le migrazioni partono all'avvio, dopo una copia dei dati se c'è un posto dove metterla (sotto, «Copie di sicurezza»). `https://DOMINIO/health` dice la versione.
- **Passando dalla 0.6.0:** crea il deposito e le sue variabili *prima* di caricare i file. La 0.6.0 le ignora; la 0.7.0, al primo avvio, mette lì una copia dei dati com'erano e poi aggiorna il database.
- **A casa:** estrai lo zip nuovo sopra la cartella vecchia e riapri `Avvia-Scoutly`. I dati sono in `dati/` e restano.

Le impostazioni non si perdono: database e `SCOUTLY_CHIAVE` non si toccano mai.

## Tornare indietro

Le migrazioni aggiungono e basta (`npm run check` lo controlla), quindi la versione di prima funziona sul database nuovo. Per la 0.7.0 è provato: le 114 prove d'integrazione della 0.6.0 passano sullo schema della 0.7.0, e la 0.6.0 si accende su un database già aggiornato.

- **Railway:** nella scheda *Deployments*, dai tre puntini del deployment di prima, *Rollback*. Riprende anche le variabili di allora ([documentazione](https://docs.railway.com/guides/roll-back-bad-deploy)). Funziona finché l'immagine è conservata: dipende dal piano. Se non c'è più, ricarica i file di prima su `main`.
- **Macchina tua:** `aggiorna` rimette da solo la versione di prima se quella nuova non risponde.
- **Limiti:** quello che esiste solo nella versione nuova resta nel database ma non si vede (comunicazioni, segnalazioni, note, centro notifiche). Le ricerche nel cestino ricompaiono in pausa. Se hai canali WhatsApp, toglili prima: la 0.6.0 non li conosce.

## Su Railway

Un progetto con due servizi: Scoutly (dal repository GitHub) e PostgreSQL.

**Variabili indispensabili:** `SCOUTLY_MODO=server`, `SCOUTLY_URL=https://DOMINIO`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `SCOUTLY_CHIAVE` (32 byte casuali in base64: `openssl rand -base64 32`), `SCOUTLY_GESTORI` (le email Google di chi vede «Gestione», separate da una virgola: quelle con cui si entra in Scoutly), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RAILWAY_DOCKERFILE_PATH=deploy/Dockerfile`.

**Impostazioni del servizio Scoutly:**

| Dove | Valore | Perché |
| --- | --- | --- |
| Piano | Hobby o superiore | La prova gratuita finisce dopo 30 giorni o 5 $ di credito, quello che arriva prima, e i servizi si fermano ([documentazione](https://docs.railway.com/pricing/free-trial), 23/12/2026). Il piano Free obbliga a tenere acceso Serverless e dà al massimo 0,5 GB di memoria. La prova di ripristino delle copie chiede circa 700 MB per qualche secondo |
| Healthcheck Path | `/health` | La versione nuova prende il posto della vecchia solo quando risponde: Scoutly apre la porta dopo aver raggiunto il database e finito le migrazioni. Non usare `/ready`: Railway continua a controllare anche dopo e riavvia chi non risponde, e per un intoppo del database un riavvio non serve |
| Wait for CI | acceso | Un caricamento con prove fallite non va online |
| Serverless | spento | Addormentato, Scoutly non cerca |
| Repliche | 1 | Una seconda aspetterebbe e basta: lavora un processo solo per volta |
| Region | la stessa del database, europea | tempi e dati personali |

Niente `railway.json`: Railway lo sta ritirando (dal 1° gennaio 2027 non vale più), quindi queste cose si mettono a mano una volta.

Durante un deploy i due contenitori convivono per qualche secondo: il turno di lavoro è di uno solo, quindi niente letture o avvisi doppi. Il `SIGTERM` chiude le letture in corso e lascia il turno.

## Su una macchina tua

Circa un'ora. Prima conviene averlo provato sul proprio computer (README).

**1. La macchina.** Una delle due, con Ubuntu 24.04:
- *Oracle Cloud, Always Free*: `VM.Standard.A1.Flex`, 1 processore e 4 GB, in una regione europea. Serve una carta vera, non prepagata; non addebita niente finché non si passa al piano a pagamento. Con più memoria Oracle può riprendersi la macchina perché troppo ferma. Nella rete virtuale apri le porte TCP 80 e 443.
- *Azure for Students*: non chiede carte. Una macchina da 1 GB basta, lo script aggiunge la memoria di scambio. Apri le porte 80 e 443.

**2. Il dominio.** Un sottodominio gratuito di [DuckDNS](https://www.duckdns.org) che punta all'indirizzo pubblico della macchina, o un dominio tuo.

**3. Accesso con Google**: vedi sotto. Serve prima dell'installazione.

**4. L'installazione.** Copia lo zip sulla macchina, entra e lancia lo script:

```sh
scp Scoutly_GitHub.zip ubuntu@INDIRIZZO:
ssh ubuntu@INDIRIZZO
sudo apt-get update && sudo apt-get install -y unzip
unzip Scoutly_GitHub.zip && mv Scoutly_GitHub scoutly && cd scoutly
./deploy/installa.sh
```

Chiede dominio, la tua email e i due codici di Google. Alla fine **salva il file `.env` nel tuo gestore di password**: senza, le copie non si aprono.

**5. La prova che conta.** I marketplace accettano letture da questa macchina?

```sh
./deploy/prova-vinted.sh terrorscape max 60
./deploy/prova-ebay.sh terrorscape max 60
```

Se rispondono che hanno rifiutato, non insistere: il posto giusto è un computer di casa sempre acceso, oppure le interfacce ufficiali.

**6. Aggiornamenti automatici.** Sulla macchina crea una chiave solo per GitHub:

```sh
ssh-keygen -t ed25519 -N "" -f ~/scoutly_github && cat ~/scoutly_github.pub >> ~/.ssh/authorized_keys
cat ~/scoutly_github            # SERVER_SSH_KEY, poi cancella il file
ssh-keyscan -t ed25519 INDIRIZZO   # SERVER_KNOWN_HOSTS
```

**Comandi:** `./deploy/scoutly.sh stato`, `registro`, `avvia`, `ferma`, `aggiorna`, `copia`, `ripristina`.

## Collegare i servizi

Tutto da **Gestione › Collegamenti**, con i passi e i link, oppure con le variabili. Le chiavi scritte dalla pagina restano cifrate nel database.

### Accesso con Google (indispensabile)

Da [console.cloud.google.com](https://console.cloud.google.com/auth/overview): crea un progetto, poi in «Google Auth Platform»
- *Branding*: nome Scoutly, la tua email, pagina `https://DOMINIO`, privacy `https://DOMINIO/privacy`, condizioni `https://DOMINIO/termini`.
- *Pubblico*: esterno, e premi «Pubblica l'app».
- *Client*: applicazione web, con URI di reindirizzamento `https://DOMINIO/accesso/google/ritorno`. Copia Client ID e Client secret.

Scoutly chiede solo nome ed email, quindi non serve la verifica di Google. Finché il marchio non è verificato, la schermata mostra il dominio invece del nome.

### Email

Molti hosting chiudono la posta normale (SMTP); su Railway si apre dal piano Pro. Tre strade via web:

- **Il Gmail di Scoutly** (senza costi, 500 al giorno): nello stesso progetto Google accendi la «Gmail API», aggiungi l'URI di reindirizzamento `https://DOMINIO/accesso/gmail/ritorno`, poi «Collega Gmail per l'invio». Google classifica il permesso «inviare email» come sensibile: finché l'app non è verificata mostra un avviso a chi lo concede, e lo possono concedere al massimo 100 persone. Qui è una sola, il Gmail di Scoutly. Con l'app «in prova» il permesso scade ogni 7 giorni: va pubblicata.
- **Resend** o **Brevo:** un conto da loro e un mittente verificato (`EMAIL_FORNITORE`, `EMAIL_CHIAVE`, `EMAIL_MITTENTE`).

Se niente di questo è collegato, il Gmail con la password per le app serve solo a leggere gli avvisi di Subito inoltrati.

### eBay

Senza fare niente Scoutly legge le pagine pubbliche dei risultati. Da molti server eBay rifiuta: con le **chiavi ufficiali** si legge in modo permesso. Serve un account gratuito su [developer.ebay.com](https://developer.ebay.com) (l'approvazione richiede circa un giorno lavorativo).

1. In **Gestione › Collegamenti › eBay** premi «Genera», poi «Copia il codice» e «Salva solo il codice» (oppure `EBAY_TOKEN_VERIFICA`: 32-80 caratteri, lettere, numeri, `_` e `-`).
2. Sul portale di eBay il keyset **Production** nasce «disabled»: si attiva con l'iscrizione alle notifiche. Apri «Alerts & Notifications», scegli «Marketplace Account Deletion», scrivi la tua email e premi «Save», poi «Edit» accanto all'indirizzo: incolla `https://DOMINIO/api/ebay/notifiche` e lo stesso codice e premi «Save». Compare «settings successfully saved». «Send Test Notification» non manda email: fa una chiamata a cui Scoutly risponde 204.
3. Copia **App ID** e **Cert ID** di produzione e premi «Prova e salva le chiavi» (oppure `EBAY_CLIENT_ID` ed `EBAY_CLIENT_SECRET`). Se eBay era sospeso perché le pagine l'avevano rifiutato, riparte subito.

Il limite di eBay è 5.000 chiamate al giorno; Scoutly ne fa al massimo 1.000 (`EBAY_CHIAMATE_GIORNO`). Le chiavi servono anche per la ricerca da una foto.

### Subito

Scoutly legge la pagina pubblica dei risultati e rispetta il suo robots.txt. Se risulta in pausa ogni giorno, da quel server non si legge: non insistere (da Railway rifiuta, 19/12). La via sono gli avvisi email inoltrati: in **Impostazioni › Marketplace › Avvisi email di Subito** ci sono i passi, con il mittente da filtrare (`noreply@email.subito.it`) e la conferma di Gmail, che arriva come link.

### Gruppi Telegram

1. Entra in [my.telegram.org](https://my.telegram.org/apps) con il tuo numero, apri «API development tools» e crea un'app (titolo e nome breve a piacere, piattaforma «Web»).
2. Copia «App api_id» e «App api_hash» in **Gestione › Collegamenti › App Telegram per i gruppi** (oppure `TELEGRAM_APP_ID` e `TELEGRAM_APP_HASH`).
3. Ognuno, in **Impostazioni › Marketplace › Gruppi Telegram**, scrive il proprio numero, il codice che arriva nell'app Telegram ed eventualmente la password della verifica in due passaggi, poi sceglie i gruppi.

L'accesso vale come un dispositivo in più dell'account: compare in Telegram › Impostazioni › Dispositivi e da lì si può chiudere.

### WhatsApp (a pagamento)

Solo con la [Cloud API ufficiale di Meta](https://developers.facebook.com/docs/whatsapp/cloud-api): serve un'app «Business», un numero che non usi già su WhatsApp e un metodo di pagamento. Si paga ogni messaggio consegnato ([prezzi](https://developers.facebook.com/docs/whatsapp/pricing)). Resta spento finché non accendi «Avvisi su WhatsApp» in *Gestione › Funzioni*.

Tre modelli da creare in WhatsApp Manager, con questi nomi, nelle lingue italiano, inglese (`en`), francese e tedesco:

| Nome | Categoria | Testo |
| --- | --- | --- |
| `scoutly_conferma` | Authentication, pulsante «Copy code» | è quello di Meta, non si scrive |
| `scoutly_annuncio` | Utility | sotto |
| `scoutly_riepilogo` | Utility | sotto |

| Lingua | `scoutly_annuncio` | `scoutly_riepilogo` |
| --- | --- | --- |
| it | Scoutly ha trovato «{{1}}» a {{2}} per la tua ricerca {{3}}. Aprilo qui: {{4}} Per non ricevere più avvisi rispondi STOP. | Scoutly ha trovato {{1}} annunci nuovi per {{2}}. Guardali qui: {{3}} Per non ricevere più avvisi rispondi STOP. |
| en | Scoutly found “{{1}}” at {{2}} for your search {{3}}. Open it here: {{4}} Reply STOP to stop these alerts. | Scoutly found {{1}} new listings for {{2}}. See them here: {{3}} Reply STOP to stop these alerts. |
| fr | Scoutly a trouvé « {{1}} » à {{2}} pour votre recherche {{3}}. Ouvrez-la ici : {{4}} Répondez STOP pour ne plus recevoir d'alertes. | Scoutly a trouvé {{1}} nouvelles annonces pour {{2}}. Voyez-les ici : {{3}} Répondez STOP pour ne plus recevoir d'alertes. |
| de | Scoutly hat „{{1}}“ für {{2}} zu Ihrer Suche {{3}} gefunden. Hier öffnen: {{4}} Antworten Sie STOP, um keine Hinweise mehr zu erhalten. | Scoutly hat {{1}} neue Anzeigen zu {{2}} gefunden. Hier ansehen: {{3}} Antworten Sie STOP, um keine Hinweise mehr zu erhalten. |

Poi in **Gestione › Collegamenti › WhatsApp**: Phone number ID, token permanente, App secret e un codice scelto da te per il webhook (`https://DOMINIO/api/whatsapp`). Meta può decidere che i due avvisi sono «Marketing»: costano di più e hanno limiti per persona.

### Assistente per le frasi (facoltativo)

«Dillo a parole» funziona già con le regole di Scoutly. Con `AI_INDIRIZZO`, `AI_MODELLO` e `AI_CHIAVE` si usa un servizio compatibile con le API di OpenAI, scelto e pagato da te. Si accende in *Gestione › Funzioni*, e la pagina Privacy lo nomina.

## Copie di sicurezza

Una al giorno, cifrate, le ultime 14; una volta alla settimana Scoutly ne ripristina una altrove e conta le righe. **Gestione › Copie di sicurezza** mostra date, peso ed esito, ne fa una adesso, la verifica o la scarica.

**Dove metterle.** Il disco di un contenitore sparisce a ogni aggiornamento, quindi finché non scegli un posto le copie automatiche sono spente e il pannello lo dice.

- **Railway:** *Create › Bucket*, regione europea, poi nelle variabili di Scoutly (Raw Editor; «Bucket» è il nome che gli hai dato):
  ```
  COPIE_S3_INDIRIZZO=${{Bucket.ENDPOINT}}
  COPIE_S3_SECCHIO=${{Bucket.BUCKET}}
  COPIE_S3_REGIONE=${{Bucket.REGION}}
  COPIE_S3_CHIAVE=${{Bucket.ACCESS_KEY_ID}}
  COPIE_S3_SEGRETO=${{Bucket.SECRET_ACCESS_KEY}}
  ```
  Costa circa 0,015 $ al mese: 14 copie di qualche centinaio di KB pesano poco, ma Railway fa pagare sempre un gigabyte intero ([prezzi](https://docs.railway.com/storage-buckets/billing)). Un volume invece costringerebbe a girare come root e a fermarsi a ogni deploy.
- **Cloudflare R2, Backblaze B2, AWS:** le stesse variabili. Per un server S3 tuo può servire `COPIE_S3_STILE=percorso`.
- **Macchina tua:** già pronte, nel volume `copie`. In più, ogni notte, `scoutly.sh copia` ne fa una di PostgreSQL in `~/scoutly/copie`, e il workflow **Server** la porta fuori per 30 giorni.

**Provare una copia scaricata**, da una cartella del repository con `npm ci` fatto. Non tocca nessun database:

```sh
SCOUTLY_CHIAVE=… npm run ripristina -- scoutly-….copia
```

**Ripristinare davvero.** Mai sul database in uso: in uno vuoto, si controlla, poi si cambia indirizzo.

1. Crea un database vuoto (su Railway: un secondo PostgreSQL) e copia il suo indirizzo pubblico.
2. `SCOUTLY_CHIAVE=… RIPRISTINA_IN=postgres://… npm run ripristina -- scoutly-….copia --scrivi`
3. Guarda i conteggi stampati. Poi cambia `DATABASE_URL` del servizio: Scoutly riparte da lì. Il vecchio database resta finché non lo cancelli.

La chiave deve essere quella con cui la copia è stata fatta. Le copie di `scoutly.sh copia` sono di un altro tipo: si riaprono con `./deploy/scoutly.sh ripristina copie/scoutly-….copia`, che sostituisce i dati dopo aver chiesto conferma.

## GitHub

*Settings › Secrets and variables › Actions*. Senza, i workflow lo dicono e vanno avanti.

| Nome | Tipo | Serve per |
| --- | --- | --- |
| `DISCORD_WEBHOOK_URL` | segreto | l'annuncio di ogni release su Discord, e un messaggio se un workflow o un deployment fallisce |
| `SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY`, `SERVER_KNOWN_HOSTS` | segreti | solo con una macchina tua: aggiornarla e portare fuori le copie |

**Cambiare un link senza versione nuova:** modifica `links.json` su `main` e aumenta `revision`. Railway ricostruisce; su una macchina tua lo porta il workflow **Server**. `"enabled": false` nasconde il link.

## Prima di aprirlo a tutti

- Fai rivedere privacy, cookie e condizioni: cosa manca è nell'elenco in cima a [PRIVACY.md](PRIVACY.md).
- Chiedi per iscritto il permesso ai marketplace, o un parere legale, prima di crescere o di chiedere soldi.
- Cerca se «Scoutly» è già un marchio registrato.
- Accendi le copie, prova un ripristino, guarda *Gestione › Panoramica* per qualche giorno.
- Metti un servizio di controllo esterno su `https://DOMINIO/ready`: Scoutly ti avvisa da solo se il database non risponde o un marketplace si ferma, ma non se cade tutto il server.
