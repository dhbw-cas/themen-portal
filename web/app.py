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
        SELECT jahr, titel, beschreibung, art, studiengang, fachgebiet, schlagworte,
               voraussetzungen, betreuer_name, betreuer_email, freigegeben_am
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


def esc(value) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    return html.escape(str(value))


def split_tags(value) -> list[str]:
    if not value or (isinstance(value, float) and pd.isna(value)):
        return []
    return [t.strip() for t in str(value).replace(";", ",").split(",") if t.strip()]


st.markdown(
    """
    <style>
      .block-container { padding-top: 2rem; max-width: 1200px; }
      .hero h1 { margin-bottom: .2rem; }
      .hero p { color: #5f6b7a; font-size: 1.05rem; margin-top: 0; }
      .badge { display:inline-block; padding: 2px 10px; border-radius: 999px; font-size: .78rem;
               font-weight: 600; margin: 0 6px 6px 0; background:#e8eef7; color:#1f3a5f; }
      .badge.art { background:#e2001a1a; color:#a30013; }
      .tag { display:inline-block; padding: 1px 8px; border-radius: 6px; font-size: .75rem;
             margin: 0 4px 4px 0; border: 1px solid #d5dbe3; color:#44505f; }
      .meta { color:#5f6b7a; font-size:.88rem; }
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

    studiengaenge = sorted(df_jahr["studiengang"].dropna().unique())
    sel_sg = st.multiselect("Studiengang", studiengaenge, placeholder="Alle")

    arten = sorted(df_jahr["art"].dropna().unique())
    sel_art = st.multiselect("Art der Arbeit", arten, placeholder="Alle")

    suche = st.text_input("Suche", placeholder="Titel, Beschreibung, Schlagwort …")
    st.divider()
    st.caption("Daten werden jede Minute aktualisiert.")

gefiltert = df_jahr
if sel_sg:
    gefiltert = gefiltert[gefiltert["studiengang"].isin(sel_sg)]
if sel_art:
    gefiltert = gefiltert[gefiltert["art"].isin(sel_art)]
if suche:
    s = suche.lower()
    haystack = (
        gefiltert[["titel", "beschreibung", "schlagworte", "fachgebiet", "betreuer_name"]]
        .fillna("").astype(str).agg(" ".join, axis=1).str.lower()
    )
    gefiltert = gefiltert[haystack.str.contains(s, regex=False)]

# ---------- Kennzahlen ----------
c1, c2, c3 = st.columns(3)
c1.metric(f"Themen {jahr}", len(df_jahr))
c2.metric("Studiengänge", df_jahr["studiengang"].nunique())
c3.metric("Betreuende", df_jahr["betreuer_name"].nunique())

st.subheader(f"{len(gefiltert)} {'Thema' if len(gefiltert) == 1 else 'Themen'} gefunden")

# ---------- Karten ----------
spalten = st.columns(2, gap="medium")
for i, (_, t) in enumerate(gefiltert.iterrows()):
    with spalten[i % 2]:
        with st.container(border=True):
            badges = ""
            if esc(t["art"]):
                badges += f'<span class="badge art">{esc(t["art"])}</span>'
            if esc(t["studiengang"]):
                badges += f'<span class="badge">{esc(t["studiengang"])}</span>'
            if esc(t["fachgebiet"]):
                badges += f'<span class="badge">{esc(t["fachgebiet"])}</span>'
            st.markdown(badges, unsafe_allow_html=True)
            st.markdown(f'<div class="thema-titel">{esc(t["titel"])}</div>', unsafe_allow_html=True)

            betreuer = esc(t["betreuer_name"])
            mail = esc(t["betreuer_email"])
            if betreuer or mail:
                kontakt = f'<a href="mailto:{mail}">{betreuer or mail}</a>' if mail else betreuer
                st.markdown(f'<div class="meta">👤 Betreuung: {kontakt}</div>', unsafe_allow_html=True)

            tags = split_tags(t["schlagworte"])
            if tags:
                st.markdown("".join(f'<span class="tag">#{esc(x)}</span>' for x in tags),
                            unsafe_allow_html=True)

            if esc(t["beschreibung"]) or esc(t["voraussetzungen"]):
                with st.expander("Details anzeigen"):
                    if esc(t["beschreibung"]):
                        st.markdown("**Beschreibung**")
                        st.write(t["beschreibung"])
                    if esc(t["voraussetzungen"]):
                        st.markdown("**Voraussetzungen**")
                        st.write(t["voraussetzungen"])

if not gefiltert.empty:
    st.download_button(
        "Themenliste als CSV herunterladen",
        gefiltert.drop(columns=["freigegeben_am"]).to_csv(index=False).encode("utf-8-sig"),
        file_name=f"themen_{jahr}.csv",
        mime="text/csv",
    )
