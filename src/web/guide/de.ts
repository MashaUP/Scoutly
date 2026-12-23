import type { Guide } from './indice.ts';

const guide: Guide = {
  introduzione: {
    titolo: 'So funktioniert Scoutly', sunto: 'Sie sagen einmal, was Sie suchen; Scoutly schaut für Sie auf den Marktplätzen nach und schreibt nur bei passenden Anzeigen.',
    passi: ['Schreiben Sie oben in die Leiste, was Sie suchen, oder tippen Sie auf „Neue Suche“.', 'Wählen Sie Marktplätze, Höchstpreis und auszuschließende Wörter.', 'Sehen Sie sich die Vorschau an: echte Anzeigen, gerade gelesen.', 'Schalten Sie die Suche ein. Ab dann läuft sie auf dem Server, auch bei geschlossener Seite und ausgeschaltetem Telefon.', 'Verbinden Sie Telegram, Browser-Mitteilungen oder eine E-Mail unter Einstellungen › Hinweise und schicken Sie einen Test.', 'Gefundene Anzeigen bleiben unter „Treffer“; was Ihnen gefällt, kommt mit „Merken“ auf die Merkliste.'],
    errori: [['Die Suche läuft, aber es kommt nichts', 'Ich melde nur Anzeigen, die nach dem Einschalten erschienen sind. Die vorhandenen stehen auf der Seite der Suche.'], ['Ich möchte die erste Führung noch einmal sehen', 'Einstellungen › Konto › „Geführten Start neu beginnen“.']],
  },
  creare: {
    titolo: 'Eine Suche anlegen', sunto: 'Am wichtigsten ist der Name, den Verkäufer schreiben. Der Rest entfernt, was nicht passt.',
    passi: ['Schreiben Sie unter „Was suchen Sie“ Marke und Modell wie ein Verkäufer: „Nintendo Switch OLED“.', 'Ergänzen Sie unter „Andere Namen“ den Titel in einer anderen Sprache oder die Abkürzung. Übliche Entsprechungen kenne ich schon.', 'Bei den ausgeschlossenen Wörtern steht, was irrtümlich auftaucht: „suche“, „für Bastler“, „Hülle“.', '„Alternative Wörter“ und weitere Gruppen bedeuten „mindestens eines davon“. In einer Zeile: Nintendo Switch AND (OLED OR weiß) NOT defekt.', 'Setzen Sie einen Höchstpreis. „Wenn es etwas mehr kostet“ lässt ein paar Prozent darüber zu und sagt es dazu.', 'Soll es in der Nähe sein, wählen Sie einen Ort und eine Entfernung.', 'Tippen Sie auf „Ergebnisse ansehen“, lesen Sie die Anzeige zur Qualität und schalten Sie ein.'],
    errori: [['Die Anzeige sagt „Zu allgemein“', 'Ergänzen Sie das Modell, einen Höchstpreis oder ein Pflichtwort.'], ['Die Anzeige sagt „Zu streng“', 'Darunter steht die Regel, die am meisten aussortiert, mit einem Tipp zum Lockern.'], ['AND und OR wirken nicht', 'Operatoren stehen in Großbuchstaben, und ein NOT darf nicht in einem OR stehen.']],
  },
  multi: {
    titolo: 'Auf mehreren Marktplätzen suchen', sunto: 'Dieselbe Suche kann auf Vinted, eBay, Subito und in Ihren Telegram-Gruppen laufen, mit eigenen Regeln für jeden.',
    passi: ['Schalten Sie in der Suche unter „Marktplätze“ die gewünschten ein.', 'Unter „Regeln für…“ bekommt einer eigenen Preis, Abstand oder Hinweise.', 'Einstellungen › Marktplätze zeigt für jeden Status, letzte und nächste Prüfung, gelungene und fehlgeschlagene Abrufe.', 'Derselbe Gegenstand an zwei Orten erscheint in den Details als „Vielleicht derselbe Artikel woanders“.'],
    errori: [['Ein Marktplatz steht still', 'Die anderen laufen weiter. Seine Zeile sagt, warum und wann er es von selbst wieder versucht.'], ['Ich sehe Preise in Pfund oder Dollar', 'Die Anzeige behält ihre Währung: Scoutly rechnet nicht um.']],
  },
  vinted: {
    titolo: 'Vinted', sunto: 'Läuft von selbst, ohne Ihr Konto: Scoutly öffnet in Ruhe die öffentliche Ergebnisseite.',
    passi: ['Wählen Sie Vinted in der Suche: Es gibt nichts zu verbinden.', 'Für Marke, Größe und Farbe stellen Sie die Filter auf Vinted ein, kopieren die Adresse der Seite und fügen sie unter „Vinted-Link“ ein.', 'Soll ein Wort in der Beschreibung stehen, wählen Sie „Titel und Beschreibung“: Ich öffne die Anzeige nur, wenn der Titel nicht reicht.', 'Die Zustände („Neu mit Etikett“, „Sehr gut“…) sind die von Vinted.'],
    errori: [['Vinted ist „Pausiert“', 'Es hat um Langsamkeit gebeten. Zur angegebenen Zeit geht es weiter: Drängen würde die Pause verlängern.'], ['Der Ort fehlt', 'Vinted zeigt ihn in den Ergebnissen meist nicht: Die Entfernung zählt hier kaum.']],
  },
  subito: {
    titolo: 'Subito', sunto: 'Vom Rechner zu Hause liest es sich wie Vinted. Viele Server lehnt Subito ab: Dann helfen seine E-Mail-Benachrichtigungen.',
    passi: ['Sehen Sie unter Einstellungen › Marktplätze nach: Steht bei Subito „Abgelehnt“, ist der Server von Scoutly gesperrt, nicht Ihr Konto.', 'Speichern Sie Ihre Suche auf subito.it und lassen Sie die Benachrichtigung per E-Mail an.', 'Kopieren Sie unter Einstellungen › Marktplätze im Feld „E-Mail-Hinweise von Subito“ Ihre persönliche Adresse.', 'Fügen Sie diese Adresse in Gmail zur Weiterleitung hinzu und bestätigen Sie: Code oder Link erscheinen im Feld.', 'Legen Sie in Gmail einen Filter für Post von noreply@email.subito.it an und wählen Sie „Weiterleiten an“ diese Adresse.', 'Diese Anzeigen durchlaufen dann die Regeln Ihrer Suchen wie alle anderen.'],
    errori: [['Ich finde die Adresse nicht', 'Dafür braucht es das Postfach von Scoutly, das der Betreiber verbindet.'], ['Meine ganze Post wird weitergeleitet', 'Lassen Sie „Weiterleitung deaktivieren“ stehen und nutzen Sie nur den Filter.'], ['Warum wird die Sperre nicht umgangen?', 'Subito hat diesem Server abgesagt. Scoutly gibt sich nicht als jemand anderes aus.']],
  },
  ebay: {
    titolo: 'eBay', sunto: 'Geht ohne Ihr Konto. Hat der Betreiber die offiziellen Schlüssel hinterlegt, läuft es über die Schnittstelle von eBay.',
    passi: ['Wählen Sie eBay in der Suche.', 'Unter „Regeln für eBay“ wählen Sie Auktion oder Sofortkauf, neu oder gebraucht, nur aus Italien, kostenloser Versand.', 'Der Preis einer Auktion ist das aktuelle Gebot: Er kann steigen.', 'Mit den offiziellen Schlüsseln geht auch die Suche mit einem Foto.'],
    errori: [['Titel und Preis einer gemerkten Anzeige sind weg', 'eBay verlangt, seine Daten höchstens 6 Stunden zu behalten: Der Link bleibt, die Daten kommen bei der nächsten Prüfung zurück.'], ['eBay fehlt in der Statistik', 'Seine Lizenz erlaubt weder Durchschnittspreise noch Export.']],
  },
  wallapop: {
    titolo: 'Wallapop', sunto: 'Keine automatische Verbindung: Die Bedingungen von Wallapop verbieten Programme, die die Seite lesen.',
    passi: ['Wählen Sie Wallapop in der Suche: Scoutly bereitet den Link mit Wörtern und Preis vor.', 'Öffnen Sie ihn von der Seite der Suche, wann Sie möchten.', 'Mit der Tagesübersicht kommt der Link zusammen mit den anderen Anzeigen.', 'Für automatische Hinweise nutzen Sie die Wallapop-App: Suche dort speichern und Mitteilungen einschalten.'],
    errori: [['Von Wallapop kommen keine Anzeigen', 'Das ist normal: Scoutly liest es nicht. Bietet Wallapop einen offiziellen Weg, lässt er sich ergänzen.']],
  },
  telegram: {
    titolo: 'Telegram', sunto: 'Zwei verschiedene Dinge: der Bot, der Hinweise schickt, und die Gruppen, in denen gesucht wird.',
    passi: ['Für Hinweise: Einstellungen › Hinweise › „Telegram“, dann „Link vorbereiten“.', 'Der Bot öffnet sich: Tippen Sie auf „Starten“. Diese Seite merkt es von selbst.', 'Tippen Sie auf „Test“ und prüfen Sie, ob die Nachricht ankommt.', 'Dem Bot können Sie schreiben, was Sie suchen: Er legt die Suche mit Vorschau an.', 'Für Gruppen: Einstellungen › Marktplätze › „Telegram-Gruppen“, mit Ihrer Nummer anmelden und Gruppen wählen.'],
    errori: [['Der Code geht nicht', 'Er gilt zehn Minuten und nur einmal: Lassen Sie einen neuen erstellen.'], ['Die Nachricht kommt nicht an', 'Haben Sie den Bot blockiert, geben Sie ihn frei und schreiben Sie /start. Prüfen Sie auch, ob der Chat stummgeschaltet ist.'], ['Jemand anderes wurde verbunden', 'Entfernen Sie den Kanal mit dem Papierkorb: Der benutzte Code gilt nicht mehr.'], ['„Neu anmelden“ bei den Gruppen', 'Sie haben die Sitzung in Telegram beendet: Melden Sie sich wieder an, die Gruppen bleiben gewählt.']],
  },
  whatsapp: {
    titolo: 'WhatsApp', sunto: 'Nur vorhanden, wenn der Betreiber den offiziellen Dienst von Meta eingerichtet hat, der pro Nachricht kostet.',
    passi: ['Wählen Sie unter Einstellungen › Hinweise „WhatsApp“.', 'Geben Sie Ihre Nummer mit Vorwahl ein und stimmen Sie den Hinweisen zu.', 'Sie bekommen einen Code: Tragen Sie ihn in Scoutly ein.', 'Tippen Sie auf „Test“.'],
    errori: [['WhatsApp fehlt', 'Auf diesem Scoutly ist es nicht aktiv: Nutzen Sie Telegram, den Browser oder E-Mail.'], ['Der Code kommt nicht an', 'Prüfen Sie die Landesvorwahl und ob die Nummer WhatsApp hat.'], ['Ich möchte aufhören', 'Schreiben Sie STOP in den Chat oder entfernen Sie den Kanal in Scoutly.']],
  },
  notifiche: {
    titolo: 'Bestimmen, wie Sie benachrichtigt werden', sunto: 'Sofort, gesammelt, nur bei niedrigen Preisen, nie nachts: für alles oder für eine Suche.',
    passi: ['Wählen Sie unter Einstellungen › Hinweise wann: sofort, stündlich, alle drei Stunden oder einmal am Tag.', 'Stellen Sie Ruhezeiten ein: Hinweise warten und kommen danach.', '„Nur Schnäppchen“ meldet, wenn der Preis im Vergleich zu den anderen Anzeigen der Suche niedrig ist.', 'Erscheinen viele Anzeigen auf einmal, kommen die ersten einzeln und dann eine Übersicht.', 'Für eine wichtige Suche schalten Sie „Dringende Hinweise“ ein: Sie durchbrechen die Ruhezeit und wiederholen sich, bis Sie sie sehen.', 'In jeder Suche wählen Sie, auf welchen Kanälen Sie benachrichtigt werden.'],
    errori: [['„Hinweise nicht verschickt“ erscheint', 'Dort stehen Kanal und Grund. Nach dem Beheben „Erneut versuchen“; mit dem X kommt das Feld nur bei einem neuen Fehler zurück.'], ['Ich habe eine Nachricht verpasst', 'Sie steht unter der Glocke, „Mitteilungen“, und die Anzeige unter „Treffer“.'], ['Auf dem iPhone lässt sich der Browser nicht einschalten', 'Legen Sie Scoutly zuerst auf den Home-Bildschirm und öffnen Sie es von dort.']],
  },
  gestire: {
    titolo: 'Suchen verwalten', sunto: 'Ordnen, pausieren, teilen, archivieren oder wegwerfen, ohne etwas zu verlieren.',
    passi: ['Der Stern legt eine Suche zu den Favoriten auf der Übersicht.', '„Ordnen“ verschiebt Suchen mit den Pfeilen; Gruppen trennen sie nach Thema.', 'Wählen Sie mehrere, um sie zusammen zu pausieren, zu verschieben oder zu archivieren.', '„Archivieren“ legt eine fertige Suche weg: Regeln und Anzeigen bleiben.', '„Löschen“ schickt sie in den Papierkorb: Bis zum angegebenen Datum lässt sie sich unverändert zurückholen.', '„Teilen“ erzeugt einen Link: eine Kopie oder eine gemeinsame Suche mit denselben Regeln.', '„Aus einer Liste“ legt viele Suchen auf einmal an, eine pro Zeile.'],
    errori: [['Ich habe eine Suche aus Versehen gelöscht', 'Suchen › Papierkorb › „Zurückholen“.'], ['Ich kann eine Suche nicht ändern', 'Sie ist gemeinsam und Sie folgen ihr nur. Sie können aussteigen und Ihre Kopie behalten.'], ['Die Grenze ist erreicht', 'Archivieren oder löschen Sie, was Sie nicht mehr brauchen.']],
  },
  annunci: {
    titolo: 'Gefundene Anzeigen lesen', sunto: 'Jede Anzeige sagt, warum ich sie zeige, und jede Entscheidung verbessert die nächsten.',
    passi: ['„Hohe Priorität“: Der Titel nennt genau das Gesuchte; „zu prüfen“: Ich habe Zweifel.', 'Passt sie nicht, tippen Sie auf „Passt nicht“ und wählen das störende Wort: Ich meide es künftig.', '„Ignorieren“ entfernt sie, ohne der Suche etwas beizubringen.', 'Im Menü mit den drei Punkten: zu prüfen, kontaktiert, gekauft, Notiz, Etiketten, Archiv, Teilen.', 'Die Preisnote vergleicht mit mindestens acht ähnlichen Anzeigen derselben Suche. Es sind geforderte Preise, keine Verkaufspreise.', 'Mit „Mehrere auswählen“ vergleichen Sie bis zu vier nebeneinander.'],
    errori: [['Es gibt keine Note', 'Zu wenige Anzeigen zum Vergleich, oder es ist eBay: Dessen Lizenz erlaubt es nicht.'], ['Ein Preis wirkt zu schön', 'Liegt er weit unter den anderen, sage ich es: Prüfen Sie Fotos und Beschreibung und zahlen Sie nur über den Marktplatz.'], ['Die Anzeige ist schon verkauft', 'Vor einem verspäteten Hinweis prüfe ich noch einmal, doch bis zu Ihrem Klick kann sich etwas ändern.']],
  },
  accesso: {
    titolo: 'Probleme beim Anmelden', sunto: 'Die Anmeldung läuft über Google. Abmelden trennt nichts: Suchen und Kanäle laufen weiter.',
    passi: ['Tippen Sie auf „Mit Google anmelden“ und wählen Sie das Konto Ihrer Registrierung.', 'Einstellungen › Konto zeigt die verbundenen Geräte: Beenden Sie eines oder alle anderen.', 'Kommen Sie nicht mehr in Google hinein, stellen Sie das Konto bei Google wieder her: Scoutly hat kein eigenes Passwort.', 'Sie können die Bestätigung in zwei Schritten mit einer Code-App einschalten.'],
    errori: [['„Die Registrierung ist geschlossen“', 'Der Betreiber nimmt gerade keine neuen Personen auf.'], ['Ich bin drin, aber meine Suchen fehlen', 'Sie haben ein anderes Google-Konto benutzt: Melden Sie sich ab und nehmen Sie das richtige.'], ['„Ihr Konto ist gesperrt“', 'Die Seite nennt den Grund. Schreiben Sie dem Betreiber über die Kontakte unten.'], ['Das Telefon mit den Codes ist weg', 'Der Betreiber kann die Bestätigung entfernen, nachdem er geprüft hat, dass Sie es sind.']],
  },
  letture: {
    titolo: 'Wenn ein Abruf nicht gelingt', sunto: 'Ein Marktplatz kann bremsen, ablehnen oder seine Seite ändern. Scoutly hält an, wartet und versucht es in Ruhe wieder.',
    passi: ['Öffnen Sie die Kontodiagnose: Sie sagt, welcher Marktplatz nicht antwortet und warum.', '„Pausiert“ oder „Vorübergehend nicht verfügbar“: Nichts tun, es geht zur angegebenen Zeit weiter.', '„Steht“: Nach mehreren Ablehnungen startet er nur von Hand, durch den Betreiber.', 'Steht bei einer Suche, dass die aktiven Suchen mehr Abrufe verlangen als erlaubt, wird seltener geprüft: Verlängern Sie den Abstand oder archivieren Sie alte.'],
    errori: [['Die Anzeige ist auf der Seite, hier aber nicht', 'Vielleicht erschien sie zwischen zwei Prüfungen und rutschte von der ersten Seite: Verkürzen Sie den Abstand oder machen Sie die Suche genauer.'], ['„Die Seite hat sich geändert“', 'Die Website sieht anders aus: Scoutly braucht ein Update. Melden Sie es.']],
  },
  privacy: {
    titolo: 'Konto und Datenschutz', sunto: 'Die Daten gehören Ihnen: herunterladen, zurückspielen, löschen.',
    passi: ['„Meine Daten herunterladen“ erstellt eine Datei mit Suchen, Kanälen, gemerkten Anzeigen und Notizen.', '„Importieren“ liest sie wieder ein, auch in ein anderes Konto: Vorher sage ich, was sich ändert.', '„Mein Konto löschen“ hält sofort alles an; Sie haben vierzehn Tage Bedenkzeit oder löschen gleich.', 'Haben Sie Telegram-Gruppen verbunden, schließt „Trennen“ den Zugang auch in Telegram.', 'Die Seite Datenschutz sagt, was wie lange gespeichert wird und wer damit arbeitet.'],
    errori: [['Der Import lässt etwas aus', 'Kanäle werden nicht importiert: Sie müssen neu verbunden werden, weil Sie sie bestätigen müssen.'], ['Wer sieht meine Suchen?', 'Kein anderer Nutzer. Marktplätze erhalten die gesuchten Wörter, ohne zu wissen, von wem.']],
  },
  diagnostica: {
    titolo: 'Kontodiagnose', sunto: 'Echte Prüfungen in diesem Moment: Datenbank, Hintergrundarbeit, Kanäle, Marktplätze, Suchen.',
    passi: ['Öffnen Sie die „Kontodiagnose“ aus den Anleitungen oder über „Problem melden“.', 'Tippen Sie auf „Prüfungen starten“: Es dauert wenige Sekunden.', 'Lesen Sie bei allem in Rot die Abhilfe und folgen Sie dem Link.', 'Laden Sie das Ergebnis als TXT oder JSON herunter oder hängen Sie es an eine Meldung.'],
    errori: [['Alles grün, aber Hinweise kommen nicht an', 'Die Nachricht verlässt den Server, das Telefon zeigt sie nicht: Prüfen Sie Stummschaltung und „Nicht stören“.'], ['Stehen meine Daten darin?', 'Nein: keine Passwörter, Schlüssel, Adressen oder Suchwörter.']],
  },
  watchlist: {
    titolo: 'Merkliste', sunto: 'Die Anzeigen, denen Sie folgen, mit oder ohne Suche.',
    passi: ['Tippen Sie bei einer Anzeige auf „Merken“ oder fügen Sie ihren Link auf der Seite Merkliste ein.', 'Einmal am Tag prüfe ich Preis und Verfügbarkeit.', 'Sinkt der Preis, melde ich mich; wird sie verkauft oder entfernt, steht es bei den Mitteilungen.', 'Die Details zeigen den Preisverlauf und die Geschichte der Änderungen.', 'Ergänzen Sie Notizen und Etiketten, markieren Sie, wen Sie kontaktiert haben, vergleichen Sie bis zu vier Anzeigen.'],
    errori: [['Der Link wird nicht erkannt', 'Es muss die Adresse einer Anzeige auf Vinted, eBay oder Subito sein, nicht die einer Suche oder eines Profils.'], ['„Zu überprüfen“', 'Die Seite hat nicht geantwortet: Das heißt nicht verkauft. Ich versuche es wieder.'], ['Ich habe die Suche gelöscht', 'Gemerkte Anzeigen bleiben auf der Merkliste.']],
  },
  anteprima: {
    titolo: 'Ergebnisse ansehen', sunto: 'Ein Probelauf: Sie sehen, was die Suche jetzt fände, ohne Speichern und ohne Hinweise.',
    passi: ['Tippen Sie im Formular auf „Ergebnisse ansehen“.', 'Lesen Sie die Zahlen: erkannt, genau, teilweise, ausgeschlossen. Antippen filtert die Liste.', 'Jede ausgeschlossene Anzeige nennt den Grund.', '„Was ich angesehen habe“ zeigt Marktplätze, Seiten, Zeiten und mögliche Fehler.', 'Ändern Sie eine Regel: Die Zahlen passen sich sofort an dieselben Anzeigen an.', 'Wenn es passt, schalten Sie die Suche ein.'],
    errori: [['„Sie haben schon viele Vorschauen gemacht“', 'Es gibt eine Grenze pro Stunde, getrennt von den Prüfungen: Sie können die Suche auch ohne Vorschau einschalten.'], ['Keine Ergebnisse', 'Vielleicht ist es selten: Schalten Sie ein, ich melde mich, sobald etwas erscheint. Oder kürzen Sie den Namen.']],
  },
};
export default guide;
