"""Esquemas Pydantic: validan lo que entra y dan forma a lo que sale."""
from datetime import datetime
from decimal import Decimal
from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field

T = TypeVar("T")


class Pagina(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    size: int


# ---------- Productos ----------

class ProductoIn(BaseModel):
    """Datos para crear o modificar (PUT) un producto."""
    model_config = ConfigDict(str_strip_whitespace=True)

    codigo: str = Field(min_length=1, max_length=20, examples=["P-0001"])
    nombre: str = Field(min_length=1, max_length=100, examples=["Leche entera 1 L"])
    categoria: str = Field(min_length=1, max_length=50, examples=["Lácteos"])
    precio: Decimal = Field(gt=0, max_digits=10, decimal_places=2, examples=[1.25])
    stock: int = Field(ge=0, examples=[40])
    activo: bool = True


class ProductoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    codigo: str
    nombre: str
    categoria: str
    precio: float
    stock: int
    activo: bool
    creado_en: datetime
    actualizado_en: datetime


# ---------- Ventas ----------

class ItemVentaIn(BaseModel):
    producto_id: int = Field(gt=0)
    cantidad: int = Field(gt=0, le=10000)


class VentaIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    cliente: str | None = Field(default=None, max_length=100)
    items: list[ItemVentaIn] = Field(min_length=1, max_length=50)


class DetalleOut(BaseModel):
    producto_id: int
    codigo: str
    nombre: str
    categoria: str
    cantidad: int
    precio_unitario: float
    subtotal: float


class VentaOut(BaseModel):
    id: int
    fecha: datetime
    cliente: str | None
    total: float
    estado: str
    items: list[DetalleOut] | None = None  # solo cuando se pide el detalle
