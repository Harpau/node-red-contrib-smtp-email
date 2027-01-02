# Projektstand fuer neue Chats

Zuletzt bestaetigter Release-Stand: **2. Januar 2027**.

Dieses Dokument bewahrt Entscheidungen und Pruefergebnisse. Es ersetzt keine
aktuelle Git-, Registry- oder Sicherheitspruefung. Zuerst den Arbeitsbaum,
`package.json` und [CHANGELOG.md](../CHANGELOG.md) lesen; neuere lokale Aenderungen
oder Commits koennen ueber diesen Release-Stand hinausgehen.

## Bestaetigte Veroeffentlichung

| Eintrag | Bestaetigter Wert |
| --- | --- |
| npm-Paket | `@compeso/node-red-contrib-smtp-email` |
| Release | `4.3.0`, auf npm als `latest` veroeffentlicht |
| GitHub | `Harpau/node-red-contrib-smtp-email`, Branch `main` |
| Release-Tag | `v4.3.0`, annotiert |
| Release-Commit | `d1474ad61874557840dcccbbf39583c04319cb97` |
| Produktive Abhaengigkeit | Nodemailer `^11.4.1`; Lockfile: `11.4.1` |
| Mindestversionen | Node.js `>=22.0.0`, Node-RED `>=4.0.0` |
| Lizenz | MIT, Copyright 2026 Harald Paulus |
| Tarball | `compeso-node-red-contrib-smtp-email-4.3.0.tgz`, 28.294 Bytes, 13 Dateien |
| npm `dist.shasum` (SHA1) | `eafabb6f2dbcc745e94dc6705dd7bd419b26bdbd` |
| npm `dist.integrity` | `sha512-6xAi8lODd8FMBRc1VbMe5U/IPyJc6ETMbAdmqttEV4a8T+s+ITZgynSRiQ8QPQWXA6k4W/0vOJCKP4HSAvC52A==` |

- [npm-Paket](https://www.npmjs.com/package/@compeso/node-red-contrib-smtp-email)
- [GitHub-Release v4.3.0](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v4.3.0)
- [Node-RED-Katalog](https://flows.nodered.org/node/@compeso/node-red-contrib-smtp-email)
- [Node-RED-Scorecard](https://flows.nodered.org/node/@compeso/node-red-contrib-smtp-email/scorecard)

4.3.0 behebt die Versandfehler und kleineren Fehler, die nach 4.2.0 aus der
Revision offen waren. Alle wurden mit dem Code von 4.2.0 nachgestellt.

- **Viele Nachrichten auf einmal:** 50 Nachrichten oeffneten 50 Verbindungen.
  Alle Send-Nodes eines Accounts versenden jetzt zusammen hoechstens drei
  gleichzeitig, weitere warten (`lib/send-slots.js`). Drei, weil
  [Microsoft 365](https://learn.microsoft.com/en-us/troubleshoot/exchange/send-emails/smtp-submission-improvements)
  je Postfach nicht mehr erlaubt. Eine Verbindung, die sich gerade abmeldet, kann
  kurz mit der naechsten ueberlappen. Ein Pool von Nodemailer wurde nicht
  verwendet: Die Freigaben fuer Dateien und URLs gelten je Send-Node, ein Pool
  haette sie je Account.
- **Fristen:** 30 Sekunden bis zur fertigen Verbindung statt 2 Minuten, 5 Minuten
  ohne Antwort statt 10. Kuerzer waere riskant: Prueft der Server die Mail noch,
  meldet der Node einen Fehler fuer eine zugestellte Mail.
- **Deploy und Beenden:** Der Node beendet angenommene Nachrichten, hoechstens 10
  Sekunden lang. Danach enden wartende an Ausgang 2, mit einer Warnung im Log.
  Ein ersetzter Node ueberschreibt den Status des neuen nicht mehr. Bei einem
  Full Deploy verwirft Node-RED das Ergebnis weiterhin, weil es auch die Nodes
  dahinter stoppt; das ist in README und Hilfe beschrieben.
- **Absender:** Ohne Absender im Send-Node und im Account bricht der Versand ab.
  Bisher ging die Mail ohne From und mit leerem Rueckweg hinaus.
- **Zahlen** in `subject`, `text` und `html` werden versendet.
- **Port:** Der Editor behaelt `${SMTP_PORT}` und weist Werte ausserhalb von 1 bis
  65535 ab.
- **Fehlermeldung ohne Text:** Ist `localhost` nicht erreichbar, nennt die Meldung
  den Code, zum Beispiel `ECONNREFUSED`.

Die Versionsnummer 4.3.0 hat der Anwender am 1. Januar 2027 gewaehlt. Der Bereich
`^4.0.0` erfasst sie, `~4.2.x` aus dem Palette-Manager nicht.

Der Release lief ueber zwei Pull Requests. Der Code kam mit dem
[Pull Request 31](https://github.com/Harpau/node-red-contrib-smtp-email/pull/31)
auf `main` (`69f1671`), Version, Changelog und Dokumentation mit dem
[Pull Request 32](https://github.com/Harpau/node-red-contrib-smtp-email/pull/32)
(`d1474ad`, `chore: release 4.3.0`). Die CI war in beiden und nach jedem
Fast-Forward von `main` unter Node.js 22, 24 und 26 gruen. Release-Commit, Ziel
des Tags und Registry-`gitHead` sind derselbe Commit. Die Testnachweise stehen
unter [Nachgewiesene Tests fuer 4.3.0](#nachgewiesene-tests-fuer-430).

Der Tag wurde am 2. Januar 2027 um 14:16 UTC gepusht, das Paket um 14:23 UTC
auf npm veroeffentlicht und der GitHub-Release erst nach bestaetigtem
npm-Erfolg um 14:23 UTC aus dem Entwurf freigeschaltet. Veroeffentlicht wurde
aus einem frischen Klon des Tags, dessen `npm pack --dry-run` vorab die
`shasum` des getesteten Artefakts ergab. Vor dem Publish war die npm-Anmeldung
abgelaufen (`npm whoami` mit `E401`); der Anwender meldete sich neu an, danach
gelang der Publish im ersten Versuch. Das CLI meldete den Erfolg, die Registry
nannte die Version aber erst einige Minuten spaeter. Das von npm abgerufene
Tarball war bytegleich mit dem getesteten Artefakt, und eine frische Installation
aus der Registry zog Nodemailer 11.4.1.

Den Katalog-Refresh loeste der Anwender selbst mit **check for update** auf der
Paketseite aus. Am 2. Januar 2027 um 14:29 UTC zeigten Paketseite und Scorecard
**4.3.0**; alle zwoelf angezeigten Regeln (P01 bis P07, N01, N02, D01 bis D03)
trugen einen gruenen Haken. Die Katalogdatei fuer den Palette-Manager nannte zu
dieser Zeit noch 4.2.0; ihr Stand war von 08:23 UTC, also vor der
Veroeffentlichung. Die Uebernahme von 4.3.0 wurde nicht abgewartet; die Abfrage
steht in [RELEASING.md](RELEASING.md), Abschnitt 5.

Fuer diesen Release sind keine Veroeffentlichungsschritte mehr offen. Eine
spaetere Dokumentationsaenderung macht daraus keine erneute npm-Veroeffentlichung.
Ob der heutige Arbeitsbaum sauber oder mit GitHub synchron ist, immer mit Git
feststellen und nicht aus diesem Dokument ableiten.

### Vorheriger Release 4.2.0

Version 4.2.0 war vom 1. Januar 2027, 17:55 UTC, bis zur Veroeffentlichung
von 4.3.0 am 2. Januar 2027 `latest`.

| Eintrag | Bestaetigter Wert |
| --- | --- |
| Release-Tag | `v4.2.0`, annotiert |
| Release-Commit | `44e1d50e8b4dd2c8b62e0d8e9895d801804dee7f` |
| Produktive Abhaengigkeit | Nodemailer `^11.4.1`; Lockfile: `11.4.1` |
| Tarball | `compeso-node-red-contrib-smtp-email-4.2.0.tgz`, 25.114 Bytes, 12 Dateien |
| npm `dist.shasum` (SHA1) | `69677a950ec3fa0491a67613987f836d4ba0d003` |
| npm `dist.integrity` | `sha512-M/3AyytNjpvbKGwgIo16as3mMImhRqmSCgkhDbAuRVpUbWhWnIHo3J06pb1xHUJPX+29MDNEzt2Vh0j6WFF5Kw==` |

- [GitHub-Release v4.2.0](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v4.2.0)

4.2.0 setzte drei Befunde der Revision zum Weiterleiten empfangener Mails um. Die
ersten beiden wurden mit dem Code von 4.1.0 nachgestellt, der dritte in Node-RED.

- **Antworten an den Originalabsender:** Liefert die Standardbelegung von
  `replyTo` keine Adresse, verwendet der Node `msg.email.from`. Bisher stand der
  Originalabsender nirgends in der weitergeleiteten Mail, wenn das Original kein
  Reply-To hatte. Das gilt auch fuer gespeicherte Nodes mit dem Standardpfad.
  Jede andere Einstellung, auch ein leeres Feld, gilt wie konfiguriert.
- **Mails nur mit Attachment** werden versendet, statt mit
  `No email content to send` abzubrechen. Sie erhalten einen leeren Textteil.
  Ohne ihn macht Nodemailer 11.4.1 ein einzelnes Attachment zur Nachricht
  selbst: `headers` des Eintrags fuegten im Versuch Empfaenger hinzu, `raw`
  ersetzte die ganze Mail. 4.1.0 ist davon nicht betroffen, weil dort immer ein
  Text- oder HTML-Teil vorhanden ist.
- **Complete- und Catch-Node:** Ein `complete`-Node loest auch nach einem
  Fehlversand aus und traegt dann das gueltige Ack-Token; ein `catch`-Node
  meldet nichts. Das Verhalten ist unveraendert und jetzt in README und Hilfe
  beschrieben, mit der Warnung vor `imap email ack` hinter einem `complete`-Node.

Die Versionsnummer 4.2.0 hat der Anwender am 28. Dezember 2026 gewaehlt. Der
Bereich `^4.0.0` erfasst sie, `~4.1.x` aus dem Palette-Manager nicht.

Der Release lief ueber zwei Pull Requests. Der Code kam mit dem
[Pull Request 28](https://github.com/Harpau/node-red-contrib-smtp-email/pull/28)
auf `main` (`18a74bf`), Version, Changelog und Dokumentation mit dem
[Pull Request 29](https://github.com/Harpau/node-red-contrib-smtp-email/pull/29)
(`44e1d50`, `chore: release 4.2.0`). Die CI war in beiden und nach jedem
Fast-Forward von `main` unter Node.js 22, 24 und 26 gruen. Release-Commit, Ziel
des Tags und Registry-`gitHead` sind derselbe Commit. Die Testnachweise stehen
unter [Nachgewiesene Tests fuer 4.2.0](#nachgewiesene-tests-fuer-420).

Der Tag wurde am 1. Januar 2027 um 17:51 UTC gepusht, das Paket um 17:55 UTC
auf npm veroeffentlicht und der GitHub-Release erst nach bestaetigtem
npm-Erfolg um 17:55 UTC aus dem Entwurf freigeschaltet. Veroeffentlicht wurde
aus einem frischen Klon des Tags, dessen `npm pack --dry-run` vorab die
`shasum` des getesteten Artefakts ergab. Der Publish gelang im ersten Versuch.
Das CLI meldete den Erfolg, kurz bevor die Registry die Version nannte. Das von
npm abgerufene Tarball war bytegleich mit dem getesteten Artefakt, und eine
frische Installation aus der Registry zog Nodemailer 11.4.1.

Den Katalog-Refresh loeste der Anwender selbst mit **check for update** auf der
Paketseite aus. Am 1. Januar 2027 um 17:57 UTC zeigten Paketseite und Scorecard
**4.2.0**; alle zwoelf angezeigten Regeln (P01 bis P07, N01, N02, D01 bis D03)
trugen einen gruenen Haken. Die Katalogdatei fuer den Palette-Manager nannte zu
dieser Zeit noch 4.1.0; ihr Stand war von 12:35 UTC, also vor der
Veroeffentlichung. Die Fassung vom 2. Januar 2027, 08:23 UTC, nannte 4.2.0.

### Vorheriger Release 4.1.0

Version 4.1.0 war vom 28. Dezember 2026, 09:25 UTC, bis zur Veroeffentlichung
von 4.2.0 am 1. Januar 2027 `latest`.

| Eintrag | Bestaetigter Wert |
| --- | --- |
| Release-Tag | `v4.1.0`, annotiert |
| Release-Commit | `232b2e1070e05f31b0a32fa2fd207ffc0205f5ff` |
| Produktive Abhaengigkeit | Nodemailer `^11.4.1`; Lockfile: `11.4.1` |
| Tarball | `compeso-node-red-contrib-smtp-email-4.1.0.tgz`, 23.832 Bytes, 12 Dateien |
| npm `dist.shasum` (SHA1) | `c878cef1bbce2727269d1562fe3748d33d692560` |
| npm `dist.integrity` | `sha512-qm3GzXaqGG1UHAfmpl77nBwqztvBTUXt9/V+orv4S4e5RABdiuhhd6UV0lGHRBnwjnCFUBKFMyXpUnCU+jYpnA==` |

- [GitHub-Release v4.1.0](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v4.1.0)

4.1.0 behob zwei Fehler, durch die 4.0.0 und fruehere Versionen einen
unvollstaendigen Versand als Erfolg melden. Ein nachgeschalteter IMAP-Ack konnte
danach das Original loeschen. Beide wurden vor der Aenderung mit 4.0.0 gegen
einen lokalen SMTP-Testserver nachgestellt.

- **Empfaenger:** Adressobjekte (`{ name, address }`) und `msg`-Pfade mit
  Klammern (`payload.to[0]`) ergaben nichts; `msg.smtpEmail.rejected` blieb
  leer. Beides funktioniert jetzt, die Pfade in allen Feldern. Andere Werte in
  `to`, `cc`, `bcc` und `from` brechen mit einer Fehlermeldung ab, statt zu
  entfallen. `replyTo` bleibt nachsichtig. Listen gehen als Liste an Nodemailer,
  damit ein offenes Anfuehrungszeichen nicht die folgenden Eintraege mitnimmt.
- **Attachments:** Ein Eintrag ohne `content`, `raw`, `path` und `href` bricht
  ab, ebenso eine `data:`-URI ohne Komma oder mit mehr als 52.428.800 Zeichen.
  Nodemailer 11.4.1 ersetzt solche URIs durch eine leere Datei. Ein leerer
  String oder Buffer in `content` gilt als gewollt leere Datei: Auch empfangene
  Mails koennen leere Dateien enthalten und sollen weiterleitbar bleiben.

Entscheidung des Anwenders vom 28. Dezember 2026: **keine neue Hauptversion**.
Weil neue Eingabeformen dazukommen, ist es 4.1.0. Nachrichten, die 4.0.0
unvollstaendig verschickt, enden damit ohne Major-Sprung an Ausgang 2. Der
Bereich `^4.0.0` erfasst 4.1.0, `~4.0.x` aus dem Palette-Manager nicht. Das
Changelog weist deshalb vorab darauf hin. Der Commit `eea6151` traegt noch die
Kennzeichnung `fix!` aus der Zeit vor der Entscheidung.

Der Release lief am 28. Dezember 2026 ueber zwei Pull Requests. Der Code kam mit
dem [Pull Request 25](https://github.com/Harpau/node-red-contrib-smtp-email/pull/25)
auf `main` (`eea6151`, `2cbf9b1`), Version, Changelog und Dokumentation mit dem
[Pull Request 26](https://github.com/Harpau/node-red-contrib-smtp-email/pull/26)
(`232b2e1`, `chore: release 4.1.0`). Die CI war in beiden und nach jedem
Fast-Forward von `main` unter Node.js 22, 24 und 26 gruen. Release-Commit, Ziel
des Tags und Registry-`gitHead` sind derselbe Commit. Die Testnachweise stehen
unter [Nachgewiesene Tests fuer 4.1.0](#nachgewiesene-tests-fuer-410).

Der Tag wurde am 28. Dezember 2026 um 09:22 UTC gepusht, das Paket um 09:25 UTC
auf npm veroeffentlicht und der GitHub-Release erst nach bestaetigtem
npm-Erfolg um 09:25 UTC aus dem Entwurf freigeschaltet. Veroeffentlicht wurde
aus einem frischen Klon des Tags, dessen `npm pack --dry-run` vorab die
`shasum` des getesteten Artefakts ergab. Der Publish gelang im ersten Versuch.
Das CLI meldete den Erfolg, kurz bevor die Registry die Version nannte. Das von
npm abgerufene Tarball war bytegleich mit dem getesteten Artefakt, und eine
frische Installation aus der Registry zog Nodemailer 11.4.1.

Den Katalog-Refresh loeste der Anwender selbst mit **check for update** auf der
Paketseite aus. Am 28. Dezember 2026 um 09:36 UTC zeigten Paketseite und
Scorecard **4.1.0**; alle zwoelf angezeigten Regeln (P01 bis P07, N01, N02, D01
bis D03) trugen einen gruenen Haken. Die Katalogdatei fuer den Palette-Manager
nannte zu dieser Zeit noch 4.0.0; ihr Stand war von 08:49 UTC, also vor der
Veroeffentlichung. Die Fassung vom 1. Januar 2027, 12:35 UTC, nannte 4.1.0.

### Vorheriger Release 4.0.0

Version 4.0.0 war vom 27. Dezember 2026, 18:13 UTC, bis zur Veroeffentlichung
von 4.1.0 am 28. Dezember 2026 `latest`.

| Eintrag | Bestaetigter Wert |
| --- | --- |
| Release-Tag | `v4.0.0`, annotiert |
| Release-Commit | `1ffdadcff633eb4af53cc92446d4994906f43221` |
| Produktive Abhaengigkeit | Nodemailer `^11.4.1`; Lockfile: `11.4.1` |
| Tarball | `compeso-node-red-contrib-smtp-email-4.0.0.tgz`, 21.885 Bytes, 12 Dateien |
| npm `dist.shasum` (SHA1) | `6059191348da1d32adb7996cbed81006674691a5` |
| npm `dist.integrity` | `sha512-tsIYzDrGNlL6atIeABmScnYrOX61G0wdBg7RSk/DY4HX595xr408Vo2YpBiciUsJ/4mTHYotWzcFDC9cYzBFLA==` |

- [GitHub-Release v4.0.0](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v4.0.0)

4.0.0 hob Nodemailer von `^10.6.11` auf `^11.4.1` und schloss damit
GHSA-6jq5-7362-344c. Dazu schwaerzt `sanitizeErrorMessage` Zugangsdaten seitdem
vollstaendig, auch wenn eines der Geheimnisse ein anderes enthaelt. Warum das
ein Major-Sprung ist und was sich fuer Anwender aendert, steht unter
[Warum es die Patchreleases gibt](#warum-es-die-patchreleases-gibt). Aeltere
Installationen erreicht 4.0.0 nur durch ein bewusstes Update, weil der Bereich
`~3.0.x`, wie ihn der Palette-Manager eintraegt, es ausschliesst.

11.4.1 war am 27. Dezember 2026 die neueste Version und die erste, fuer die das
Nodemailer-Repository kein offenes Advisory nennt; 11.0.0 bis 11.4.0 sind von
GHSA-vjpc-3v99-w874 betroffen.

Der Release lief am 27. Dezember 2026 ueber den
[Pull Request 23](https://github.com/Harpau/node-red-contrib-smtp-email/pull/23):
`dd3a9ea` bringt den Umstieg auf Nodemailer 11, `f0dbac4` die vollstaendige
Schwaerzung, `1ffdadc` (`chore: release 4.0.0`) Version, Changelog und
Dokumentation. Die CI war im Pull Request und nach dem Fast-Forward von `main`
unter Node.js 22, 24 und 26 gruen. Release-Commit, Ziel des Tags und
Registry-`gitHead` sind derselbe Commit. Die Testnachweise stehen unter
[Nachgewiesene Tests fuer 4.0.0](#nachgewiesene-tests-fuer-400).

Der Tag wurde am 27. Dezember 2026 um 18:11 UTC gepusht, das Paket um 18:13 UTC
auf npm veroeffentlicht und der GitHub-Release erst nach bestaetigtem
npm-Erfolg um 18:14 UTC aus dem Entwurf freigeschaltet. Veroeffentlicht wurde
aus einem frischen Klon des Tags, dessen `npm pack --dry-run` vorab die
`shasum` des getesteten Artefakts ergab. Der Publish gelang im ersten Versuch.
Das von npm abgerufene Tarball war bytegleich mit dem Artefakt aus dem Klon,
und eine frische Installation aus der Registry zog Nodemailer 11.4.1.

Den Katalog-Refresh loeste der Anwender selbst mit **check for update** auf der
Paketseite aus. Am 28. Dezember 2026 um 08:15 UTC zeigten Paketseite und
Scorecard **4.0.0**; alle zwoelf angezeigten Regeln (P01 bis P07, N01, N02, D01
bis D03) trugen einen gruenen Haken.

Die Katalogdatei fuer den Palette-Manager nannte zu dieser Zeit noch 3.0.2. Ihr
Stand war vom 28. Dezember, 01:35 UTC, gut sieben Stunden nach der
Veroeffentlichung von 4.0.0 auf npm. Der npm-Publish allein bringt eine Version
also nicht in die Datei; siehe [RELEASING.md](RELEASING.md), Abschnitt 5. Die
Fassung von 08:49 UTC nannte 4.0.0.

Der Dependabot-Pull-Request 20 (Nodemailer 11.1.0) wurde nicht gemergt.
Dependabot schloss ihn am 27. Dezember 2026 um 18:12 UTC selbst, zwei Minuten
nach dem Fast-Forward von `main`.

### Vorheriger Release 3.0.2

Version 3.0.2 war am 27. Dezember 2026 gut eine Stunde lang `latest`, von
16:58 UTC bis zur Veroeffentlichung von 4.0.0. Sie ist von
GHSA-6jq5-7362-344c betroffen.

| Eintrag | Bestaetigter Wert |
| --- | --- |
| Release-Tag | `v3.0.2`, annotiert |
| Release-Commit | `4f7ff77d2a0f1e90517668040bbf6bba9c57dc66` |
| Produktive Abhaengigkeit | Nodemailer `^10.6.11`; Lockfile: `10.6.11` |
| Tarball | `compeso-node-red-contrib-smtp-email-3.0.2.tgz`, 20.376 Bytes, 12 Dateien |
| npm `dist.shasum` (SHA1) | `d2b8a7e78a279458e375c38b2d06bf1ab9675e13` |
| npm `dist.integrity` | `sha512-DpBI6TAwVyb/0zsar6TdM5lZ0zolmm4qLCbRxCyrTvNs/xoGYETVDaHJTdCpYA/74hrNXi3iWowdgllhWfOlOw==` |

- [GitHub-Release v3.0.2](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v3.0.2)

3.0.2 brachte eine Aenderung: Nodemailer `^10.6.11` statt `^10.6.7` wegen fuenf
Advisories zum Adressparser; siehe
[Warum es die Patchreleases gibt](#warum-es-die-patchreleases-gibt). Eigener
Laufzeitcode blieb unveraendert. Die README nennt seitdem, dass auch ein Eintrag mit
zwei Adressen oder einem zweiten `@` keinen Empfaenger nennt.

Von den Advisories, die erst in 11.x behoben sind, trifft 3.0.2 nur
GHSA-6jq5-7362-344c; siehe
[Warum es die Patchreleases gibt](#warum-es-die-patchreleases-gibt). Die uebrigen
treffen dieses Paket nach Durchsicht nicht: Es uebergibt weder `service`
(GHSA-66j7-cqp9-q65m) noch eine Verbindungs-URL (GHSA-7pv9-32cg-2c45,
GHSA-hx48-g5f7-gf47), lehnt `tls` in Attachments ab (GHSA-3p5m-c923-8vwg) und
setzt die Zugriffssperren am Transport (GHSA-cmwp-c7pw-77gh).
GHSA-vjpc-3v99-w874 betrifft nur 11.0.0 bis 11.4.0.

Der Release lief am 27. Dezember 2026 ueber den
[Pull Request 21](https://github.com/Harpau/node-red-contrib-smtp-email/pull/21):
`1d1636f` bringt das Nodemailer-Update mit seinen Regressionstests und dem
Absatz in der README, `4f7ff77` (`chore: release 3.0.2`) Version, Changelog
und Dokumentation. Die CI war im Pull Request und nach dem Fast-Forward von
`main` unter Node.js 22, 24 und 26 gruen. Release-Commit, Ziel des Tags und
Registry-`gitHead` sind derselbe Commit. Die Testnachweise stehen unter
[Nachgewiesene Tests fuer 3.0.2](#nachgewiesene-tests-fuer-302).

Der Tag wurde am 27. Dezember 2026 um 16:53 UTC gepusht, das Paket um 16:58 UTC
auf npm veroeffentlicht und der GitHub-Release erst nach bestaetigtem
npm-Erfolg um 16:59 UTC aus dem Entwurf freigeschaltet. Veroeffentlicht wurde
aus einem frischen Klon des Tags, dessen `npm pack --dry-run` vorab die
`shasum` des getesteten Artefakts ergab. Der Publish gelang im ersten Versuch.
Das CLI hatte den Erfolg schon gemeldet, als die Registry die Version noch mit
`E404` beantwortete; gut eine Minute spaeter nannte sie 3.0.2. Das von npm
abgerufene Tarball war bytegleich mit dem getesteten Artefakt, und eine frische
Installation aus der Registry zog Nodemailer 10.6.11.

Den Katalog-Refresh loeste der Anwender am 27. Dezember 2026 gegen 17:00 UTC
selbst mit **check for update** auf der Paketseite aus. Die Seite zeigte davor
3.0.1 und danach **3.0.2**, abgerufen um 17:03 UTC. Die Scorecard-Seite nannte
ebenfalls 3.0.2 und eine Abhaengigkeit; alle zwoelf angezeigten Regeln (P01 bis
P07, N01, N02, D01 bis D03) trugen einen gruenen Haken.

Die Scorecard prueft anders als noch bei 3.0.1 am 14. Dezember. **D03** heisst
jetzt **No deprecated or vulnerable dependencies**: Die Regel verlangt nicht
mehr die neueste Version, sondern warnt, wenn die Version, die npm installieren
wuerde, abgekuendigt ist oder `npm audit` fuer sie eine Luecke kennt. Nodemailer
10.x ist damit zulaessig; wird GHSA-6jq5-7362-344c in die GitHub Advisory
Database aufgenommen, warnt D03 voraussichtlich auch ohne neuen Release. **P02**
heisst jetzt **Repository is for this package** und wird wieder angezeigt.

Die Katalogdatei fuer den Palette-Manager nannte um 17:03 UTC noch 3.0.1; ihr
Stand war von 16:54 UTC, also vor der Veroeffentlichung. Die Uebernahme in die
Datei wurde nicht abgewartet; die Abfrage steht in [RELEASING.md](RELEASING.md),
Abschnitt 5.

### Vorheriger Release 3.0.1

Version 3.0.1 war vom 14. bis 27. Dezember 2026 `latest`. Der Bereich `^10.6.7`
erlaubt Nodemailer 10.6.11, erzwingt es aber nicht: Eine bestehende
Installation behaelt die Version, die sie beim Installieren bekam.

| Eintrag | Bestaetigter Wert |
| --- | --- |
| Release-Tag | `v3.0.1`, annotiert |
| Release-Commit | `db89c25f9a88739ebc20fc861d85550e3a908349` |
| Produktive Abhaengigkeit | Nodemailer `^10.6.7`; Lockfile: `10.6.7` |
| Tarball | `compeso-node-red-contrib-smtp-email-3.0.1.tgz`, 19.934 Bytes, 12 Dateien |
| npm `dist.shasum` (SHA1) | `dc9d89c0b8538902ec7af25c166f6c485a8c6d2c` |
| npm `dist.integrity` | `sha512-L6mKzC0V7+ahJm01Qbb+LIpVQ5b9cYQP9ysAFgXEBkj//KmlmvGV4FzIgGkNI0GHpgBcLZwYYRcTXfy8Ce+g+g==` |

- [GitHub-Release v3.0.1](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v3.0.1)

3.0.1 brachte eine Aenderung: Nodemailer `^10.6.7` statt `^10.6.5` wegen
GHSA-2rr7-3r8j-j22f und GHSA-7j7x-qp4q-rwj3; siehe
[Warum es die Patchreleases gibt](#warum-es-die-patchreleases-gibt). Eigener
Laufzeitcode blieb unveraendert. Die README nennt seitdem, dass mehrere Empfaenger
mit Kommas zu trennen sind.

Der Release lief am 14. Dezember 2026 ueber den
[Pull Request 16](https://github.com/Harpau/node-red-contrib-smtp-email/pull/16):
`cc7aaf8` bringt das Nodemailer-Update mit seinen Regressionstests und dem
Absatz in der README, `db89c25` (`chore: release 3.0.1`) Version, Changelog
und Dokumentation. Die CI war im Pull Request und nach dem Fast-Forward von
`main` unter Node.js 22, 24 und 26 gruen. Durch den Fast-Forward sind
Release-Commit, Ziel des Tags und Registry-`gitHead` derselbe Commit. Die
Testnachweise stehen unter
[Nachgewiesene Tests fuer 3.0.1](#nachgewiesene-tests-fuer-301).

Der Tag wurde am 14. Dezember 2026 um 09:33 UTC gepusht, das Paket um 09:41 UTC
auf npm veroeffentlicht und der GitHub-Release erst nach bestaetigtem
npm-Erfolg um 09:42 UTC aus dem Entwurf freigeschaltet. Veroeffentlicht wurde
aus einem frischen Klon des Tags, dessen `npm pack --dry-run` vorab die
`shasum` des getesteten Artefakts ergab; siehe [RELEASING.md](RELEASING.md),
Abschnitt 4. Vor dem Publish antwortete `npm whoami` mit `E401`; der Anwender
meldete sich mit `npm login` neu an. Der Publish gelang danach im ersten
Versuch, und die Registry nannte die Version rund 20 Sekunden nach dem
Veroeffentlichungszeitpunkt. Das von npm abgerufene Tarball war bytegleich mit
dem getesteten Artefakt.

Den Katalog-Refresh loeste am 14. Dezember 2026 gegen 10:00 UTC **check for
update** auf der Paketseite aus, nach Freigabe des Anwenders und dessen
Anmeldung auf der Seite. Die Seite zeigte davor 3.0.0, antwortete mit
"Updated @compeso/node-red-contrib-smtp-email (3.0.1)" und zeigte danach
**3.0.1**. Die Scorecard-Seite nannte ebenfalls 3.0.1, als unterstuetzte
Node-RED-Versionen 4.1.18 und 5.0.10 und eine Abhaengigkeit. Alle zwoelf
angezeigten Scorecard-Regeln einschliesslich **Dependencies use latest
versions** trugen einen gruenen Haken. Die Regel **P02 "Name matches
repository"** wurde wie bei 3.0.0 nicht angezeigt; zur Einordnung siehe
[Vorheriger Release 2.0.0](#vorheriger-release-200).

Die Katalogdatei `https://catalogue.nodered.org/catalogue.json`, aus der der
Palette-Manager von Node-RED seine Versionen liest, nannte um 10:00 UTC noch
3.0.0. Ihr Stand war von 09:12 UTC, also vor der Veroeffentlichung. Sie wird
unabhaengig vom Katalog-Refresh nach eigenem Zeitplan neu erzeugt. Die Fassung
von 10:12 UTC, abgerufen um 10:13 UTC, nannte 3.0.1, rund eine halbe Stunde
nach der Veroeffentlichung. Damit steht 3.0.1 dem Palette-Manager zur
Verfuegung; im Palette-Manager selbst wurde das nicht geprueft. Die am
14. Dezember 2026 abgerufenen Fassungen trugen die Zeiten 08:12, 09:12 und
10:12 UTC. Die Abfrage steht in [RELEASING.md](RELEASING.md), Abschnitt 5.

Der Dependabot-Pull-Request 15 (Nodemailer 10.6.6) wurde nicht gemergt.
Dependabot schloss ihn am 14. Dezember 2026 um 08:52 UTC selbst, zwei Minuten
nach dem Fast-Forward von `main`.

### Vorheriger Release 3.0.0

Version 3.0.0 war vom 9. Dezember 2026 bis zur Veroeffentlichung von 3.0.1 am
14. Dezember 2026 `latest`. Der Bereich `~3.0.x`, wie ihn der Palette-Manager
eintraegt, erfasst 3.0.1; ein `npm update` aus diesem Bereich wurde nicht
ausprobiert.

| Eintrag | Bestaetigter Wert |
| --- | --- |
| Release-Tag | `v3.0.0`, annotiert |
| Release-Commit | `5fff55e1a5a2e961dfdb73a7e69debb10a987567` |
| Produktive Abhaengigkeit | Nodemailer `^10.6.5`; Lockfile: `10.6.5` |
| Tarball | `compeso-node-red-contrib-smtp-email-3.0.0.tgz`, 19.498 Bytes, 12 Dateien |
| npm `dist.shasum` (SHA1) | `e567b75b41b83dcc2e16af9f0e6c1f613a688f05` |
| npm `dist.integrity` | `sha512-62jq66Y0c96DMQVhp2Of/3BD/+Ffe/LuE6jzttWL1JajpWg8wGW7v57ejj3M4QBTeZ8M2h37ncx+lQs+xrFncg==` |

- [GitHub-Release v3.0.0](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v3.0.0)

3.0.0 brachte vier Aenderungen:

- Startpruefung und Versand verlangen fuer Konten mit Login eine
  verschluesselte Verbindung sowie eine erfolgreiche Anmeldung. Die Regel gilt
  auch fuer bestehende Konten; deshalb der Major-Sprung. Hinweise zum Umstieg
  stehen in der README.
- Der Send-Editor erhaelt beim Speichern importierter Flows die
  Attachment-Freigaben, der Account-Editor die TLS-Einstellungen.
- Im Beispiel-Flow startet ein manueller Inject den Abruf einschliesslich
  Anhaengen. Nur der Ack nach SMTP-Annahme veranlasst die Loeschung.
- Nodemailer `^10.6.5` statt `^10.6.4` wegen GHSA-qmf5-h269-h7pm; siehe
  [Warum es die Patchreleases gibt](#warum-es-die-patchreleases-gibt).

Die ersten drei kamen am 9. Dezember 2026 ueber den
[Pull Request 12](https://github.com/Harpau/node-red-contrib-smtp-email/pull/12)
per Fast-Forward auf `main` (`afdfaa5`, `2c3deac`, `4d1758c`, dazu `36abf65`
fuer dieses Dokument). Der Release selbst lief ueber den
[Pull Request 13](https://github.com/Harpau/node-red-contrib-smtp-email/pull/13):
`f30734d` bringt das Nodemailer-Update mit seinem Regressionstest, `5fff55e`
(`chore: release 3.0.0`) Version, Changelog und Dokumentation. Die CI war in
beiden Pull Requests und nach jedem Fast-Forward von `main` unter Node.js 22,
24 und 26 gruen. Durch den Fast-Forward sind Release-Commit, Ziel des Tags und
Registry-`gitHead` derselbe Commit. Die Testnachweise stehen unter
[Nachgewiesene Tests fuer 3.0.0](#nachgewiesene-tests-fuer-300).

Der Tag wurde am 9. Dezember 2026 gepusht, das Paket um 17:25 UTC auf npm
veroeffentlicht und der GitHub-Release erst nach bestaetigtem npm-Erfolg um
17:26 UTC aus dem Entwurf freigeschaltet. Veroeffentlicht wurde aus einem
frischen Klon des Tags, dessen `npm pack --dry-run` vorab die `shasum` des
getesteten Artefakts ergab; siehe [RELEASING.md](RELEASING.md), Abschnitt 4.
Ein erster Publish-Versuch um 17:08 UTC endete ohne Veroeffentlichung mit
`E404`, weil der Bestaetigungslink ablief, bevor er bestaetigt war; der zweite
gelang. Das von npm heruntergeladene Tarball war bytegleich mit dem getesteten
Artefakt.

Den Katalog-Refresh loeste am 9. Dezember 2026 gegen 17:27 UTC **check for
update** auf der Paketseite aus, nach Freigabe des Anwenders in dessen
angemeldeter Browser-Sitzung. Die Seite zeigte davor 2.0.0, antwortete mit
"Updated @compeso/node-red-contrib-smtp-email (3.0.0)" und zeigte danach
**3.0.0**. Die Scorecard-Seite nannte ebenfalls 3.0.0, als unterstuetzte
Node-RED-Versionen 4.1.18 und 5.0.10 und eine Abhaengigkeit. Alle zwoelf
angezeigten Scorecard-Regeln einschliesslich **Dependencies use latest
versions** trugen einen gruenen Haken. Die Regel **P02 "Name matches
repository"** wurde wie bei 2.0.0 nicht angezeigt; zur Einordnung siehe
[Vorheriger Release 2.0.0](#vorheriger-release-200).

Die Katalogdatei `https://catalogue.nodered.org/catalogue.json`, aus der der
Palette-Manager von Node-RED seine Versionen liest, nannte um 17:29 UTC noch
2.0.0. Ihr Stand war von 16:12 UTC, also vor der Veroeffentlichung. Sie wird
unabhaengig vom Katalog-Refresh nur einige Male am Tag neu erzeugt. Bis dahin
bot der Palette-Manager 3.0.0 nicht als Update an. Die Uebernahme in die
Datei wurde nicht abgewartet; die Fassung der Datei vom 14. Dezember 2026,
08:12 UTC, nannte 3.0.0.

### Vorheriger Release 2.0.0

Version 2.0.0 war vom 7. Dezember 2026 bis zur Veroeffentlichung von 3.0.0 am
9. Dezember 2026 `latest`. Wie bei 1.0.3 bleibt ein `npm update` im Bereich
`~2.0.x`, wie ihn der Palette-Manager eintraegt, bei 2.0.0; 3.0.0 kommt nur
durch ein bewusstes Update.

| Eintrag | Bestaetigter Wert |
| --- | --- |
| Release-Tag | `v2.0.0`, annotiert |
| Release-Commit | `b667716eef536b9c71020d368fcd17b555fb4517` |
| Produktive Abhaengigkeit | Nodemailer `^10.6.4`; Lockfile: `10.6.4` |
| Tarball | `compeso-node-red-contrib-smtp-email-2.0.0.tgz`, 17.144 Bytes, 12 Dateien |
| npm `dist.shasum` (SHA1) | `5f06a0443f2ee19d58bcb76a21a7ac381ab650dc` |
| npm `dist.integrity` | `sha512-KkbZGtDuf8ZfRf16of/nyeo8kDYeZkq1521LfNXLEGiP1teXT+Jv1LfAXuERtHm7mCw3/PRmw+xLhtj4jwD04A==` |

- [GitHub-Release v2.0.0](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v2.0.0)

Der Release lief ueber den
[Pull Request 9](https://github.com/Harpau/node-red-contrib-smtp-email/pull/9):
`0235a0d` bringt die Attachment-Pruefung, `59eb3fa` (`chore: release 2.0.0`)
Version und Changelog. Die CI war dort und nach dem Fast-Forward von `main`
unter Node.js 22, 24 und 26 gruen. Vor dem Tag kamen noch das
[Praxistest-Kommando](#praxistest-kommando) (Pull Request 8, Merge-Commit
`241bfc8`) und dessen Szenarien 16 bis 19 (Pull Request 10, `b667716`) auf
`main`. Beide aendern keine ausgelieferte Datei: Das Tarball aus `59eb3fa` und
das aus `b667716` sind bytegleich. Entscheidung vom 7. Dezember 2026: Der Tag
sitzt auf `b667716`, der Spitze von `main`, damit der getaggte Stand das
Kommando samt den Szenarien fuer 2.0.0 enthaelt. Release-Commit, Ziel des Tags
und Registry-`gitHead` sind deshalb `b667716` und nicht der Commit
`chore: release 2.0.0`.

Der Tag wurde am 7. Dezember 2026 gepusht, das Paket um 17:48 UTC auf npm
veroeffentlicht und der GitHub-Release erst nach bestaetigtem npm-Erfolg um
17:49 UTC aus dem Entwurf freigeschaltet. Veroeffentlicht wurde aus einem
frischen Klon des Tags und nicht aus dem Worktree der Vorbereitung, weil npm
dort keinen `gitHead` eingetragen haette; siehe [RELEASING.md](RELEASING.md),
Abschnitt 4. Die Registry nannte die Version erst gut anderthalb Minuten nach
der Erfolgsmeldung des CLI. Das von npm heruntergeladene Tarball war bytegleich
mit dem getesteten Artefakt.

Im Node-RED-Katalog stand die Paketseite am 7. Dezember 2026 gegen 18:17 UTC
bereits auf **2.0.0**, als sie nach Anmeldung geprueft wurde; **check for
update** antwortete "Module already at latest version". Wodurch der Eintrag
zuvor aktualisiert wurde, ist nicht bekannt; wenige Minuten frueher zeigte die
Seite ohne Anmeldung noch 1.0.3. Die Scorecard-Seite nannte ebenfalls 2.0.0,
als unterstuetzte Node-RED-Versionen 4.1.18 und 5.0.10 und eine Abhaengigkeit.
Alle zwoelf angezeigten Scorecard-Regeln einschliesslich **Dependencies use
latest versions** trugen einen gruenen Haken. Die Regel **P02 "Name matches
repository"** wurde wie bei 1.0.3 nicht angezeigt. Bei 1.0.3 stand ihr Eintrag
mit rotem Symbol nur als HTML-Kommentar im Seitenquelltext; den Zustand der
Regeln deshalb an der dargestellten Seite ablesen, nicht am Quelltext. Die
Pruefung war am 7. Dezember 2026 in node-red-dev-cli weiterhin deaktiviert; ein
rotes P02 ist kein Paketfehler und nicht zu beheben.

Die Katalogdatei `https://catalogue.nodered.org/catalogue.json`, aus der der
Palette-Manager von Node-RED seine Versionen liest, nannte um 18:19 UTC noch
1.0.2. Ihr Stand war von 07:54 UTC, also vor beiden Veroeffentlichungen dieses
Tages. Sie wird unabhaengig vom Katalog-Refresh nur einige Male am Tag neu
erzeugt. Bis dahin bot der Palette-Manager weder 1.0.3 noch 2.0.0 als Update
an. Die Uebernahme in die Datei wurde nicht abgewartet; die Fassung der Datei
vom 9. Dezember 2026, 16:12 UTC, nannte 2.0.0.

### Vorheriger Release 1.0.3

Version 1.0.3 wurde am selben Tag vor 2.0.0 veroeffentlicht und war knapp acht
Stunden lang `latest`. Ein `npm update` im Bereich `~1.0.x`, wie ihn der
Palette-Manager eintraegt, bleibt bei 1.0.3; 2.0.0 kommt nur durch ein
bewusstes Update.

| Eintrag | Bestaetigter Wert |
| --- | --- |
| Release-Tag | `v1.0.3`, annotiert |
| Release-Commit | `27814e0f6cb90cff5ff132063d037ea318e132e7` |
| Produktive Abhaengigkeit | Nodemailer `^10.6.4`; Lockfile: `10.6.4` |
| Tarball | `compeso-node-red-contrib-smtp-email-1.0.3.tgz`, 13.281 Bytes, 11 Dateien |
| npm `dist.shasum` (SHA1) | `4ce89665d586434357da591bf616f864ab5a8985` |
| npm `dist.integrity` | `sha512-XVoBzlQDeUd6YfeQHCt9j9o3cvYFFuNjDFk1gHymAc9xvQBttLKiB1MPyS370Wb+xJayXSVPV/tb1zdcSiV09Q==` |

- [GitHub-Release v1.0.3](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v1.0.3)

Der Release lief ueber den
[Pull Request 7](https://github.com/Harpau/node-red-contrib-smtp-email/pull/7)
(Branch `claude/release-1.0.3`). Die CI war dort und nach dem Fast-Forward von
`main` unter Node.js 22, 24 und 26 gruen. Durch den Fast-Forward sind
Release-Commit, Ziel des Tags und Registry-`gitHead` derselbe Commit.

Commit und Tag wurden am 7. Dezember 2026 gepusht, das Paket um 10:05 UTC auf
npm veroeffentlicht und der GitHub-Release erst nach bestaetigtem npm-Erfolg um
12:10 UTC aus dem Entwurf freigeschaltet. Der erste Publish-Versuch endete ohne
Veroeffentlichung, weil der Bestaetigungslink abgelaufen war; der zweite
gelang. Das von npm heruntergeladene Tarball war bytegleich mit dem getesteten
Artefakt. Es war beim ersten Abruf 45 Sekunden nach dem Publish herunterladbar,
bei 1.0.2 erst nach rund drei Minuten.

Den Katalog-Refresh loeste der Anwender am 7. Dezember 2026 nach Anmeldung auf
der Paketseite aus. Die Node-RED Flow Library zeigte anschliessend **1.0.3**
als Paketversion; die Scorecard-Seite nannte ebenfalls 1.0.3, als unterstuetzte
Node-RED-Versionen 4.1.18 und 5.0.10 und eine Abhaengigkeit. Alle zwoelf
angezeigten Scorecard-Regeln (P01, P03 bis P08, N01, N02, D01 bis D03) trugen
einen gruenen Haken. Die Katalogdatei nannte um 12:40 UTC noch 1.0.2.

## Warum es die Patchreleases gibt

Version 1.0.0 brachte die Verbindungspruefung beim Deploy, die MIT-Lizenz und die
ergaenzten Paketmetadaten. Der Anwender bestaetigte den Node-RED-Praxistest.

Version 1.0.1 (16. September 2026) hob die Abhaengigkeit von `nodemailer: ^9.1.1`
auf `^10.0.10`, weil der alte Bereich Nodemailer 10 ausschloss und die
Node-RED-Scorecard zu Recht vor einer veralteten Abhaengigkeit warnte. Eigener
Laufzeitcode wurde nicht geaendert.

Version 1.0.2 (25. Oktober 2026) reagiert auf drei am 23. Oktober 2026
veroeffentlichte Advisories mittlerer Schwere im Adress-Parser von Nodemailer
(GHSA-85x2-q946-cp5h, GHSA-m943-m63m-w62w, GHSA-8c8m-p3m8-cjg8; betroffen 3.0.0
bis 10.1.3, behoben ab 10.1.4). Speziell geformte Adressen in `to`, `cc` oder
`bcc` konnten zu einer Zustellung an eine Domain fuehren, die der Header nicht
nennt. Da Empfaengerfelder aus `msg`-Pfaden und damit aus Headern empfangener
Mails gelesen werden koennen, ist das fuer dieses Paket relevant. Das Lockfile
stand auf 10.0.10 und `npm audit` meldete die Advisories. 1.0.2 hob den Bereich
auf `^10.2.1` und das Lockfile auf 10.2.1; eigener Laufzeitcode wurde nicht
geaendert. Zusaetzlich erzeugt der Integrationstest fuer die Verbindungspruefung
vor den Tests einmal einen TLS Secure Context, weil das erstmalige Laden des
Zertifikatsspeichers (rund 0,8 Sekunden, unter paralleler Testlast bis 1,7
Sekunden) den TLS-Fehlertest gelegentlich in seinen 2-Sekunden-Timeout laufen
liess. Das aendert nichts am Paketinhalt.

Version 1.0.3 (7. Dezember 2026) hob den Bereich auf `^10.6.4` und das Lockfile
auf 10.6.4, weil Nodemailer seit 10.2.1 Fehler behoben hat, die dieses Paket
betreffen. Eigener Laufzeitcode wurde nicht geaendert. Der Bereich `^10.2.1`
von 1.0.2 erlaubte die korrigierten Versionen bereits, erzwang sie aber nicht.

- Adressverarbeitung (GHSA-3q53-mvfw-q9v8 und GHSA-2g53-87p2-4qq8, beide vom
  10. November 2026, mittlere Schwere, behoben ab 10.4.1): Eine praeparierte
  Adresse in `to`, `cc` oder `bcc` konnte an eine andere Domain zugestellt
  werden, als ein standardkonformer Leser derselben Adresse ableitet. Mit dem
  Send-Node nachgestellt: Bei Leerraum vor einem Domain-Punkt trug der
  Envelope-Empfaenger bis Nodemailer 10.4.0 eine gekuerzte Domain.
- Prozessabbruch (behoben ab 10.6.2, ohne Advisory): Ein Attachment-Eintrag mit
  einem Wert, der sich nicht in Text wandeln laesst, zum Beispiel ein Objekt
  als `contentTransferEncoding`, beendete bis Nodemailer 10.6.1 den
  Node.js-Prozess und damit Node-RED. Bis 1.0.3 reichte das Paket das
  Attachment-Array ungeprueft an Nodemailer weiter; betroffen waren Flows, die
  es aus fremden strukturierten Daten bauen. Mit Nodemailer ab 10.6.2 endet
  eine solche Nachricht an Ausgang 2.
- GHSA-w5r8-mmxv-957g (2. Dezember 2026, mittlere Schwere, behoben ab 10.6.3)
  betrifft die Option `attachDataUrls`, die dieses Paket nicht setzt.

Lehre aus 1.0.1 und 1.0.2: `npm audit` **und** `npm outdated` regelmaessig
pruefen, nicht nur vor einem Release. Die Advisories erschienen fuenf Wochen nach
1.0.1 und blieben unbemerkt, weil nichts automatisch pruefte. Seit dem
26. Oktober 2026 fuehrt GitHub Actions (`.github/workflows/ci.yml`) bei jedem
Push auf `main` und jedem Pull Request `npm ci`, `npm test`,
`npm audit --audit-level=moderate` und `npm run pack:check` auf Node.js 22, 24
und 26 aus, und Dependabot (`.github/dependabot.yml`) prueft woechentlich
Nodemailer und die verwendeten Actions. Beides laeuft nur im Repository: der
Node-RED-Praxistest und die Veroeffentlichung bleiben manuelle Schritte.

Lehre aus 1.0.3: Ein gruenes `npm audit` und fehlende Dependabot-Alerts belegen
nicht, dass ein Nodemailer-Update keine Sicherheitskorrektur enthaelt. Beide
kennen nur die GitHub Advisory Database. Nodemailer veroeffentlicht Advisories
zuerst im eigenen Repository; die drei genannten standen am 7. Dezember 2026
noch nicht in der Datenbank, die beiden aelteren knapp vier Wochen nach ihrer
Veroeffentlichung. Dependabot hatte seit dem 8. November 2026 woechentlich
einen Pull Request fuer die jeweils neueste Nodemailer-Version geoeffnet
(Pull Requests 2 bis 6). Sie blieben unbearbeitet und ersetzten einander, weil
nichts auf eine Sicherheitskorrektur hinwies. Solche Pull Requests zeitnah
anhand der Repository-Advisories und der Release Notes von Nodemailer
bewerten; die Abfragen stehen in [RELEASING.md](RELEASING.md), Abschnitt 2.

Version 2.0.0 (7. Dezember 2026) ist kein Patchrelease. Sie aendert eigenes
Verhalten: Attachment-Eintraege werden geprueft, und Datei- und URL-Zugriff
braucht eine Freigabe am Send-Node. Anlass war die Beobachtung aus 1.0.3, dass
das Attachment-Array ungeprueft an Nodemailer ging. Ein Eintrag aus fremden
Daten konnte damit jede fuer Node-RED lesbare Datei oder die Antwort einer nur
intern erreichbaren URL versenden. Die Entscheidung dazu steht im naechsten
Abschnitt.

Version 3.0.0 (9. Dezember 2026) aendert erneut eigenes Verhalten: Konten mit
Zugangsdaten senden nur noch verschluesselt und nach erfolgreicher Anmeldung.
Bis 2.0.0 verlangte nur die Startpruefung die Anmeldung. Der Versand meldete
sich im Klartext an, wenn der Server kein STARTTLS anbot, und ging ohne
Anmeldung hinaus, wenn der Server kein AUTH anbot. Wer das STARTTLS-Angebot
auf dem Netzwerkweg entfernen konnte, konnte so die Zugangsdaten mitlesen.

Dazu hebt 3.0.0 den Nodemailer-Bereich auf `^10.6.5` und das Lockfile auf
10.6.5, wegen GHSA-qmf5-h269-h7pm (9. Dezember 2026, mittlere Schwere, behoben
ab 10.6.5). Bei freigegebenem URL-Zugriff gingen die `httpHeaders` eines
Attachments mit, wenn die URL auf einen anderen Host weiterleitete, ausser
`Authorization`, `Cookie` und `Proxy-Authorization`. Ein Schluessel in einem
eigenen Header wie `x-api-key` erreichte damit das Weiterleitungsziel. Mit
dem Send-Node nachgestellt: Mit Nodemailer 10.6.4 kam der eigene Header beim
Ziel der Weiterleitung an, mit 10.6.5 nicht mehr. Das Advisory erschien am
9. Dezember 2026 um 04:01 UTC im Nodemailer-Repository, wenige Stunden vor der
Vorbereitung des Release. `npm audit` meldete fuer das Lockfile 10.6.4 nichts,
und ein Dependabot-Pull-Request lag nicht vor. Gefunden haben es die Abfragen
aus [RELEASING.md](RELEASING.md), Abschnitt 2; das bestaetigt die Lehre aus
1.0.3.

Version 3.0.1 (14. Dezember 2026) hebt den Bereich auf `^10.6.7` und das
Lockfile auf 10.6.7, wegen GHSA-2rr7-3r8j-j22f (hohe Schwere) und
GHSA-7j7x-qp4q-rwj3 (mittlere Schwere). Beide erschienen am 13. Dezember 2026
um 17:30 UTC im Nodemailer-Repository, betreffen alle Versionen bis 10.6.6 und
sind ab 10.6.7 behoben. Eigener Laufzeitcode wurde nicht geaendert. Der
Bereich `^10.6.5` von 3.0.0 erlaubte 10.6.7 bereits, erzwang es aber nicht.

- Eine praeparierte Adresse in `to`, `cc` oder `bcc` wurde an ein anderes
  Postfach zugestellt, als eine Pruefung derselben Adresse erwartet. Mit dem
  Send-Node nachgestellt: Mit Nodemailer 10.6.5 ging
  `user@other.example @allowed.example` an `user@other.example`, obwohl der
  Wert auf die erlaubte Domain endet, und `victim . attacker@corp.example` an
  `attacker@corp.example`. Mit 10.6.7 nennt der erste Eintrag keinen
  Empfaenger, der zweite geht an `victim.attacker@corp.example`.
- Verhaltensaenderung durch 10.6.7: Ein Eintrag mit einem zweiten `@` hinter
  der Adresse oder zwei Adressen, die nur ein Leerzeichen trennt, nennt keinen
  Empfaenger mehr; bisher ging die Nachricht an die erste Adresse. Andere
  Eintraege desselben Felds erhalten die Nachricht weiterhin. Bleibt kein
  Empfaenger uebrig, endet der Versand an Ausgang 2 mit
  `No recipients defined`. Kommas trennen Empfaenger wie bisher, im Vergleich
  beider Versionen auch Semikolons.
- `npm audit` meldete fuer das Lockfile 10.6.5 nichts, und GitHub zeigte keinen
  Dependabot-Alert: Beide Advisories fehlten am 14. Dezember 2026 in der GitHub
  Advisory Database. Der Dependabot-Pull-Request 15 vom 13. Dezember 2026,
  04:22 UTC, schlug 10.6.6 vor. Diese Version enthaelt die Korrektur nicht;
  10.6.7 erschien gut 13 Stunden spaeter. Gefunden haben es wieder die
  Abfragen aus [RELEASING.md](RELEASING.md), Abschnitt 2, diesmal bei einer
  Statusanalyse ohne Release-Anlass.

Version 3.0.2 (27. Dezember 2026) hebt den Bereich auf `^10.6.11` und das
Lockfile auf 10.6.11, wegen fuenf Advisories zum Adressparser, erschienen
zwischen dem 19. und 22. Dezember 2026:
GHSA-ppgq-hq5v-jvjg und GHSA-88gx-fmgj-xx9h (hohe Schwere),
GHSA-x4pp-6hmm-9gm8, GHSA-wwx8-gmvg-m95h und GHSA-f2c2-38w6-2hm2 (mittlere
Schwere). Erst 10.6.11 behebt alle fuenf. Der Bereich `^10.6.7` von 3.0.1
erlaubt 10.6.11 bereits, erzwingt es aber nicht.

- Es ist dieselbe Fehlerart wie bei 3.0.1 mit weiteren Schreibweisen. Mit dem
  Send-Node nachgestellt: Mit 10.6.7 ging
  `<user@other.example(@allowed.example` an `user@other.example`. Mit 10.6.11
  nennt der Eintrag keinen Empfaenger. Ausnutzbar ist das nur, wenn der
  Empfaenger aus fremden Daten stammt.
- Verhaltensaenderung: Ein Eintrag mit zwei verschiedenen Adressen oder einem
  zweiten `@` (`a@one.example@two.example`) nennt keinen Empfaenger mehr;
  bisher ging die Nachricht an eine der beiden Domains.
- `npm audit` meldete am 27. Dezember 2026 fuer 10.6.7 nichts, und GitHub zeigte
  keinen Dependabot-Alert. Der Dependabot-Lauf vom 20. Dezember 2026 liess
  10.6.8 wegen seiner Wartefrist aus. Gefunden haben es wieder die Abfragen
  aus [RELEASING.md](RELEASING.md), Abschnitt 2.

Version 4.0.0 (27. Dezember 2026) hebt den Bereich auf `^11.4.1` und das
Lockfile auf 11.4.1, wegen GHSA-6jq5-7362-344c (mittlere
Schwere, 25. Dezember 2026, betroffen 3.0.0 bis 11.1.0). Ein SMTP-Server, an
dem sich ein Konto mit Zugangsdaten anmeldet, konnte mit einer einzigen
praeparierten CRAM-MD5-Antwort den ganzen Node-RED-Prozess blockieren. Fuer
10.x gibt es keine Korrektur.

Nodemailer 11 liest Adressen strenger. Ein Teil der Nachrichten, die 3.0.2
verschickt, geht damit nicht mehr oder an weniger Empfaenger hinaus; deshalb
ein Major-Sprung. Mit dem Send-Node im Vergleich beider Versionen nachgestellt:

- Ein Eintrag in `to`, `cc` oder `bcc` muss als Ganzes eine Adresse sein.
  `jane@example.invalid Jane` erhaelt keine Nachricht mehr, 10.6.11 las die
  Adresse noch heraus. Solche Eintraege stehen jetzt im Wortlaut in
  `info.rejected`, und `msg.smtpEmail.rejected` gibt sie unveraendert aus,
  hinter den vom Server abgelehnten Empfaengern. Eine Codeaenderung war dafuer
  nicht noetig. Bleibt mindestens ein Empfaenger uebrig, ist das wie jede
  Teilannahme ein Erfolg an Ausgang 1.
- Ein ungueltiger Absender scheitert mit `EENVELOPE` an Ausgang 2, bevor eine
  Verbindung entsteht. Mit 10.6.11 ging `Forwarder` als Absender mit leerem
  Return-Path oder mit der Reply-To-Adresse hinaus. Ganz ohne Absender
  verhalten sich beide Versionen gleich.
- Ein unbrauchbarer Eintrag in `replyTo` entfaellt ohne Meldung.
- Leitet die URL eines Attachments von https auf http weiter, endet der Versand
  an Ausgang 2, und das Ziel wird nicht abgerufen.
- Nodemailer 11 nennt den ungueltigen Absender im Fehlertext, und zwar
  JSON-kodiert. Ein Benutzername mit Backslash (`DOMAIN\user`), der auch als
  Absender eingetragen ist, waere dadurch ungeschwaerzt in
  `msg.smtpEmail.error` erschienen. `sanitizeErrorMessage` schwaerzt deshalb
  auch die kodierte Form.

Unabhaengig von Nodemailer behebt 4.0.0 einen Fehler in `sanitizeErrorMessage`,
den alle frueheren Versionen haben. Host, Benutzername und Passwort wurden
nacheinander ersetzt. Enthielt eines davon ein anderes, blieb ein Rest stehen:
aus `alice2026!` wurde beim Benutzernamen `alice` `[redacted]2026!`, aus
`mailer@example.invalid` beim Host `example.invalid` `mailer@[redacted]`.
Sichtbar wurde das nur, wenn eine Fehlermeldung, etwa eine Serverantwort, den
Wert wiederholt. Jetzt werden alle Formen in einem Durchlauf ersetzt, die
laengste zuerst. Weiterer Laufzeitcode ist nicht geaendert.

## Bewusst festgelegtes Verhalten

Die vollstaendige Benutzerdokumentation steht in [README.md](../README.md).
Bei weiteren Aenderungen besonders erhalten:

- Nur SMTP-Versand; keine IMAP-Laufzeitabhaengigkeit. `msg.imap` und sein
  `ackToken` bleiben unveraendert. Versandmetadaten gehoeren unter `msg.smtpEmail`.
- Erfolgreicher Versand geht an Ausgang 1, Fehler an Ausgang 2. Akzeptiert SMTP
  nur einen Teil der Empfaenger und Nodemailer meldet Erfolg, ist dies bewusst
  ein Erfolg. Ein nachgeschalteter IMAP-Ack kann dadurch die Originalmail
  abschliessen; abgelehnte Empfaenger stehen in `msg.smtpEmail.rejected`, seit
  der Vorbereitung von 4.0.0 auch Eintraege, die keine gueltige Adresse sind.
- Jeder gestartete Send-Node prueft seinen Account ohne E-Mail-Versand. Ein
  partieller Deploy prueft nur neu gestartete Instanzen. Gleichzeitige Pruefungen
  desselben Account-Objekts werden geteilt, spaetere Starts pruefen erneut.
- `connected` bezeichnet den letzten erfolgreichen Test, keine dauerhafte
  Verbindung und keine Zustellgarantie. Konfigurierte Zugangsdaten erfordern
  erfolgreiche Authentifizierung, auch wenn der Server AUTH nicht anbietet.
  Ohne Zugangsdaten sind Relays ohne Anmeldung unterstuetzt.
- Die Statuswartezeit betraegt maximal 15 Sekunden; separate Netzwerk-Timeouts
  betragen 10 Sekunden. `close()` beendet eine laufende Nodemailer-Pruefung
  nicht garantiert sofort. Auch ein bereits als Timeout gemeldeter Versuch
  bleibt geteilt, bis die eigentliche Operation endet.
- Pruefungen erzeugen keine Ausgangsnachrichten und aendern keine Versandzaehler.
  Ein fehlgeschlagener Test blockiert spaetere Sendversuche nicht. Nach der
  ersten Eingangsnachricht hat der Versandstatus Vorrang; spaete Testergebnisse
  und Ergebnisse geschlossener Instanzen werden ignoriert.
- Credentials bleiben Node-RED-Credentials. Verbindungsstatus verwendet feste
  Fehlerkategorien; keine rohen SMTP-Fehler oder Zugangsdaten anzeigen.
- Kann ein Wert in `to`, `cc`, `bcc` oder `from` keine Adresse tragen oder hat
  ein Attachment keinen Inhalt, bricht der Versand ab, statt den Teil still
  wegzulassen. Ein leerer String oder Buffer in `content` ist eine gewollt leere
  Datei. Unbrauchbare Werte in `replyTo` entfallen weiterhin ohne Meldung.
- Liefert der Standardpfad `msg.email.header.reply-to` keine Adresse, verwendet
  `replyTo` den Originalabsender aus `msg.email.from`. Jede andere Einstellung,
  auch ein leeres Feld, gilt wie konfiguriert.
- Eine Mail nur mit Attachments erhaelt immer einen leeren Textteil. Ohne ihn
  wuerde ein einzelnes Attachment zur Nachricht selbst und koennte ueber
  `headers` oder `raw` Empfaenger hinzufuegen oder die Mail ersetzen.
- Ein `complete`-Node loest auch nach einem Fehlversand aus, ein `catch`-Node
  nicht. README und Hilfe warnen vor `imap email ack` hinter einem
  `complete`-Node.
- Ohne Absender im Send-Node und im Account bricht der Versand ab. Der
  Benutzername des Kontos wird nie von selbst zum Absender.
- Alle Send-Nodes eines Accounts versenden zusammen hoechstens drei Nachrichten
  gleichzeitig. Die Frist von 5 Minuten ohne Antwort schuetzt vor doppelten Mails
  und ist deshalb so lang.
- Ein geschlossener Send-Node setzt keinen Status mehr. Er beendet angenommene
  Nachrichten, hoechstens 10 Sekunden lang; danach werden wartende abgebrochen
  und als Warnung ohne Fehlertext gezaehlt.
- Attachment-Eintraege koennen aus nicht vertrauenswuerdigen Daten stammen.
  `lib/attachments.js` prueft jeden Eintrag vor dem Verbindungsaufbau und gibt
  Nodemailer nur typgepruefte Kopien der in der README genannten Schluessel.
  Andere Schluessel entfallen; `tls` sowie Objekte in `content` oder `raw`
  werden abgelehnt. Fehler gehen an Ausgang 2, mit Meldungen, die keine Werte
  aus dem Eintrag wiederholen.
- Datei- und URL-Zugriff ueber `path` und `href` ist standardmaessig gesperrt,
  auch fuer Send-Nodes, die vor dieser Option gespeichert wurden. Freigegeben
  wird je Send-Node ueber `allowFileAccess` und `allowUrlAccess`. Solange eine
  Option aus ist, setzt der Versandtransport zusaetzlich Nodemailers
  `disableFileAccess` bzw. `disableUrlAccess`; Message-Daten koennen die Sperre
  nicht aufheben. Inline-`content` und `data:`-URIs brauchen keine Freigabe.
  Entscheidung vom 7. Dezember 2026: sicherer Standard fuer alle Nodes statt
  Bestandsschutz fuer bereits gespeicherte, dafuer ein Major-Sprung.
- Ein Konto mit Benutzername und Passwort prueft und sendet nur ueber eine
  verschluesselte Verbindung und nur nach erfolgreicher Anmeldung: TLS ab
  Verbindungsbeginn (`secure`) oder ein gelungenes STARTTLS vor dem Login.
  `lib/smtp-transport.js` baut dafuer dieselben Optionen fuer Startpruefung
  und Versand (`requireTLS`, `forceAuth`). Nur eines der beiden Felder oder
  ein TLS-Wert, der kein Boolean ist, macht das Konto ungueltig; es wird dann
  keine Verbindung aufgebaut. Ohne Zugangsdaten bleibt ein Relay ohne
  Anmeldung erlaubt und wird verschluesselt, wenn es STARTTLS anbietet; die
  Kontooption `requireTLS` macht das Upgrade dort zur Pflicht. Die Regel gilt
  mit 3.0.0 auch fuer zuvor gespeicherte Konten: wie bei 2.0.0 sicherer
  Standard statt Bestandsschutz, dafuer ein Major-Sprung.
- Die Editoren lesen gespeicherte Schalter wie die Laufzeit. Die
  Attachment-Freigaben gelten nur bei `true` oder `"true"` als gesetzt, und
  der Account-Dialog behaelt einen nicht erkannten TLS-Wert, bis der Anwender
  einen Zustand waehlt. Oeffnen und Speichern eines importierten Flows setzt
  damit keine Freigabe.

## Nachgewiesene Tests fuer 4.3.0

Am 2. Januar 2027 erfolgreich, lokal unter **Node.js 26.12.1** auf macOS. Die
lokalen Laeufe fanden im Arbeitsbaum vor dem Commit statt; der Release-Commit
`d1474ad` packt zum selben Tarball. Nodemailer 11.4.1 war die neueste Version,
und das Nodemailer-Repository nannte dafuer kein offenes Advisory.

- `npm install`, `npm test`: **182 Tests** mit Nodemailer 11.4.1, davon 14 neu.
  Am 1. Januar 2027 schlugen mit dem Code von 4.2.0 alle neuen fehl.
- `npm audit`: keine bekannten Sicherheitsluecken. `npm outdated`: leeres
  Ergebnis.
- `npm run pack:check` und `npm pack --json`: **13 Paketdateien**, neu ist
  `lib/send-slots.js`; `git diff --check` ohne Befund. `shasum` wie in der
  Tabelle unter [Bestaetigte Veroeffentlichung](#bestaetigte-veroeffentlichung).
- CI in den Pull Requests 31 und 32 und nach dem Push auf `main` (`d1474ad`):
  gruen unter Node.js 22, 24 und 26.
- Praxistest mit dem [Praxistest-Kommando](#praxistest-kommando) aus dem
  Arbeitsbaum: alle **25 Szenarien** mit 214 Einzelpruefungen bestanden, unter
  **Node-RED 5.0.12** und mit `--node-red 4` unter **Node-RED 4.1.20**, jeweils
  mit **Nodemailer 11.4.1**. Das Kommando packte dabei das Tarball mit
  der `shasum` aus derselben Tabelle.
- Dasselbe Tarball liess sich in einem isolierten Node-RED 5.0.12 ueber die
  Schnittstelle des Palette-Managers hochladen, ueber 4.2.0 und ueber dem
  Testpaket `4.3.0-test.1`, und lief jeweils nach dem Neustart.

Bereits am 1. Januar 2027, mit demselben Code:

- Mit dem Code von 4.2.0 schlagen die Szenarien 23 bis 25 fehl.
- Gegen einen stummen Testserver brach der Versand nach 30 Sekunden ab. Eine
  Begruessung nach 20 Sekunden reichte noch aus.
- Im Editor von Node-RED 5.0.12 blieb `${SMTP_PORT}` nach Oeffnen und
  Aktualisieren des Kontos erhalten; ungueltige Ports wurden markiert.

Am 2. Januar 2027 mit dem Testpaket in Node-RED 5.0.12 geprueft: `SMTP_PORT`
wirkt als globale Umgebungsvariable aus den Einstellungen des Editors
(**Environment**), nicht aber als Variable eines einzelnen Flows, weil das Konto
zu keinem Flow gehoert.

**Test durch den Anwender:** Vor dem Merge lief das Testpaket `4.3.0-test.1` in
der Umgebung des Anwenders; die Rueckmeldung vom 2. Januar 2027 lautete, alle
Tests seien positiv. Vorgeschlagen waren sechs Faelle: normale Mail und
Weiterleitung, etwa zehn Mails auf einmal, Deploy waehrend eines Versands,
fehlender Absender, Zahl als Betreff und `${SMTP_PORT}` als Port. Mailanbieter
und Node-RED-Version sind nicht festgehalten. 4.3.0 unterscheidet sich von diesem
Testpaket nur in der Versionsnummer und der Ueberschrift im Changelog.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI ab, nicht mit dem Praxistest. Das Paket von npm wurde
installiert, aber nicht erneut in Node-RED gestartet. Die Frist von 5 Minuten ist
nur als Einstellung geprueft, nicht abgewartet. Die Grenze von drei Verbindungen
wurde nicht gezielt gegen Microsoft 365 geprueft. Der Kontrolllauf `--control`
wurde nicht wiederholt.

## Nachgewiesene Tests fuer 4.2.0

Am 1. Januar 2027 erfolgreich, lokal unter **Node.js 26.12.1** auf macOS. Die
lokalen Laeufe fanden im Arbeitsbaum vor dem Commit statt; der Release-Commit
`44e1d50` packt zum selben Tarball. Nodemailer 11.4.1 war die neueste Version,
und das Nodemailer-Repository nannte dafuer kein offenes Advisory.

- `npm install`, `npm test`: **168 Tests** mit Nodemailer 11.4.1, davon 7 neu.
  Am 28. Dezember 2026 schlugen mit dem `lib/mail-options.js` von 4.1.0 fuenf
  der neuen fehl; die uebrigen zwei sichern, wann kein Reply-To gesetzt wird.
  Ohne den leeren Textteil schlugen drei fehl.
- `npm audit`: keine bekannten Sicherheitsluecken. `npm outdated`: leeres
  Ergebnis.
- `npm run pack:check` und `npm pack --json`: **12 Paketdateien**, dieselben
  wie bei 4.1.0; `git diff --check` ohne Befund. `shasum` wie in der Tabelle
  unter [Vorheriger Release 4.2.0](#vorheriger-release-420).
- CI in den Pull Requests 28 und 29 und nach dem Push auf `main` (`44e1d50`):
  gruen unter Node.js 22, 24 und 26.
- Praxistest mit dem [Praxistest-Kommando](#praxistest-kommando) aus dem
  Arbeitsbaum: alle **22 Szenarien** mit 201 Einzelpruefungen bestanden, unter
  **Node-RED 5.0.12** und mit `--node-red 4` unter **Node-RED 4.1.20**, jeweils
  mit **Nodemailer 11.4.1**. Das Kommando packte dabei das Tarball mit
  der `shasum` aus derselben Tabelle.
- Dasselbe Tarball liess sich in einem isolierten Node-RED 5.0.12 ueber die
  Schnittstelle des Palette-Managers hochladen, ueber 4.1.0 und ueber dem
  Testpaket `4.2.0-test.1`, und lief jeweils nach dem Neustart.

Bereits am 28. Dezember 2026, mit demselben Code: Eine Mail, deren einziger
Inhalt ein PDF ist, wurde mit dem Mailparser des IMAP-Pakets gelesen, verarbeitet
und wieder gelesen. Das PDF kam bytegleich an, Kopfzeilen des Originals wurden
nicht uebernommen.

**Test durch den Anwender:** Vor dem Merge lief das Testpaket `4.2.0-test.1` in
der Umgebung des Anwenders; die Rueckmeldung vom 1. Januar 2027 lautete, alle
Tests seien positiv. Vorgeschlagen waren vier Faelle: Mail nur mit Attachment,
Antwort auf eine Mail ohne Reply-To, Antwort auf eine Mail mit eigenem Reply-To
und ein geleertes Reply-To-Feld. Mailanbieter, Mailprogramm und Node-RED-Version
sind nicht festgehalten. 4.2.0 unterscheidet sich von diesem Testpaket nur in der
Versionsnummer und der Ueberschrift im Changelog.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI ab, nicht mit dem Praxistest. Das Paket von npm wurde
installiert, aber nicht erneut in Node-RED gestartet. Der Kontrolllauf
`--control` und die Editor-Pruefung im Browser wurden nicht wiederholt; in den
HTML-Dateien ist nur die Hilfe des Send-Nodes geaendert.

## Nachgewiesene Tests fuer 4.1.0

Am 28. Dezember 2026 erfolgreich, lokal unter **Node.js 26.12.1** auf macOS. Die
lokalen Laeufe fanden im Arbeitsbaum vor dem Commit statt; der Release-Commit
`232b2e1` packt zum selben Tarball. Nodemailer 11.4.1 war die neueste Version,
und das Nodemailer-Repository nannte dafuer kein offenes Advisory.

- `npm install`, `npm test`: **161 Tests** mit Nodemailer 11.4.1, davon 13 neu.
  Mit dem Code von 4.0.0 schlagen 14 fehl: zwoelf der neuen und zwei angepasste.
  Der dreizehnte neue Test sichert, dass gewollt leere Dateien weiter
  hinausgehen.
- `npm audit`: keine bekannten Sicherheitsluecken. `npm outdated`: leeres
  Ergebnis.
- `npm run pack:check` und `npm pack --json`: **12 Paketdateien**, dieselben
  wie bei 4.0.0; `git diff --check` ohne Befund. `shasum` wie in der Tabelle
  unter [Vorheriger Release 4.1.0](#vorheriger-release-410).
- CI in den Pull Requests 25 und 26 und nach dem Push auf `main` (`232b2e1`):
  gruen unter Node.js 22, 24 und 26.
- Praxistest mit dem [Praxistest-Kommando](#praxistest-kommando) aus dem
  Arbeitsbaum: alle **20 Szenarien** mit 185 Einzelpruefungen bestanden, unter
  **Node-RED 5.0.12** und mit `--node-red 4` unter **Node-RED 4.1.20**, jeweils
  mit **Nodemailer 11.4.1**. Das Kommando packte dabei das Tarball mit
  der `shasum` aus derselben Tabelle.
- Dasselbe Tarball liess sich in einem isolierten Node-RED 5.0.12 ueber die
  Schnittstelle des Palette-Managers hochladen, ueber 4.0.0 und ueber dem
  Testpaket `4.1.0-test.1`, und lief jeweils nach dem Neustart.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI ab, nicht mit dem Praxistest. Echte Mailanbieter und
die Oberflaeche des Palette-Managers wurden nicht geprueft. Das Paket von npm
wurde installiert, aber nicht erneut in Node-RED gestartet. Der Kontrolllauf
`--control` und die Editor-Pruefung im Browser wurden nicht wiederholt; am
Send-Node sind nur drei Absaetze der Hilfe geaendert.

## Nachgewiesene Tests fuer 4.0.0

Am 27. Dezember 2026 erfolgreich, lokal unter **Node.js 26.12.1** auf macOS. Die
lokalen Laeufe fanden im Arbeitsbaum vor dem Commit statt; der Release-Commit
`1ffdadc` packt zum selben Tarball.

- `npm install`, `npm test`: **148 Tests** mit Nodemailer 11.4.1, davon 14 neu.
  Mit Nodemailer 10.6.11 und dem Laufzeitcode von 3.0.2 schlugen 23 fehl: 13
  der neuen und zehn aeltere Tests mit praeparierten Adressen, die jetzt
  zusaetzlich `msg.smtpEmail.rejected` pruefen. Der vierzehnte neue Test
  sichert unveraendertes Verhalten: leere Geheimnisse und leere Meldung.
- Zwei der neuen Tests decken GHSA-6jq5-7362-344c ab, je einer fuer
  Startpruefung und Versand: Ein lokaler TLS-Testserver bietet nur
  `AUTH CRAM-MD5` an und antwortet mit `334 `, 64.000 Leerzeichen und
  `\r\r\r\n`. Mit 10.6.11 blockierte das den Event-Loop 4 bis 6 Sekunden,
  mit 11.4.1 dauern beide Tests rund 10 Millisekunden. Die Grenze im Test
  liegt bei einer Sekunde.
- `npm audit`: keine bekannten Sicherheitsluecken, auch nicht fuer das
  betroffene 10.6.11; GHSA-6jq5-7362-344c fehlte noch in der GitHub Advisory
  Database. `npm outdated`: leeres Ergebnis.
- `npm run pack:check` und `npm pack --json`: **12 Paketdateien**, dieselben
  wie bei 3.0.2; `git diff --check` ohne Befund. `shasum` wie in der Tabelle
  unter [Vorheriger Release 4.0.0](#vorheriger-release-400).
- CI im Pull Request 23 und nach dem Push auf `main` (`1ffdadc`): gruen unter
  Node.js 22, 24 und 26. Alle drei Commits des Pull Requests bestanden
  ausserdem aus einem frischen Export `npm ci`, `npm test` und `npm audit`.
- Praxistest mit dem [Praxistest-Kommando](#praxistest-kommando) aus dem
  Arbeitsbaum: alle **19 Szenarien** mit 170 Einzelpruefungen bestanden, unter
  **Node-RED 5.0.12** und mit `--node-red 4` unter **Node-RED 4.1.20**, jeweils
  mit **Nodemailer 11.4.1**. Das Kommando packte dabei das Tarball mit
  der `shasum` aus derselben Tabelle. Alle Testdienste wurden beendet, die temporaeren
  Verzeichnisse entfernt.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI ab, nicht mit dem Praxistest. Das veroeffentlichte
Paket wurde aus der Registry installiert, aber nicht erneut in Node-RED
gestartet. Die Faelle aus Nodemailer 11 (CRAM-MD5, ungueltiger Absender,
unbrauchbare Empfaenger, Weiterleitung von https auf http) deckt `npm test`
ab, kein Szenario des Praxistests. Die Namen von Anhaengen ohne Dateinamen
wurden einmalig verglichen, ohne Test im Repository. Der Kontrolllauf
`--control` und die Editor-Pruefung im Browser wurden nicht wiederholt; am
Send-Node ist nur ein Absatz der Hilfe neu.

## Nachgewiesene Tests fuer 3.0.2

Am 27. Dezember 2026 erfolgreich, lokal unter **Node.js 26.12.1** auf macOS. Die
lokalen Laeufe fanden im Arbeitsbaum vor dem Commit statt; der Release-Commit
`4f7ff77` packt zum selben Tarball.

- `npm install`, `npm test`: **134 Tests** mit Nodemailer 10.6.11. Neu sind elf
  Tests in `test/recipient-address-integration.test.js`: zehn mit
  praeparierten Adressen, einer mit ueblichen Schreibweisen. Mit Nodemailer
  10.6.7 schlugen genau die zehn fehl. Mit 11.4.1 bestanden 133; der
  aeltere Test zum zweiten `@` scheitert dort, weil er die Fehlermeldung
  `No recipients defined` erwartet, deren Text 11.x geaendert hat.
- `npm audit`: keine bekannten Sicherheitsluecken, weder fuer 10.6.11 noch fuer
  das betroffene 10.6.7. `npm outdated` nennt 11.4.1 als `latest`; der Bereich
  schliesst 11.x aus.
- `npm run pack:check` und `npm pack --json`: **12 Paketdateien**, dieselben
  wie bei 3.0.1; `git diff --check` ohne Befund. `shasum` wie in der Tabelle
  unter [Vorheriger Release 3.0.2](#vorheriger-release-302).
- CI im Pull Request 21 und nach dem Push auf `main` (`4f7ff77`): gruen unter
  Node.js 22, 24 und 26. Beide Commits des Pull Requests bestanden ausserdem
  aus einem frischen Export `npm ci`, `npm test` und `npm audit`.
- Praxistest mit dem [Praxistest-Kommando](#praxistest-kommando) aus dem
  Arbeitsbaum: alle **19 Szenarien** mit 170 Einzelpruefungen bestanden, unter
  **Node-RED 5.0.12** und mit `--node-red 4` unter **Node-RED 4.1.20**, jeweils
  mit **Nodemailer 10.6.11**. Das Kommando packte dabei das Tarball mit der
  `shasum` aus derselben Tabelle. Alle Testdienste wurden beendet, die temporaeren
  Verzeichnisse entfernt.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI ab, nicht mit dem Praxistest. Das veroeffentlichte
Paket wurde aus der Registry installiert, aber nicht erneut in Node-RED
gestartet. Die neuen Adressfaelle deckt `npm test` fuer `to` ab, kein Szenario
des Praxistests; `cc` und `bcc` wurden nicht eigens geprueft. Fuer
GHSA-6jq5-7362-344c gibt es keinen Test im Repository. Der Kontrolllauf
`--control` und die Editor-Pruefung im Browser wurden nicht wiederholt:
Praxistest-Kommando und Editor-Dateien sind gegenueber 3.0.1 unveraendert.

## Nachgewiesene Tests fuer 3.0.1

Am 14. Dezember 2026 erfolgreich, lokal unter **Node.js 26.12.1** auf macOS. Die
lokalen Laeufe fanden im Arbeitsbaum vor dem Commit statt; der Release-Commit
`db89c25` packt zum selben Tarball.

- `npm install`, `npm test`: **123 Tests** mit Nodemailer 10.6.7 im regulaeren
  Lauf mit echten Loopback-Ports, darunter 18 mit echtem Nodemailer gegen
  lokale Testserver. Neu sind zwei Tests in
  `test/recipient-address-integration.test.js`. Sie lesen den Empfaenger aus
  der Message und pruefen am lokalen Relay die Adressen aus `RCPT TO`. Mit
  Nodemailer 10.6.5 schlugen genau diese beiden fehl; die uebrigen 121
  bestanden mit beiden Versionen.
- `npm audit`: keine bekannten Sicherheitsluecken; `npm outdated`: leeres
  Ergebnis. Beides sind zeitabhaengige Ergebnisse. Die Advisories im
  Nodemailer-Repository nannten keine Korrektur oberhalb von 10.6.7.
- `npm run pack:check` und `npm pack --json`: **12 Paketdateien**, dieselben
  wie bei 3.0.0; `git diff --check` ohne Befund. `shasum` wie in der Tabelle
  unter [Vorheriger Release 3.0.1](#vorheriger-release-301).
- CI im Pull Request 16 und nach dem Push auf `main` (`db89c25`): gruen unter
  Node.js 22, 24 und 26. Beide Commits des Pull Requests bestanden ausserdem
  aus einem frischen Export `npm ci`, `npm test` und `npm audit`.
- Praxistest mit dem [Praxistest-Kommando](#praxistest-kommando) aus dem
  Arbeitsbaum: alle **19 Szenarien** mit 170 Einzelpruefungen bestanden, unter
  **Node-RED 5.0.10** und mit `--node-red 4` unter **Node-RED 4.1.18**, jeweils
  mit **Nodemailer 10.6.7**. Das Kommando packte dabei das Tarball mit der
  `shasum` aus derselben Tabelle.

Alle Testdienste wurden beendet, die temporaeren Verzeichnisse entfernt.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI ab, mit `npm test`, `npm audit` und `pack:check`,
nicht mit dem Praxistest. Geprueft wurden Node-RED 5.0.10 und 4.1.18, nicht
die deklarierte Mindestversion 4.0.0. Verglichen wurde mit Nodemailer 10.6.5,
nicht mit 10.6.6. Die beiden neuen Faelle deckt `npm test` ab, kein Szenario
des Praxistests; `cc` und `bcc` wurden nur mit Nodemailers Stream-Transport
verglichen, nicht ueber den Send-Node. Der Kontrolllauf `--control` und die
Editor-Pruefung im Browser wurden nicht wiederholt: Praxistest-Kommando und
Editor-Dateien sind gegenueber 3.0.0 unveraendert. Nach der Veroeffentlichung
wurde das Paket nicht erneut aus der Registry in Node-RED installiert;
geprueft ist die Bytegleichheit des Tarballs.

## Nachgewiesene Tests fuer 3.0.0

Am 9. Dezember 2026 erfolgreich, lokal unter **Node.js 26.12.1** auf macOS. Die
lokalen Laeufe fanden im Arbeitsbaum vor dem Commit statt; der Release-Commit
`5fff55e` packt zum selben Tarball.

- `npm install`, `npm test`: **121 Tests** mit Nodemailer 10.6.5 im regulaeren
  Lauf mit echten Loopback-Ports, darunter 16 mit echtem Nodemailer gegen
  lokale Testserver. Neu ist ein Test, der die URL eines Attachments auf einen
  zweiten Loopback-Port weiterleiten laesst und prueft, dass der Header aus
  `httpHeaders` dort nicht ankommt. Mit Nodemailer 10.6.4 schlug genau dieser
  Test fehl.
- `npm audit`: keine bekannten Sicherheitsluecken; `npm outdated`: leeres
  Ergebnis. Beides sind zeitabhaengige Ergebnisse. Die Advisories im
  Nodemailer-Repository nannten keine Korrektur oberhalb von 10.6.5.
- `npm run pack:check`: **12 Paketdateien**, dieselben wie bei 2.0.0;
  `git diff --check` ohne Befund. `shasum` wie in der Tabelle unter
  [Vorheriger Release 3.0.0](#vorheriger-release-300).
- CI im Pull Request 13 und nach dem Push auf `main` (`5fff55e`): gruen unter
  Node.js 22, 24 und 26. Beide Commits des Pull Requests bestanden ausserdem
  aus einem frischen Export `npm ci` und `npm test`.
- Praxistest mit dem [Praxistest-Kommando](#praxistest-kommando) aus dem
  Arbeitsbaum: alle **19 Szenarien** mit 170 Einzelpruefungen bestanden, unter
  **Node-RED 5.0.10** und mit `--node-red 4` unter **Node-RED 4.1.18**, jeweils
  mit **Nodemailer 10.6.5**. Das Kommando packte dabei das Tarball mit der
  `shasum` aus derselben Tabelle.
- Verhalten von 2.0.0 zum Vergleich, mit Transport und Testservern aus dem Tag
  `v2.0.0`: Ein Konto mit Zugangsdaten meldete sich an einem Server ohne
  STARTTLS im Klartext an und sendete. An einem Relay ohne AUTH meldete die
  Pruefung `auth failed`, der Versand ging trotzdem ohne Anmeldung hinaus. Mit
  nur einem Benutzernamen meldete die Pruefung `invalid account`, der Versand
  ging ebenfalls hinaus. Das sind die drei Faelle, die 3.0.0 abweist.
- Kontrolllauf `--control` mit Paket 1.0.2 und Nodemailer 10.2.1 unter
  Node-RED 5.0.10: Alle fuenf Fehler traten auf (5 Kontrollen, 9
  Einzelpruefungen). Die Szenarien 14 bis 17 koennen also weiterhin
  fehlschlagen, auch mit den um STARTTLS erweiterten Testservern.
- Editor unter Node-RED 5.0.10 im Browser, gestartet mit `--serve`:
  registrierte Paketversion 3.0.0, Palette, Node-Hilfe und der Beispiel-Flow
  im Import-Dialog unter **Beispiele**. Der Account-Dialog zeigt die drei
  TLS-Schalter; bei einem Konto ohne gespeichertes `requireTLS` ist STARTTLS
  aus. Die Credentials-Abfrage des Editors lieferte nur `username` und
  `has_password`. Ein importierter Send-Node mit den Textwerten `"false"` und
  `"true"` zeigte Files aus und URLs an und speicherte danach `false` und
  `true`. Ein importiertes Konto mit `requireTLS: "yes"` zeigte den Schalter
  unbestimmt und behielt den Wert beim Speichern. Dabei wurde nichts deployt.

Alle Testdienste wurden beendet, die temporaeren Verzeichnisse entfernt.

Aus der Abnahme des Arbeitsstands am 7. Dezember 2026, mit Nodemailer 10.6.4
und seither nicht wiederholt:

- Der importierte Beispiel-Flow lief mit den IMAP-Nodes 1.1.1 unter Node-RED
  4.1.18, 5.0.7 und 5.0.10. In allen drei Runtimes kamen die 13 Binaerbytes
  des Anhangs nach SMTP-Annahme vollstaendig an, anschliessend bestaetigte
  der IMAP-Ack die Loeschung. Bei SMTP-Ablehnung blieb das Original erhalten.
  Das Testpostfach nutzte einen IMAP-Adapter im Speicher. Nodemailer 10.6.4
  kommunizierte mit dem Testserver per zertifikatsgeprueftem STARTTLS ueber
  Speicherstreams.
- Die Originaldialoge fuer Account und Send-Node durchliefen in jsdom den
  Lade- und Speichervorgang des Node-RED-Editors 5.0.10. Die 21 Pruefungen
  umfassten importierte Stringwerte, fehlende Einstellungen und das
  absichtliche Aendern einer Checkbox.

Am selben Tag bestanden mit Nodemailer 10.6.4 auch `npm test` (120 Tests im
regulaeren Lauf mit echten Loopback-Ports) und der Praxistest (19 Szenarien,
170 Einzelpruefungen, Node-RED 5.0.10 und 4.1.18). Die Laeufe vom 9. Dezember
ersetzen sie. Eine fruehere Ausfuehrungsumgebung hatte das Oeffnen der
Loopback-Ports blockiert (`EPERM`); dort bestanden 105 Tests und erst ein
Zusatzlauf mit prozessinternen Duplex-Streams anstelle von TCP-Ports alle 120.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI ab, mit `npm test`, `npm audit` und `pack:check`,
nicht mit dem Praxistest. Geprueft wurden Node-RED 5.0.10 und 4.1.18, nicht
die deklarierte Mindestversion 4.0.0. Den Fall aus GHSA-qmf5-h269-h7pm deckt
der neue Test in `npm test` ab, kein Szenario des Praxistests. Der
Beispiel-Flow mit den IMAP-Nodes lief nicht erneut; seine Datei ist seit dem
7. Dezember unveraendert. Die Editor-Pruefung im Browser war ein manueller
Schritt. Ein Server, der STARTTLS anbietet und dessen Zertifikat nicht gueltig
ist, wurde nur in `npm test` geprueft. Nach der Veroeffentlichung wurde das
Paket nicht erneut aus der Registry in Node-RED installiert; geprueft ist die
Bytegleichheit des Tarballs.

## Nachgewiesene Tests fuer 2.0.0

Am 7. Dezember 2026 erfolgreich, lokal unter **Node.js 26.12.1** auf macOS:

- `npm ci`, `npm test`: **108 Tests** mit Nodemailer 10.6.4, darunter elf mit
  echtem Nodemailer gegen lokale Testserver (sechs davon neu, fuer den Datei-
  und URL-Zugriff). Vor dem Wechsel auf die Basis 1.0.3 bestand dieselbe Suite
  auch mit Nodemailer 10.2.1 und 10.6.3.
- `npm run pack:check`: **12 Paketdateien**, neu ist `lib/attachments.js`;
  `shasum` wie in der Tabelle unter
  [Vorheriger Release 2.0.0](#vorheriger-release-200), gleich fuer `59eb3fa`
  und `b667716`.
- `npm audit`: keine bekannten Sicherheitsluecken; `npm outdated`: leeres
  Ergebnis. Beides sind zeitabhaengige Ergebnisse. Die Advisories im
  Nodemailer-Repository nannten keine Korrektur oberhalb von 10.6.3.
- CI im Pull Request 9 und nach jedem Push auf `main` (`59eb3fa`, `241bfc8`,
  `b667716`): gruen unter Node.js 22, 24 und 26.
- Praxistest mit dem [Praxistest-Kommando](#praxistest-kommando) aus dem
  Release-Commit `b667716`: alle **19 Szenarien** mit 166 Einzelpruefungen
  bestanden, unter **Node-RED 5.0.10** und mit `--node-red 4` unter
  **Node-RED 4.1.18**, jeweils mit **Nodemailer 10.6.4**. Das Kommando packte
  dabei das Tarball mit der `shasum` aus derselben Tabelle. Am selben Tag hatte
  der Kandidat dieselben Szenarien schon vor dem Merge des Kommandos bestanden.
- Kontrolllauf `--control` mit Paket 1.0.2 und Nodemailer 10.2.1 unter
  Node-RED 5.0.10: Alle fuenf Fehler traten auf. Die Domain wurde gekuerzt, ein
  nicht wandelbares Attachment-Feld und ein Dateipfad mit Null-Byte beendeten
  Node-RED, und Datei und URL wurden ohne Freigabe zugestellt. Die Szenarien 14
  bis 17 koennen also fehlschlagen.
- Editor unter Node-RED 5.0.10 im Browser: registrierte Paketversion 2.0.0,
  Palette, Bearbeitungsdialog mit beiden Checkboxen (aus bei einem Node ohne
  gespeicherte Einstellung) und Node-Hilfe geprueft; dabei wurde nichts
  deployt. Zuvor am selben Code unter Node-RED 5.0.7: Checkbox URLs gesetzt,
  deployt, und die Freigabe wirkte zur Laufzeit.

Die Szenarien stehen unter [Praxistest-Kommando](#praxistest-kommando). Alle
Testdienste wurden beendet.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI mit `npm test`, `npm audit` und `pack:check` ab,
nicht der Praxistest. Geprueft wurden Node-RED 5.0.10 und 4.1.18, nicht die
deklarierte Mindestversion 4.0.0. Die Fixtures bieten weiterhin kein STARTTLS.
Die Editor-Pruefung im Browser war ein manueller Schritt.

## Nachgewiesene Tests fuer 1.0.3

Am 7. Dezember 2026 erfolgreich, lokal unter **Node.js 26.12.1**:

- `npm ci`, `npm test`: **73 Tests**, unveraendert gegenueber 1.0.2.
- `npm run pack:check`: **11 Paketdateien**; `shasum` wie in der Tabelle unter
  [Vorheriger Release 1.0.3](#vorheriger-release-103).
- `npm audit`: keine bekannten Sicherheitsluecken; `npm outdated`: leeres
  Ergebnis. Beides sind zeitabhaengige Ergebnisse, und `npm audit` kannte die
  Advisories nicht, die den Release ausloesten.
- CI fuer den Release-Commit im Pull Request und nach dem Push auf `main`:
  gruen unter Node.js 22, 24 und 26.
- Praxistest des finalen Tarballs mit **Nodemailer 10.6.4** unter
  **Node-RED 5.0.10** und unter **Node-RED 4.1.18**: jeweils alle
  **15 Laufzeitszenarien** mit 98 Einzelpruefungen bestanden. In beiden Laeufen
  waren alle elf installierten Paketdateien bytegleich mit dem Tarball.
- Kontrolllauf mit Paket 1.0.2 und Nodemailer 10.2.1 unter Node-RED 5.0.10:
  Beide Fehler traten auf. Die Domain wurde gekuerzt, und der
  Node-RED-Prozess beendete sich mit einer Uncaught Exception. Die Szenarien 14
  und 15 koennen also fehlschlagen.
- Editor, Palette, Bearbeitungsdialoge und Node-Hilfe im Browser geprueft. Die
  Credentials-Abfrage des Editors lieferte fuer den Account nur `username` und
  `has_password`, kein Passwort.

Die 15 Szenarien sind die 13 aus der Liste unter
[Nachgewiesene Tests fuer 1.0.2](#nachgewiesene-tests-fuer-102) und die
Szenarien 14 und 15 unter [Praxistest-Kommando](#praxistest-kommando). Sie
liefen wie bei 1.0.2 automatisiert ueber einen temporaeren Harness, der zum
Zeitpunkt des Tests nicht versioniert war. Alle Testdienste wurden beendet.

Grenzen: Lokal stand nur Node.js 26.12.1 unter macOS zur Verfuegung; Node.js 22
und 24 deckt allein die CI mit `npm test` ab, nicht der Praxistest. Geprueft
wurden Node-RED 5.0.10 und 4.1.18, nicht die deklarierte Mindestversion 4.0.0.
Die Fixtures bieten weder STARTTLS noch PIPELINING; TLS wurde nur als
Protokollfehler gegen einen Klartext-Server geprueft. Von den Adressfehlern
deckt der Praxistest nur die Kuerzung an Leerraum ab, nicht den IDN-Fall
(GHSA-2g53-87p2-4qq8).

## Nachgewiesene Tests fuer 1.0.2

Am 25. Oktober 2026 erfolgreich:

- `npm install`, `npm test`: **73 Tests**, einschliesslich fuenf Tests mit
  echtem Nodemailer gegen lokale SMTP-Testserver. Nach der Warm-up-Aenderung
  bestand die Gesamtsuite in sechs von sechs Laeufen; der TLS-Fehlertest
  benoetigt darin rund 4 Millisekunden statt zuvor bis zu 1,7 Sekunden.
- `npm run pack:check`: **11 Paketdateien**, einschliesslich LICENSE und
  CHANGELOG; keine Tests oder Entwicklungsdokumente im npm-Paket.
- `npm audit`: keine bekannten Sicherheitsluecken; `npm outdated`: leeres
  Ergebnis. Beides sind zeitabhaengige Ergebnisse.
- Gesonderter Test des finalen Tarballs unter **Node-RED 5.0.9**, **Node.js
  26.12.1** und **Nodemailer 10.2.1**: alle **13 Laufzeitszenarien** mit 80
  Einzelpruefungen bestanden. Alle elf installierten Paketdateien waren
  bytegleich mit dem Tarball. Zusaetzlich wurden Editor, Palette,
  Bearbeitungsdialog und Node-Hilfe im Browser geprueft; dabei wurde nichts
  deployt.

Die 13 Szenarien waren:

1. Start mit zwei Send-Nodes: gemeinsame authentifizierte Pruefung, keine Mail
   und keine Ausgangsnachricht.
2. Editor, Templates, Hilfe und registrierte Paketversion laden korrekt.
3. Full Deploy: beide Send-Nodes pruefen erneut ueber einen geteilten Versuch.
4. Modified-Nodes Deploy: nur die geaenderte Send-Instanz startet neu.
5. Nur Passwort aendern: beide Nutzer des Accounts starten neu und melden
   `auth failed` bei ungueltigem Passwort.
6. Passwort korrigieren: beide Nodes erreichen wieder `connected`.
7. Echter SMTP-Versand mit Teilannahme, CC/BCC/Reply-To, Text/HTML und Attachment:
   Ausgang 1, korrekte Metadaten und unveraenderter IMAP-Ack-Token.
8. Alle Empfaenger abgelehnt: ausschliesslich Ausgang 2, Ack-Token erhalten.
9. Server ohne AUTH: konfigurierte Zugangsdaten erfordern dennoch Anmeldung.
10. Relay ohne konfigurierte Zugangsdaten: Pruefung gelingt ohne AUTH.
11. TLS-Protokollfehler: sicherer Status `TLS error`.
12. Ausbleibende Serverbegruessung: begrenzter Versuch mit Status `timeout`.
13. Rueckkehr zu `connected`; ausgelesener Flow, Status und Runtime-Logs geben
    keine Zugangsdaten preis.

Die Szenarien liefen diesmal automatisiert: ein temporaerer Harness steuerte
Node-RED ueber die Admin-API (Full- und Modified-Nodes-Deploys mit
`Node-RED-Deployment-Type`) und las Status- und Debug-Ereignisse ueber den
Comms-Websocket, mit drei In-Process-SMTP-Fixtures (AUTH PLAIN mit
Teilablehnung, ohne AUTH, ohne Begruessung) und reinen Platzhalter-Zugangsdaten.
Zwei erste Laeufe scheiterten an Annahmen des Harness (Form der
`/nodes`-Antworten, zurueckbehaltene Status aus einer alten `flows.json`), nicht
am Paket. Fuer 1.0.2 war der Harness **nicht versioniert**; seit dem
7. Dezember 2026 liegt er als Kommando im Repository, siehe
[Praxistest-Kommando](#praxistest-kommando). Die Liste bleibt der
Ergebnisnachweis fuer 1.0.2. Alle Testdienste wurden beendet.

Grenzen: Fuer 1.0.2 wurde Node-RED 5.0.9 unter Node.js 26 geprueft, nicht jede
erlaubte Node-RED- oder Node.js-Version; Node.js 22 und 24 standen lokal nicht
zur Verfuegung. Die Fixtures bieten kein STARTTLS; TLS wurde nur als
Protokollfehler gegen einen Klartext-Server geprueft. Fuer 1.0.1 war derselbe
Szenarienkatalog am 16. September 2026 unter Node-RED 5.0.7 und Node.js 22.14.0
bestanden worden.

## Praxistest-Kommando

Seit dem 7. Dezember 2026 ist der Harness unter `scripts/practice-test/`
versioniert und als ein Kommando wiederholbar:

```bash
node scripts/practice-test/run.js
```

Es packt den Arbeitsbaum mit `npm pack`, installiert Node-RED (Standard:
aktuelles `latest`, sonst `--node-red <version>`) und das Tarball in ein
temporaeres Verzeichnis ausserhalb des Repositories, fuehrt die Szenarien aus,
beendet alle Testdienste, entfernt das Verzeichnis und endet mit Exitcode 0
oder 1. Optionen und Einordnung in den Release stehen in
[RELEASING.md](RELEASING.md), Abschnitt 3. Das Kommando ist **nicht Teil von
`npm test`** und laeuft **nicht in der CI**; es braucht Zugriff auf die
npm-Registry. Ein npm-Skript dafuer gibt es bewusst nicht (Entscheidung vom
7. Dezember 2026): `package.json` wird mit dem Paket ausgeliefert, ein Eintrag
wuerde das Tarball aendern. Der Aufruf erfolgt direkt mit `node`.

Das Kommando im Tag `v2.0.0` fuehrte die 13 Szenarien der Liste oben aus,
zwei Regressionsfaelle aus der Vorbereitung von 1.0.3 und vier Szenarien zur
Attachment-Pruefung, zusammen 166 Einzelpruefungen:

14. Adresse mit Leerraum vor einem Domain-Punkt (GHSA-3q53-mvfw-q9v8): der
    Envelope-Empfaenger traegt die vollstaendige Domain.
15. Attachment-Feld, das sich nicht in Text wandeln laesst: Fehler an Ausgang 2
    mit erhaltenem Ack-Token, Node-RED laeuft weiter und der naechste Versand
    gelingt.
16. Dateipfad und URL im Attachment an einem Send-Node ohne Freigabe, wie er
    vor 2.0.0 gespeichert wurde: Ausgang 2 mit fester Fehlermeldung und
    erhaltenem Ack-Token, keine SMTP-Verbindung, kein HTTP-Abruf. Der Editor
    bietet beide Freigaben an, standardmaessig aus.
17. Freigabe Files: der Inhalt der Datei wird zugestellt, URLs bleiben
    gesperrt. Ein Pfad mit Null-Byte endet an Ausgang 2 und Node-RED laeuft
    weiter.
18. Freigabe URLs: `href` und eine URL in `path` werden abgerufen und
    zugestellt, Dateipfade bleiben gesperrt, `tls` wird abgelehnt.
19. Fehlerhafter Eintrag neben einem gueltigen: nichts wird gesendet. Nach
    Rueckkehr zum Node ohne Freigabe sind Dateipfade wieder gesperrt und ein
    normaler Versand gelingt.

Seit der Vorbereitung von 3.0.0 pruefen die Szenarien 1 und 7 die Anmeldung
nach STARTTLS. Szenario 9 testet auch den Versand an ein Relay ohne AUTH mit
konfiguriertem Login (Ausgang 2), Szenario 10 denselben Versand ohne Login
(Ausgang 1); zusammen sind es 170 Einzelpruefungen. Das kurzlebige
Testzertifikat wird lokal mit `openssl` erzeugt. Node-RED vertraut ihm im
Testlauf ueber `NODE_EXTRA_CA_CERTS`; die Zertifikatspruefung der Konten
bleibt dabei eingeschaltet.

Seit der Vorbereitung von 4.1.0 sind es 20 Szenarien mit 185 Einzelpruefungen:

20. Adressobjekte in `to`, `cc` ueber einen Pfad mit Klammern: alle Empfaenger
    stehen im Envelope. Ein Objekt ohne `address` und ein Attachment ohne Inhalt
    enden an Ausgang 2 mit erhaltenem Ack-Token und ohne SMTP-Verbindung.

Seit der Vorbereitung von 4.2.0 sind es 22 Szenarien mit 201 Einzelpruefungen:

21. Mail nur mit Attachment und ohne Reply-To: Zustellung als `multipart/mixed`,
    Reply-To nennt den Originalabsender, From bleibt der des Kontos. Ein
    vorhandenes Reply-To bleibt erhalten.
22. `complete`-Node und `catch`-Node am Send-Node: `complete` loest nach Erfolg
    und nach Fehlversand aus, `msg.smtpEmail.error` unterscheidet beides;
    `catch` meldet nichts.

Seit der Vorbereitung von 4.3.0 sind es 25 Szenarien mit 214 Einzelpruefungen:

23. Zwoelf Nachrichten auf einmal, mit Zahlen als Betreff: alle genau einmal
    zugestellt, hoechstens drei gleichzeitig in Arbeit.
24. Deploy des Send-Nodes waehrend eines Versands: Der Deploy wartet auf die
    Bestaetigung des Servers, das Ergebnis erreicht Ausgang 1, und der Status des
    neuen Nodes bleibt stehen.
25. Beenden von Node-RED waehrend eines Versands: Die Mail wird noch bestaetigt,
    der Prozess endet danach selbst.

Die Szenarien 16 bis 19 verwenden zusaetzlich einen HTTP-Testserver auf
`127.0.0.1` und eine Datei im temporaeren Verzeichnis. `--control` zeigt am
Paket 1.0.2 auch die Fehler hinter Szenario 16 und 17: Datei und URL werden
ohne Freigabe zugestellt, und ein Pfad mit Null-Byte beendet Node-RED.

Nachweis fuer das Kommando selbst vom 7. Dezember 2026, **kein Release-Test**:
Gepackt wurde der Arbeitsbaum auf dem Stand 1.0.2; das Tarball war bytegleich
mit dem veroeffentlichten 1.0.2 (`shasum`
`b250ea52f4955475cd47b39309f98366d5f65aad`). Installiert wurde dazu
Nodemailer 10.6.4 als neueste Version im Bereich `^10.2.1`. Unter Node.js
26.12.1 bestanden alle 15 Szenarien mit 98 Einzelpruefungen gegen Node-RED
5.0.10 und gegen 4.1.18. Der Kontrolllauf `--control` (Paket 1.0.2 mit
Nodemailer 10.2.1) zeigte beide Fehler, die Szenario 14 und 15 abdecken. Ein
voruebergehend in den Arbeitsbaum eingebauter Fehler (Versandfehler an
Ausgang 1) liess Szenario 8 und 15 fehlschlagen und das Kommando mit Exitcode 1
enden. Nach jedem Lauf, auch nach Abbruch per Signal, liefen keine Testdienste
mehr und das temporaere Verzeichnis war entfernt. Als Release-Test lief das
Kommando erstmals fuer 2.0.0, siehe
[Nachgewiesene Tests fuer 2.0.0](#nachgewiesene-tests-fuer-200).

Grenzen: Das Kommando prueft nur die Node.js-Version, mit der es gestartet
wird, und wurde nur unter macOS ausgefuehrt. Node-RED 4.0.0 startete unter
Node.js 26.12.1 auch ohne dieses Paket nicht (`util.log is not a function`);
die deklarierte Mindestversion ist damit lokal nicht geprueft. Die
Sichtpruefung des Editors im Browser bleibt ein manueller Schritt mit `--serve`.

## Orientierung im Repository

| Datei/Bereich | Zweck |
| --- | --- |
| `nodes/smtp-email-account.js` und `.html` | Account-Konfiguration und Node-RED-Credentials |
| `nodes/smtp-email-send.js` und `.html` | Versand, Statusprioritaet, Editor und Hilfe |
| `lib/mail-options.js` | Feldbasierte Send-Planung und Validierung |
| `lib/attachments.js` | Typpruefung der Attachment-Eintraege, Sperre fuer Datei- und URL-Zugriff |
| `lib/send-slots.js` | Begrenzung gleichzeitiger Sendungen je Account |
| `lib/smtp-transport.js` | Transport, Verbindungspruefung, Timeouts und sichere Fehler |
| `test/` | Mit `npm test` reproduzierbare Tests; die SMTP-Integrationstests erzeugen vorab einen TLS Secure Context und mit `openssl` ein Testzertifikat |
| `scripts/practice-test/` | Node-RED-Praxistest als Kommando (`run.js`), siehe [Praxistest-Kommando](#praxistest-kommando); nicht im npm-Paket, nicht Teil von `npm test` |
| `examples/` | Importierbarer IMAP-Weiterleitungsflow mit Platzhaltern |
| `.github/` | CI-Workflow und Dependabot-Konfiguration; nicht im npm-Paket |
| [RELEASING.md](RELEASING.md) | Vorbereitung, Freigabe, Veroeffentlichung und Verifikation |

`docs/`, `scripts/`, `AGENTS.md` und `.github/` sind Repository-Dateien und
gehoeren gemaess `package.json.files` nicht zum npm-Paket. Sie koennen ohne
neue Paketversion gepflegt werden. Nach kuenftigen Releases diesen Stand mit
Datum, Commit, Tests und tatsaechlich bestaetigtem Veroeffentlichungsstatus
aktualisieren.
