/*
 * Signavio Workflow – JavaScript-Aktion "Thema in Datenbank übertragen"
 *
 * Platzierung im Prozess: direkt NACH der Freigabe durch das Studiengangsmanagement
 * (im Ja-Zweig des Gateways "Thema freigegeben?").
 *
 * Einrichtung:
 *  1. Im Workflow eine Aktion vom Typ "JavaScript" anlegen und diesen Code einfügen.
 *  2. Im Skript-Editor rechts unter "Variablen" sieht man die Schlüssel der Formularfelder.
 *     Im Block "FELDZUORDNUNG" unten die rechte Seite durch genau diese Schlüssel ersetzen.
 *     Felder, die es im Formular nicht gibt, auf null setzen.
 *  3. API_URL und API_KEY eintragen (API_KEY = derselbe Wert wie die Umgebungsvariable
 *     API_KEY des Sliplane-Dienstes "themen-api").
 *  4. Mit "Test" ausprobieren – die Ausgabe von console.log erscheint unten im Editor.
 */

var API_URL = 'https://themen-api.sliplane.app/themen'; // <- Domain des Sliplane-Dienstes
var API_KEY = 'HIER-DEN-API-KEY-EINTRAGEN';

// ---------- FELDZUORDNUNG: links API-Feld, rechts Signavio-Variable ----------
var felder = {
  signavio_case_id: null,          // optional: z. B. eine Fallnummer-Variable; sonst wird eine ID gebildet
  jahr:             null,          // z. B. jahr  (Zahl oder Datum); leer = aktuelles Jahr
  titel:            titel,         // Pflichtfeld
  beschreibung:     beschreibung,
  art:              art,           // z. B. Bachelorarbeit / Masterarbeit / Projektarbeit
  studiengang:      studiengang,
  fachgebiet:       null,
  schlagworte:      schlagworte,
  voraussetzungen:  null,
  betreuer_name:    betreuer,      // Text- oder Benutzerfeld
  betreuer_email:   null           // leer = wird aus einem Benutzerfeld übernommen, falls vorhanden
};
// ------------------------------------------------------------------------------

// Signavio-Werte in einfachen Text umwandeln (Auswahl-, Benutzer-, Listen- und Datumsfelder)
function text(v) {
  if (v === null || v === undefined || v === '') return null;
  if (Array.isArray(v)) {
    var teile = v.map(text).filter(function (x) { return x; });
    return teile.length ? teile.join(', ') : null;
  }
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    return text(v.name || v.displayName || v.title || v.value || v.emailAddress || v.email || null);
  }
  return String(v).trim();
}

function email(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v.emailAddress || v.email || null;
  return null;
}

function jahrAus(v) {
  if (v === null || v === undefined || v === '') return new Date().getFullYear();
  if (v instanceof Date) return v.getFullYear();
  var m = String(text(v)).match(/(20\d{2})/);
  return m ? parseInt(m[1], 10) : new Date().getFullYear();
}

function slug(s) {
  return String(s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

var payload = {
  jahr:            jahrAus(felder.jahr),
  titel:           text(felder.titel),
  beschreibung:    text(felder.beschreibung),
  art:             text(felder.art),
  studiengang:     text(felder.studiengang),
  fachgebiet:      text(felder.fachgebiet),
  schlagworte:     text(felder.schlagworte),
  voraussetzungen: text(felder.voraussetzungen),
  betreuer_name:   text(felder.betreuer_name),
  betreuer_email:  text(felder.betreuer_email) || email(felder.betreuer_name),
  eingereicht_am:  new Date().toISOString()
};

// Eindeutige ID: dieselbe ID bei erneutem Push = Aktualisierung statt Dublette
payload.signavio_case_id = text(felder.signavio_case_id) ||
  (payload.jahr + '-' + slug(payload.betreuer_name) + '-' + slug(payload.titel)).slice(0, 64);

if (!payload.titel) {
  throw new Error('Titel fehlt – Feldzuordnung prüfen.');
}

console.log('Sende Thema:', JSON.stringify(payload));

request.post({
  url: API_URL,
  json: payload,
  headers: { 'X-API-Key': API_KEY },
  timeout: 20000
}, function (error, response, body) {
  if (error) {
    console.error('Verbindungsfehler:', error);
    throw new Error('Themen-API nicht erreichbar: ' + error);
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    console.error('Fehler', response.statusCode, JSON.stringify(body));
    throw new Error('Themen-API antwortet mit Status ' + response.statusCode);
  }
  console.log('Erfolg:', JSON.stringify(body)); // {"status":"angelegt","id":..,"jahr":..}
  // Optional: Ergebnis in eine Workflow-Variable schreiben, z. B. ein Textfeld "pushStatus":
  // pushStatus = body.status + ' (ID ' + body.id + ')';
});
