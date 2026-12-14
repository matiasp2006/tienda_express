"""CRUD de productos y lista de categorías."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Producto
from ..schemas import Pagina, ProductoIn, ProductoOut

router = APIRouter(tags=["Productos"])


def _buscar_o_404(db: Session, producto_id: int) -> Producto:
    producto = db.get(Producto, producto_id)
    if producto is None:
        raise HTTPException(status_code=404, detail=f"Producto {producto_id} no encontrado")
    return producto


def _validar_codigo_unico(db: Session, codigo: str, excluir_id: int | None = None) -> None:
    consulta = select(Producto.id).where(Producto.codigo == codigo)
    if excluir_id is not None:
        consulta = consulta.where(Producto.id != excluir_id)
    if db.scalar(consulta) is not None:
        raise HTTPException(status_code=409, detail=f"Ya existe un producto con el código {codigo}")


@router.get("/productos", response_model=Pagina[ProductoOut])
def listar_productos(
    buscar: str | None = Query(None, description="Texto a buscar en nombre o código"),
    categoria: str | None = None,
    incluir_inactivos: bool = False,
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    filtros = []
    if not incluir_inactivos:
        filtros.append(Producto.activo.is_(True))
    if buscar and buscar.strip():
        patron = f"%{buscar.strip()}%"
        filtros.append(or_(Producto.nombre.ilike(patron), Producto.codigo.ilike(patron)))
    if categoria:
        filtros.append(Producto.categoria == categoria)

    total = db.scalar(select(func.count()).select_from(Producto).where(*filtros))
    items = db.scalars(
        select(Producto).where(*filtros).order_by(Producto.id)
        .offset((page - 1) * size).limit(size)
    ).all()
    return Pagina(items=items, total=total, page=page, size=size)


@router.get("/productos/{producto_id}", response_model=ProductoOut)
def obtener_producto(producto_id: int, db: Session = Depends(get_db)):
    return _buscar_o_404(db, producto_id)


@router.post("/productos", response_model=ProductoOut, status_code=201)
def crear_producto(datos: ProductoIn, db: Session = Depends(get_db)):
    _validar_codigo_unico(db, datos.codigo)
    producto = Producto(**datos.model_dump())
    db.add(producto)
    db.commit()
    db.refresh(producto)
    return producto


@router.put("/productos/{producto_id}", response_model=ProductoOut)
def modificar_producto(producto_id: int, datos: ProductoIn, db: Session = Depends(get_db)):
    producto = _buscar_o_404(db, producto_id)
    _validar_codigo_unico(db, datos.codigo, excluir_id=producto_id)
    for campo, valor in datos.model_dump().items():
        setattr(producto, campo, valor)
    db.commit()
    db.refresh(producto)
    return producto


@router.delete("/productos/{producto_id}", response_model=ProductoOut)
def eliminar_producto(producto_id: int, db: Session = Depends(get_db)):
    """Eliminación lógica: el producto queda inactivo para conservar el historial de ventas."""
    producto = _buscar_o_404(db, producto_id)
    producto.activo = False
    db.commit()
    db.refresh(producto)
    return producto


@router.get("/categorias", response_model=list[str], tags=["Productos"])
def listar_categorias(db: Session = Depends(get_db)):
    return db.scalars(
        select(Producto.categoria).where(Producto.activo.is_(True))
        .distinct().order_by(Producto.categoria)
    ).all()
