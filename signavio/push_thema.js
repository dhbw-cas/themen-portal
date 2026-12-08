/*
 * Signavio Workflow – JavaScript-Aktion "Thema in Datenbank übertragen"
 *
 * Platzierung im Prozess: direkt NACH der Freigabe durch das Studiengangsmanagement
 * (im Ja-Zweig des Gateways "Thema freigegeben?").
 *
 * Einrichtung:
 *  1. Im Workflow eine Aktion vom Typ "JavaScript" anlegen und diesen Code einfügen.
 *  2. Im Skript-Editor rechts unter "Variablen" stehen die Schlüssel der Formularfelder.
 *     Im Block FELDZUORDNUNG unten die Namen innerhalb von  function () { return ...; }
 *     mit genau diesen Schlüsseln vergleichen und ggf. ersetzen.
 *     Ein falscher Name bricht das Skript NICHT ab, sondern erzeugt im Test-Log die Warnung
 *     "Variable für '…' nicht gefunden" – so sieht man sofort, was noch angepasst werden muss.
 *  3. API_URL und API_KEY eintragen (API_KEY = derselbe Wert wie die Umgebungsvariable
 *     API_KEY des Sliplane-Dienstes "themen-api").
 *  4. Mit "Test" ausprobieren – die Ausgabe von console.log erscheint unten im Editor.
 */

var API_URL = 'https://themen-api.sliplane.app/themen'; // <- Domain des Sliplane-Dienstes
var API_KEY = 'HIER-DEN-API-KEY-EINTRAGEN';

// Liest eine Signavio-Variable; fehlt sie, gibt es eine Warnung statt eines Abbruchs.
function feld(label, getter) {
  try {
    return getter();
  } catch (e) {
    console.warn("Variable für '" + label + "' nicht gefunden – Feldzuordnung prüfen.");
    return null;
  }
}

// ---------- FELDZUORDNUNG (Formularfeld -> Signavio-Variable) ----------
var f = {
  fachgebietAuswahl:     feld('Fachgebiet / Forschungsfeld',                  function () { return fachgebietForschungsfeld; }),
  fachgebietFreitext:    feld('Welches Fachgebiet / Forschungsfeld?',         function () { return welchesFachgebietForschungsfeld; }),
  studiengaenge:         feld('Geeignet für Studiengänge',                    function () { return geeignetFurStudiengange; }),
  schwerpunkte:          feld('Passende Schwerpunkte',                        function () { return passendeSchwerpunkte; }),
  titel:                 feld('Titel des Projektes',                          function () { return titelDesProjektes; }),
  beschreibung:          feld('Kurzbeschreibung / Abstract inkl. Zielsetzung',function () { return kurzbeschreibungAbstractInklZielsetzung; }),
  projektende:           feld('Wann endet das Projekt voraussichtlich?',      function () { return wannEndetDasProjektVoraussichtlich; }),
  anwesenheit:           feld('Welche Anwesenheit ist erforderlich?',         function () { return welcheAnwesenheitIstErforderlichVorOrtTermineUA; }),
  dualerPartner:         feld('Wie ist der Duale Partner eingebunden?',       function () { return wieIstDerDualePartnerEingebunden; }),
  rahmenbedingungen:     feld('Welche weiteren Rahmenbedingungen …?',         function () { return welcheWeiterenRahmenbedinungenOderInformationenSindWichtig; }),
  sprachenAuswahl:       feld('Erforderliche Sprachkenntnisse',               function () { return erforderlicheSprachkenntnisse; }),
  sprachenFreitext:      feld('sonstige erforderliche Sprachkenntnisse',      function () { return sonstigeErforderlicheSprachkenntnisse; }),
  // Optional – nur falls es im Workflow ein Feld für die einreichende Person gibt (Benutzer- oder Textfeld):
  betreuer:              null
};
// Jahr, unter dem das Thema veröffentlicht wird: Jahr der Freigabe (= jetzt).
// Alternative: Jahr des Projektendes ->  var JAHR = jahrAus(f.projektende);
// -----------------------------------------------------------------------

// Signavio-Werte in Text umwandeln (Auswahl-, Mehrfachauswahl-, Benutzer- und Datumsfelder)
function text(v) {
  if (v === null || v === undefined || v === '') return null;
  if (Array.isArray(v)) {
    // Trennzeichen "; ", weil Studiengangsnamen selbst Kommas enthalten (z. B. "Accounting, Controlling, Taxation")
    var teile = v.map(text).filter(function (x) { return x; });
    return teile.length ? teile.join('; ') : null;
  }
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    return text(v.name || v.displayName || v.title || v.value || v.emailAddress || v.email || null);
  }
  var s = String(v).trim();
  return s === '' ? null : s;
}

function email(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v.emailAddress || v.email || null;
  return null;
}

function datum(v) {                           // -> "JJJJ-MM-TT"
  if (!v) return null;
  var d = v instanceof Date ? v : new Date(text(v));
  if (isNaN(d.getTime())) {
    var m = String(text(v)).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : null;
  }
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function jahrAus(v) {
  var d = datum(v);
  return d ? parseInt(d.slice(0, 4), 10) : new Date().getFullYear();
}

// Auswahl + Freitext zusammenführen; Einträge wie "Sonstige"/"Andere" werden durch den Freitext ersetzt
function mitFreitext(auswahl, freitext) {
  var liste = (text(auswahl) || '').split(';').map(function (s) { return s.trim(); })
    .filter(function (s) { return s && !/^(sonstig|andere|weitere)/i.test(s); });
  var frei = text(freitext);
  if (frei) liste.push(frei);
  return liste.length ? liste.join('; ') : null;
}

function slug(s) {
  return String(s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
}

var JAHR = new Date().getFullYear();

var payload = {
  jahr:              JAHR,
  titel:             text(f.titel),
  beschreibung:      text(f.beschreibung),
  fachgebiet:        mitFreitext(f.fachgebietAuswahl, f.fachgebietFreitext),
  studiengaenge:     text(f.studiengaenge),
  schwerpunkte:      text(f.schwerpunkte),
  projektende:       datum(f.projektende),
  anwesenheit:       text(f.anwesenheit),
  dualer_partner:    text(f.dualerPartner),
  rahmenbedingungen: text(f.rahmenbedingungen),
  sprachkenntnisse:  mitFreitext(f.sprachenAuswahl, f.sprachenFreitext),
  betreuer_name:     text(f.betreuer),
  betreuer_email:    email(f.betreuer),
  eingereicht_am:    new Date().toISOString()
};

if (!payload.titel) {
  throw new Error("Titel fehlt – Feldzuordnung für 'Titel des Projektes' prüfen.");
}

// Eindeutige ID: dasselbe Thema erneut gesendet = Aktualisierung statt Dublette
payload.signavio_case_id = (JAHR + '-' + slug(payload.titel)).slice(0, 64);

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
});
