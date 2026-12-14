# Tienda Express

Aplicación web distribuida basada en microservicios (Proyecto Práctico Integrador ·
Computación Paralela y Distribuida). Arquitectura completa en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

| Paso | Estado |
|---|---|
| 1. Arquitectura | ✅ |
| 2. Backend (gateway, ms-negocio, ms-reportes) | ✅ |
| 3. Frontend React + Bootstrap | ✅ |
| 4. Workers + RabbitMQ | ✅ (falta probar con un RabbitMQ real en VM2) |
| 5. Docker Compose y despliegue en las 2 VMs | ✅ preparado: guía en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md) (falta ejecutarlo en las VMs) |
| 6. Pruebas finales | pendiente |

## Backend

| Servicio | Carpeta | Puerto | Documentación interactiva |
|---|---|---|---|
| API Gateway | `vm1/api-gateway` | 8000 | — (reenvía a los demás) |
| ms-negocio | `vm1/ms-negocio` | 8001 | `http://<host>:8001/docs` |
| ms-reportes | `vm2/ms-reportes` | 8002 | `http://<host>:8002/docs` |

Las tablas se crean solas al arrancar cada servicio. Al iniciar, cada servicio reintenta
la conexión a la base de datos durante unos 60 s.

### Variables de entorno

| Servicio | Variable | Valor en las VMs |
|---|---|---|
| ms-negocio | `DATABASE_URL` | `postgresql://usr_negocio:<clave>@postgres:5432/db_negocio` |
| ms-reportes | `DATABASE_URL` | `postgresql://usr_reportes:<clave>@192.168.56.10:5432/db_reportes` |
| ms-reportes | `RABBITMQ_URL` | `amqp://tienda:<clave>@rabbitmq:5672/` |
| ms-reportes | `COLA_REPORTES` | `cola_reportes` |
| api-gateway | `MS_NEGOCIO_URL` | `http://ms-negocio:8001` |
| api-gateway | `MS_REPORTES_URL` | `http://192.168.56.20:8002` |
| api-gateway | `GATEWAY_TIMEOUT`, `CORS_ORIGINS` | `30`, `*` |

### Prueba rápida en tu PC (sin Docker ni PostgreSQL)

Se puede usar SQLite solo para probar en tu PC. En las VMs siempre se usa PostgreSQL.
Abre 3 terminales de PowerShell en la carpeta `tienda-express`:

```powershell
# Una sola vez: entorno virtual con las dependencias
python -m venv .venv
.venv\Scripts\pip install -r vm2\ms-reportes\requirements.txt httpx
```

```powershell
# Terminal 1 - ms-negocio (+ datos de prueba)
cd vm1\ms-negocio
$env:DATABASE_URL = "sqlite:///./negocio.db"
..\..\.venv\Scripts\python -m scripts.seed --ventas 3000
..\..\.venv\Scripts\python -m uvicorn app.main:app --port 8001
```

```powershell
# Terminal 2 - ms-reportes (sin RabbitMQ los reportes quedarán en ERROR: es lo esperado)
cd vm2\ms-reportes
$env:DATABASE_URL = "sqlite:///./reportes.db"
..\..\.venv\Scripts\python -m uvicorn app.main:app --port 8002
```

```powershell
# Terminal 3 - API Gateway
cd vm1\api-gateway
..\..\.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

Luego abre `http://localhost:8001/docs` y `http://localhost:8002/docs`, o prueba a través del gateway:

```powershell
Invoke-RestMethod http://localhost:8000/api/health | ConvertTo-Json -Depth 5
```

```powershell
Invoke-RestMethod "http://localhost:8000/api/productos?size=5"
```

```powershell
Invoke-RestMethod http://localhost:8000/api/ventas -Method Post -ContentType "application/json" -Body '{"cliente":"Ana","items":[{"producto_id":1,"cantidad":2}]}'
```

```powershell
Invoke-RestMethod http://localhost:8000/api/reportes -Method Post -ContentType "application/json" -Body '{"tipo":"TOP_PRODUCTOS","parametros":{"limite":5}}'
```

### Datos de prueba masivos

```powershell
python -m scripts.seed --reset             # 60 productos + 20 000 ventas en 12 meses
```

En Docker (VM1): `docker compose exec ms-negocio python -m scripts.seed --reset`

## Frontend (`vm1/frontend`)

React 19 + Vite + Bootstrap 5. Solo llama a `/api/...` (API Gateway), nunca a la BD ni a RabbitMQ.

| Pantalla | Ruta | Qué hace |
|---|---|---|
| Inicio | `/` | Estado de gateway, ms-negocio y ms-reportes (BD, cola, Workers conectados) cada 5 s |
| Productos | `/productos` | Buscar, filtrar, crear, editar, desactivar |
| Nueva venta | `/ventas/nueva` | Armar una venta con varios productos; valida stock |
| Ventas | `/ventas` | Filtrar por fechas/estado, ver detalle, anular |
| Reportes | `/reportes` | Solicitar reportes y seguir su estado cada 2 s; ver resultado y Worker |
| Rendimiento | `/rendimiento` | Lanzar lotes de N tareas y comparar tiempos (1 vs 2 Workers) |

**Desarrollo en tu PC** (con el backend corriendo en los puertos 8000/8001/8002):

```powershell
cd vm1\frontend
npm install
npm run dev
```

Abre `http://localhost:5173`. Vite reenvía `/api` al gateway en `localhost:8000`.

**Producción (Docker en VM1):** el `Dockerfile` compila React y lo sirve con nginx en el puerto 80.
nginx reenvía `/api/` a `GATEWAY_URL` (por defecto `http://api-gateway:8000`).

## Workers (`vm2/worker`)

Una sola imagen para `worker1` y `worker2`; solo cambia `WORKER_NAME`. Ambos consumen `cola_reportes`
(patrón **Competing Consumers**).

| Archivo | Responsabilidad |
|---|---|
| `worker.py` | Conexión a RabbitMQ con reintentos, `prefetch_count=1`, `ack` manual, parada limpia con SIGTERM |
| `clientes.py` | REST: lee ventas/productos de ms-negocio por páginas; informa estado y resultado a ms-reportes |
| `calculos.py` | Los 4 reportes (sumas con `Decimal`) |

| Variable | Valor en VM2 |
|---|---|
| `WORKER_NAME` | `worker1` / `worker2` |
| `RABBITMQ_URL` | `amqp://tienda:<clave>@rabbitmq:5672/` |
| `COLA_REPORTES` | `cola_reportes` |
| `MS_NEGOCIO_URL` | `http://192.168.56.10:8001` |
| `MS_REPORTES_URL` | `http://ms-reportes:8002` |

**Qué hace con cada mensaje**

| Situación | Acción |
|---|---|
| Cálculo correcto | `PATCH /finalizado` → `ack` |
| Error en el cálculo o ms-negocio caído (tras 3 reintentos) | `PATCH /error` → `ack` (el reporte queda en ERROR, sin bucle infinito) |
| El reporte ya estaba FINALIZADO/ERROR o no existe (409/404) | `ack` y se descarta |
| Mensaje que no es JSON válido | `ack` y se descarta |
| ms-reportes no responde (tras 5 reintentos) | `nack` con `requeue`: la tarea vuelve a la cola |
| El Worker se detiene a mitad de una tarea | No hubo `ack` → RabbitMQ la reentrega al otro Worker |

En los logs se ve cada tarea con el nombre del Worker:

```
INFO [worker1] Tomó tarea 6dad8a29-... (VENTAS_TOTALES) {'desde': '2026-06-01', 'hasta': '2026-11-30'}
INFO [worker1] Terminó tarea 6dad8a29-... (VENTAS_TOTALES) en 601 ms
```

**Comprobado en local** (con una cola simulada en lugar de RabbitMQ y 20 000 ventas en SQLite):
los 4 reportes coinciden con consultas SQL directas, y 10 tareas de `VENTAS_TOTALES` tardaron
**15,2 s con 1 Worker** y **9,9 s con 2 Workers** (5 cada uno, ×1,54). No llega a ×2 porque ambos Workers
compiten por el mismo ms-negocio y la misma CPU: el tiempo promedio por tarea subió de 1,5 s a 2,0 s.

### Contrato con los Workers (paso 4)

1. ms-reportes publica en `cola_reportes`: `{"reporte_id": "...", "tipo": "...", "parametros": {...}}`
   (cola durable, mensajes persistentes, parámetros ya validados y con valores por defecto).
2. El Worker hace `PATCH /reportes/{id}/procesando` con `{"worker": "worker1"}`.
   Si responde **409**, la tarea ya se terminó antes: el Worker hace `ack` y la descarta.
3. El Worker lee los datos de ms-negocio:
   `GET /ventas?desde=&hasta=&estado=REGISTRADA&detalle=true&orden=asc&size=1000&page=N`
   y `GET /productos?size=1000&page=N`.
4. Termina con `PATCH /reportes/{id}/finalizado` (`{"worker", "resultado"}`) o
   `PATCH /reportes/{id}/error` (`{"worker", "error"}`), y **después** hace `ack`.

**Formato del `resultado`** (el frontend lo dibuja así; los montos son números con 2 decimales):

| Tipo | Campos |
|---|---|
| `VENTAS_TOTALES` | `desde`, `hasta`, `num_ventas`, `total_vendido`, `ticket_promedio`, `venta_maxima`, `venta_minima`, `por_dia: [{fecha, num_ventas, total}]` |
| `TOP_PRODUCTOS` | `desde`, `hasta`, `por_unidades` y `por_ingresos`: `[{producto_id, codigo, nombre, categoria, unidades, ingresos}]` |
| `VENTAS_POR_CATEGORIA` | `desde`, `hasta`, `total_ingresos`, `categorias: [{categoria, ingresos, unidades, porcentaje}]` (mayor a menor) |
| `INVENTARIO` | `umbral`, `total_productos`, `unidades_totales`, `valor_total`, `stock_bajo: [{codigo, nombre, categoria, stock, precio}]`, `por_categoria: [{categoria, productos, unidades, valor}]` |
