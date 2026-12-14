"""ms-negocio: gestión de productos y ventas de Tienda Express (VM1, puerto 8001)."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import text

from .config import SERVICIO
from .db import engine, init_db
from .routers import productos, ventas

logging.basicConfig(level=logging.INFO, format=f"%(asctime)s %(levelname)s [{SERVICIO}] %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Tienda Express - ms-negocio",
    description="Microservicio 1: productos, ventas y stock. Dueño de db_negocio.",
    version="1.0.0",
    lifespan=lifespan,
)
app.include_router(productos.router)
app.include_router(ventas.router)


@app.get("/health", tags=["Salud"])
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"servicio": SERVICIO, "estado": "ok", "bd": "ok"}
    except Exception as exc:
        return JSONResponse(
            status_code=503,
            content={"servicio": SERVICIO, "estado": "error", "bd": str(exc)},
        )
