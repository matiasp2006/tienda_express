"""Registro, consulta y anulación de ventas."""
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..models import ESTADO_ANULADA, ESTADO_REGISTRADA, DetalleVenta, Producto, Venta
from ..schemas import DetalleOut, Pagina, VentaIn, VentaOut

router = APIRouter(prefix="/ventas", tags=["Ventas"])

CENTAVOS = Decimal("0.01")
_CON_DETALLE = selectinload(Venta.detalles).selectinload(DetalleVenta.producto)


def _a_salida(venta: Venta, con_detalle: bool) -> VentaOut:
    items = None
    if con_detalle:
        items = [
            DetalleOut(
                producto_id=d.producto_id,
                codigo=d.producto.codigo,
                nombre=d.producto.nombre,
                categoria=d.producto.categoria,
                cantidad=d.cantidad,
                precio_unitario=d.precio_unitario,
                subtotal=d.subtotal,
            )
            for d in venta.detalles
        ]
    return VentaOut(
        id=venta.id, fecha=venta.fecha, cliente=venta.cliente,
        total=venta.total, estado=venta.estado, items=items,
    )


def _venta_con_detalle(db: Session, venta_id: int) -> Venta:
    venta = db.scalar(select(Venta).options(_CON_DETALLE).where(Venta.id == venta_id))
    if venta is None:
        raise HTTPException(status_code=404, detail=f"Venta {venta_id} no encontrada")
    return venta


def _bloquear_productos(db: Session, ids: list[int]) -> dict[int, Producto]:
    """Lee los productos con SELECT ... FOR UPDATE para que dos ventas simultáneas
    no descuenten el mismo stock (orden por id para evitar interbloqueos)."""
    consulta = select(Producto).where(Producto.id.in_(ids)).order_by(Producto.id).with_for_update()
    return {p.id: p for p in db.scalars(consulta)}


@router.get("", response_model=Pagina[VentaOut])
def listar_ventas(
    desde: date | None = Query(None, description="Fecha inicial (AAAA-MM-DD), inclusive"),
    hasta: date | None = Query(None, description="Fecha final (AAAA-MM-DD), inclusive"),
    estado: Literal["REGISTRADA", "ANULADA"] | None = None,
    detalle: bool = Query(False, description="Incluir los productos de cada venta"),
    orden: Literal["asc", "desc"] = "desc",
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    if desde and hasta and desde > hasta:
        raise HTTPException(status_code=422, detail="'desde' no puede ser posterior a 'hasta'")

    filtros = []
    if desde:
        filtros.append(Venta.fecha >= datetime.combine(desde, time.min))
    if hasta:
        filtros.append(Venta.fecha < datetime.combine(hasta + timedelta(days=1), time.min))
    if estado:
        filtros.append(Venta.estado == estado)

    total = db.scalar(select(func.count()).select_from(Venta).where(*filtros))

    orden_sql = (Venta.fecha.asc(), Venta.id.asc()) if orden == "asc" else (Venta.fecha.desc(), Venta.id.desc())
    consulta = select(Venta).where(*filtros).order_by(*orden_sql).offset((page - 1) * size).limit(size)
    if detalle:
        consulta = consulta.options(_CON_DETALLE)
    ventas = db.scalars(consulta).all()

    return Pagina(items=[_a_salida(v, detalle) for v in ventas], total=total, page=page, size=size)


@router.get("/{venta_id}", response_model=VentaOut)
def obtener_venta(venta_id: int, db: Session = Depends(get_db)):
    return _a_salida(_venta_con_detalle(db, venta_id), con_detalle=True)


@router.post("", response_model=VentaOut, status_code=201)
def registrar_venta(datos: VentaIn, db: Session = Depends(get_db)):
    # Si el mismo producto viene en varias líneas, se suman las cantidades.
    cantidades: dict[int, int] = defaultdict(int)
    for item in datos.items:
        cantidades[item.producto_id] += item.cantidad
    ids = sorted(cantidades)

    productos = _bloquear_productos(db, ids)
    faltantes = [pid for pid in ids if pid not in productos]
    if faltantes:
        raise HTTPException(status_code=404, detail=f"Productos no encontrados: {faltantes}")

    for pid in ids:
        p = productos[pid]
        if not p.activo:
            raise HTTPException(status_code=409, detail=f"El producto {p.codigo} - {p.nombre} está desactivado")
        if p.stock < cantidades[pid]:
            raise HTTPException(
                status_code=409,
                detail=f"Stock insuficiente para {p.nombre}: disponible {p.stock}, solicitado {cantidades[pid]}",
            )

    venta = Venta(cliente=datos.cliente or None, estado=ESTADO_REGISTRADA, total=Decimal("0"))
    total = Decimal("0")
    for pid in ids:
        p = productos[pid]
        subtotal = (p.precio * cantidades[pid]).quantize(CENTAVOS)
        venta.detalles.append(
            DetalleVenta(producto_id=pid, cantidad=cantidades[pid], precio_unitario=p.precio, subtotal=subtotal)
        )
        p.stock -= cantidades[pid]
        total += subtotal
    venta.total = total

    db.add(venta)
    db.commit()  # cabecera + detalle + stock en una sola transacción
    return _a_salida(_venta_con_detalle(db, venta.id), con_detalle=True)


@router.delete("/{venta_id}", response_model=VentaOut)
def anular_venta(venta_id: int, db: Session = Depends(get_db)):
    """Anula la venta (no la borra) y devuelve el stock de sus productos."""
    venta = db.scalar(select(Venta).options(_CON_DETALLE).where(Venta.id == venta_id).with_for_update())
    if venta is None:
        raise HTTPException(status_code=404, detail=f"Venta {venta_id} no encontrada")
    if venta.estado == ESTADO_ANULADA:
        raise HTTPException(status_code=409, detail=f"La venta {venta_id} ya está anulada")

    productos = _bloquear_productos(db, sorted({d.producto_id for d in venta.detalles}))
    for d in venta.detalles:
        productos[d.producto_id].stock += d.cantidad
    venta.estado = ESTADO_ANULADA
    db.commit()
    return _a_salida(_venta_con_detalle(db, venta_id), con_detalle=True)
