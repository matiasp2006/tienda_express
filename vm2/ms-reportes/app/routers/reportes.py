"""Solicitud y seguimiento de reportes.

Endpoints para el frontend (vía API Gateway):  POST/GET /reportes, GET /tipos
Endpoints para los Workers (no expuestos por el Gateway):
    PATCH /reportes/{id}/procesando | /finalizado | /error
"""
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import rabbit
from ..db import get_db
from ..models import ERROR, ESTADOS, FINALIZADO, PENDIENTE, PROCESANDO, Reporte, ahora, con_zona
from ..schemas import ErrorIn, ReporteIn, ReporteOut, ReporteResumen, ResultadoIn, WorkerIn
from ..tipos import catalogo, normalizar_parametros

log = logging.getLogger(__name__)
router = APIRouter(tags=["Reportes"])


def tarea_de(reporte: Reporte) -> dict:
    """Mensaje que se publica en RabbitMQ para un reporte."""
    return {"reporte_id": str(reporte.id), "tipo": reporte.tipo, "parametros": reporte.parametros}


def validar_parametros(tipo: str, parametros: dict) -> dict:
    try:
        return normalizar_parametros(tipo, parametros)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None


def _bloquear(db: Session, reporte_id: uuid.UUID) -> Reporte:
    reporte = db.scalar(select(Reporte).where(Reporte.id == reporte_id).with_for_update())
    if reporte is None:
        raise HTTPException(status_code=404, detail=f"Reporte {reporte_id} no encontrado")
    return reporte


# ---------- Frontend ----------

@router.get("/tipos")
def listar_tipos():
    return catalogo()


@router.post("/reportes", response_model=ReporteOut, status_code=202)
def solicitar_reporte(datos: ReporteIn, db: Session = Depends(get_db)):
    parametros = validar_parametros(datos.tipo, datos.parametros)

    # 1) Se registra PENDIENTE (commit) ...
    reporte = Reporte(tipo=datos.tipo, parametros=parametros, estado=PENDIENTE)
    db.add(reporte)
    db.commit()

    # 2) ... y después se publica la tarea. Así el Worker siempre encuentra el registro.
    try:
        rabbit.publicar([tarea_de(reporte)])
    except Exception as exc:
        log.error("No se pudo publicar el reporte %s: %s", reporte.id, exc)
        reporte.estado = ERROR
        reporte.error = f"No se pudo publicar la tarea en RabbitMQ: {exc}"
        db.commit()
        raise HTTPException(status_code=503, detail="RabbitMQ no disponible: el reporte quedó en ERROR") from None

    log.info("Reporte %s (%s) publicado", reporte.id, reporte.tipo)
    return reporte  # 202: el usuario no espera el procesamiento


@router.get("/reportes", response_model=list[ReporteResumen])
def listar_reportes(
    estado: str | None = Query(None, description=" | ".join(ESTADOS)),
    tipo: str | None = None,
    lote_id: uuid.UUID | None = None,
    limite: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    consulta = select(Reporte)
    if estado:
        consulta = consulta.where(Reporte.estado == estado.upper())
    if tipo:
        consulta = consulta.where(Reporte.tipo == tipo.upper())
    if lote_id:
        consulta = consulta.where(Reporte.lote_id == lote_id)
    return db.scalars(consulta.order_by(Reporte.creado_en.desc()).limit(limite)).all()


@router.get("/reportes/{reporte_id}", response_model=ReporteOut)
def obtener_reporte(reporte_id: uuid.UUID, db: Session = Depends(get_db)):
    reporte = db.get(Reporte, reporte_id)
    if reporte is None:
        raise HTTPException(status_code=404, detail=f"Reporte {reporte_id} no encontrado")
    return reporte


# ---------- Workers ----------

@router.patch("/reportes/{reporte_id}/procesando", response_model=ReporteResumen, tags=["Workers"])
def marcar_procesando(reporte_id: uuid.UUID, datos: WorkerIn, db: Session = Depends(get_db)):
    reporte = _bloquear(db, reporte_id)
    if reporte.estado in (FINALIZADO, ERROR):
        # Puede pasar si RabbitMQ reentrega una tarea que ya se terminó.
        raise HTTPException(status_code=409, detail=f"El reporte ya está {reporte.estado}")
    if reporte.estado == PROCESANDO:
        # El Worker anterior se cayó y RabbitMQ reentregó la tarea a otro.
        log.warning("Reporte %s reasignado de %s a %s", reporte_id, reporte.worker, datos.worker)

    reporte.estado = PROCESANDO
    reporte.worker = datos.worker
    reporte.inicio = ahora()
    reporte.fin = None
    db.commit()
    log.info("Reporte %s PROCESANDO por %s", reporte_id, datos.worker)
    return reporte


@router.patch("/reportes/{reporte_id}/finalizado", response_model=ReporteResumen, tags=["Workers"])
def marcar_finalizado(reporte_id: uuid.UUID, datos: ResultadoIn, db: Session = Depends(get_db)):
    reporte = _bloquear(db, reporte_id)
    if reporte.estado != PROCESANDO or reporte.worker != datos.worker:
        raise HTTPException(
            status_code=409,
            detail=f"El reporte está {reporte.estado} y asignado a {reporte.worker}, no a {datos.worker}",
        )
    reporte.estado = FINALIZADO
    reporte.resultado = datos.resultado
    reporte.fin = ahora()
    reporte.duracion_ms = int((reporte.fin - con_zona(reporte.inicio)).total_seconds() * 1000)
    db.commit()
    log.info("Reporte %s FINALIZADO por %s en %s ms", reporte_id, datos.worker, reporte.duracion_ms)
    return reporte


@router.patch("/reportes/{reporte_id}/error", response_model=ReporteResumen, tags=["Workers"])
def marcar_error(reporte_id: uuid.UUID, datos: ErrorIn, db: Session = Depends(get_db)):
    reporte = _bloquear(db, reporte_id)
    if reporte.estado == FINALIZADO:
        raise HTTPException(status_code=409, detail="El reporte ya está FINALIZADO")
    reporte.estado = ERROR
    reporte.error = datos.error
    reporte.worker = datos.worker
    reporte.fin = ahora()
    if reporte.inicio:
        reporte.duracion_ms = int((reporte.fin - con_zona(reporte.inicio)).total_seconds() * 1000)
    db.commit()
    log.warning("Reporte %s ERROR (%s): %s", reporte_id, datos.worker, datos.error)
    return reporte
