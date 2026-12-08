"""
Themen-API: nimmt freigegebene Themen aus dem Signavio-Workflow entgegen
und speichert sie in der Datenbank (PostgreSQL auf Sliplane).

Endpunkte
  GET    /health                 – Health-Check für Sliplane
  POST   /themen                 – Thema anlegen/aktualisieren (Upsert über signavio_case_id)
  GET    /themen?jahr=2026       – Themen lesen (optional nach Jahr gefiltert)
  DELETE /themen/{case_id}       – Thema zurückziehen

Schreibende Endpunkte verlangen den Header  X-API-Key: <API_KEY>.
"""

from __future__ import annotations

import os
import secrets
from datetime import date, datetime, timezone
from typing import Any, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import (
    JSON, Column, Date, DateTime, Integer, MetaData, String, Table, Text,
    create_engine, delete, inspect, insert, select, text, update,
)


def normalize_db_url(url: str) -> str:
    """Sliplane/Postgres liefert 'postgres://' oder 'postgresql://' – SQLAlchemy braucht den Treiber."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


DATABASE_URL = normalize_db_url(os.environ.get("DATABASE_URL", "sqlite:///./themen.db"))
API_KEY = os.environ.get("API_KEY", "")

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
metadata = MetaData()

# Spalten entsprechen den Feldern der Signavio-Maske
themen = Table(
    "themen",
    metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("signavio_case_id", String(64), unique=True, nullable=False),
    Column("jahr", Integer, nullable=False, index=True),
    Column("titel", Text, nullable=False),              # Titel des Projektes
    Column("beschreibung", Text),                       # Kurzbeschreibung / Abstract inkl. Zielsetzung
    Column("fachgebiet", String(300)),                  # Fachgebiet / Forschungsfeld (+ Freitext)
    Column("studiengaenge", Text),                      # Geeignet für Studiengänge (kommagetrennt)
    Column("schwerpunkte", Text),                       # Passende Schwerpunkte (kommagetrennt)
    Column("projektende", Date),                        # Wann endet das Projekt voraussichtlich?
    Column("anwesenheit", Text),                        # Welche Anwesenheit ist erforderlich?
    Column("dualer_partner", Text),                     # Wie ist der Duale Partner eingebunden?
    Column("rahmenbedingungen", Text),                  # Weitere Rahmenbedingungen / Informationen
    Column("sprachkenntnisse", String(300)),            # Erforderliche (+ sonstige) Sprachkenntnisse
    Column("betreuer_name", String(200)),               # optional
    Column("betreuer_email", String(200)),              # optional
    Column("weitere_felder", JSON),                     # alles Zusätzliche aus Signavio
    Column("eingereicht_am", DateTime(timezone=True)),
    Column("freigegeben_am", DateTime(timezone=True)),
    Column("aktualisiert_am", DateTime(timezone=True)),
)


def init_db() -> None:
    """Tabelle anlegen und fehlende Spalten ergänzen (einfache Auto-Migration)."""
    metadata.create_all(engine)
    vorhanden = {c["name"] for c in inspect(engine).get_columns("themen")}
    with engine.begin() as conn:
        for col in themen.columns:
            if col.name not in vorhanden:
                typ = col.type.compile(dialect=engine.dialect)
                conn.execute(text(f'ALTER TABLE themen ADD COLUMN "{col.name}" {typ}'))


init_db()


class ThemaIn(BaseModel):
    signavio_case_id: str = Field(..., min_length=1, max_length=64)
    jahr: Optional[int] = None
    titel: str = Field(..., min_length=1)
    beschreibung: Optional[str] = None
    fachgebiet: Optional[str] = None
    studiengaenge: Optional[str] = None
    schwerpunkte: Optional[str] = None
    projektende: Optional[date] = None
    anwesenheit: Optional[str] = None
    dualer_partner: Optional[str] = None
    rahmenbedingungen: Optional[str] = None
    sprachkenntnisse: Optional[str] = None
    betreuer_name: Optional[str] = None
    betreuer_email: Optional[str] = None
    weitere_felder: Optional[dict[str, Any]] = None
    eingereicht_am: Optional[datetime] = None

    @field_validator("jahr")
    @classmethod
    def check_jahr(cls, v: Optional[int]) -> Optional[int]:
        if v is not None and not 2000 <= v <= 2100:
            raise ValueError("jahr muss zwischen 2000 und 2100 liegen")
        return v

    @field_validator("projektende", mode="before")
    @classmethod
    def parse_projektende(cls, v: Any) -> Any:
        # akzeptiert auch "TT.MM.JJJJ" und ISO-Zeitstempel
        if isinstance(v, str) and v:
            if "." in v[:6]:
                return datetime.strptime(v[:10], "%d.%m.%Y").date()
            return v[:10]
        return v or None


def require_api_key(x_api_key: str = Header(default="")) -> None:
    if not API_KEY:
        raise HTTPException(500, "API_KEY ist auf dem Server nicht gesetzt")
    if not secrets.compare_digest(x_api_key, API_KEY):
        raise HTTPException(401, "Ungültiger API-Key")


app = FastAPI(title="Themen-API", version="1.1")


@app.get("/health")
def health() -> dict:
    with engine.connect() as conn:
        conn.execute(select(1))
    return {"status": "ok"}


@app.post("/themen", dependencies=[Depends(require_api_key)])
def upsert_thema(thema: ThemaIn) -> dict:
    now = datetime.now(timezone.utc)
    data = thema.model_dump()
    data["jahr"] = data["jahr"] or now.year
    data["aktualisiert_am"] = now

    with engine.begin() as conn:
        existing = conn.execute(
            select(themen.c.id).where(themen.c.signavio_case_id == thema.signavio_case_id)
        ).scalar_one_or_none()
        if existing is None:
            data["freigegeben_am"] = now
            result = conn.execute(insert(themen).values(**data))
            new_id = result.inserted_primary_key[0]
            return {"status": "angelegt", "id": new_id, "jahr": data["jahr"]}
        conn.execute(update(themen).where(themen.c.id == existing).values(**data))
        return {"status": "aktualisiert", "id": existing, "jahr": data["jahr"]}


@app.get("/themen")
def list_themen(jahr: Optional[int] = Query(default=None)) -> list[dict]:
    stmt = select(themen).order_by(themen.c.jahr.desc(), themen.c.titel)
    if jahr is not None:
        stmt = stmt.where(themen.c.jahr == jahr)
    with engine.connect() as conn:
        return [dict(r._mapping) for r in conn.execute(stmt)]


@app.delete("/themen/{case_id}", dependencies=[Depends(require_api_key)])
def delete_thema(case_id: str) -> dict:
    with engine.begin() as conn:
        n = conn.execute(delete(themen).where(themen.c.signavio_case_id == case_id)).rowcount
    if not n:
        raise HTTPException(404, "Thema nicht gefunden")
    return {"status": "gelöscht"}
