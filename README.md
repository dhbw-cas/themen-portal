# Themenbörse – Signavio → Sliplane → Streamlit

Dozierende reichen über einen **Signavio-Workflow** wissenschaftliche Themen ein. Das
Studiengangsmanagement prüft sie. Freigegebene Themen schickt eine JavaScript-Aktion an eine
kleine **API auf Sliplane**. Die API schreibt sie in eine **PostgreSQL-Datenbank**, mit Jahr. Eine
**Streamlit-Webseite** zeigt die Themen nach Jahr gefiltert an.

```
Signavio (JS-Aktion) ──HTTPS + API-Key──▶ themen-api (FastAPI) ──▶ PostgreSQL ◀── themen-web (Streamlit)
```

![Screenshot](docs/screenshot.png)

| Ordner | Inhalt |
|---|---|
| `api/` | FastAPI-Dienst: `POST /themen` (Upsert), `GET /themen?jahr=`, `DELETE /themen/{id}`, `GET /health` |
| `web/` | Streamlit-Webseite (Filter nach Jahr, Fachgebiet, Studiengang, Schwerpunkt und Sprache, Volltextsuche, CSV-Export) |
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

### 1.3 Webseite (`themen-web`)
1. **Deploy Service** → **Repository** → dasselbe Repo.
2. Dockerfile-Pfad `web/Dockerfile`, Docker-Context `web`.
3. Öffentlich, Port `8501`, Health-Check-Pfad `/_stcore/health`.
4. Umgebungsvariablen:
   - `DATABASE_URL=` derselbe Wert wie bei der API
   - optional `SEITEN_TITEL` und `SEITEN_UNTERTITEL`
5. Optional eine eigene Domain hinterlegen, z. B. `themen.<eure-domain>.de`.

Mit Auto-Deploy baut Sliplane jeden Push auf `main` neu.

> Tipp: Für die Webseite einen eigenen DB-Benutzer mit reinen Leserechten anlegen:
> `CREATE USER themen_web WITH PASSWORD '…'; GRANT SELECT ON themen TO themen_web;`

---

## 2. Signavio-Workflow

1. Hinter dem Gateway „Thema freigegeben?“ im **Ja-Zweig** eine Aktion vom Typ **JavaScript** einfügen.
2. Den Inhalt von `signavio/push_thema.js` hineinkopieren.
3. Oben `API_URL` (Domain aus 1.2 + `/themen`) und `API_KEY` eintragen.
4. Im Block **FELDZUORDNUNG** die Variablennamen mit den Schlüsseln vergleichen, die der
   Skript-Editor rechts anzeigt, und bei Abweichung ersetzen. Ein falscher Name bricht das Skript
   nicht ab. Er erzeugt im Test-Log die Warnung `Variable für '…' nicht gefunden`.
5. Mit **Test** im Editor prüfen. Bei Erfolg erscheint `Erfolg: {"status":"angelegt",…}`.

| Formularfeld | Variable im Skript (bitte prüfen) | Spalte in der DB |
|---|---|---|
| Fachgebiet / Forschungsfeld | `fachgebietForschungsfeld` | `fachgebiet` |
| Welches Fachgebiet / Forschungsfeld? | `welchesFachgebietForschungsfeld` | ersetzt „Sonstiges“ in `fachgebiet` |
| Geeignet für Studiengänge | `geeignetFurStudiengange` | `studiengaenge` |
| Passende Schwerpunkte | `passendeSchwerpunkte` | `schwerpunkte` |
| Titel des Projektes | `titelDesProjektes` | `titel` |
| Kurzbeschreibung / Abstract inkl. Zielsetzung | `kurzbeschreibungAbstractInklZielsetzung` | `beschreibung` |
| Wann endet das Projekt voraussichtlich? | `wannEndetDasProjektVoraussichtlich` | `projektende` |
| Welche Anwesenheit ist erforderlich (Vor-Ort-Termine u.a.)? | `welcheAnwesenheitIstErforderlichVorOrtTermineUA` | `anwesenheit` |
| Wie ist der Duale Partner eingebunden? | `wieIstDerDualePartnerEingebunden` | `dualer_partner` |
| Welche weiteren Rahmenbedinungen oder Informationen sind wichtig? | `welcheWeiterenRahmenbedinungenOderInformationenSindWichtig` | `rahmenbedingungen` |
| Erforderliche Sprachkenntnisse | `erforderlicheSprachkenntnisse` | `sprachkenntnisse` |
| sonstige erforderliche Sprachkenntnisse | `sonstigeErforderlicheSprachkenntnisse` | ergänzt `sprachkenntnisse` |

Das Skript wandelt Auswahl-, Mehrfachauswahl- und Datumsfelder selbst in Text um. Bei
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
Webseite: http://localhost:8501 · API-Doku: http://localhost:8000/docs
