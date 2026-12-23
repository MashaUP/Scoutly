# Cosa si è visto sui siti

Ogni riga è stata osservata sul sito vero, con la data. Quello che non lo è sta sotto «Dedotto». Se Vinted cambia, si aggiorna qui prima di toccare il codice.

## Vinted, 15 dicembre 2026

Circa 25 letture da visitatore, dal Chrome di Andrea, collegamento di casa: nessun blocco. Da un server non si è mai provato.

**Pagina dei risultati.** `GET /catalog` risponde 200 con una pagina di 3 o 4 MB, 96 annunci al massimo, fino a 960 in 10 pagine. Scoutly legge solo la prima, dal più recente (`order=newest_first`).

**Dati.** Un solo `self.__next_f.push([1,"…"])` contiene:
- `"items":{"items":[…]}`: per ogni annuncio `productItem` con `id`, `title`, `url`, `price`, `totalItemPrice` (con la protezione acquisti), `thumbnailUrl`, `itemBox.firstLine` (marca) e `secondLine` («M · Ottime»). C'è anche `user`: non si legge.
- `"pagination"`: `total_entries`; con zero risultati l'elenco è vuoto e la pagina è comunque 200.
- `"initialCatalogState"`: i filtri che il sito ha davvero applicato. Scoutly li confronta con quelli chiesti.
- l'elenco piatto delle categorie (2.952 voci), riconoscibile da `"depth":0,"parentId":-1`: `"catalogs":[` compare anche migliaia di volte nell'albero del menu.

**Carte.** Se i dati spariscono si leggono le carte: `data-testid="product-item-id-<id>"`, con titolo, marca, condizione, taglia e prezzi nell'`alt` della foto. Provato sulla pagina vera: 93 annunci su 93 uguali nei due modi.

**Indirizzi.** `search_text`, `catalog[]`, `brand_ids[]`, `size_ids[]`, `status_ids[]`, `color_ids[]`, `material_ids[]`, `price_from`, `price_to`, `currency`. Condizioni: 6 nuovo con cartellino, 1 nuovo senza cartellino, 2 ottime, 3 buone, 4 discrete.
Attenzione: con la categoria nel percorso (`/catalog/5-uomo?brand_ids[]=53`) marca, taglia e condizione vengono ignorate. Scoutly la sposta sempre in `catalog[]`.

**Annunci simili.** Cercando «terrorscape» Vinted ha mostrato 96 annunci, ma solo 17 lo nominano. Per questo nell'anteprima gli altri non si contano.

**Titoli veri.** Cercando «iphone 14» fino a 350 €, 83 titoli visti: le cover arrivano in portoghese, tedesco, spagnolo, francese e olandese. Con le parole aggiunte da questa lettura gli avvisi passano da 46 a 13, tutti telefoni giusti tranne uno da 1 €. Contro i prezzi finti serve il prezzo minimo.

**robots.txt.** Per i programmi in generale vieta `/checkout`, `/inbox`, `/member/` e poco altro; `/catalog` è permesso. `Content-Signal: ai-train=no, search=yes`. Sono vietati del tutto alcuni programmi di AI, e sempre l'addestramento. Scoutly lo rilegge ogni giorno e, se cambia idea, si ferma.

**Menu delle ricerche e «+».** Si vede solo da collegati e non è stato visto dal vivo: è ricostruito dal codice pubblico del sito. Una sola richiesta (`/search-bar/v2/users/{id}/previous_searches`) restituisce ricerche recenti e salvate, ognuna con `new_items_count`: se è più di zero compare «+N» prima del titolo, e aprendo la ricerca si azzera. Scoutly rifà lo stesso menu con i propri conti. Se un giorno si collegherà l'account, quella richiesta basta a sapere quali ricerche hanno novità.

**Condizioni d'uso** (in vigore dal 5 ottobre 2026), punto 6: vietati i programmi esterni senza autorizzazione, anche solo per guardare. È il rischio principale del progetto.

**Dedotto, mai visto:** l'aspetto di una pagina di verifica (si riconoscono i segni di Cloudflare e DataDome), il contenuto delle risposte 403 e 429.

## Vinted, pagina di un annuncio, 18 dicembre 2026

Una lettura da visitatore dal browser di Andrea: 200, circa 1,7 MB. Serve per la descrizione (ricerche «nel titolo e nella descrizione») e per sapere se un preferito è ancora in vendita.

- Nel `<script type="application/ld+json">` c'è un `Product` con `name`, `description`, `image`, `brand`, `offers` (`availability` «InStock», `itemCondition`, `price`, `priceCurrency`, `url`).
- Nei dati della pagina, vicino a `"id":<id>`: `"is_closed":false`, `"is_reserved":false`, `"is_hidden":false`, `"can_buy":true`. Scoutly li cerca solo accanto all'id dell'annuncio, perché la pagina contiene anche annunci simili.
- `robots.txt` (letto il 15/12) non vieta `/items/`. Scoutly lo controlla prima di aprire queste pagine e smette se cambia.

**Dedotto, mai visto:** come appare un annuncio venduto (`is_closed` vero o `availability` diversa da «InStock») e la risposta per un annuncio cancellato (404).

## Wallapop, 18 dicembre 2026

Solo link, nessuna lettura: le condizioni d'uso vietano i programmi automatici e non c'è un'interfaccia pubblica.

- `https://it.wallapop.com/search?keywords=…&min_sale_price=…&max_sale_price=…&order_by=newest` apre la ricerca con il filtro di prezzo («10€ - 60€») e «Ordina per: Novità». `/app/search` reindirizza lì.
- Il banner dei cookie non si chiudeva al clic: va chiuso a mano.

**Dedotto, mai visto:** il filtro sullo stato dell'oggetto e sulla distanza; la forma degli indirizzi degli annunci (`/item/<nome>-<numero>`), usata per partire da un link.

## Subito, 18 dicembre 2026

- `https://www.subito.it/annunci-italia/vendita/usato/?q=…` apre la ricerca in tutta Italia, con «Salva ricerca» e l'interruttore «Cerca solo nel titolo». Scoutly lo usa solo come link.
- `ps` e `pe` (prezzo da, a) aggiunti all'indirizzo **non** filtrano: è uscito un annuncio da 250 €. Per questo il link porta solo il nome.
- Gli annunci hanno indirizzi `https://www.subito.it/<categoria>/<nome-e-città>-<numero>.htm`: partendo da un link, il nome contiene anche la città e va ritoccato.

**Pagina dei risultati, letta da Scoutly dalla 0.5.0** (misurata il 18/12 dal browser, ricontrollata la sera):
- `robots.txt`: `Allow: /`; chiude le pagine successive (`*/?o=*`, `*&o=*`), `/vi/`, `/utente/` e altre aree. La pagina dei risultati e quelle degli annunci sono permesse. Il commento in testa al file vieta i programmi automatici senza permesso: rischio scelto da Andrea come per Vinted.
- Parametri: `q` (parole), `qso=true` (solo nel titolo, funziona), `order=datedesc` (dai più recenti, è anche il valore di serie; `order=priceasc` funziona, quindi il parametro è letto).
- I dati stanno in `<script id="__NEXT_DATA__" type="application/json">`, in `props.pageProps.initialState.items`: `originalList` (gli annunci), `total`, `totalPages`, `hasError`, `boostedItems` e `galleryList` (viste vuote), più `loading`, `advFrequency`, `shouldSearchAgain`.
- Ogni voce di `originalList`: `kind: "AdItem"`, `urn` (`id:ad:<uuid>:list:<numero>`, il numero è quello dell'indirizzo e delle email), `subject`, `body` (la descrizione intera), `date` («2026-12-18 17:32:14», ora di Roma), `type.key` (`s` = vendita), `features['/price'].values[0]` (`{ key: "78", value: "78 €" }`), `features['/item_condition'].values[0].value` («Nuovo - mai usato in confezione originale»), `geo.town.value` e `geo.city.shortName`, `images[].cdnBaseUrl` su `images.sbito.it` (la miniatura con `?rule=vertical-mini-card-1x-auto`), `urls.default`, `category`, `advertiser` (non si legge).
- Pagina di un annuncio: JSON-LD `Product` con `offers.price` (numero all'inglese) e `offers.priceCurrency`. Un numero che non esiste risponde **410**.

**Dedotto, mai visto:** la pagina di una verifica; la forma delle voci di `boostedItems` (Scoutly non le usa); come la pagina di un annuncio venduto indica la disponibilità.

## eBay, pagine del sito, 18 dicembre 2026 (sera)

Andrea vuole eBay come Vinted, senza chiavi. Misure dal suo browser; le richieste di prova sono state fatte senza cookie (`credentials: 'omit'`), il più vicino possibile a una lettura dal server. Da un server vero non è ancora stato provato.

**robots.txt** (`www.ebay.it/robots.txt`, 16 KB). In testa, eBay vieta qualsiasi accesso automatico senza suo permesso espresso, salvo l'indicizzazione dei motori di ricerca, e vieta di ignorare il robots.txt. Nel gruppo `User-agent: *` ci sono `Disallow: /sch/` e `Disallow: /sch/i.html`; tra gli `Allow` c'è `/sch/i.html?*&mkcid=2`, un parametro di marketing che Scoutly **non** usa per aggirare il divieto. Le pagine `/itm/<numero>` non sono vietate, salvo varianti con parametri. **Scelta di Andrea (18/12): eBay si legge lo stesso, senza leggere il robots.txt.** Per Vinted, Scoutly continua a rispettarlo.

**Pagina dei risultati** `https://www.ebay.it/sch/i.html?_nkw=eldritch+horror&_udhi=60&_sop=10`: 200, circa 1,2 MB, carte già nell'HTML (non servono script).
- `ul.srp-results`, una carta per `li` con `data-listingid=<numero>`. Gli attributi sono spesso **senza virgolette** (`class=s-card__title`, `data-listingid=960325360618`).
- In testa una o due carte finte «Shop on eBay» (link `https://ebay.com/itm/123456`, prezzo «$20.00»), anche con zero risultati: si saltano.
- Titolo in `.s-card__title`, con dentro `span.clipped` «viene aperta una nuova finestra o scheda». Sottotitolo `.s-card__subtitle`: «Nuovo |», «Di seconda mano |», «Nuovo (Altro)», poi il tipo di venditore.
- Prezzo nel primo `.s-card__price` («EUR 9,12»); un secondo prezzo nella stessa riga è quello barrato. Righe `.s-card__attribute-row`: «Compralo Subito», «N offerte» (asta), «o Proposta d'acquisto», «+EUR 24,40 per la consegna», «Consegna gratuita…», «da Stati Uniti», «Messo in vendita 16 ore fa», «Sarà applicata l'IVA di…».
- Foto da `https://i.ebayimg.com/images/g/…/s-l500.jpg`; alcune sono foto di catalogo da `secureir.ebaystatic.com` (Scoutly non le mostra).
- In fondo alla carta, il testo «Sponsorizzato» scritto al contrario («otazzirosnopS»): non si usa.
- `h1`: «Più di 2.000 risultati per …» oppure «0 risultati per …». Con zero risultati c'è `srp-save-null-search` («Nessuna corrispondenza esatta trovata») e `ul.srp-results` resta, con le sole carte finte.
- Parametri dai link dei filtri: `LH_ItemCondition=3` nuovo, `=4` usato; `LH_Auction=1` asta; `LH_BIN=1` «Compralo Subito»; `LH_PrefLoc=1` Italia, `=3` Unione europea, `=2` tutto il mondo; `_sop=10` «Durata: appena messi in vendita», `_sop=2` prezzo più basso, `_sop=15` prezzo più spedizione. 60 carte per pagina.

**Pagina di un annuncio** `https://www.ebay.it/itm/960325360618`: 200, circa 0,9 MB. JSON-LD `ItemPage` e `Product` con `offers.availability` («https://schema.org/InStock»), `price` («9.2»), `priceCurrency`, `shippingDetails`. La descrizione del venditore è in `iframe#desc_ifr` da `https://itm.ebaydesc.com/itmdesc/<numero>?…` (circa 100 KB, testo dentro `.x-item-description-child`, a volte con i menu del negozio del venditore).

**Dedotto, mai visto:** la pagina di verifica (si riconoscono `/splashui/`, hCaptcha, «Access Denied»); il testo di un'inserzione finita o venduta; un annuncio tolto che rimanda altrove; `LH_FS=1` per la spedizione gratuita (non c'era tra i link: Scoutly controlla anche la spedizione scritta sulla carta); come risponde eBay a letture fitte da un server.

## eBay, 18 dicembre 2026

**Sito.** `https://www.ebay.it/sch/i.html?_nkw=…&_udlo=10&_udhi=60&_sop=10&LH_TitleDesc=1` mostra «EUR 10,00 a EUR 60,00» e «Includi la descrizione». È il link «Apri su eBay» delle ricerche. Che `_sop=10` voglia dire «più recenti» è dedotto.

**Interfaccia ufficiale** (Browse API). Tutto quello che segue viene dalla documentazione di eBay: **con chiavi vere non è ancora stato visto**.
- Accesso: token «client credentials» con lo scope `https://api.ebay.com/oauth/api_scope`, valido due ore. Il supporto di eBay scrive che quasi tutti i metodi della Browse API sono aperti a tutti con questo scope; la pagina dei requisiti delle Buy API dice invece che molte sono «Limited Release». Se eBay rifiuta le chiavi di produzione (401 o 403), Scoutly mostra «Accesso da rifare» e ferma solo eBay.
- Ricerca: `GET /buy/browse/v1/item_summary/search` con `q`, `filter` (`price:[10..60]` con `priceCurrency:EUR`, `conditions`, `buyingOptions`, `itemLocationCountry`, `maxDeliveryCost:0`, `searchInDescription`), `sort=newlyListed`, `limit=100`, intestazione `X-EBAY-C-MARKETPLACE-ID: EBAY_IT`.
- Un annuncio: `GET /buy/browse/v1/item/{id}`: `description` in HTML, `estimatedAvailabilities[].estimatedAvailabilityStatus` (`OUT_OF_STOCK` = finito), `itemEndDate`; 404 = rimosso.
- Limite: 5.000 chiamate al giorno per la Browse API (pagina «API Call Limits»). Scoutly si ferma a 4.500.
- Foto: `https://i.ebayimg.com/…` (dedotto dagli esempi della documentazione). Scoutly accetta solo `*.ebayimg.com`.

**Licenza** (API License Agreement, letta il 18/12):
- 8.1(c): i dati di un annuncio mostrati non possono essere più vecchi di 6 ore rispetto al sito. Scoutly scrive «Dati di eBay delle HH:MM» e dopo 6 ore cancella titolo, prezzo e foto: resta il link.
- 8.1(d), 9.4, 9.5: niente statistiche, prezzi medi, confronti con altri servizi o prezzi suggeriti con i dati di eBay senza permesso scritto. eBay resta fuori da Analytics, confronto dei prezzi, «prezzo basso» e storico dei prezzi.
- 8.2(c) e 9.7: niente id degli utenti di eBay; niente copie o distribuzione oltre l'uso permesso. Scoutly non legge il venditore ed esclude eBay dalle esportazioni.
- Cancellazione degli account: tutte le applicazioni devono iscriversi alle notifiche. eBay manda `GET <indirizzo>?challenge_code=…` e vuole `{"challengeResponse": sha256(codice + token di verifica + indirizzo)}`; il token ha 32-80 caratteri (lettere, numeri, `_`, `-`). Le notifiche vere arrivano in POST: Scoutly risponde 204 senza fare altro, perché non conserva dati degli utenti di eBay (la firma `x-ebay-signature` non si controlla).

**Ricerca da una foto** (documentazione letta il 23/12, mai provata con chiavi vere): `POST /buy/browse/v1/item_summary/search_by_image` con l'immagine in base64 esiste solo per alcuni siti (Stati Uniti, Germania, Regno Unito, Australia), non per l'Italia. Scoutly la chiede a `EBAY_DE` e usa solo i titoli, per ricavare il nome dell'oggetto; la ricerca vera parte poi su eBay.it. La foto non si conserva.

## Un annuncio seguito da un link, 23 dicembre 2026

Titolo e foto si leggono dal blocco JSON-LD `Product` della pagina (`name`, `image`: campi di schema.org). Su Vinted sono stati visti il 18/12. **Dedotto:** gli stessi campi nelle pagine di Subito (dove del blocco si erano visti prezzo e valuta) e di eBay. Se mancano, resta il titolo ricavato dal link.

## Subito, avvisi email (facoltativi)

Fino alla 0.4.0 Scoutly non apriva il sito e leggeva solo le email che Subito manda alla persona e che la persona inoltra. Dalla 0.5.0 legge la pagina dei risultati (sopra); gli inoltri restano possibili.

**Visto il 19/12 (Andrea):** il mittente degli avvisi è `Subito <noreply@email.subito.it>`. Le ricerche salvate su Subito hanno l'interruttore «Avvisami via email», senza scelta della frequenza.

**Dedotto, mai visto:** la forma di quelle email. Si cercano i link agli annunci (`www.subito.it/…-123456789.htm`), anche dentro un link di tracciamento, e titolo e prezzo lì vicino. Serve un'email vera per confermarlo.

## Subito dal server di Railway, 19 dicembre 2026

Dalla 0.5.0 sul server di Andrea: la pagina dei risultati ha risposto **403** al primo giro e Subito si è fermato fino al mattino dopo («Riprende domani alle 07:21»). Dal browser di casa la stessa pagina si legge. Conclusione provvisoria: Subito rifiuta gli indirizzi dei server, non la forma delle richieste. Scoutly non insiste e non aggira (niente proxy, niente browser mascherati, niente interfaccia interna dell'app). Da quel server la via sono gli avvisi email inoltrati. Dalla 0.7.0 riprova da solo con una lettura sola, dopo 12 ore e poi ogni volta dopo il doppio, fino a una settimana.

## eBay dal server di Railway, 18-19 dicembre 2026

Le pagine dei risultati hanno risposto 403 dal server (18/12). Il 19/12 Andrea ha creato le chiavi di produzione: il keyset nasce «disabled» finché non si completa l'iscrizione alle notifiche di cancellazione degli account. Percorso visto sul portale: «Alerts & Notifications» › «Marketplace Account Deletion» › email per gli avvisi, poi indirizzo e codice di verifica (`Save`). eBay prova subito l'indirizzo e, se risponde bene, scrive «settings successfully saved»; dopo il keyset si attiva. «Send Test Notification» non manda email: fa un POST all'indirizzo, a cui Scoutly risponde 204. Con le chiavi eBay legge dal server («Collegato»).

## Gmail

**Dedotto:** la lettera con il codice di conferma dell'inoltro (`(#123456789)` nell'oggetto, da `forwarding-noreply@google.com`).

**Visto il 19/12 (Andrea):** aggiungendo un indirizzo di inoltro, Gmail ora scrive «è stato inviato un link di conferma» invece di un codice. Scoutly mostra il link che trova nella lettera, solo se porta a `mail.google.com` o `mail-settings.google.com` (forma del link **dedotta**). Se l'inoltro di tutta la posta è già acceso verso quell'indirizzo, Gmail rifiuta di aggiungerlo («Tutti i messaggi in arrivo vengono già inoltrati a questo indirizzo»): va prima scelto «Disattiva inoltro».

## Wallapop, 19 dicembre 2026 (misure per decidere se leggerlo)

- `it.wallapop.com/robots.txt` vieta `/search`, `/app/` e ogni indirizzo con `?` (`/*?`). `/app/search` reindirizza a `/search`.
- La pagina `/search` contiene in `__NEXT_DATA__` solo testi e categorie: gli annunci arrivano dopo, dall'interfaccia interna `api.wallapop.com/api/v3/search/section`. Senza posizione mostrava annunci spagnoli con i titoli tradotti.
- Non serve accedere; il sito sta dietro CloudFront. `api.wallapop.com/robots.txt` rimanda alla pagina principale.
- Le condizioni d'uso vietano i programmi automatici.
- Ricerche salvate (centro assistenza di Wallapop, letto il 23/12): gli avvisi arrivano solo come notifiche dell'app, non via email. Quindi non si può nemmeno inoltrarli a Scoutly come per Subito.
- **Conclusione (0.7.0): solo link.** Non c'è un'interfaccia pubblica, il robots.txt chiude la ricerca e l'unica strada sarebbe quella interna, che Scoutly non usa (`npm run check` la vieta). Il link porta parole, prezzo minimo e massimo e ordine; il riepilogo del giorno ricorda di aprirlo. Se Wallapop aprirà un'interfaccia o darà un permesso scritto, si aggiunge un connettore.

## Telegram, 19 dicembre 2026

- Canali pubblici: `t.me/s/<canale>` mostra un'anteprima con 20 messaggi per pagina (`.tgme_widget_message[data-post]`); `t.me/robots.txt` risponde 404. Non vale per i gruppi privati, che sono quelli di Andrea.
- Per i gruppi privati Scoutly entra con l'account della persona (MTProto, libreria teleproto, il seguito di GramJS) e un'app registrata su my.telegram.org. **Non ancora provato con un account vero.**

**Dedotto, mai visto:** la forma dei messaggi di vendita nei gruppi di Andrea. Le regole (`src/server/fonti/telegram-messaggi.ts`): «cerco» e «compro» si saltano; nei gruppi serve un segno di vendita (un prezzo in euro, «vendo», «spedizione», «privato»…), nei canali no; una riga con un prezzo per gioco diventa un annuncio per riga; le righe di spedizione e totale restano come descrizione. Link: `t.me/<nome>/<n>` per i canali pubblici, `t.me/c/<id>/<n>` per supergruppi e canali privati, la chat su `web.telegram.org` per i gruppi piccoli (che non hanno link ai messaggi). Da ricontrollare sui primi messaggi veri.
