# Release-Leitfaden

Fuer `@compeso/node-red-contrib-smtp-email` im Repository
`Harpau/node-red-contrib-smtp-email`. Den zuletzt bestaetigten Release dokumentiert
[PROJECT_STATUS.md](PROJECT_STATUS.md); dieser Leitfaden ist kein Auftrag zur
Veroeffentlichung.

## 1. Ausgangslage und Umfang klaeren

```bash
git status --short --branch
git log -5 --oneline
git tag --list
npm view @compeso/node-red-contrib-smtp-email dist-tags versions --json --prefer-online
```

Lokale Aenderungen erhalten. GitHub-Stand vor einem Push abgleichen; nicht
erzwingen oder bestehende Tags verschieben. Paketversion, Lockfile und Changelog
muessen zusammenpassen. Eine bereits auf npm veroeffentlichte Version nicht
erneut verwenden.

Commit, Push auf `main`, Release-Tag, GitHub-Release, npm-Publish und
Node-RED-Katalogaktualisierung sind getrennte Schritte. Die ausdrueckliche
Benutzerfreigabe muss den ausgefuehrten Umfang abdecken. Eine bereits passende
Freigabe im aktuellen Auftrag beruecksichtigen; historische Freigaben fuer
1.0.0 oder 1.0.1 erlauben keine beliebigen kuenftigen Releases.

## 2. Abhaengigkeiten und Kompatibilitaet pruefen

```bash
npm outdated
npm view nodemailer dist-tags engines --json --prefer-online
npm audit
```

- `npm audit` prueft bekannte Sicherheitsluecken. Es bestaetigt nicht, dass alle
  Abhaengigkeiten aktuell sind.
- `npm audit`, Dependabot-Alerts und Dependabot-Sicherheitsupdates kennen nur
  Advisories aus der GitHub Advisory Database. Nodemailer veroeffentlicht
  Advisories zuerst im eigenen Repository; in der Datenbank erschienen sie
  bisher erst Tage bis Wochen spaeter. Ein gruenes `npm audit` belegt deshalb
  nicht, dass ein Nodemailer-Update keine Sicherheitskorrektur enthaelt. Vor
  der Entscheidung ueber ein Update oder einen Dependabot-Pull-Request die
  Repository-Advisories und die Release Notes aller Versionen oberhalb des
  Lockfiles lesen:

  ```bash
  gh api "repos/nodemailer/nodemailer/security-advisories?per_page=30&sort=published&direction=desc" --jq '.[] | "\(.published_at[0:10]) \(.ghsa_id) \(.severity) behoben in \([.vulnerabilities[].patched_versions] | join(", ")): \(.summary)"'
  gh api "repos/nodemailer/nodemailer/releases?per_page=30" --jq '.[] | "## \(.tag_name) (\(.published_at[0:10]))\n\(.body)\n"'
  ```
- `npm outdated` zeigt `current`, `wanted` und `latest`. Insbesondere
  `wanted = current` bei neuerem `latest` beachten: der erlaubte Versionsbereich
  kann einen Major-Sprung ausschliessen. Bei gefundenen Updates liefert der
  Befehl einen von null verschiedenen Exitcode; anschliessende Pruefungen
  deshalb nicht versehentlich durch eine `&&`-Kette ueberspringen.
- Release Notes, Mindestversionen und API-Aenderungen vor Major-Updates lesen.
  Die Abhaengigkeit gezielt aktualisieren, Lockfile mitfuehren und testen;
  nicht nur fuer eine gruene Scorecard ungeprueft aktualisieren.
- Die [Scorecard-Regel D03](https://github.com/node-red/node-red-dev-cli/blob/main/docs/D03.md)
  warnt, wenn die Version, die npm fuer eine Abhaengigkeit installieren wuerde,
  abgekuendigt ist oder eine bekannte Luecke hat (Stand 27. Dezember 2026). Sie
  nutzt dieselben Daten wie `npm audit` und kann deshalb auch ohne neuen Release
  dieses Pakets umschlagen. Eine aeltere Major-Version ist zulaessig; bis zum
  Release 3.0.1 verlangte die Regel noch die neueste Version.

## 3. Release vorbereiten und validieren

1. Aenderungen umsetzen, Version in Paket und Lockfile gemeinsam erhoehen,
   Release Notes mit Datum im Changelog pflegen.
2. Pflichtpruefungen ausfuehren:

   ```bash
   npm install
   npm test
   npm audit
   npm run pack:check
   git diff --check
   ```

3. Mit `npm pack --json` das konkrete Artefakt erzeugen. Dateiliste, Version,
   Abhaengigkeiten und Pruefsumme kontrollieren. Nur die vorgesehenen
   Laufzeitdateien, Beispiele, README, CHANGELOG und LICENSE ausliefern.
   Zu jeder neuen Version dem Anwender ein lokales Paket zum Ausprobieren
   bereitstellen, bevor sie veroeffentlicht wird. Er laedt es im
   Palette-Manager von Node-RED im Tab **Installieren** hoch und startet
   Node-RED danach neu. `npm pack` legt es im Hauptverzeichnis des Repositories
   ab; `*.tgz` ist dort von Git ausgenommen. Node-RED weist eine Version ab, die
   bereits installiert ist, auch bei anderem Inhalt (mit 5.0.12 geprueft). Wird
   nach einem Test noch etwas geaendert, braucht das naechste Testpaket deshalb
   eine eigene Nummer wie `4.1.0-test.1`. Es wird in einer Kopie ausserhalb des
   Repositories gepackt, damit Paketversion und Lockfile unveraendert bleiben.
4. Den Arbeitsbaum als Tarball in einer isolierten Node-RED-Umgebung mit
   lokalen SMTP- und HTTP-Testservern pruefen. Dafuer gibt es ein versioniertes
   Kommando:

   ```bash
   node scripts/practice-test/run.js
   node scripts/practice-test/run.js --node-red 4
   ```

   Es erzeugt das Tarball selbst mit `npm pack`, installiert Node-RED und das
   Tarball in ein temporaeres Verzeichnis ausserhalb des Repositories, fuehrt
   die Szenarien aus [PROJECT_STATUS.md](PROJECT_STATUS.md#praxistest-kommando)
   aus, beendet alle Testdienste, entfernt das Verzeichnis und endet mit
   Exitcode 0 (alles bestanden) oder 1. Ohne `--node-red` wird das aktuelle
   `latest` installiert; der zweite Aufruf prueft die neueste 4.x. Der Lauf
   braucht Zugriff auf die npm-Registry, verwendet sonst nur `127.0.0.1`,
   Platzhalter-Zugangsdaten und reservierte Domains und laeuft unter der
   Node.js-Version, mit der er gestartet wird. Fuer den SMTP-Testserver
   erzeugen der Praxistest und die Integrationstests in `npm test` mit dem
   Kommando `openssl` ein kurzlebiges Zertifikat.

   - Die Ausgabe nennt `shasum` und `integrity` des geprueften Tarballs. Beide
     muessen mit dem Artefakt aus Schritt 3 uebereinstimmen.
   - Die Ausgabe nennt ausserdem die Node-RED-, die Node.js- und die
     tatsaechlich installierte Nodemailer-Version; diese protokollieren.
     Installiert wird wie durch den Palette-Manager die neueste
     Nodemailer-Version im deklarierten Bereich. Weicht sie vom Lockfile ab,
     hat `npm test` eine andere Version geprueft als der Praxistest.
   - `--serve` haelt Runtime und Testflow offen, um Palette,
     Bearbeitungsdialog und Node-Hilfe im Browser zu pruefen; Ende mit
     Strg+C. Diese Sichtpruefung ist nicht automatisiert.
   - `--control` installiert statt des Arbeitsbaums das Paket 1.0.2 mit
     Nodemailer 10.2.1 und erwartet dort die Fehler, die die Szenarien 14 bis
     17 abdecken. Das belegt, dass diese Szenarien fehlschlagen koennen.
   - `--json <datei>` schreibt das Ergebnis zusaetzlich als JSON, `--keep`
     behaelt das temporaere Verzeichnis mit dem Node-RED-Log.
   - Das Kommando gehoert nicht zu `npm test` und laeuft nicht in der CI. Neue
     Szenarien in `scripts/practice-test/scenarios.js` und in der Liste in
     PROJECT_STATUS.md ergaenzen.

   Auch bei zusaetzlichen manuellen Pruefungen keine produktiven Flows, echten
   Zugangsdaten oder echten Empfaenger verwenden und Testdienste anschliessend
   beenden.
5. Ergebnis und Grenzen festhalten. Historische Testergebnisse nicht als
   erneuten Test ausgeben. Vor Freigabe muessen Aenderungen und Artefakt konkret
   pruefbar sein.

## 4. Mit vorhandener Freigabe veroeffentlichen

- Gepruefte Dateien committen; einen annotierten Tag `v<version>` auf den
  Release-Commit setzen. Nur den beauftragten Branch und Tag pushen.
- Zugang zu GitHub und npm mit `gh auth status` und `npm whoami` pruefen.
  Keine Tokens oder Konfigurationsdateien mit Zugangsdaten ausgeben.
- Einen GitHub-Release-Entwurf mit den Release Notes vorbereiten. Bei `gh`
  mehrzeilige Texte ueber `--notes-file` uebergeben.
- Aus dem sauberen, geprueften Release-Checkout veroeffentlichen:

  ```bash
  npm publish --access public --tag latest --registry=https://registry.npmjs.org --browser=false
  ```

- Der Checkout dafuer muss ein gewoehnlicher Klon sein, dessen `.git` ein
  Verzeichnis ist. In einem verlinkten Worktree (`git worktree`) ist `.git`
  eine Datei; npm liest `gitHead` aus `.git/HEAD` und traegt dann keinen ein
  (mit npm 11.20.0 vor dem Publish von 2.0.0 festgestellt). Einen solchen Stand
  aus einem frischen Klon des gepushten Tags veroeffentlichen und dort vorher
  die Pruefsumme von `npm pack --dry-run --json` mit dem getesteten Artefakt
  vergleichen:

  ```bash
  git clone --depth 1 --branch v<version> https://github.com/Harpau/node-red-contrib-smtp-email.git <verzeichnis>
  ```

- npm kann trotz gueltiger Anmeldung eine gesonderte Zwei-Faktor-Bestaetigung
  fuer den Publish verlangen. Den Publish dafuer in einem echten Terminal
  starten: Ohne TTY bricht npm an dieser Abfrage mit einem Fehler ab
  (beobachtet mit npm 11.20.0). Den aktuell vom CLI ausgegebenen Link sofort an
  den Benutzer geben und den begonnenen Prozess weiterverfolgen; der Link ist
  nur wenige Minuten gueltig. Passwoerter und Einmalcodes nicht im Chat oder in
  Dateien ablegen.
- Erst nach bestaetigtem npm-Erfolg den GitHub-Release freischalten. Bei
  Unterbrechung zuerst den bereits erreichten Zustand pruefen und nur die
  fehlenden Schritte fortsetzen.

### Falls ein npm-Bestaetigungslink nicht funktioniert

Zuerst die Ausgabe des gestarteten Publish-Prozesses und die Registry pruefen:

```bash
npm view @compeso/node-red-contrib-smtp-email dist-tags versions --json --prefer-online
```

Beim Release 1.0.1 war der Publish bereits erfolgreich abgeschlossen, als der
Benutzer den Link als nicht mehr funktionierend meldete. Die genauen Gruende
fuer die Ungueltigkeit des Links wurden nicht ermittelt; eine weitere
Bestaetigung war nicht noetig. Deshalb nicht aus einem unbrauchbaren Link auf
einen fehlgeschlagenen Publish schliessen. Nach Erfolg kann npm noch kurze Zeit
zur Verarbeitung benoetigen. Erneut abfragen, bevor irgendein Publish
wiederholt wird. Nur wenn die Version fehlt und der vorherige Versuch sicher
beendet/fehlgeschlagen ist, einen neuen Versuch mit neuem Link starten.
Kurzlebige Anmeldelinks und CLI-Sitzungsnummern nicht dauerhaft dokumentieren.

Beim Release 1.0.3 trat der andere Fall ein: Der Link war abgelaufen, bevor er
geoeffnet wurde. Der Publish-Prozess endete mit `E404` beim Abschluss der
Anmeldung, und die Registry nannte die Version nicht. Erst ein zweiter Versuch
mit neuem Link gelang. Beim Release 2.0.0 meldete das CLI den Erfolg, die
Registry nannte die Version aber erst gut anderthalb Minuten spaeter.

## 5. Veroeffentlichtes Paket und Katalog verifizieren

- Die konkrete Version auf npm frisch abfragen: Abhaengigkeiten, `gitHead`,
  `dist.shasum`, `dist.integrity` und `dist.tarball`. `latest` muss auf die
  beauftragte Version zeigen. Release-Tag, Release-Commit und Registry-`gitHead`
  abgleichen.
- Das veroeffentlichte Tarball herunterladen und mit dem getesteten lokalen
  Artefakt vergleichen. Erfolg des Upload-Kommandos allein ersetzt diese
  Pruefung nicht.
- Auf der [Paketseite der Node-RED Flow Library](https://flows.nodered.org/node/@compeso/node-red-contrib-smtp-email)
  anmelden und **check for update** betaetigen. Die Katalogaktualisierung ist
  ein eigener Schritt nach npm-Publish; siehe
  [Node-RED Packaging](https://nodered.org/docs/creating-nodes/packaging#adding-to-flowsnoderedorg).
  Ohne Anmeldung bietet die Seite die Aktion nicht an. Antwortet sie mit
  "Module already at latest version", stand der Eintrag bereits auf der neuen
  Version; so war es bei 2.0.0.
- Die angezeigte Paketversion kontrollieren und die
  [Scorecard](https://flows.nodered.org/node/@compeso/node-red-contrib-smtp-email/scorecard)
  oeffnen. Insbesondere **No deprecated or vulnerable dependencies** am
  tatsaechlichen Symbol der Regel pruefen. Ein erfolgreicher Katalog-Refresh allein beweist
  keine bestandene Scorecard-Pruefung.
- Der Palette-Manager von Node-RED liest seine Versionen nicht von der
  Paketseite, sondern aus `https://catalogue.nodered.org/catalogue.json`. Diese
  Datei wird unabhaengig vom Refresh nach eigenem Zeitplan neu erzeugt, und
  der Abstand schwankte: Anfang Dezember 2026 sechs bis neun Stunden, am
  7. Dezember 2026 mehr als zehn Stunden, am 14. Dezember 2026 eine Stunde
  (Fassungen von 08:12, 09:12 und 10:12 UTC). Bis zur naechsten Fassung bietet
  der Palette-Manager die neue Version nicht als Update an; 3.0.1 stand rund
  eine halbe Stunde nach dem Publish in der Datei. Der Refresh sollte trotzdem
  bald nach dem Publish folgen: Die Datei uebernimmt offenbar den Stand der
  Flow Library, nicht den von npm. Die Fassung vom 28. Dezember 2026, 01:35 UTC,
  nannte noch 3.0.2, obwohl 4.0.0 seit gut sieben Stunden auf npm lag. Erst die
  Fassung von 08:49 UTC, nach dem Refresh, nannte 4.0.0. Stand abfragen:

  ```bash
  curl -s https://catalogue.nodered.org/catalogue.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const m=j.modules.find(x=>x.id==="@compeso/node-red-contrib-smtp-email");console.log(j.updated_at,m&&m.version)})'
  ```
- Abschliessend Git-Status pruefen und [PROJECT_STATUS.md](PROJECT_STATUS.md)
  mit Datum, Artefakt/Commit, Testergebnissen und tatsaechlichem Release-Status
  aktualisieren. Noch offene Schritte ausdruecklich nennen.

## Reine Repository-Dokumentation

`AGENTS.md` und `docs/` stehen nicht in `package.json.files`. Aenderungen nur in
diesen Dateien brauchen keinen Versionssprung und keinen neuen npm-Release.
Dasselbe gilt fuer den Praxistest unter `scripts/` und fuer `.github/`.
Sie muessen separat in Git gesichert werden, damit auch andere Checkouts den
Stand erhalten. Links aus diesen Dateien duerfen repository-relativ sein;
Links aus der ausgelieferten README auf nicht mitgelieferte Dokumente sollten
vollstaendige GitHub-URLs verwenden.
