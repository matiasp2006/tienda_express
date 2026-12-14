"""Tablas de db_reportes: lotes y reportes."""
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

PENDIENTE = "PENDIENTE"
PROCESANDO = "PROCESANDO"
FINALIZADO = "FINALIZADO"
ERROR = "ERROR"
ESTADOS = (PENDIENTE, PROCESANDO, FINALIZADO, ERROR)

# JSONB en PostgreSQL, JSON en otros motores (prueba local con SQLite).
JSONType = JSON().with_variant(JSONB(), "postgresql")


def ahora() -> datetime:
    return datetime.now(timezone.utc)


def con_zona(fecha: datetime | None) -> datetime | None:
    """SQLite devuelve fechas sin zona horaria; se asume UTC."""
    if fecha is not None and fecha.tzinfo is None:
        return fecha.replace(tzinfo=timezone.utc)
    return fecha


class Lote(Base):
    """Grupo de N reportes iguales lanzados juntos (prueba de rendimiento)."""
    __tablename__ = "lotes"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    descripcion: Mapped[str] = mapped_column(String(100))
    cantidad: Mapped[int] = mapped_column(Integer)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora)

    reportes: Mapped[list["Reporte"]] = relationship(back_populates="lote", order_by="Reporte.creado_en")


class Reporte(Base):
    __tablename__ = "reportes"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    tipo: Mapped[str] = mapped_column(String(30), index=True)
    parametros: Mapped[dict] = mapped_column(JSONType, default=dict)
    estado: Mapped[str] = mapped_column(String(12), default=PENDIENTE, index=True)
    worker: Mapped[str | None] = mapped_column(String(30), nullable=True)
    lote_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("lotes.id"), nullable=True, index=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=ahora, index=True)
    inicio: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    fin: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duracion_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    resultado: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    lote: Mapped[Lote | None] = relationship(back_populates="reportes")
