"""API Gateway de Tienda Express (VM1, puerto 8000).

Único punto de entrada del frontend. No tiene lógica de negocio ni acceso a
bases de datos: recibe /api/<recurso>/... y lo reenvía al microservicio dueño.

    /api/productos, /api/categorias, /api/ventas   -> ms-negocio  (VM1)
    /api/reportes, /api/tipos, /api/lotes          -> ms-reportes (VM2)
    /api/health                                    -> estado de ambos

Los PATCH /reportes/{id}/... que usan los Workers NO se exponen aquí.
"""
import asyncio
import logging
import time
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from .config import CORS_ORIGINS, MS_NEGOCIO_URL, MS_REPORTES_URL, SERVICIO, TIMEOUT

logging.basicConfig(level=logging.INFO, format=f"%(asctime)s %(levelname)s [{SERVICIO}] %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger(SERVICIO)

NEGOCIO = ("ms-negocio", MS_NEGOCIO_URL)
REPORTES = ("ms-reportes", MS_REPORTES_URL)

# recurso -> (servicio destino, métodos permitidos)
RUTAS = {
    "productos": (NEGOCIO, {"GET", "POST", "PUT", "DELETE"}),
    "categorias": (NEGOCIO, {"GET"}),
    "ventas": (NEGOCIO, {"GET", "POST", "DELETE"}),
    "reportes": (REPORTES, {"GET", "POST"}),
    "tipos": (REPORTES, {"GET"}),
    "lotes": (REPORTES, {"GET", "POST"}),
}

# Cabeceras que no se deben reenviar tal cual entre cliente, gateway y servicio.
NO_REENVIAR = {
    "host", "content-length", "connection", "keep-alive", "transfer-encoding", "upgrade",
    "proxy-authenticate", "proxy-authorization", "te", "trailer", "accept-encoding",
    "content-encoding", "server", "date",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient(timeout=TIMEOUT)
    log.info("Rutas: ms-negocio=%s | ms-reportes=%s", MS_NEGOCIO_URL, MS_REPORTES_URL)
    yield
    await app.state.http.aclose()


app = FastAPI(
    title="Tienda Express - API Gateway",
    description="Punto único de entrada del frontend. Enruta a ms-negocio y ms-reportes.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Gateway", "X-Servicio-Destino"],
)


@app.middleware("http")
async def registrar_solicitud(request: Request, call_next):
    """Deja en el log cada solicitud que pasa por el gateway (útil en la demo)."""
    inicio = time.perf_counter()
    respuesta = await call_next(request)
    respuesta.headers["X-Gateway"] = "tienda-express"
    ruta = request.url.path + (f"?{request.url.query}" if request.url.query else "")
    log.info(
        "%s %s -> %s [%s] %.0f ms",
        request.method, ruta, respuesta.headers.get("X-Servicio-Destino", "gateway"),
        respuesta.status_code, (time.perf_counter() - inicio) * 1000,
    )
    return respuesta


async def reenviar(request: Request, servicio: tuple[str, str], ruta: str) -> Response:
    nombre, base = servicio
    cabeceras = {k: v for k, v in request.headers.items() if k.lower() not in NO_REENVIAR}
    cabeceras["X-Forwarded-For"] = request.client.host if request.client else ""
    cabeceras["X-Gateway"] = "tienda-express"
    try:
        r = await request.app.state.http.request(
            request.method, f"{base}{ruta}",
            params=request.query_params, content=await request.body(), headers=cabeceras,
        )
    except httpx.TimeoutException:
        return JSONResponse(status_code=504, content={"detail": f"{nombre} no respondió a tiempo"},
                            headers={"X-Servicio-Destino": nombre})
    except httpx.RequestError as exc:
        log.error("No se pudo contactar a %s (%s): %s", nombre, base, exc)
        return JSONResponse(status_code=503, content={"detail": f"{nombre} no disponible ({base})"},
                            headers={"X-Servicio-Destino": nombre})

    salida = {k: v for k, v in r.headers.items() if k.lower() not in NO_REENVIAR}
    salida["X-Servicio-Destino"] = nombre
    return Response(content=r.content, status_code=r.status_code, headers=salida)


@app.get("/", include_in_schema=False)
def inicio():
    return {"servicio": SERVICIO, "rutas": sorted(f"/api/{r}" for r in RUTAS) + ["/api/health"]}


@app.get("/api/health", tags=["Salud"])
async def health(request: Request):
    async def consultar(nombre: str, base: str):
        try:
            r = await request.app.state.http.get(f"{base}/health", timeout=5)
            return nombre, {"estado": "ok" if r.status_code == 200 else "error", "url": base, "detalle": r.json()}
        except Exception as exc:
            return nombre, {"estado": "caido", "url": base, "detalle": str(exc) or type(exc).__name__}

    servicios = dict(await asyncio.gather(consultar(*NEGOCIO), consultar(*REPORTES)))
    return {"gateway": "ok", "servicios": servicios}


METODOS = ["GET", "POST", "PUT", "PATCH", "DELETE"]


@app.api_route("/api/{recurso}", methods=METODOS, include_in_schema=False)
@app.api_route("/api/{recurso}/{resto:path}", methods=METODOS, include_in_schema=False)
async def enrutar(recurso: str, request: Request, resto: str = ""):
    if recurso not in RUTAS:
        return JSONResponse(status_code=404, content={"detail": f"Ruta /api/{recurso} no existe en el gateway"})
    servicio, permitidos = RUTAS[recurso]
    if request.method not in permitidos:
        return JSONResponse(
            status_code=405,
            content={"detail": f"Método {request.method} no permitido en /api/{recurso}"},
        )
    ruta = f"/{recurso}" + (f"/{resto}" if resto else "")
    return await reenviar(request, servicio, ruta)
