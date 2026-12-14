"""Publicación de tareas en RabbitMQ (AMQP) con pika.

Cada tarea es un mensaje JSON:
    {"reporte_id": "...", "tipo": "TOP_PRODUCTOS", "parametros": {...}}

- La cola es durable y los mensajes persistentes (delivery_mode=2):
  sobreviven a un reinicio de RabbitMQ.
- confirm_delivery() hace que basic_publish espere la confirmación del broker:
  si RabbitMQ no aceptó el mensaje, se lanza una excepción.
"""
import json
import logging

import pika

from .config import COLA_REPORTES, RABBITMQ_URL

log = logging.getLogger(__name__)


def _conectar() -> pika.BlockingConnection:
    parametros = pika.URLParameters(RABBITMQ_URL)
    parametros.connection_attempts = 1
    parametros.socket_timeout = 5
    parametros.blocked_connection_timeout = 10
    return pika.BlockingConnection(parametros)


def publicar(tareas: list[dict]) -> None:
    """Publica una o varias tareas en la cola. Lanza excepción si falla."""
    conexion = _conectar()
    try:
        canal = conexion.channel()
        canal.queue_declare(queue=COLA_REPORTES, durable=True)
        canal.confirm_delivery()
        for tarea in tareas:
            canal.basic_publish(
                exchange="",
                routing_key=COLA_REPORTES,
                body=json.dumps(tarea).encode("utf-8"),
                properties=pika.BasicProperties(
                    content_type="application/json",
                    delivery_mode=pika.DeliveryMode.Persistent,
                ),
                mandatory=True,
            )
        log.info("%s tarea(s) publicadas en '%s'", len(tareas), COLA_REPORTES)
    finally:
        conexion.close()


def estado_cola() -> dict:
    """Mensajes en espera y consumidores conectados (Workers) de la cola."""
    conexion = _conectar()
    try:
        canal = conexion.channel()
        info = canal.queue_declare(queue=COLA_REPORTES, durable=True)
        return {
            "cola": COLA_REPORTES,
            "mensajes_en_espera": info.method.message_count,
            "workers_conectados": info.method.consumer_count,
        }
    finally:
        conexion.close()
