# Themenbörse – Signavio → Sliplane → Webseite (DHBW CAS)

Dozierende reichen über einen **Signavio-Workflow** wissenschaftliche Themen ein. Das
Studiengangsmanagement prüft sie. Freigegebene Themen schickt eine JavaScript-Aktion an eine
kleine **API auf Sliplane**. Die API schreibt sie in eine **PostgreSQL-Datenbank**, mit Jahr. Eine
**Webseite im Design des DHBW CAS** (Astro/TypeScript) zeigt die Themen für Studierende an.

```
Signavio (JS-Aktion) ──HTTPS + API-Key──▶ themen-api (FastAPI) ──▶ PostgreSQL
                                               ▲
                     themen-cas (Astro) ───────┘  GET /themen über das interne Sliplane-Netz
```

![Startseite](docs/screenshot.png)
![Detailseite](docs/screenshot-detail.png)

| Ordner | Inhalt |
|---|---|
| `api/` | FastAPI-Dienst: `POST /themen` (Upsert), `GET /themen?jahr=`, `DELETE /themen/{id}`, `GET /health` |
| `web/` | Webseite für Studierende (Astro + TypeScript, serverseitig gerendert): Filter nach Jahr, Bereich, Studiengang, Fachgebiet, Schwerpunkt und Sprache, Volltextsuche, Detailseite mit eigener URL pro Thema |
| `signavio/push_thema.js` | Code für die JavaScript-Aktion im Signavio-Workflow |
| `docker-compose.yml` | Alles lokal testen |

Signavio kann nicht direkt in eine Datenbank schreiben. Deshalb steht die API dazwischen. Sie
schützt die Datenbank mit einem API-Key, und nur sie nimmt Daten aus dem Internet an.

---

## 1. Deployment auf Sliplane

Alle drei Dienste laufen auf **einem** Sliplane-Server und sprechen über das interne Netzwerk
miteinander.

### 1.1 Datenbank
1. Im Sliplane-Projekt: **Deploy Service** → Server wählen → **PostgreSQL** (Preset) oder Docker-Image `postgres:16`.
2. Umgebungsvariablen: `POSTGRES_USER=themen`, `POSTGRES_PASSWORD=<starkes Passwort>`, `POSTGRES_DB=themen`.
3. Volume an `/var/lib/postgresql/data` (beim Preset schon eingerichtet).
4. Den Dienst **nicht öffentlich** machen (privat).
5. Nach dem Deploy den **internen Hostnamen** notieren (Service-Einstellungen, z. B. `themen-db.internal`).

### 1.2 API (`themen-api`)
1. **Deploy Service** → **Repository** → dieses GitHub-Repo, Branch `main`.
2. Dockerfile-Pfad `api/Dockerfile`, Docker-Context `api`.
3. Öffentlich, Port `8000`, Health-Check-Pfad `/health`.
4. Umgebungsvariablen:
   - `DATABASE_URL=postgresql://themen:<passwort>@<interner-hostname>:5432/themen`
   - `API_KEY=<langer Zufallswert>`, z. B. mit `openssl rand -hex 32` erzeugen
5. Die Domain notieren, z. B. `https://themen-api.sliplane.app`.
   Test: `https://themen-api.sliplane.app/health` antwortet mit `{"status":"ok"}`.
   Die Tabelle `themen` legt die API beim ersten Start selbst an.

### 1.3 Webseite (`themen-cas`)
1. **Deploy Service** → **Repository** → dasselbe Repo, Name `themen-cas` (ergibt die Adresse `themen-cas.sliplane.app`; der Name bestimmt die Adresse und ist danach fest).
2. Dockerfile-Pfad `web/Dockerfile`, Docker-Context `web`.
3. Öffentlich, Port `4321`, Health-Check-Pfad `/health`.
4. Umgebungsvariable `API_URL=http://themen-api.internal:8000`
   (der interne Hostname der API aus Sliplane). Datenbank-Zugangsdaten braucht die Webseite nicht.
5. Optional eine eigene Domain hinterlegen, z. B. `themen.cas.dhbw.de`.

Mit Auto-Deploy baut Sliplane jeden Push auf `main` neu.

---

## 2. Signavio-Workflow

1. Hinter dem Gateway „Thema freigegeben?“ im **Ja-Zweig** eine Aktion vom Typ **JavaScript** einfügen.
2. Den Inhalt von `signavio/push_thema.js` hineinkopieren.
3. Oben `API_URL` (Domain aus 1.2 + `/themen`) und `API_KEY` eintragen.
4. Im Block **FELDZUORDNUNG** die Variablennamen mit den Schlüsseln vergleichen, die der
   Skript-Editor rechts anzeigt, und bei Abweichung ersetzen. Ein falscher Name bricht das Skript
   nicht ab. Er erzeugt im Test-Log die Warnung `Variable für '…' nicht gefunden`.
5. Mit **Test** im Editor prüfen. Bei Erfolg erscheint `Erfolg: {"status":"angelegt",…}`.

| Formularfeld (Startformular v2) | Signavio-Variable | Spalte in der DB |
|---|---|---|
| Ihr Fachgebiet / Forschungsfeld | `fachgebietForschungsfeld` | `fachgebiet` |
| Welches Fachgebiet / Forschungsfeld / Projekt umfasst das Thema? | `welchesFachgebietForschungsfeld` | ersetzt „Sonstiges“ in `fachgebiet` |
| Geeignet für Studierende aus folgenden Masterstudiengänge | `geeignetFRStudiengNge` | `studiengaenge` |
| Thematisch passende Schwerpunkte aus den Masterstudiengängen | `passendeSchwerpunkte` | `schwerpunkte` |
| (Möglicher) Titel der Studienarbeit | `titelDesProjektes` | `titel` |
| Problemstellung | `kurzbeschreibungAbstractInklZielsetzung` | `problemstellung` |
| Zielsetzung | `zielsetzung` (abgeleitet, prüfen) | `zielsetzung` |
| Literaturhinweise | `literaturhinweise` (abgeleitet, prüfen) | `literaturhinweise` |
| Weitere Informationen zum Projekt | `welcheWeiterenRahmenbedinungenOderInformationenSindWichtig` | `weitere_informationen` |
| Wann endet das Projekt voraussichtlich bzw. wie lange soll das Thema angeboten werden? | `wannEndetDasProjektVoraussichtlich` | `angebot_bis` |
| Ist eine Anwesenheit am DHBW-Standort … erforderlich? | `welcheAnwesenheitIstErforderlichVorOrtTermineUA` | `anwesenheit_standort` |
| Wie ist der Duale Partner eingebunden? | `wieIstDerDualePartnerEingebunden` | `dualer_partner` |
| In welcher Sprache soll/kann die Arbeit verfasst werden? | `erforderlicheSprachkenntnisse` (+ `sonstigeErforderlicheSprachkenntnisse`) | `sprache` |
| Ihr Name (gerne mit Titel) | `ihrNameGerneMitTitel` | `betreuer_name` |
| Ihre Kontaktadresse | `ihreKontaktadresse` | `betreuer_email` |
| Ihre Telefonnummer (wird veröffentlicht) | `ihreTelefonnummerWirdVerFfentlicht` (abgeleitet, prüfen) | `betreuer_telefon` |
| Ihr DHBW-Standort | `ihrDhbwStandort` | `betreuer_standort` |
| Fall | `fall` | `signavio_case_id` (`fall-<id>`) |

Signavio behält den Variablennamen, wenn eine Feldbeschriftung später geändert wird (z. B. „Problemstellung“ →
`kurzbeschreibungAbstractInklZielsetzung`). Umlaute werden im Namen zur Wortgrenze („für“ → `fR`).
Die API benennt alte Spalten beim Start automatisch um und nimmt auch die alten Feldnamen des Skripts v1 noch an.
Themen werden auf der Webseite nur bis einschließlich `angebot_bis` angezeigt.

Das Skript wandelt Auswahl-, Mehrfachauswahl- und Datumsfelder selbst in Text um. Mehrfachauswahlen
werden mit `; ` getrennt, weil Studiengangsnamen selbst Kommas enthalten (z. B. „Accounting, Controlling, Taxation“). Bei
Fachgebiet und Sprachkenntnissen ersetzt der Freitext einen Eintrag „Sonstige/Andere“.
Das Thema landet im **Jahr der Freigabe**. Wer lieber das Jahr des Projektendes möchte,
ändert im Skript `var JAHR = new Date().getFullYear();` zu `var JAHR = jahrAus(f.projektende);`.
Wird dasselbe Thema (gleicher Titel im gleichen Jahr) noch einmal gesendet, aktualisiert die
API den Eintrag und legt keinen doppelten an. Neue Spalten ergänzt die API beim Start selbst.

---

## 3. Lokal testen

```bash
docker compose up --build
curl -X POST localhost:8000/themen -H 'X-API-Key: lokaler-test-key' -H 'content-type: application/json' \
  -d '{"signavio_case_id":"test-1","jahr":2026,"titel":"Testthema","fachgebiet":"Wirtschaftsinformatik","studiengaenge":"Wirtschaftsinformatik, BWL","projektende":"30.09.2027","sprachkenntnisse":"Deutsch"}'
```
Webseite: http://localhost:4321 · API-Doku: http://localhost:8000/docs

---

## 4. Webseite anpassen (`web/`)

```bash
cd web
npm install
API_URL=http://localhost:8000 npm run dev
```

| Datei | Inhalt |
|---|---|
| `src/styles/global.css` | Farben, Schriften und Grundbausteine im CAS-Design |
| `src/lib/themen.ts` | Laden der Themen von der API (60 s Cache), Zuordnung Studiengang → Bereich und Farbe |
| `src/pages/index.astro` | Startseite mit Bereichs-Buttons, Filtern und Themenkarten |
| `src/pages/thema/[id].astro` | Detailseite eines Themas mit Steckbrief |
| `src/layouts/Layout.astro` | Kopf- und Fußbereich |

- **Schrift:** Die Hausschrift „Generis“ ist lizenzpflichtig. Verwendet werden die freien Schriften Source Sans 3
  und Source Serif 4. Mit Lizenz in `global.css` die Variablen `--schrift-sans` und `--schrift-serif` anpassen.
- **Logo:** Im Kopf steht eine Wortmarke. Das offizielle Logo als `web/public/logo.svg` ablegen und in
  `Layout.astro` statt `.marke-logo` einbinden.
- **Neue Studiengänge:** In `src/lib/themen.ts` in `STUDIENGANG_BEREICH` ergänzen, damit Farbe und Bereichsfilter stimmen.
