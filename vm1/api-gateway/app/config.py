"""Configuración del API Gateway, leída de variables de entorno."""
import os

SERVICIO = "api-gateway"

# ms-negocio está en la misma VM1 (red Docker): http://ms-negocio:8001
MS_NEGOCIO_URL = os.getenv("MS_NEGOCIO_URL", "http://localhost:8001").rstrip("/")
# ms-reportes está en la VM2: http://192.168.56.20:8002  (nunca localhost entre VMs)
MS_REPORTES_URL = os.getenv("MS_REPORTES_URL", "http://localhost:8002").rstrip("/")

# Segundos máximos de espera por la respuesta de un microservicio.
TIMEOUT = float(os.getenv("GATEWAY_TIMEOUT", "30"))

# Orígenes permitidos para CORS (solo hace falta al desarrollar el frontend con "npm run dev").
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
