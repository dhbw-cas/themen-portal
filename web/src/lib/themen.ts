// Datenzugriff: lädt die freigegebenen Themen von der Themen-API (FastAPI).

export interface Thema {
  id: number;
  jahr: number;
  titel: string;
  fachgebiet: string | null;
  studiengaenge: string | null;
  schwerpunkte: string | null;
  problemstellung: string | null;
  zielsetzung: string | null;
  literaturhinweise: string | null;
  weitere_informationen: string | null;
  angebot_bis: string | null;
  anwesenheit_standort: string | null;
  dualer_partner: string | null;
  sprache: string | null;
  betreuer_name: string | null;
  betreuer_email: string | null;
  betreuer_telefon: string | null;
  betreuer_standort: string | null;
  freigegeben_am: string | null;
}

const API_URL = (process.env.API_URL ?? 'http://localhost:8000').replace(/\/$/, '');
const CACHE_MS = 60_000;

let cache: { zeit: number; daten: Thema[] } | null = null;

/** Alle Themen, 60 s zwischengespeichert. Bei API-Ausfall wird der letzte Stand weiter gezeigt. */
export async function ladeThemen(): Promise<Thema[]> {
  if (cache && Date.now() - cache.zeit < CACHE_MS) return cache.daten;
  try {
    const res = await fetch(`${API_URL}/themen`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`API antwortet mit ${res.status}`);
    const daten = (await res.json()) as Thema[];
    cache = { zeit: Date.now(), daten };
    return daten;
  } catch (err) {
    if (cache) return cache.daten;
    throw err;
  }
}

export async function ladeThema(id: number): Promise<Thema | undefined> {
  return (await ladeThemen()).find((t) => t.id === id);
}

/** Ein Thema wird angeboten, bis das Datum "angebot_bis" erreicht ist (Tag einschließlich). */
export function wirdAngeboten(t: Thema, heute = new Date()): boolean {
  if (!t.angebot_bis) return true;
  const iso = heute.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }); // JJJJ-MM-TT
  return t.angebot_bis.slice(0, 10) >= iso;
}

/**
 * Listenfelder (Fachgebiete, Studiengänge, Schwerpunkte, Sprachen) liefert das Signavio-Skript mit "; " getrennt,
 * weil Studiengangsnamen selbst Kommas enthalten (z. B. "Accounting, Controlling, Taxation").
 * Ältere Einträge sind mit Komma getrennt: dann werden bekannte Namen mit Komma wieder zusammengesetzt.
 */
export function liste(wert: string | null | undefined): string[] {
  if (!wert) return [];
  const sauber = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);
  if (/[;|\n]/.test(wert)) return sauber(wert.split(/[;|\n]/));

  const teile = sauber(wert.split(','));
  const ergebnis: string[] = [];
  for (let i = 0; i < teile.length; i++) {
    let laengster = 1;
    for (let n = 2; i + n <= teile.length; n++) {
      if (NAMEN_MIT_KOMMA.has(teile.slice(i, i + n).join(', ').toLowerCase())) laengster = n;
    }
    ergebnis.push(teile.slice(i, i + laengster).join(', '));
    i += laengster - 1;
  }
  return ergebnis;
}

export function eindeutig(werte: string[]): string[] {
  return [...new Set(werte)].sort((a, b) => a.localeCompare(b, 'de'));
}

export function datumDE(iso: string | null): string {
  if (!iso) return '';
  const [j, m, t] = iso.slice(0, 10).split('-');
  return t && m && j ? `${t}.${m}.${j}` : iso;
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

export function themaUrl(t: Pick<Thema, 'id' | 'titel'>): string {
  return `/thema/${t.id}-${slug(t.titel)}`;
}

// ---------- Bereiche des DHBW CAS (Farben wie auf cas.dhbw.de) ----------

export type Bereich = 'wirtschaft' | 'technik' | 'sozialwesen' | 'gesundheit';

export const BEREICHE: Record<Bereich, { name: string; farbe: string }> = {
  wirtschaft: { name: 'Wirtschaft', farbe: '#003a68' },
  technik: { name: 'Technik', farbe: '#2e8094' },
  sozialwesen: { name: 'Sozialwesen', farbe: '#97103c' },
  gesundheit: { name: 'Gesundheit', farbe: '#358433' },
};

const STUDIENGANG_BEREICH: Record<string, Bereich> = {
  'accounting, controlling, taxation': 'wirtschaft',
  'data science and artificial intelligence': 'wirtschaft',
  'digital business management': 'wirtschaft',
  'entrepreneurship': 'wirtschaft',
  'finance': 'wirtschaft',
  'general business management': 'wirtschaft',
  'marketing and business psychology': 'wirtschaft',
  'master of business administration (mba)': 'wirtschaft',
  'mba': 'wirtschaft',
  'media and data-driven business': 'wirtschaft',
  'personalmanagement und wirtschaftspsychologie': 'wirtschaft',
  'rechnungswesen steuern wirtschaftsrecht': 'wirtschaft',
  'sales and negotiation': 'wirtschaft',
  'supply chain management, logistics, production': 'wirtschaft',
  'wirtschaftsinformatik': 'wirtschaft',
  'bauingenieurwesen': 'technik',
  'elektrotechnik und informationstechnik': 'technik',
  'executive engineering': 'technik',
  'exekutive engineering': 'technik',
  'informatik': 'technik',
  'integrated engineering': 'technik',
  'maschinenbau': 'technik',
  'wirtschaftsingenieurwesen': 'technik',
  'digitalisierung in der sozialen arbeit': 'sozialwesen',
  'governance sozialer arbeit': 'sozialwesen',
  'planung und koordination in der sozialen arbeit': 'sozialwesen',
  'soziale arbeit in der migrationsgesellschaft': 'sozialwesen',
  'transkulturelle traumapädagogik': 'sozialwesen',
  'advanced practice in healthcare': 'gesundheit',
  'intensive care': 'gesundheit',
};

const NAMEN_MIT_KOMMA = new Set(Object.keys(STUDIENGANG_BEREICH).filter((k) => k.includes(',')));

export function bereichVon(studiengang: string): Bereich | undefined {
  const s = studiengang.toLowerCase().trim();
  if (STUDIENGANG_BEREICH[s]) return STUDIENGANG_BEREICH[s];
  // tolerant gegenüber Zusätzen wie "M.A." oder "(berufsbegleitend)"
  const treffer = Object.keys(STUDIENGANG_BEREICH).find((k) => s.startsWith(k) || k.startsWith(s));
  return treffer ? STUDIENGANG_BEREICH[treffer] : undefined;
}

export function bereicheVon(t: Thema): Bereich[] {
  return [...new Set(liste(t.studiengaenge).map(bereichVon).filter((b): b is Bereich => !!b))];
}

export function farbeVon(studiengang: string): string {
  const b = bereichVon(studiengang);
  return b ? BEREICHE[b].farbe : '#5c6971';
}

/** Hauptfarbe einer Themenkarte: Bereich des ersten zugeordneten Studiengangs, sonst CAS-Rot. */
export function kartenFarbe(t: Thema): string {
  const b = bereicheVon(t)[0];
  return b ? BEREICHE[b].farbe : '#e2001a';
}
