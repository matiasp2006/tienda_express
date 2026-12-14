"""Clientes REST del Worker.

- MsNegocio: lee ventas y productos de ms-negocio (VM1) por páginas.
- MsReportes: informa a ms-reportes (VM2) el estado y el resultado de cada tarea.

El Worker no se conecta a ninguna base de datos.
"""
import logging
import time

import httpx

log = logging.getLogger("worker")

TAMANO_PAGINA = 1000


class ServicioNoDisponible(Exception):
    """No se pudo contactar al servicio después de varios intentos."""


def _con_reintentos(funcion, descripcion: str, intentos: int = 3):
    for intento in range(1, intentos + 1):
        try:
            return funcion()
        except httpx.TransportError as exc:  # conexión rechazada, timeout, red caída...
            log.warning("%s falló (intento %s/%s): %s", descripcion, intento, intentos, exc)
            if intento == intentos:
                raise ServicioNoDisponible(f"{descripcion}: {exc}") from exc
            time.sleep(2 * intento)


class MsNegocio:
    def __init__(self, url: str, timeout: float = 30):
        self.http = httpx.Client(base_url=url, timeout=timeout)

    def _paginas(self, ruta: str, params: dict):
        pagina = 1
        while True:
            r = _con_reintentos(
                lambda: self.http.get(ruta, params={**params, "page": pagina, "size": TAMANO_PAGINA}),
                f"GET {ruta} página {pagina}",
            )
            r.raise_for_status()
            datos = r.json()
            yield from datos["items"]
            if pagina * TAMANO_PAGINA >= datos["total"]:
                return
            pagina += 1

    def ventas(self, desde: str, hasta: str, detalle: bool = True) -> list[dict]:
        """Ventas REGISTRADAS (sin anuladas) del rango, en orden cronológico."""
        params = {"desde": desde, "hasta": hasta, "estado": "REGISTRADA",
                  "detalle": str(detalle).lower(), "orden": "asc"}
        return list(self._paginas("/ventas", params))

    def productos(self) -> list[dict]:
        """Productos activos."""
        return list(self._paginas("/productos", {}))


class MsReportes:
    def __init__(self, url: str, worker: str, timeout: float = 15):
        self.http = httpx.Client(base_url=url, timeout=timeout)
        self.worker = worker

    def _patch(self, reporte_id: str, accion: str, datos: dict) -> httpx.Response:
        return _con_reintentos(
            lambda: self.http.patch(f"/reportes/{reporte_id}/{accion}", json={"worker": self.worker, **datos}),
            f"PATCH /reportes/{reporte_id}/{accion}",
            intentos=5,
        )

    def procesando(self, reporte_id: str) -> httpx.Response:
        return self._patch(reporte_id, "procesando", {})

    def finalizado(self, reporte_id: str, resultado: dict) -> httpx.Response:
        return self._patch(reporte_id, "finalizado", {"resultado": resultado})

    def error(self, reporte_id: str, mensaje: str) -> httpx.Response:
        return self._patch(reporte_id, "error", {"error": mensaje[:2000]})
