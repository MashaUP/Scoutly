# Novità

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
