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

## Subito

Le condizioni vietano robot e raccolta automatica: Scoutly non apre mai il sito. Legge le email che Subito manda alla persona e che la persona inoltra.

**Dedotto, mai visto:** la forma di quelle email. Si cercano i link agli annunci (`www.subito.it/…-123456789.htm`), anche dentro un link di tracciamento, e titolo e prezzo lì vicino. Serve un'email vera per confermarlo.

## Gmail

**Dedotto:** la lettera con il codice di conferma dell'inoltro (`(#123456789)` nell'oggetto, da `forwarding-noreply@google.com`).
