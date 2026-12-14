"""Esquemas Pydantic de ms-reportes."""
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .models import con_zona


class ReporteIn(BaseModel):
    """Solicitud de un reporte desde el frontend."""
    tipo: str = Field(examples=["TOP_PRODUCTOS"])
    parametros: dict = Field(default_factory=dict, examples=[{"desde": "2026-01-01", "hasta": "2026-12-31", "limite": 10}])

    @field_validator("tipo")
    @classmethod
    def mayusculas(cls, valor: str) -> str:
        return valor.strip().upper()


class LoteIn(ReporteIn):
    """N reportes iguales lanzados a la vez (prueba de rendimiento)."""
    descripcion: str = Field(min_length=1, max_length=100, examples=["10 tareas - 2 workers"])
    cantidad: int = Field(ge=1, le=100, examples=[10])


class WorkerIn(BaseModel):
    worker: str = Field(min_length=1, max_length=30, examples=["worker1"])


class ResultadoIn(WorkerIn):
    resultado: dict


class ErrorIn(WorkerIn):
    error: str = Field(min_length=1, max_length=2000)


class ReporteResumen(BaseModel):
    """Reporte sin el resultado (para listados)."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    tipo: str
    parametros: dict
    estado: str
    worker: str | None
    lote_id: uuid.UUID | None
    creado_en: datetime
    inicio: datetime | None
    fin: datetime | None
    duracion_ms: int | None
    error: str | None

    @field_validator("creado_en", "inicio", "fin")
    @classmethod
    def en_utc(cls, valor: datetime | None) -> datetime | None:
        return con_zona(valor)  # siempre con zona horaria para que el navegador la convierta bien


class ReporteOut(ReporteResumen):
    resultado: dict | None


class LoteResumen(BaseModel):
    id: uuid.UUID
    descripcion: str
    tipo: str | None
    cantidad: int
    creado_en: datetime
    pendientes: int
    procesando: int
    finalizados: int
    errores: int
    completo: bool
    tiempo_total_s: float | None = Field(description="Desde que se creó el lote hasta que terminó su última tarea")
    duracion_promedio_ms: float | None
    por_worker: dict[str, int] = Field(description="Tareas finalizadas por cada Worker")

    @field_validator("creado_en")
    @classmethod
    def en_utc(cls, valor: datetime) -> datetime:
        return con_zona(valor)


class LoteDetalle(LoteResumen):
    reportes: list[ReporteResumen]
