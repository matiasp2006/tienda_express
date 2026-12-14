"""ms-reportes: solicitudes de reportes, cola RabbitMQ y resultados (VM2, puerto 8002)."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import text

from . import rabbit
from .config import SERVICIO
from .db import engine, init_db
from .routers import lotes, reportes

logging.basicConfig(level=logging.INFO, format=f"%(asctime)s %(levelname)s [{SERVICIO}] %(message)s")
logging.getLogger("pika").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Tienda Express - ms-reportes",
    description="Microservicio 2: reportes asíncronos con RabbitMQ. Dueño de db_reportes.",
    version="1.0.0",
    lifespan=lifespan,
)
app.include_router(reportes.router)
app.include_router(lotes.router)


@app.get("/health", tags=["Salud"])
def health():
    respuesta = {"servicio": SERVICIO, "estado": "ok"}
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        respuesta["bd"] = "ok"
    except Exception as exc:
        respuesta["estado"], respuesta["bd"] = "error", str(exc)
    try:
        respuesta["rabbitmq"] = rabbit.estado_cola()
    except Exception as exc:
        respuesta["estado"], respuesta["rabbitmq"] = "error", str(exc) or type(exc).__name__
    return JSONResponse(status_code=200 if respuesta["estado"] == "ok" else 503, content=respuesta)
