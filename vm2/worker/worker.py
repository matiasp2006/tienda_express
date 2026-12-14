"""Worker de Tienda Express (VM2).

worker1 y worker2 ejecutan ESTE MISMO código; solo cambia WORKER_NAME.
Ambos consumen la misma cola de RabbitMQ (patrón Competing Consumers):

  - prefetch_count=1: cada Worker recibe una tarea a la vez; la siguiente va
    al Worker que quede libre primero.
  - ack manual: la tarea se confirma solo después de guardar el resultado en
    ms-reportes. Si el Worker se detiene a mitad de una tarea, RabbitMQ la
    devuelve a la cola y la toma el otro Worker.

Flujo de cada tarea:
  1. PATCH ms-reportes /reportes/{id}/procesando
  2. GET   ms-negocio  /ventas o /productos   (datos para el cálculo)
  3. Cálculo del reporte (calculos.py)
  4. PATCH ms-reportes /reportes/{id}/finalizado   (o /error)
  5. ack a RabbitMQ
"""
import json
import logging
import os
import signal
import sys
import time

import pika
from pika.exceptions import AMQPConnectionError, AMQPError

import calculos
from clientes import MsNegocio, MsReportes, ServicioNoDisponible

WORKER_NAME = os.getenv("WORKER_NAME", "worker1")
RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://tienda:tienda123@localhost:5672/")
COLA_REPORTES = os.getenv("COLA_REPORTES", "cola_reportes")
MS_NEGOCIO_URL = os.getenv("MS_NEGOCIO_URL", "http://localhost:8001").rstrip("/")
MS_REPORTES_URL = os.getenv("MS_REPORTES_URL", "http://localhost:8002").rstrip("/")

logging.basicConfig(level=logging.INFO, format=f"%(asctime)s %(levelname)s [{WORKER_NAME}] %(message)s")
logging.getLogger("pika").setLevel(logging.WARNING)
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("worker")

# Resultado de procesar una tarea
ACK = "ack"            # terminada (bien o con error registrado): sacarla de la cola
REENCOLAR = "requeue"  # no se pudo registrar nada: devolverla a la cola para reintentar

negocio = MsNegocio(MS_NEGOCIO_URL)
reportes = MsReportes(MS_REPORTES_URL, WORKER_NAME)


def procesar_tarea(cuerpo: bytes) -> str:
    """Procesa un mensaje de la cola y dice qué hacer con él (ACK o REENCOLAR)."""
    try:
        tarea = json.loads(cuerpo)
        reporte_id, tipo, parametros = tarea["reporte_id"], tarea["tipo"], tarea.get("parametros", {})
    except (ValueError, KeyError, TypeError):
        log.error("Mensaje inválido descartado: %r", cuerpo[:200])
        return ACK

    # 1) Tomar la tarea
    try:
        r = reportes.procesando(reporte_id)
    except ServicioNoDisponible as exc:
        log.error("ms-reportes no disponible, la tarea vuelve a la cola: %s", exc)
        time.sleep(5)
        return REENCOLAR
    if r.status_code in (404, 409):
        log.warning("Tarea %s descartada: %s", reporte_id, r.json().get("detail"))
        return ACK
    if r.status_code != 200:
        log.error("ms-reportes respondió %s al tomar %s; vuelve a la cola", r.status_code, reporte_id)
        time.sleep(5)
        return REENCOLAR

    log.info("Tomó tarea %s (%s) %s", reporte_id, tipo, parametros)
    inicio = time.perf_counter()

    # 2-3) Obtener datos y calcular
    try:
        resultado = calculos.ejecutar(tipo, parametros, negocio)
    except ServicioNoDisponible as exc:
        log.error("ms-negocio no disponible al procesar %s: %s", reporte_id, exc)
        return _registrar_error(reporte_id, f"ms-negocio no disponible: {exc}")
    except Exception as exc:
        log.exception("Error procesando %s", reporte_id)
        return _registrar_error(reporte_id, f"{type(exc).__name__}: {exc}")

    ms = (time.perf_counter() - inicio) * 1000

    # 4) Guardar el resultado (bajo la responsabilidad de ms-reportes)
    try:
        r = reportes.finalizado(reporte_id, resultado)
    except ServicioNoDisponible as exc:
        log.error("No se pudo guardar el resultado de %s, vuelve a la cola: %s", reporte_id, exc)
        return REENCOLAR
    if r.status_code == 200:
        log.info("Terminó tarea %s (%s) en %.0f ms", reporte_id, tipo, ms)
    else:
        log.warning("ms-reportes rechazó el resultado de %s (%s): %s", reporte_id, r.status_code, r.text[:200])
    return ACK


def _registrar_error(reporte_id: str, mensaje: str) -> str:
    try:
        reportes.error(reporte_id, mensaje)
        return ACK
    except ServicioNoDisponible:
        return REENCOLAR


def al_recibir(canal, metodo, propiedades, cuerpo):
    """Callback de pika para cada mensaje de la cola."""
    if metodo.redelivered:
        log.info("Mensaje reentregado por RabbitMQ (otro Worker no lo terminó)")
    accion = procesar_tarea(cuerpo)
    if accion == ACK:
        canal.basic_ack(delivery_tag=metodo.delivery_tag)
    else:
        canal.basic_nack(delivery_tag=metodo.delivery_tag, requeue=True)


def detener(*_):
    # docker compose stop envía SIGTERM. Al salir se cierra la conexión y
    # RabbitMQ devuelve a la cola la tarea que no alcanzó a confirmarse.
    log.info("Señal de parada recibida; cerrando")
    raise SystemExit(0)


def main():
    signal.signal(signal.SIGTERM, detener)
    signal.signal(signal.SIGINT, detener)

    parametros = pika.URLParameters(RABBITMQ_URL)
    parametros.heartbeat = 120
    parametros.blocked_connection_timeout = 300

    while True:
        try:
            conexion = pika.BlockingConnection(parametros)
            canal = conexion.channel()
            canal.queue_declare(queue=COLA_REPORTES, durable=True)
            canal.basic_qos(prefetch_count=1)
            canal.basic_consume(queue=COLA_REPORTES, on_message_callback=al_recibir, auto_ack=False)
            log.info("Conectado a RabbitMQ; esperando tareas en '%s' (prefetch=1)", COLA_REPORTES)
            log.info("ms-negocio=%s | ms-reportes=%s", MS_NEGOCIO_URL, MS_REPORTES_URL)
            canal.start_consuming()
        except (AMQPConnectionError, AMQPError, OSError) as exc:
            log.warning("Sin conexión con RabbitMQ (%s); reintento en 5 s", exc or type(exc).__name__)
            time.sleep(5)


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        sys.exit(0)
