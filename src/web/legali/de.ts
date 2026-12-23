import { voci, type Pagine } from './indice.ts';

const pagine: Pagine = {
  privacy: (i) => [
    { titolo: '', testo: ['Scoutly speichert nur, was nötig ist, um für Sie zu suchen und Sie zu benachrichtigen. Keine Werbung, keine Statistik von Dritten, kein Verkauf von Daten.'] },
    { titolo: 'Wer die Daten verarbeitet', testo: [i.modo === 'casa' ? 'Dieses Scoutly läuft auf Ihrem Rechner: Die Daten bleiben dort, und verantwortlich sind Sie.' : `Verantwortlich ist, wer dieses Scoutly betreibt.${i.contatto ? ` Für jede Anfrage: ${i.contatto}.` : ' Für jede Anfrage nutzen Sie die Kontakte unten auf der Seite.'}`] },
    { titolo: 'Was gespeichert wird', testo: [voci(
      i.esterni.google && 'Über Sie: Name und E-Mail des Google-Kontos, mit dem Sie sich anmelden, Zeitpunkte der Anmeldung und Art des Geräts („Chrome auf Windows“). Ihr Google-Passwort kommt hier nie vorbei.',
      'Ihre Suchen, Zeiten, Einstellungen, Kanäle, gemerkte Anzeigen, Notizen und Etiketten.',
      'Von Anzeigen: Titel, Beschreibung, Preis, Marke, Größe, Zustand, Ort, Foto und Link. Nichts über den Verkäufer.',
      'Das Protokoll der verschickten Hinweise: wann, auf welchem Kanal, ob verschickt.',
      i.esterni.posta && 'Wenn Sie die E-Mail-Hinweise von Subito weiterleiten: die Zahl der gelesenen Anzeigen je E-Mail. Der Text wird nicht in der Datenbank gespeichert; die E-Mail bleibt nach dem Lesen höchstens eine Woche im Postfach von Scoutly.',
      i.esterni.gruppi && 'Wenn Sie Telegram-Gruppen verbinden: der Zugang zu Ihrem Konto, verschlüsselt, Ihr Telegram-Name und die Namen der gewählten Gruppen. Von Nachrichten bleibt nur, was zu einer Ihrer Suchen passt, ohne den Verfasser. Die Telefonnummer dient der Anmeldung und wird nicht gespeichert.',
      i.esterni.whatsapp && 'Wenn Sie WhatsApp wählen: die Nummer, die Hinweise erhält.',
      'Wenn Sie etwas melden: was Sie schreiben, das Bild und die Diagnose, die Sie anhängen.')] },
    { titolo: 'Wozu', testo: [voci('Um den gewünschten Dienst zu leisten: suchen, benachrichtigen, Ihre Wahl behalten.', 'Mit Ihrer Einwilligung: Browser-Mitteilungen, Telegram, WhatsApp, E-Mail an bestätigte Adressen. Sie widerrufen sie jederzeit, im Kanal selbst oder in den Einstellungen.', 'Um den Dienst sicher und funktionsfähig zu halten: Anmeldungen, technische Fehler, Grenzen gegen Missbrauch.')] },
    { titolo: 'Wie lange', testo: [voci(
      `Von den Regeln aussortierte Anzeigen: ${i.conservazione.scartati} Tage. Anzeigen, die der Marktplatz nicht mehr zeigt: ${i.conservazione.annunci} Tage, danach bleibt nur die Nummer, damit Sie nicht zweimal benachrichtigt werden. Gemerkte bleiben, bis Sie sie entfernen.`,
      `Suchen im Papierkorb: ${i.conservazione.cestino} Tage. Mitteilungen: ${i.conservazione.notifiche}. Verschickte Hinweise: ${i.conservazione.avvisi}. Abgeschlossene Meldungen: ${i.conservazione.segnalazioni}. Technische Fehler: ${i.conservazione.errori}.`,
      i.esterni.ebay && 'Daten von eBay-Anzeigen: höchstens 6 Stunden, wie eBay es verlangt.',
      'Alles andere, solange Sie das Konto behalten. „Mein Konto löschen“ hält alles an und löscht nach vierzehn Tagen, oder sofort, wenn Sie es wählen. Verschlüsselte Sicherungen erneuern sich mit der Zeit, und die Daten verschwinden auch dort.')] },
    { titolo: 'Wer sie sonst sieht', testo: ['Kein anderer Nutzer, außer was Sie per Link teilen. Diese Dienste erhalten nur das Nötige und nur, wenn sie genutzt werden:', voci(
      i.modo !== 'casa' && 'Der Anbieter des Servers und der Datenbank, auf denen Scoutly läuft.',
      i.esterni.copie && `Der Speicher der Sicherungen (${i.esterni.copie}): bewahrt verschlüsselte Dateien auf, die er nicht öffnen kann.`,
      i.esterni.google && 'Google: für Ihre Anmeldung.',
      (i.esterni.posta || i.esterni.email === 'gmail') && 'Google (Gmail): erhält die weitergeleiteten Subito-Hinweise und verschickt, falls aktiv, die E-Mails.',
      i.esterni.email === 'resend' && 'Resend: verschickt die E-Mails.', i.esterni.email === 'brevo' && 'Brevo: verschickt die E-Mails.',
      i.esterni.telegram && 'Telegram: stellt die Hinweise des Bots zu; bei Gruppen sieht es, dass Scoutly mit Ihrem Konto liest, wie ein weiteres Gerät.',
      i.esterni.whatsapp && 'Meta (WhatsApp Business): stellt Hinweise an die bestätigte Nummer zu.',
      'Der Mitteilungsdienst Ihres Browsers (Google, Mozilla, Apple oder Microsoft): stellt verschlüsselte Mitteilungen zu.',
      'Die Marktplätze: Sie erhalten die gesuchten Wörter, ohne zu wissen, wer sucht.',
      i.esterni.ebay && 'eBay: Bei der Suche mit Foto erhält es das Foto, das Scoutly nicht behält.',
      i.esterni.assistente && `Assistent (${i.esterni.assistente}): erhält den Satz, den Sie unter „In Worten sagen“ schreiben, ohne Ihren Namen oder Ihre E-Mail.`), 'Einige dieser Dienste können Daten außerhalb der Europäischen Union verarbeiten, mit den in ihren Bedingungen genannten Garantien.'] },
    { titolo: 'Ihre Rechte', testo: ['Unter Einstellungen › Konto laden Sie Ihre Daten herunter, berichtigen und löschen sie. Sie können außerdem Auskunft, Berichtigung, Einschränkung und Übertragung verlangen, widersprechen und sich an Ihre Datenschutzbehörde wenden (in Italien der Garante).', 'Scoutly trifft keine automatischen Entscheidungen über Sie: Es beurteilt Anzeigen, keine Personen.'] },
    { titolo: 'Wie sie geschützt sind', testo: ['Verschlüsselte Verbindungen, Zugänge und Schlüssel verschlüsselt in der Datenbank, verschlüsselte Sicherungen, keine gespeicherten Passwörter. Der Betreiber sieht, wie viele Suchen Sie haben, nicht wonach Sie suchen; jede seiner Aktionen wird protokolliert.'] },
  ],
  cookie: () => [
    { titolo: '', testo: ['Scoutly nutzt nur Cookies und Browserspeicher, die zum Betrieb nötig sind. Es gibt keine Cookies für Profile, Werbung oder Statistik von Dritten: Deshalb sehen Sie kein Banner zum Zustimmen.'] },
    { titolo: 'Cookies', testo: [['__Host-scoutly: hält Sie angemeldet. Es gilt 60 Tage ab der letzten Nutzung und verschwindet beim Abmelden.', 'scoutly_giro: besteht wenige Minuten, während Sie sich mit Google anmelden, und erkennt Ihre Rückkehr.']] },
    { titolo: 'Speicher des Browsers', testo: [['scoutly:lingua und scoutly:tema: Sprache und Design auf diesem Gerät.', 'scoutly:browser: die Nummer des Mitteilungskanals dieses Browsers, falls eingeschaltet.', 'scoutly:ricaricata: verhindert für eine Sitzung, dass die Seite nach einem Update zweimal lädt.']] },
    { titolo: 'Inhalte anderer Seiten', testo: ['Fotos der Anzeigen kommen von den Servern der Marktplätze, die wie bei jedem Bild im Web die IP-Adresse des Betrachters sehen. Die Seite sagt ihnen nicht, woher Sie kommen.'] },
    { titolo: 'So entfernen Sie sie', testo: ['Melden Sie sich bei Scoutly ab oder löschen Sie die Daten der Seite in den Browser-Einstellungen. Ohne das erste Cookie bleiben Sie nicht angemeldet.'] },
  ],
  termini: () => [
    { titolo: 'Was es tut', testo: ['Scoutly prüft für Sie öffentliche Anzeigen und, wenn Sie sie verbinden, die Telegram-Gruppen, in denen Sie schon sind, und benachrichtigt Sie. Es kauft nicht, verkauft nicht, verhandelt nicht und schreibt niemandem. Der Link führt immer zur Originalanzeige.', 'Es ist nicht mit Vinted, eBay, Subito, Wallapop, Telegram oder WhatsApp verbunden und wird von ihnen weder geprüft noch gefördert. Die Namen gehören ihren Inhabern.'] },
    { titolo: 'Was es nicht garantieren kann', testo: ['Eine Anzeige kann übersehen werden, verspätet kommen, schon verkauft oder schlecht beschrieben sein. Maßgeblich sind Preis und Verfügbarkeit auf dem Marktplatz. Bittet ein Marktplatz anzuhalten oder langsamer zu sein, tut Scoutly das: Deshalb kann eine Quelle auch länger fehlen.', 'Preisnote und Durchschnittspreise sind Schätzungen aus gelesenen Anzeigen, keine Gutachten. Den Kauf entscheiden und schließen Sie ab, mit den Regeln und dem Schutz des Marktplatzes.'] },
    { titolo: 'Was es von Ihnen erwartet', testo: ['Es zu nutzen, um Gegenstände zu suchen, nicht um Personen zu überwachen; nur Adressen, Nummern und Gruppen von Einverstandenen hinzuzufügen; die Bedingungen der genutzten Marktplätze einzuhalten; Grenzen und Schutzmaßnahmen nicht zu umgehen.'] },
    { titolo: 'Kosten', testo: ['Zurzeit ist es kostenlos, mit Grenzen gegen Missbrauch. Sollte es einmal kostenpflichtige Pläne geben, erfahren Sie es vorher und können mit Ihren Daten gehen.'] },
    { titolo: 'Wenn Sie aufhören, oder es selbst', testo: ['Sie löschen das Konto jederzeit in den Einstellungen. Der Betreiber kann ein Konto, das gegen diese Regeln genutzt wird, unter Angabe des Grundes sperren oder den Dienst einstellen und kündigt es nach Möglichkeit an.'] },
    { titolo: 'Haftung', testo: ['Der Dienst wird angeboten, wie er ist. Im gesetzlich zulässigen Rahmen haftet der Betreiber nicht für verpasste Gelegenheiten, misslungene Käufe oder Ausfälle der Marktplätze. Unabdingbare gesetzliche Rechte bleiben bestehen.'] },
  ],
};
export default pagine;
