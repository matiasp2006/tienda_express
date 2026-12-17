import { Link } from 'react-router-dom'

import { api } from '../api.js'
import { useDatos } from '../hooks.js'
import { useSalud } from '../salud.jsx'

function claseEstado(estado) {
  if (estado === 'ok') return 'nodo-ok'
  if (estado == null) return 'nodo-espera'
  if (estado === 'error') return 'nodo-aviso'
  return 'nodo-caido'
}

function Nodo({ icono, nombre, rol, estado, children }) {
  return (
    <div className={`nodo ${claseEstado(estado)}`}>
      <i className={`bi ${icono} nodo-icono`} aria-hidden="true" />
      <div className="flex-grow-1">
        <div className="nodo-nombre">{nombre}</div>
        <div className="nodo-rol">{rol}</div>
        {children}
      </div>
      <span className="nodo-estado">{estado === 'ok' ? 'activo' : estado == null ? '…' : 'sin respuesta'}</span>
    </div>
  )
}

function Flecha({ texto }) {
  return <div className="flecha" aria-hidden="true"><span>{texto}</span></div>
}

const ACCESOS = [
  { ruta: '/ventas/nueva', icono: 'bi-cart-plus', titulo: 'Registrar una venta', texto: 'Descuenta el stock al confirmar' },
  { ruta: '/productos', icono: 'bi-box-seam', titulo: 'Gestionar productos', texto: 'Precios, stock y categorías' },
  { ruta: '/reportes', icono: 'bi-bar-chart-line', titulo: 'Pedir un reporte', texto: 'Lo calcula un worker en VM2' },
  { ruta: '/rendimiento', icono: 'bi-speedometer2', titulo: 'Medir rendimiento', texto: 'Compara 1 worker contra 2' },
]

export default function Inicio() {
  const s = useSalud()
  const productos = useDatos(() => api.productos({ size: 1 }))
  const ventas = useDatos(() => api.ventas({ size: 1, estado: 'REGISTRADA' }))
  const workers = s.workers ?? 0

  return (
    <>
      <header className="portada">
        <div>
          <h1>Panel principal</h1>
          <p>La tienda funciona repartida en dos máquinas virtuales. Este esquema se actualiza cada 5 segundos.</p>
        </div>
        <dl className="cifras">
          <div><dt>Productos activos</dt><dd>{productos.datos?.total ?? '—'}</dd></div>
          <div><dt>Ventas registradas</dt><dd>{ventas.datos?.total?.toLocaleString('es') ?? '—'}</dd></div>
        </dl>
      </header>

      {s.error && (
        <div className="alert alert-danger"><i className="bi bi-x-octagon me-2" />No responde el API Gateway: {s.error}</div>
      )}

      <section className="arquitectura" aria-label="Arquitectura distribuida">
        <div className="vm">
          <h2 className="vm-titulo">VM1 <span>192.168.56.10</span></h2>
          <Nodo icono="bi-window" nombre="Frontend" rol="React + Bootstrap, servido por nginx" estado="ok" />
          <Flecha texto="REST /api" />
          <Nodo icono="bi-signpost-split" nombre="API Gateway" rol="FastAPI, puerta única de entrada" estado={s.gateway} />
          <Flecha texto="REST" />
          <Nodo icono="bi-shop" nombre="ms-negocio" rol="Productos y ventas" estado={s.negocio} />
          <Flecha texto="SQL" />
          <Nodo icono="bi-database" nombre="PostgreSQL" rol="db_negocio y db_reportes" estado={s.bdNegocio ?? s.negocio} />
        </div>

        <div className="puente" aria-hidden="true">
          <span>REST</span>
          <i className="bi bi-arrow-left-right" />
          <span>entre VMs</span>
        </div>

        <div className="vm">
          <h2 className="vm-titulo">VM2 <span>192.168.56.20</span></h2>
          <Nodo icono="bi-bar-chart-line" nombre="ms-reportes" rol="Recibe pedidos y guarda resultados" estado={s.reportes} />
          <Flecha texto="AMQP publica" />
          <Nodo icono="bi-inboxes" nombre="RabbitMQ" rol={s.cola ? `Cola ${s.cola}` : 'Cola de tareas'} estado={s.rabbitmq}>
            {s.enEspera != null && (
              <div className="nodo-dato">{s.enEspera === 1 ? '1 tarea en espera' : `${s.enEspera} tareas en espera`}</div>
            )}
          </Nodo>
          <Flecha texto="AMQP consume" />
          <div className="workers">
            {[1, 2].map((n) => {
              const activo = s.rabbitmq === 'ok' && workers >= n
              return (
                <div key={n} className={`nodo nodo-chico ${s.rabbitmq == null ? 'nodo-espera' : activo ? 'nodo-ok' : 'nodo-caido'}`}>
                  <i className="bi bi-cpu nodo-icono" aria-hidden="true" />
                  <div className="nodo-nombre">Worker</div>
                </div>
              )
            })}
          </div>
          <p className="vm-nota">
            {s.rabbitmq === 'ok'
              ? `${workers} de 2 workers conectados, compitiendo por la misma cola`
              : 'Sin datos de los workers'}
          </p>
        </div>
      </section>

      <section aria-label="Accesos rápidos">
        <h2 className="seccion-titulo">¿Qué quieres hacer?</h2>
        <div className="accesos">
          {ACCESOS.map((a) => (
            <Link to={a.ruta} key={a.ruta} className="acceso">
              <i className={`bi ${a.icono}`} aria-hidden="true" />
              <span>
                <span className="acceso-titulo">{a.titulo}</span>
                <span className="acceso-texto">{a.texto}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  )
}
