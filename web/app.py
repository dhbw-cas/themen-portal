"""
Themenbörse – zeigt die freigegebenen wissenschaftlichen Themen aus der Datenbank an.
Liest direkt aus derselben Datenbank, in die die Themen-API schreibt.
"""

from __future__ import annotations

import html
import os

import pandas as pd
import streamlit as st
from sqlalchemy import create_engine, text

TITEL = os.environ.get("SEITEN_TITEL", "Themenbörse für wissenschaftliche Arbeiten")
UNTERTITEL = os.environ.get(
    "SEITEN_UNTERTITEL",
    "Von Dozierenden eingereichte und vom Studiengangsmanagement freigegebene Themen",
)

st.set_page_config(page_title=TITEL, page_icon="🎓", layout="wide")


def normalize_db_url(url: str) -> str:
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


@st.cache_resource
def get_engine():
    url = normalize_db_url(os.environ.get("DATABASE_URL", "sqlite:///../api/themen.db"))
    return create_engine(url, pool_pre_ping=True)


@st.cache_data(ttl=60)
def load_themen() -> pd.DataFrame:
    query = text(
        """
        SELECT jahr, titel, beschreibung, fachgebiet, studiengaenge, schwerpunkte,
               projektende, anwesenheit, dualer_partner, rahmenbedingungen,
               sprachkenntnisse, betreuer_name, betreuer_email
        FROM themen
        ORDER BY jahr DESC, titel
        """
    )
    try:
        with get_engine().connect() as conn:
            return pd.read_sql(query, conn)
    except Exception as exc:  # Tabelle existiert noch nicht / DB nicht erreichbar
        st.session_state["db_fehler"] = str(exc)
        return pd.DataFrame()


def leer(value) -> bool:
    return value is None or (isinstance(value, float) and pd.isna(value)) or str(value).strip() == ""


def esc(value) -> str:
    return "" if leer(value) else html.escape(str(value))


def liste(value) -> list[str]:
    if leer(value):
        return []
    return [t.strip() for t in str(value).replace(";", ",").split(",") if t.strip()]


def optionen(serie: pd.Series) -> list[str]:
    return sorted({x for v in serie for x in liste(v)})


def enthaelt_eins(serie: pd.Series, auswahl: list[str]) -> pd.Series:
    return serie.apply(lambda v: bool(set(liste(v)) & set(auswahl)))


def datum_de(value) -> str:
    if leer(value):
        return ""
    try:
        return pd.to_datetime(value).strftime("%d.%m.%Y")
    except Exception:
        return str(value)


st.markdown(
    """
    <style>
      .block-container { padding-top: 2rem; max-width: 1200px; }
      .hero h1 { margin-bottom: .2rem; }
      .hero p { color: #5f6b7a; font-size: 1.05rem; margin-top: 0; }
      .badge { display:inline-block; padding: 2px 10px; border-radius: 999px; font-size: .78rem;
               font-weight: 600; margin: 0 6px 6px 0; background:#e8eef7; color:#1f3a5f; }
      .badge.fach { background:#e2001a1a; color:#a30013; }
      .tag { display:inline-block; padding: 1px 8px; border-radius: 6px; font-size: .75rem;
             margin: 0 4px 4px 0; border: 1px solid #d5dbe3; color:#44505f; }
      .meta { color:#5f6b7a; font-size:.88rem; margin-bottom:.35rem; }
      .meta span { margin-right: 1rem; white-space: nowrap; }
      .thema-titel { font-size: 1.15rem; font-weight: 700; margin: .25rem 0 .4rem 0; line-height:1.3; }
    </style>
    """,
    unsafe_allow_html=True,
)

st.markdown(f'<div class="hero"><h1>🎓 {esc(TITEL)}</h1><p>{esc(UNTERTITEL)}</p></div>',
            unsafe_allow_html=True)

df = load_themen()

if df.empty:
    if "db_fehler" in st.session_state:
        st.error("Die Datenbank ist gerade nicht erreichbar. Bitte später erneut versuchen.")
        with st.expander("Technische Details"):
            st.code(st.session_state.pop("db_fehler"))
    else:
        st.info("Es wurden noch keine Themen freigegeben.")
    st.stop()

# ---------- Filter ----------
jahre = sorted(df["jahr"].dropna().astype(int).unique(), reverse=True)

with st.sidebar:
    st.header("Filter")
    jahr = st.selectbox("Jahr", jahre, index=0)
    df_jahr = df[df["jahr"] == jahr]

    sel_fach = st.multiselect("Fachgebiet / Forschungsfeld", optionen(df_jahr["fachgebiet"]), placeholder="Alle")
    sel_sg = st.multiselect("Studiengang", optionen(df_jahr["studiengaenge"]), placeholder="Alle")
    sel_sp = st.multiselect("Schwerpunkt", optionen(df_jahr["schwerpunkte"]), placeholder="Alle")
    sel_spr = st.multiselect("Sprachkenntnisse", optionen(df_jahr["sprachkenntnisse"]), placeholder="Alle")
    suche = st.text_input("Suche", placeholder="Titel, Abstract, Stichwort …")
    st.divider()
    st.caption("Daten werden jede Minute aktualisiert.")

gefiltert = df_jahr
for spalte, auswahl in [("fachgebiet", sel_fach), ("studiengaenge", sel_sg),
                        ("schwerpunkte", sel_sp), ("sprachkenntnisse", sel_spr)]:
    if auswahl:
        gefiltert = gefiltert[enthaelt_eins(gefiltert[spalte], auswahl)]
if suche:
    s = suche.lower()
    haystack = gefiltert.fillna("").astype(str).agg(" ".join, axis=1).str.lower()
    gefiltert = gefiltert[haystack.str.contains(s, regex=False)]

# ---------- Kennzahlen ----------
c1, c2, c3 = st.columns(3)
c1.metric(f"Themen {jahr}", len(df_jahr))
c2.metric("Fachgebiete", len(optionen(df_jahr["fachgebiet"])))
c3.metric("Studiengänge", len(optionen(df_jahr["studiengaenge"])))

st.subheader(f"{len(gefiltert)} {'Thema' if len(gefiltert) == 1 else 'Themen'} gefunden")

# ---------- Karten ----------
spalten = st.columns(2, gap="medium")
for i, (_, t) in enumerate(gefiltert.iterrows()):
    with spalten[i % 2]:
        with st.container(border=True):
            badges = "".join(f'<span class="badge fach">{esc(x)}</span>' for x in liste(t["fachgebiet"]))
            badges += "".join(f'<span class="badge">{esc(x)}</span>' for x in liste(t["studiengaenge"]))
            if badges:
                st.markdown(badges, unsafe_allow_html=True)
            st.markdown(f'<div class="thema-titel">{esc(t["titel"])}</div>', unsafe_allow_html=True)

            meta = []
            if not leer(t["projektende"]):
                meta.append(f"📅 Projektende: {datum_de(t['projektende'])}")
            if not leer(t["sprachkenntnisse"]):
                meta.append(f"🗣️ {esc(t['sprachkenntnisse'])}")
            if not leer(t["betreuer_name"]) or not leer(t["betreuer_email"]):
                name = esc(t["betreuer_name"]) or esc(t["betreuer_email"])
                mail = esc(t["betreuer_email"])
                meta.append(f'👤 <a href="mailto:{mail}">{name}</a>' if mail else f"👤 {name}")
            if meta:
                st.markdown('<div class="meta">' + "".join(f"<span>{m}</span>" for m in meta) + "</div>",
                            unsafe_allow_html=True)

            tags = liste(t["schwerpunkte"])
            if tags:
                st.markdown("".join(f'<span class="tag">#{esc(x)}</span>' for x in tags),
                            unsafe_allow_html=True)

            details = [
                ("Kurzbeschreibung / Abstract", t["beschreibung"]),
                ("Erforderliche Anwesenheit", t["anwesenheit"]),
                ("Einbindung des Dualen Partners", t["dualer_partner"]),
                ("Weitere Rahmenbedingungen", t["rahmenbedingungen"]),
            ]
            details = [(k, v) for k, v in details if not leer(v)]
            if details:
                with st.expander("Details anzeigen"):
                    for kopf, inhalt in details:
                        st.markdown(f"**{kopf}**")
                        st.markdown(esc(inhalt).replace("\n", "  \n"))

if not gefiltert.empty:
    st.download_button(
        "Themenliste als CSV herunterladen",
        gefiltert.to_csv(index=False, sep=";").encode("utf-8-sig"),
        file_name=f"themen_{jahr}.csv",
        mime="text/csv",
    )
