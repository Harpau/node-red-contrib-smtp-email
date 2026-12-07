# Projektstand fuer neue Chats

Zuletzt bestaetigter Release-Stand: **26. Oktober 2026**.

Dieses Dokument bewahrt Entscheidungen und Pruefergebnisse. Es ersetzt keine
aktuelle Git-, Registry- oder Sicherheitspruefung. Zuerst den Arbeitsbaum,
`package.json` und [CHANGELOG.md](../CHANGELOG.md) lesen; neuere lokale Aenderungen
oder Commits koennen ueber diesen Release-Stand hinausgehen.

## Bestaetigte Veroeffentlichung

| Eintrag | Bestaetigter Wert |
| --- | --- |
| npm-Paket | `@compeso/node-red-contrib-smtp-email` |
| Release | `1.0.2`, auf npm als `latest` veroeffentlicht |
| GitHub | `Harpau/node-red-contrib-smtp-email`, Branch `main` |
| Release-Tag | `v1.0.2`, annotiert |
| Release-Commit | `397d98b5ad81096683d26ae4a932e0d73d1aba70` |
| Produktive Abhaengigkeit | Nodemailer `^10.2.1`; Lockfile: `10.2.1` |
| Mindestversionen | Node.js `>=22.0.0`, Node-RED `>=4.0.0` |
| Lizenz | MIT, Copyright 2026 Harald Paulus |
| Tarball | `compeso-node-red-contrib-smtp-email-1.0.2.tgz`, 12.845 Bytes, 11 Dateien |
| npm `dist.shasum` (SHA1) | `b250ea52f4955475cd47b39309f98366d5f65aad` |
| npm `dist.integrity` | `sha512-WFvjOYSjq9eRCb2XVMqsvp1/5hYnLZv8Mo8/f8MeXa3/IQ0NsqYwlXmb/h/gvfgtoO2al7VuDyj74UOhYGEuIw==` |

- [npm-Paket](https://www.npmjs.com/package/@compeso/node-red-contrib-smtp-email)
- [GitHub-Release v1.0.2](https://github.com/Harpau/node-red-contrib-smtp-email/releases/tag/v1.0.2)
- [Node-RED-Katalog](https://flows.nodered.org/node/@compeso/node-red-contrib-smtp-email)
- [Node-RED-Scorecard](https://flows.nodered.org/node/@compeso/node-red-contrib-smtp-email/scorecard)

Commit und Tag wurden am 25. Oktober 2026 gepusht, das Paket auf npm
veroeffentlicht und der GitHub-Release erst nach bestaetigtem npm-Erfolg aus dem
Entwurf freigeschaltet. Registry-`gitHead` entsprach dem Release-Commit. Das von
npm heruntergeladene Tarball war bytegleich mit dem getesteten Artefakt; es war
erst rund drei Minuten nach dem Publish herunterladbar, waehrend die
Registry-Metadaten bereits sichtbar waren.

Der Katalog-Refresh wurde am 26. Oktober 2026 nach Anmeldung auf der Paketseite
ausgeloest. Die Node-RED Flow Library zeigte anschliessend **1.0.2** als
Paketversion; die Scorecard-Seite nannte ebenfalls 1.0.2, als unterstuetzte
Node-RED-Versionen 4.1.17 und 5.0.9 und eine Abhaengigkeit. Alle angezeigten
Scorecard-Regeln einschliesslich **Dependencies use latest versions** trugen
einen gruenen Haken. Die Regel **P02 "Name matches repository"** erscheint
weiterhin rot; diese Pruefung ist in node-red-dev-cli deaktiviert und wird
deshalb fuer jedes Paket so angezeigt. Das ist kein Paketfehler und nicht zu
beheben.

Fuer diesen Release sind keine Veroeffentlichungsschritte mehr offen. Eine
spaetere Dokumentationsaenderung macht daraus keine erneute npm-Veroeffentlichung.
Ob der heutige Arbeitsbaum sauber oder mit GitHub synchron ist, immer mit Git
feststellen und nicht aus diesem Dokument ableiten.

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

Lehre aus beiden Patchreleases: `npm audit` **und** `npm outdated` regelmaessig
pruefen, nicht nur vor einem Release. Die Advisories erschienen fuenf Wochen nach
1.0.1 und blieben unbemerkt, weil nichts automatisch pruefte. Seit dem
26. Oktober 2026 fuehrt GitHub Actions (`.github/workflows/ci.yml`) bei jedem
Push auf `main` und jedem Pull Request `npm ci`, `npm test`,
`npm audit --audit-level=moderate` und `npm run pack:check` auf Node.js 22, 24
und 26 aus, und Dependabot (`.github/dependabot.yml`) prueft woechentlich
Nodemailer und die verwendeten Actions. Beides laeuft nur im Repository: der
Node-RED-Praxistest und die Veroeffentlichung bleiben manuelle Schritte.

## Bewusst festgelegtes Verhalten

Die vollstaendige Benutzerdokumentation steht in [README.md](../README.md).
Bei weiteren Aenderungen besonders erhalten:

- Nur SMTP-Versand; keine IMAP-Laufzeitabhaengigkeit. `msg.imap` und sein
  `ackToken` bleiben unveraendert. Versandmetadaten gehoeren unter `msg.smtpEmail`.
- Erfolgreicher Versand geht an Ausgang 1, Fehler an Ausgang 2. Akzeptiert SMTP
  nur einen Teil der Empfaenger und Nodemailer meldet Erfolg, ist dies bewusst
  ein Erfolg. Ein nachgeschalteter IMAP-Ack kann dadurch die Originalmail
  abschliessen; abgelehnte Empfaenger stehen in `msg.smtpEmail.rejected`.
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

## Vorbereitung 2.0.0 (nicht veroeffentlicht)

Stand **7. Dezember 2026**: Version 2.0.0 ist vorbereitet (`package.json`,
`package-lock.json`, Abschnitt in `CHANGELOG.md`), aber weder getaggt noch auf
npm veroeffentlicht. Dieser Abschnitt haelt die Pruefergebnisse der
Vorbereitung fest. Nach der Veroeffentlichung ersetzt ihn der bestaetigte
Release-Stand am Anfang dieses Dokuments.

2.0.0 bringt die Attachment-Pruefung und die Standardsperre fuer Datei- und
URL-Zugriff aus dem vorigen Abschnitt. Flows, die Attachments per `path` oder
`href` anhaengen, schlagen damit fehl, bis die Freigabe am Send-Node gesetzt
ist; deshalb der Major-Sprung. Basis ist der Release-Commit 1.0.3 (`27814e0`,
Tag `v1.0.3`, Nodemailer `^10.6.4`). Waehrend der Pruefungen war 1.0.3 getaggt,
aber noch nicht auf npm (`latest` war 1.0.2); spaeter am selben Tag stand
`latest` auf 1.0.3.

Am 7. Dezember 2026 erfolgreich, unter Node.js 26.12.1 auf macOS:

- `npm install`, `npm test`: **108 Tests** mit Nodemailer 10.6.4, darunter elf
  mit echtem Nodemailer gegen lokale Testserver (sechs davon neu, fuer den
  Datei- und URL-Zugriff). Vor dem Wechsel auf die Basis 1.0.3 bestand dieselbe
  Suite auch mit Nodemailer 10.2.1 und 10.6.3.
- `npm audit`: keine bekannten Sicherheitsluecken; `npm outdated`: leer. Die
  Advisories im Nodemailer-Repository nennen keine Korrektur oberhalb von
  10.6.3.
- `npm run pack:check`: **12 Paketdateien**, neu ist `lib/attachments.js`.
- Kandidat `compeso-node-red-contrib-smtp-email-2.0.0.tgz`: 17.144 Bytes,
  `shasum` `5f06a0443f2ee19d58bcb76a21a7ac381ab650dc`. Die Pruefsumme gilt nur,
  solange keine Paketdatei geaendert wird; schon ein anderes Datum im Changelog
  ergibt ein anderes Tarball.
- Praxistest mit diesem Tarball und dem Praxistest-Kommando aus Pull Request
  #8 (`scripts/practice-test/`, zu diesem Zeitpunkt noch nicht auf `main`):
  15 Szenarien mit 98 Einzelpruefungen gegen Node-RED 5.0.10 bestanden.
- Derselbe Praxistest, um vier Attachment-Szenarien ergaenzt (zusammen 19
  Szenarien, 166 Einzelpruefungen): gegen Node-RED 5.0.10 und 4.1.18 bestanden,
  jeweils mit Nodemailer 10.6.4. Die vier Szenarien: Dateipfad und URL an einem
  Node ohne Freigabe (auch ohne gespeicherte Einstellung), Freigabe Files,
  Freigabe URLs, fehlerhafter Eintrag mit Rueckkehr zum Node ohne Freigabe.
- Kontrolllauf gegen das veroeffentlichte Paket 1.0.2 mit Nodemailer 10.2.1:
  die Fehler waren sichtbar. Datei und URL wurden ohne Freigabe zugestellt, und
  ein Dateipfad mit Null-Byte beendete Node-RED.
- Editor unter Node-RED 5.0.10 im Browser: registrierte Paketversion 2.0.0,
  Palette, Bearbeitungsdialog mit beiden Checkboxen (aus bei einem Node ohne
  gespeicherte Einstellung) und Node-Hilfe geprueft; dabei wurde nichts
  deployt.

Grenzen: Die Szenarien 16 bis 19 liefen aus einer um sie ergaenzten Kopie des
Praxistest-Kommandos; im Repository stehen sie erst, wenn diese Ergaenzung
uebernommen ist. Lokal geprueft wurde nur unter Node.js 26.12.1 auf macOS;
Node.js 22 und 24 deckt erst die CI des Pull Requests ab. Die Fixtures bieten
weiterhin kein STARTTLS.

Offen nach dem Merge: Tag `v2.0.0`, GitHub-Release, npm-Publish und
Katalogaktualisierung, jeweils erst nach ausdruecklicher Freigabe.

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

Es fuehrt die 13 Szenarien der Liste oben aus, zwei Regressionsfaelle aus der
Vorbereitung von 1.0.3 und vier Szenarien zur Attachment-Pruefung von 2.0.0,
zusammen 166 Einzelpruefungen:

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

Die Szenarien 16 bis 19 verwenden zusaetzlich einen HTTP-Testserver auf
`127.0.0.1` und eine Datei im temporaeren Verzeichnis. `--control` zeigt am
Paket 1.0.2 auch die Fehler hinter Szenario 16 und 17: Datei und URL werden
ohne Freigabe zugestellt, und ein Pfad mit Null-Byte beendet Node-RED.

Nachweis fuer das Kommando selbst vom 7. Dezember 2026, **kein Release-Test**:
Gepackt wurde der Arbeitsbaum auf dem Stand 1.0.2; das Tarball war bytegleich
mit dem veroeffentlichten 1.0.2 (`shasum` wie oben). Installiert wurde dazu
Nodemailer 10.6.4 als neueste Version im Bereich `^10.2.1`. Unter Node.js
26.12.1 bestanden alle 15 Szenarien mit 98 Einzelpruefungen gegen Node-RED
5.0.10 und gegen 4.1.18. Der Kontrolllauf `--control` (Paket 1.0.2 mit
Nodemailer 10.2.1) zeigte beide Fehler, die Szenario 14 und 15 abdecken. Ein
voruebergehend in den Arbeitsbaum eingebauter Fehler (Versandfehler an
Ausgang 1) liess Szenario 8 und 15 fehlschlagen und das Kommando mit Exitcode 1
enden. Nach jedem Lauf, auch nach Abbruch per Signal, liefen keine Testdienste
mehr und das temporaere Verzeichnis war entfernt.

Grenzen: Das Kommando prueft nur die Node.js-Version, mit der es gestartet
wird, und wurde nur unter macOS ausgefuehrt. Node-RED 4.0.0 startete unter
Node.js 26.12.1 auch ohne dieses Paket nicht (`util.log is not a function`);
die deklarierte Mindestversion ist damit lokal nicht geprueft. Die Fixtures
bieten weiterhin kein STARTTLS. Die Sichtpruefung des Editors im Browser bleibt
ein manueller Schritt mit `--serve`.

## Orientierung im Repository

| Datei/Bereich | Zweck |
| --- | --- |
| `nodes/smtp-email-account.js` und `.html` | Account-Konfiguration und Node-RED-Credentials |
| `nodes/smtp-email-send.js` und `.html` | Versand, Statusprioritaet, Editor und Hilfe |
| `lib/mail-options.js` | Feldbasierte Send-Planung und Validierung |
| `lib/attachments.js` | Typpruefung der Attachment-Eintraege, Sperre fuer Datei- und URL-Zugriff |
| `lib/smtp-transport.js` | Transport, Verbindungspruefung, Timeouts und sichere Fehler |
| `test/` | Mit `npm test` reproduzierbare Tests; der Integrationstest erzeugt vorab einen TLS Secure Context |
| `scripts/practice-test/` | Node-RED-Praxistest als Kommando (`run.js`), siehe [Praxistest-Kommando](#praxistest-kommando); nicht im npm-Paket, nicht Teil von `npm test` |
| `examples/` | Importierbarer IMAP-Weiterleitungsflow mit Platzhaltern |
| `.github/` | CI-Workflow und Dependabot-Konfiguration; nicht im npm-Paket |
| [RELEASING.md](RELEASING.md) | Vorbereitung, Freigabe, Veroeffentlichung und Verifikation |

`docs/`, `scripts/`, `AGENTS.md` und `.github/` sind Repository-Dateien und
gehoeren gemaess `package.json.files` nicht zum npm-Paket. Sie koennen ohne
neue Paketversion gepflegt werden. Nach kuenftigen Releases diesen Stand mit
Datum, Commit, Tests und tatsaechlich bestaetigtem Veroeffentlichungsstatus
aktualisieren.
