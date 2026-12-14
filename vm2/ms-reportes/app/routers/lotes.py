"""Lotes: N reportes iguales lanzados a la vez para medir 1 Worker vs 2 Workers."""
import logging
import uuid
from collections import Counter
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import rabbit
from ..db import get_db
from ..models import ERROR, FINALIZADO, PENDIENTE, PROCESANDO, Lote, Reporte, con_zona
from ..schemas import LoteDetalle, LoteIn, LoteResumen, ReporteResumen
from .reportes import tarea_de, validar_parametros

log = logging.getLogger(__name__)
router = APIRouter(prefix="/lotes", tags=["Lotes (rendimiento)"])


def resumir(lote: Lote) -> dict:
    reportes = lote.reportes
    estados = Counter(r.estado for r in reportes)
    fines = [con_zona(r.fin) for r in reportes if r.fin]
    inicio = min((con_zona(r.creado_en) for r in reportes), default=con_zona(lote.creado_en))
    duraciones = [r.duracion_ms for r in reportes if r.estado == FINALIZADO and r.duracion_ms is not None]
    return {
        "id": lote.id,
        "descripcion": lote.descripcion,
        "tipo": reportes[0].tipo if reportes else None,
        "cantidad": lote.cantidad,
        "creado_en": lote.creado_en,
        "pendientes": estados[PENDIENTE],
        "procesando": estados[PROCESANDO],
        "finalizados": estados[FINALIZADO],
        "errores": estados[ERROR],
        "completo": estados[FINALIZADO] + estados[ERROR] == len(reportes),
        "tiempo_total_s": round((max(fines) - inicio).total_seconds(), 3) if fines else None,
        "duracion_promedio_ms": round(mean(duraciones), 1) if duraciones else None,
        "por_worker": dict(sorted(Counter(r.worker for r in reportes if r.estado == FINALIZADO).items())),
    }


def _lote_o_404(db: Session, lote_id: uuid.UUID) -> Lote:
    lote = db.scalar(select(Lote).options(selectinload(Lote.reportes)).where(Lote.id == lote_id))
    if lote is None:
        raise HTTPException(status_code=404, detail=f"Lote {lote_id} no encontrado")
    return lote


def _detalle(lote: Lote) -> LoteDetalle:
    return LoteDetalle(
        **resumir(lote),
        reportes=[ReporteResumen.model_validate(r) for r in lote.reportes],
    )


@router.post("", response_model=LoteDetalle, status_code=202)
def crear_lote(datos: LoteIn, db: Session = Depends(get_db)):
    parametros = validar_parametros(datos.tipo, datos.parametros)

    lote = Lote(descripcion=datos.descripcion, cantidad=datos.cantidad)
    reportes = [
        Reporte(tipo=datos.tipo, parametros=dict(parametros), estado=PENDIENTE, lote=lote)
        for _ in range(datos.cantidad)
    ]
    db.add(lote)
    db.add_all(reportes)
    db.commit()

    try:
        rabbit.publicar([tarea_de(r) for r in reportes])
    except Exception as exc:
        log.error("No se pudo publicar el lote %s: %s", lote.id, exc)
        for r in reportes:
            r.estado = ERROR
            r.error = f"No se pudo publicar la tarea en RabbitMQ: {exc}"
        db.commit()
        raise HTTPException(status_code=503, detail="RabbitMQ no disponible: el lote quedó en ERROR") from None

    log.info("Lote %s '%s': %s tareas %s publicadas", lote.id, lote.descripcion, lote.cantidad, datos.tipo)
    return _detalle(_lote_o_404(db, lote.id))


@router.get("", response_model=list[LoteResumen])
def listar_lotes(limite: int = Query(20, ge=1, le=100), db: Session = Depends(get_db)):
    lotes = db.scalars(
        select(Lote).options(selectinload(Lote.reportes)).order_by(Lote.creado_en.desc()).limit(limite)
    ).all()
    return [resumir(lote) for lote in lotes]


@router.get("/{lote_id}", response_model=LoteDetalle)
def obtener_lote(lote_id: uuid.UUID, db: Session = Depends(get_db)):
    return _detalle(_lote_o_404(db, lote_id))
