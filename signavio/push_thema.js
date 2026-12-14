/*
 * Signavio Workflow – JavaScript-Aktion "Thema in Datenbank übertragen"   (Startformular v2)
 *
 * Platzierung im Prozess: direkt NACH der Freigabe durch das Studiengangsmanagement
 * (im Ja-Zweig des Gateways "Thema freigegeben?").
 *
 * Einrichtung:
 *  1. Diesen Code in die JavaScript-Aktion einfügen.
 *  2. API_KEY eintragen (= Umgebungsvariable API_KEY des Sliplane-Dienstes "themen-api").
 *  3. Mit "Test" ausprobieren. Ein falscher Variablenname bricht das Skript NICHT ab, sondern
 *     erzeugt im Log die Warnung "Variable für '…' nicht gefunden". Dann den Namen in der
 *     FELDZUORDNUNG durch den Schlüssel aus der Variablenliste rechts ersetzen.
 *     Mit (?) markierte Namen sind aus der Feldbeschriftung abgeleitet und noch nicht bestätigt.
 */

const API_URL = 'https://themen-api.sliplane.app/themen'
const API_KEY = 'HIER-DEN-API-KEY-EINTRAGEN'

// Liest eine Signavio-Variable; fehlt sie, gibt es eine Warnung statt eines Abbruchs.
function feld (label, getter) {
  try {
    return getter()
  } catch (e) {
    console.warn("Variable für '" + label + "' nicht gefunden – Feldzuordnung prüfen.")
    return null
  }
}

// ---------- FELDZUORDNUNG (Formularfeld -> Signavio-Variable) ----------
const f = {
  // Informationen zu Ihrem Projekt
  fachgebietAuswahl: feld('Ihr Fachgebiet / Forschungsfeld', function () { return fachgebietForschungsfeld }),
  fachgebietFreitext: feld('Welches Fachgebiet / Forschungsfeld / Projekt …?', function () { return welchesFachgebietForschungsfeld }),
  studiengaenge: feld('Geeignet für Studierende aus folgenden Masterstudiengänge', function () { return geeignetFRStudiengNge }),
  schwerpunkte: feld('Thematisch passende Schwerpunkte', function () { return passendeSchwerpunkte }),
  titel: feld('(Möglicher) Titel der Studienarbeit', function () { return titelDesProjektes }),
  problemstellung: feld('Problemstellung', function () { return kurzbeschreibungAbstractInklZielsetzung }),
  zielsetzung: feld('Zielsetzung', function () { return zielsetzung }), // (?)
  literaturhinweise: feld('Literaturhinweise', function () { return literaturhinweise }), // (?)
  weitereInformationen: feld('Weitere Informationen zum Projekt', function () { return welcheWeiterenRahmenbedinungenOderInformationenSindWichtig }),
  angebotBis: feld('Wann endet das Projekt bzw. wie lange angeboten?', function () { return wannEndetDasProjektVoraussichtlich }),
  anwesenheit: feld('Anwesenheit am DHBW-Standort erforderlich?', function () { return welcheAnwesenheitIstErforderlichVorOrtTermineUA }),
  dualerPartner: feld('Wie ist der Duale Partner eingebunden?', function () { return wieIstDerDualePartnerEingebunden }),
  spracheAuswahl: feld('In welcher Sprache soll/kann die Arbeit verfasst werden?', function () { return erforderlicheSprachkenntnisse }),
  spracheFreitext: feld('sonstige erforderliche Sprachkenntnisse', function () { return sonstigeErforderlicheSprachkenntnisse }),
  // Informationen zu Ihnen
  name: feld('Ihr Name (gerne mit Titel)', function () { return ihrNameGerneMitTitel }),
  email: feld('Ihre Kontaktadresse', function () { return ihreKontaktadresse }),
  telefon: feld('Ihre Telefonnummer (wird veröffentlicht)', function () { return ihreTelefonnummerWirdVerFfentlicht }), // (?)
  standort: feld('Ihr DHBW-Standort', function () { return ihrDhbwStandort }),
  // Fall (für eine stabile ID)
  fall: feld('Fall', function () { return fall })
}
// Jahr, unter dem das Thema veröffentlicht wird: Jahr der Freigabe (= jetzt).
// -----------------------------------------------------------------------

pushOk = false

// Signavio-Werte in Text umwandeln (Auswahl-, Mehrfachauswahl-, Benutzer- und Datumsfelder)
function text (v) {
  if (v === null || v === undefined || v === '') return null
  if (Array.isArray(v)) {
    // Trennzeichen "; ", weil Studiengangsnamen selbst Kommas enthalten (z. B. "Accounting, Controlling, Taxation")
    const teile = v.map(text).filter(function (x) { return x })
    return teile.length ? teile.join('; ') : null
  }
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'object') {
    return text(v.name || v.displayName || v.title || v.value || v.emailAddress || v.email || null)
  }
  const s = String(v).trim()
  return s === '' ? null : s
}

function datum (v) { // -> "JJJJ-MM-TT"
  if (!v) return null
  const d = v instanceof Date ? v : new Date(text(v))
  if (isNaN(d.getTime())) {
    const m = String(text(v)).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/)
    return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : null
  }
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2)
}

// Auswahl + Freitext zusammenführen; Einträge wie "Sonstige"/"Andere" werden durch den Freitext ersetzt
function mitFreitext (auswahl, freitext) {
  const liste = (text(auswahl) || '').split(';').map(function (s) { return s.trim() })
    .filter(function (s) { return s && !/^(sonstig|andere|weitere)/i.test(s) })
  const frei = text(freitext)
  if (frei) liste.push(frei)
  return liste.length ? liste.join('; ') : null
}

function slug (s) {
  return String(s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)
}

// Fall-ID von Signavio: bleibt gleich, auch wenn der Titel später geändert wird
function fallId (c) {
  if (!c || typeof c !== 'object') return null
  const id = c.id || c.caseId || c.caseNumber || c.number || null
  return id ? 'fall-' + String(id).slice(0, 59) : null
}

const JAHR = new Date().getFullYear()

const payload = {
  jahr: JAHR,
  fachgebiet: mitFreitext(f.fachgebietAuswahl, f.fachgebietFreitext),
  studiengaenge: text(f.studiengaenge),
  schwerpunkte: text(f.schwerpunkte),
  titel: text(f.titel),
  problemstellung: text(f.problemstellung),
  zielsetzung: text(f.zielsetzung),
  literaturhinweise: text(f.literaturhinweise),
  weitere_informationen: text(f.weitereInformationen),
  angebot_bis: datum(f.angebotBis),
  anwesenheit_standort: text(f.anwesenheit),
  dualer_partner: text(f.dualerPartner),
  sprache: mitFreitext(f.spracheAuswahl, f.spracheFreitext),
  betreuer_name: text(f.name),
  betreuer_email: text(f.email),
  betreuer_telefon: text(f.telefon),
  betreuer_standort: text(f.standort),
  eingereicht_am: new Date().toISOString()
}

if (!payload.titel) {
  throw new Error("Titel fehlt – Feldzuordnung für '(Möglicher) Titel der Studienarbeit' prüfen.")
}

// Eindeutige ID: bevorzugt die Signavio-Fall-ID, sonst Jahr + Titel
payload.signavio_case_id = fallId(f.fall) || (JAHR + '-' + slug(payload.titel)).slice(0, 64)

console.log('Sende Thema:', JSON.stringify(payload))

request.post({
  url: API_URL,
  json: payload,
  headers: { 'X-API-Key': API_KEY },
  timeout: 20000
}, function (error, response, body) {
  if (error) {
    console.error('Verbindungsfehler:', error)
    throw new Error('Themen-API nicht erreichbar: ' + error)
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    console.error('Fehler', response.statusCode, JSON.stringify(body))
    throw new Error('Themen-API antwortet mit Status ' + response.statusCode)
  }
  console.log('Erfolg:', JSON.stringify(body)) // {"status":"angelegt","id":..,"jahr":..}
  pushOk = true
})
