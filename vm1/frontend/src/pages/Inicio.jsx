import { Link } from 'react-router-dom'

import { api } from '../api.js'
import { Encabezado } from '../components/Comunes.jsx'
import { useDatos } from '../hooks.js'

function EstadoServicio({ nombre, vm, info, icono }) {
  const estado = info?.estado
  const color = estado === 'ok' ? 'success' : estado === 'error' ? 'warning' : 'danger'
  const detalle = info?.detalle
  return (
    <div className="col-md-4">
      <div className={`card h-100 border-start border-4 border-${color}`}>
        <div className="card-body">
          <div className="d-flex justify-content-between">
            <h5 className="card-title mb-1"><i className={`bi ${icono} me-2`} />{nombre}</h5>
            <span className={`badge text-bg-${color}`}>{estado || '...'}</span>
          </div>
          <div className="text-muted small mb-2">{vm} · <span className="text-mono">{info?.url}</span></div>
          {detalle && typeof detalle === 'object' ? (
            <ul className="list-unstyled small mb-0">
              {'bd' in detalle && <li><i className="bi bi-database me-1" />Base de datos: <b>{String(detalle.bd)}</b></li>}
              {detalle.rabbitmq && typeof detalle.rabbitmq === 'object' && (
                <>
                  <li><i className="bi bi-collection me-1" />Cola: <b>{detalle.rabbitmq.cola}</b></li>
                  <li><i className="bi bi-hourglass-split me-1" />Mensajes en espera: <b>{detalle.rabbitmq.mensajes_en_espera}</b></li>
                  <li><i className="bi bi-cpu me-1" />Workers conectados: <b>{detalle.rabbitmq.workers_conectados}</b></li>
                </>
              )}
              {detalle.rabbitmq && typeof detalle.rabbitmq !== 'object' && (
                <li className="text-danger"><i className="bi bi-x-circle me-1" />RabbitMQ: {detalle.rabbitmq}</li>
              )}
            </ul>
          ) : (
            detalle && <div className="small text-danger">{String(detalle)}</div>
          )}
        </div>
      </div>
    </div>
  )
}

const ACCESOS = [
  { ruta: '/productos', icono: 'bi-box-seam', titulo: 'Productos', texto: 'Registrar, modificar y consultar el catálogo' },
  { ruta: '/ventas/nueva', icono: 'bi-cart-plus', titulo: 'Nueva venta', texto: 'Registrar una venta y descontar stock' },
  { ruta: '/reportes', icono: 'bi-bar-chart-line', titulo: 'Reportes', texto: 'Solicitar reportes procesados por los Workers' },
  { ruta: '/rendimiento', icono: 'bi-speedometer2', titulo: 'Rendimiento', texto: 'Comparar 1 Worker vs 2 Workers' },
]

export default function Inicio() {
  const salud = useDatos(api.salud, [], { intervalo: 5000 })
  const productos = useDatos(() => api.productos({ size: 1 }))
  const ventas = useDatos(() => api.ventas({ size: 1, estado: 'REGISTRADA' }))
  const servicios = salud.datos?.servicios

  return (
    <>
      <Encabezado icono="bi-house" titulo="Panel principal" subtitulo="Estado de la arquitectura distribuida (se actualiza cada 5 s)" />

      {salud.error && (
        <div className="alert alert-danger"><i className="bi bi-x-octagon me-2" />API Gateway no disponible: {salud.error}</div>
      )}

      <div className="row g-3 mb-4">
        <EstadoServicio nombre="API Gateway" vm="VM1" icono="bi-signpost-split"
          info={salud.datos ? { estado: 'ok', url: window.location.host + '/api' } : salud.error ? { estado: 'caido' } : null} />
        <EstadoServicio nombre="ms-negocio" vm="VM1" icono="bi-shop" info={servicios?.['ms-negocio']} />
        <EstadoServicio nombre="ms-reportes" vm="VM2" icono="bi-bar-chart-line" info={servicios?.['ms-reportes']} />
      </div>

      <div className="row g-3 mb-4">
        <div className="col-sm-6">
          <div className="card"><div className="card-body">
            <div className="text-muted small">Productos activos</div>
            <div className="indicador">{productos.datos?.total ?? '—'}</div>
          </div></div>
        </div>
        <div className="col-sm-6">
          <div className="card"><div className="card-body">
            <div className="text-muted small">Ventas registradas</div>
            <div className="indicador">{ventas.datos?.total?.toLocaleString('es') ?? '—'}</div>
          </div></div>
        </div>
      </div>

      <div className="row g-3">
        {ACCESOS.map((a) => (
          <div className="col-sm-6 col-lg-3" key={a.ruta}>
            <Link to={a.ruta} className="card h-100 text-decoration-none text-body">
              <div className="card-body">
                <i className={`bi ${a.icono} fs-3 text-primary`} />
                <h5 className="mt-2 mb-1">{a.titulo}</h5>
                <small className="text-muted">{a.texto}</small>
              </div>
            </Link>
          </div>
        ))}
      </div>
    </>
  )
}
