"""Configuración de ms-negocio, leída de variables de entorno."""
import os

SERVICIO = "ms-negocio"

# En Docker (VM1) apunta al contenedor "postgres".
# Para una prueba rápida sin PostgreSQL se puede usar: sqlite:///./negocio.db
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://usr_negocio:negocio123@localhost:5432/db_negocio",
)

# Cuántas veces reintentar la conexión a la BD al arrancar (1 intento cada 2 s).
DB_REINTENTOS = int(os.getenv("DB_REINTENTOS", "30"))
