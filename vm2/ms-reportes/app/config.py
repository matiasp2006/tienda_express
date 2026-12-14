"""Configuración de ms-reportes, leída de variables de entorno."""
import os

SERVICIO = "ms-reportes"

# ms-reportes corre en VM2, pero su base db_reportes vive en el PostgreSQL de VM1:
#   postgresql://usr_reportes:<clave>@192.168.56.10:5432/db_reportes
# Para una prueba rápida sin PostgreSQL se puede usar: sqlite:///./reportes.db
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://usr_reportes:reportes123@localhost:5432/db_reportes",
)
DB_REINTENTOS = int(os.getenv("DB_REINTENTOS", "30"))

# RabbitMQ corre en la misma VM2 (contenedor "rabbitmq").
RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://tienda:tienda123@localhost:5672/")
COLA_REPORTES = os.getenv("COLA_REPORTES", "cola_reportes")
