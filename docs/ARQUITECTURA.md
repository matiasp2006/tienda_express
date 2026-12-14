# Tienda Express — Arquitectura del sistema distribuido

Proyecto Práctico Integrador · Computación Paralela y Distribuida
Etapa: **Prompt Maestro 1 — Arquitectura y planificación** (todavía sin código)

---

## 1. Negocio y necesidad

**Tienda Express** es una tienda de barrio (abarrotes y artículos de uso diario).

**Problema que resuelve:** la tienda anota sus ventas a mano y no sabe cuánto vende, qué productos
salen más ni cuándo se le acaba el stock. La aplicación permite:

- llevar el catálogo de productos con su precio y stock,
- registrar ventas (que descuentan stock automáticamente),
- pedir reportes estadísticos que se calculan **en segundo plano** en otra máquina, sin bloquear al usuario.

## 2. Funcionalidades mínimas (mapeo con el enunciado §3)

| Requisito del enunciado | Cómo se cumple en Tienda Express |
|---|---|
| Gestión de información | CRUD de **productos** (registrar, consultar, modificar, eliminar) |
| Registro de operaciones | Registrar **ventas** con uno o varios productos; anular una venta devuelve el stock |
| Consulta de información | Tablas de productos y ventas leídas de PostgreSQL vía API Gateway |
| Generación de reportes | 4 tipos de reporte estadístico (ver §6) |
| Seguimiento | Estados `PENDIENTE → PROCESANDO → FINALIZADO` (o `ERROR`), con refresco automático |
| Visualización de resultados | Detalle del reporte con tablas/indicadores + qué Worker lo procesó y cuánto tardó |
| Extra para la demo §7 | Pantalla **Prueba de rendimiento**: lanza lotes de N reportes y mide el tiempo total |

## 3. Vista general

```mermaid
flowchart LR
    U[Usuario / Navegador]

    subgraph VM1["VM1 · 192.168.56.10 · Nodo de aplicación"]
        FE["frontend<br/>React + Bootstrap<br/>(nginx :80)"]
        GW["api-gateway<br/>FastAPI :8000"]
        MS1["ms-negocio<br/>FastAPI :8001"]
        PG[("postgres :5432<br/>db_negocio · db_reportes")]
    end

    subgraph VM2["VM2 · 192.168.56.20 · Nodo de procesamiento"]
        MS2["ms-reportes<br/>FastAPI :8002"]
        MQ[["rabbitmq :5672<br/>cola_reportes"]]
        W1["worker1"]
        W2["worker2"]
    end

    U -->|HTTP| FE
    FE -->|"/api/* (REST/JSON)"| GW
    GW -->|REST| MS1
    GW -->|REST| MS2
    MS1 -->|SQL| PG
    MS2 -->|"SQL (solo db_reportes)"| PG
    MS2 -->|"AMQP publica"| MQ
    MQ -->|"AMQP entrega"| W1
    MQ -->|"AMQP entrega"| W2
    W1 -->|"REST: lee ventas/productos"| MS1
    W2 -->|"REST: lee ventas/productos"| MS1
    W1 -->|"REST: estado y resultado"| MS2
    W2 -->|"REST: estado y resultado"| MS2
```

**Reglas que la arquitectura respeta** (y que el diagrama original rompía):

1. El **frontend** solo habla con el **API Gateway**. Nunca con PostgreSQL ni RabbitMQ.
2. El **Gateway** solo enruta; no toca la base de datos.
3. El Gateway llama **directo** a `ms-reportes` (no pasa por `ms-negocio`).
4. `ms-negocio` es el único dueño de `db_negocio`; `ms-reportes` es el único dueño de `db_reportes`.
5. Los **Workers no tocan ninguna base de datos**: leen datos de `ms-negocio` por REST y guardan resultados
   llamando a `ms-reportes` por REST.
6. `worker1` y `worker2` son **la misma imagen** con distinto `WORKER_NAME`; tienen exactamente las mismas conexiones.

## 4. Responsabilidades por componente

| Contenedor | VM | Responsabilidad | No hace |
|---|---|---|---|
| `frontend` | 1 | Interfaz; nginx sirve el build de React y reenvía `/api/*` al gateway | Lógica de negocio |
| `api-gateway` | 1 | Punto único de entrada, enrutamiento, CORS, `/api/health` combinado | Acceso a BD |
| `ms-negocio` | 1 | Productos, ventas, stock, validaciones; expone datos para los reportes | Cálculo de reportes |
| `postgres` | 1 | Una instancia, dos BD (`db_negocio`, `db_reportes`) con usuarios separados | — |
| `ms-reportes` | 2 | Registra solicitudes, publica tareas, guarda estado/resultado, resume lotes | Cálculos pesados |
| `rabbitmq` | 2 | Cola durable `cola_reportes` | — |
| `worker1`, `worker2` | 2 | Consumen la cola, piden datos a `ms-negocio`, calculan y reportan a `ms-reportes` | Acceso a BD |

## 5. Modelo de datos

### 5.1 `db_negocio` (dueño: ms-negocio)

```
productos
  id              SERIAL PK
  codigo          VARCHAR(20)  UNIQUE NOT NULL     -- ej. "P-0001"
  nombre          VARCHAR(100) NOT NULL
  categoria       VARCHAR(50)  NOT NULL            -- Bebidas, Abarrotes, Limpieza, Lácteos, Snacks...
  precio          NUMERIC(10,2) NOT NULL CHECK (precio > 0)
  stock           INTEGER NOT NULL CHECK (stock >= 0)
  activo          BOOLEAN NOT NULL DEFAULT TRUE    -- "eliminar" = desactivar (conserva historial)
  creado_en       TIMESTAMP NOT NULL DEFAULT now()
  actualizado_en  TIMESTAMP NOT NULL DEFAULT now()

ventas
  id              SERIAL PK
  fecha           TIMESTAMP NOT NULL DEFAULT now()
  cliente         VARCHAR(100) NULL                -- opcional
  total           NUMERIC(12,2) NOT NULL
  estado          VARCHAR(10) NOT NULL DEFAULT 'REGISTRADA'   -- REGISTRADA | ANULADA

detalle_venta
  id              SERIAL PK
  venta_id        INTEGER FK -> ventas(id) ON DELETE CASCADE
  producto_id     INTEGER FK -> productos(id)
  cantidad        INTEGER NOT NULL CHECK (cantidad > 0)
  precio_unitario NUMERIC(10,2) NOT NULL           -- precio congelado al momento de la venta
  subtotal        NUMERIC(12,2) NOT NULL
```

Registrar una venta es **una transacción**: bloquea los productos (`SELECT ... FOR UPDATE`), valida stock,
descuenta y guarda cabecera + detalle. Si falta stock → `409 Conflict` y no se guarda nada.

### 5.2 `db_reportes` (dueño: ms-reportes)

```
lotes
  id              UUID PK
  descripcion     VARCHAR(100)                     -- ej. "10 tareas - 1 worker"
  cantidad        INTEGER NOT NULL
  creado_en       TIMESTAMP NOT NULL DEFAULT now()

reportes
  id              UUID PK
  tipo            VARCHAR(30) NOT NULL             -- ver §6
  parametros      JSONB NOT NULL DEFAULT '{}'
  estado          VARCHAR(12) NOT NULL             -- PENDIENTE | PROCESANDO | FINALIZADO | ERROR
  worker          VARCHAR(30) NULL                 -- "worker1" / "worker2"
  lote_id         UUID NULL FK -> lotes(id)
  creado_en       TIMESTAMP NOT NULL DEFAULT now() -- cuándo se pidió
  inicio          TIMESTAMP NULL                   -- cuándo un worker lo tomó
  fin             TIMESTAMP NULL                   -- cuándo terminó
  duracion_ms     INTEGER NULL                     -- fin - inicio
  resultado       JSONB NULL
  error           TEXT NULL
```

Con `creado_en`, `inicio`, `fin` y `worker` se cubren todos los datos que pide el Prompt Maestro 4
y se calculan los tiempos de la prueba de rendimiento.

## 6. Tipos de reporte (procesamiento real de los Workers)

| `tipo` | Parámetros | Qué calcula el Worker |
|---|---|---|
| `VENTAS_TOTALES` | `desde`, `hasta` | Nº de ventas, total vendido, ticket promedio, venta máxima/mínima, total por día |
| `TOP_PRODUCTOS` | `desde`, `hasta`, `limite` (def. 10) | Ranking por unidades vendidas y por ingresos |
| `VENTAS_POR_CATEGORIA` | `desde`, `hasta` | Ingresos, unidades y % de participación por categoría |
| `INVENTARIO` | `umbral` (def. 10) | Productos con stock bajo, valor total del inventario, valor por categoría |

Todos excluyen ventas `ANULADA`. El Worker descarga los datos **paginados** desde `ms-negocio`
(1 000 registros por página) y hace el cálculo en Python.

**Para que la comparación 1 vs 2 Workers tenga sentido** se incluye un script `seed.py` en `ms-negocio`
que genera ~60 productos y ~20 000 ventas (≈60 000 líneas de detalle) repartidas en 12 meses.
Con ese volumen cada reporte tarda unos segundos reales (descarga por red entre VMs + cálculo),
sin `sleep` artificial.

## 7. Endpoints REST

Todas las respuestas son JSON. Errores con formato `{"detail": "mensaje"}`.

### 7.1 ms-negocio (`http://192.168.56.10:8001`)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Estado del servicio y conexión a BD |
| GET | `/productos?buscar=&categoria=&incluir_inactivos=false&page=&size=` | Listar/buscar (solo activos por defecto) |
| GET | `/productos/{id}` | Detalle |
| POST | `/productos` | Crear (valida código único, precio > 0, stock ≥ 0) |
| PUT | `/productos/{id}` | Modificar |
| DELETE | `/productos/{id}` | Desactivar (`activo=false`) |
| GET | `/categorias` | Lista de categorías existentes |
| GET | `/ventas?desde=&hasta=&estado=&detalle=false&page=&size=` | Listar ventas (con `detalle=true` incluye líneas + categoría; lo usan los Workers) |
| GET | `/ventas/{id}` | Venta con su detalle |
| POST | `/ventas` | Registrar: `{"cliente": "...", "items": [{"producto_id": 1, "cantidad": 2}]}` |
| DELETE | `/ventas/{id}` | Anular (estado `ANULADA`, devuelve stock) |

### 7.2 ms-reportes (`http://192.168.56.20:8002`)

| Método | Ruta | Quién la usa | Descripción |
|---|---|---|---|
| GET | `/health` | Gateway | Estado de BD y RabbitMQ |
| GET | `/tipos` | Frontend | Tipos de reporte y sus parámetros |
| POST | `/reportes` | Frontend | Crea reporte `PENDIENTE`, publica tarea → **202** `{id, estado}` |
| GET | `/reportes?estado=&tipo=&lote_id=` | Frontend | Listado (más reciente primero) |
| GET | `/reportes/{id}` | Frontend | Estado + resultado |
| PATCH | `/reportes/{id}/procesando` | Worker | `{worker}` → `PROCESANDO`, guarda `inicio` |
| PATCH | `/reportes/{id}/finalizado` | Worker | `{worker, resultado}` → `FINALIZADO`, guarda `fin`, `duracion_ms` |
| PATCH | `/reportes/{id}/error` | Worker | `{worker, error}` → `ERROR` |
| POST | `/lotes` | Frontend | `{descripcion, cantidad, tipo, parametros}` crea N reportes y los publica |
| GET | `/lotes` / `/lotes/{id}` | Frontend | Resumen: finalizados, tiempo total, tareas por worker |

Tiempo total de un lote = `max(fin) − min(creado_en)` de sus reportes.

### 7.3 api-gateway (`http://192.168.56.10:8000`)

| Prefijo recibido | Se reenvía a |
|---|---|
| `/api/productos*`, `/api/categorias`, `/api/ventas*` | ms-negocio |
| `/api/reportes*` (solo GET y POST), `/api/tipos`, `/api/lotes*` | ms-reportes |
| `/api/health` | Consulta ambos y devuelve el estado de cada uno |

Los `PATCH` internos de ms-reportes **no** se exponen por el Gateway: solo los Workers los usan.
El Gateway agrega la cabecera `X-Gateway: tienda-express` y registra en log cada solicitud
(útil para demostrar en la presentación que todo pasa por él).

## 8. Procesamiento asíncrono con RabbitMQ

**Flujo de un reporte**

1. El usuario pide un reporte en el frontend → `POST /api/reportes`.
2. El Gateway lo reenvía a `ms-reportes`.
3. `ms-reportes` guarda el reporte `PENDIENTE` (commit) y **después** publica en `cola_reportes`:
   `{"reporte_id": "...", "tipo": "TOP_PRODUCTOS", "parametros": {...}}`. Si RabbitMQ falla → `ERROR` + 503.
4. Responde **202 Accepted** de inmediato; el usuario sigue usando la app.
5. RabbitMQ entrega el mensaje al Worker que esté libre.
6. El Worker hace `PATCH /procesando`, descarga los datos de `ms-negocio` y calcula.
7. El Worker hace `PATCH /finalizado` con el resultado y **recién entonces** confirma (`ack`) el mensaje.
8. El frontend refresca cada 2 s y muestra estado, Worker, duración y resultado.

**Configuración (patrón Competing Consumers)**

| Ajuste | Valor | Por qué |
|---|---|---|
| Cola | `cola_reportes`, `durable=True` | Sobrevive reinicios de RabbitMQ |
| Mensajes | `delivery_mode=2` (persistentes) | No se pierden si RabbitMQ se reinicia |
| `prefetch_count` | `1` | Cada Worker toma una tarea a la vez; la siguiente va al que esté libre |
| `auto_ack` | `False` (ack manual tras guardar el resultado) | Si se detiene un Worker a mitad de una tarea, RabbitMQ la reentrega al otro |
| Error de cálculo | `PATCH /error` + `ack` | Evita bucles infinitos de reintento |
| Arranque | Reintentos con espera hasta que RabbitMQ esté listo | Los contenedores pueden iniciar en distinto orden |

**Cómo se reparten las tareas:** con `prefetch=1` el reparto no es 50/50 exacto: va al Worker que
queda libre primero. Con tareas parecidas suele quedar cerca de la mitad cada uno.

## 9. Despliegue: contenedores, puertos y red

### 9.1 Red de VirtualBox

Cada VM con dos adaptadores:

- **Adaptador 1 — NAT:** salida a internet (instalar paquetes, descargar imágenes).
- **Adaptador 2 — Host-only (`192.168.56.0/24`):** comunicación VM1 ↔ VM2 y acceso desde el navegador del anfitrión.
  IP fija con netplan: VM1 `192.168.56.10`, VM2 `192.168.56.20`.

### 9.2 Contenedores y puertos

| VM | Contenedor | Puerto publicado | Lo consume |
|---|---|---|---|
| 1 | `frontend` | **80** | Navegador |
| 1 | `api-gateway` | **8000** | frontend (nginx) |
| 1 | `ms-negocio` | **8001** | gateway, worker1, worker2 (desde VM2) |
| 1 | `postgres` | **5432** | ms-negocio (red interna), ms-reportes (desde VM2) |
| 2 | `ms-reportes` | **8002** | gateway (desde VM1), workers |
| 2 | `rabbitmq` | 5672 (interno), **15672** (panel web) | ms-reportes, workers; panel para la demo |
| 2 | `worker1`, `worker2` | — | — |

**Direcciones que usa cada servicio** (variables de entorno, nunca `localhost` entre VMs):

| Servicio | Variable | Valor |
|---|---|---|
| frontend (nginx) | `GATEWAY_URL` | `http://api-gateway:8000` (misma VM, red Docker) |
| api-gateway | `MS_NEGOCIO_URL` | `http://ms-negocio:8001` |
| api-gateway | `MS_REPORTES_URL` | `http://192.168.56.20:8002` |
| ms-negocio | `DATABASE_URL` | `postgresql://usr_negocio:***@postgres:5432/db_negocio` |
| ms-reportes | `DATABASE_URL` | `postgresql://usr_reportes:***@192.168.56.10:5432/db_reportes` |
| ms-reportes / workers | `RABBITMQ_URL` | `amqp://tienda:***@rabbitmq:5672/` |
| workers | `MS_NEGOCIO_URL` | `http://192.168.56.10:8001` |
| workers | `MS_REPORTES_URL` | `http://ms-reportes:8002` |
| workers | `WORKER_NAME` | `worker1` / `worker2` |

### 9.3 Persistencia y arranque

- Volumen `pgdata` para PostgreSQL; script `postgres/init/01-init.sql` crea las 2 BD y los 2 usuarios
  (cada usuario solo tiene permisos sobre su BD).
- Volumen `rabbitmq_data` + `hostname: rabbitmq` fijo (RabbitMQ guarda los datos según el nombre del nodo).
- Healthchecks: `pg_isready` (postgres), `rabbitmq-diagnostics -q ping` (rabbitmq), `GET /health` (servicios FastAPI).
- `depends_on: condition: service_healthy` dentro de cada VM. Entre VMs no hay `depends_on`:
  los servicios reintentan la conexión.
- Orden recomendado para levantar: **VM1 primero** (BD), luego **VM2**.

## 10. Estructura de carpetas

```
tienda-express/
├── README.md                       # cómo levantar todo y guion de la demo
├── docs/
│   └── ARQUITECTURA.md             # este documento
├── vm1/
│   ├── docker-compose.yml
│   ├── .env.example
│   ├── postgres/init/01-init.sql
│   ├── frontend/
│   │   ├── Dockerfile              # build con node → servido por nginx
│   │   ├── nginx.conf              # / → React, /api → api-gateway:8000
│   │   ├── package.json
│   │   └── src/
│   │       ├── api.js              # único cliente HTTP (fetch a /api)
│   │       ├── App.jsx             # navbar + rutas
│   │       ├── components/         # Tabla, FormProducto, BadgeEstado, Alertas...
│   │       └── pages/              # Inicio, Productos, Ventas, NuevaVenta, Reportes, Rendimiento
│   ├── api-gateway/
│   │   ├── Dockerfile
│   │   ├── requirements.txt
│   │   └── app/main.py, config.py
│   └── ms-negocio/
│       ├── Dockerfile
│       ├── requirements.txt
│       ├── app/
│       │   ├── main.py, config.py, db.py, models.py, schemas.py
│       │   └── routers/productos.py, ventas.py
│       └── scripts/seed.py         # datos de prueba masivos
└── vm2/
    ├── docker-compose.yml
    ├── .env.example
    ├── ms-reportes/
    │   ├── Dockerfile
    │   ├── requirements.txt
    │   └── app/
    │       ├── main.py, config.py, db.py, models.py, schemas.py
    │       ├── rabbit.py           # publicar en cola_reportes
    │       └── routers/reportes.py, lotes.py
    └── worker/
        ├── Dockerfile              # una sola imagen para worker1 y worker2
        ├── requirements.txt
        ├── worker.py               # conexión, consumo, ack, reintentos
        ├── clientes.py             # llamadas REST a ms-negocio y ms-reportes
        └── calculos.py             # los 4 tipos de reporte
```

**Librerías principales:** FastAPI, Uvicorn, SQLAlchemy 2, psycopg 3, Pydantic 2, httpx, pika
(Python 3.12); React 18 + Vite, react-router-dom, Bootstrap 5.

## 11. Pantallas del frontend

| Pantalla | Contenido |
|---|---|
| Inicio | Estado de cada servicio (vía `/api/health`), accesos rápidos |
| Productos | Tabla con búsqueda y filtro por categoría; modal crear/editar; desactivar con confirmación |
| Ventas | Listado con filtro por fechas; ver detalle; anular |
| Nueva venta | Agregar productos y cantidades, total en vivo, validación de stock |
| Reportes | Formulario (tipo + parámetros), tabla con estado (badge de color), Worker, duración; refresco cada 2 s; modal con el resultado |
| Rendimiento | Lanzar un lote de N tareas, ver progreso, tiempo total y reparto por Worker; comparar lotes |

## 12. Guion de la demostración (enunciado §7)

| # | Prueba | Cómo se muestra |
|---|---|---|
| 1 | VMs encendidas y comunicadas | `ip a` en cada VM; `ping 192.168.56.20` desde VM1; `curl http://192.168.56.20:8002/health` |
| 2 | Contenedores en ambos nodos | `docker compose ps` en VM1 y VM2 |
| 3 | Registro llega a PostgreSQL | Crear producto/venta en la web → `docker compose exec postgres psql -U usr_negocio -d db_negocio -c "select * from productos order by id desc limit 3;"` |
| 4 | Todo pasa por el Gateway | `docker compose logs -f api-gateway` mientras se usa la web; cabecera `X-Gateway` en DevTools |
| 5–6 | Reportes publicados en la cola | Panel RabbitMQ `http://192.168.56.20:15672` → *Queues* → `cola_reportes` |
| 7 | 2 Workers en la misma cola | Mismo panel → *Consumers: 2*; `docker compose logs -f worker1 worker2` |
| 8–9 | Ambos procesan y se ve quién | Columna **Worker** en la pantalla Reportes y en los logs |
| 10–11 | Tolerancia a fallos | Lanzar lote de 20 → `docker compose stop worker1` → worker2 termina todo → `docker compose start worker1` |
| 12 | 1 vs 2 Workers (≥ 10 tareas) | `stop worker2` → lote "10 tareas - 1 worker"; `start worker2` → lote "10 tareas - 2 workers"; comparar en pantalla Rendimiento |

**Qué esperar en la comparación:** cada tarea combina espera de red/BD (descargar ventas desde VM1)
y cálculo en CPU. Con 2 Workers la espera de uno se superpone con el trabajo del otro, por lo que
el tiempo total debería bajar notablemente (sin llegar necesariamente a la mitad). Límites: VM2 tiene
2 vCPU (compartidas con RabbitMQ y ms-reportes) y ambos Workers compiten por el mismo `ms-negocio`
y PostgreSQL en VM1. Como cada Worker es un **proceso/contenedor independiente**, el GIL de Python
no limita el paralelismo entre ellos.

## 13. Recursos de las VMs

| | VM1 | VM2 |
|---|---|---|
| CPU | 2 vCPU | 2 vCPU |
| RAM | 4 GB | 3 GB |
| Disco | 25 GB | 20 GB |

Suficiente: lo más pesado es el build de React (se hace una sola vez dentro de Docker).

## 14. Plan de construcción

| Paso | Prompt maestro | Entregable | Cómo se verifica |
|---|---|---|---|
| 1 | 1 — Arquitectura | Este documento | Revisión |
| 2 | 2 — Backend | ms-negocio, ms-reportes (sin cola), gateway | Swagger `/docs` de cada servicio |
| 3 | 3 — Frontend | React + Bootstrap conectado al gateway | Flujo productos → ventas en el navegador |
| 4 | 4 — RabbitMQ y Workers | rabbit.py, worker/, lotes | Reportes pasan a FINALIZADO con worker1/worker2 |
| 5 | 5 — Docker y VMs | Dockerfiles, 2 docker-compose, netplan | Todo corriendo en las 2 VMs |
| 6 | 6 — Pruebas | Guion de demo + resultados 1 vs 2 Workers | Ejecutar §12 completo |

El código se versiona con **Git** desde el paso 2.
