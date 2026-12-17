import { NavLink, Navigate, Route, Routes } from 'react-router-dom'

import Inicio from './pages/Inicio.jsx'
import NuevaVenta from './pages/NuevaVenta.jsx'
import Productos from './pages/Productos.jsx'
import Rendimiento from './pages/Rendimiento.jsx'
import Reportes from './pages/Reportes.jsx'
import Ventas from './pages/Ventas.jsx'
import { useSalud } from './salud.jsx'

const MENU = [
  { ruta: '/', texto: 'Inicio', icono: 'bi-grid-1x2' },
  { ruta: '/ventas/nueva', texto: 'Nueva venta', icono: 'bi-cart-plus' },
  { ruta: '/ventas', texto: 'Ventas', icono: 'bi-receipt' },
  { ruta: '/productos', texto: 'Productos', icono: 'bi-box-seam' },
  { ruta: '/reportes', texto: 'Reportes', icono: 'bi-bar-chart-line' },
  { ruta: '/rendimiento', texto: 'Rendimiento', icono: 'bi-speedometer2' },
]

function Luz({ estado }) {
  const clase = estado === 'ok' ? 'luz-ok' : estado == null ? 'luz-espera' : estado === 'error' ? 'luz-aviso' : 'luz-caida'
  return <span className={`luz ${clase}`} aria-hidden="true" />
}

function Linea({ nombre, estado, extra }) {
  return (
    <li>
      <Luz estado={estado} />
      <span className="flex-grow-1">{nombre}</span>
      {extra != null && <span className="sistema-extra">{extra}</span>}
      <span className="visually-hidden">{estado === 'ok' ? 'funcionando' : 'sin respuesta'}</span>
    </li>
  )
}

// Estado en vivo de las dos VMs, siempre visible en el menú.
function SistemaEnVivo() {
  const s = useSalud()
  const workers = s.workers ?? 0
  return (
    <section className="sistema" aria-label="Estado del sistema">
      <h2 className="sistema-titulo">Sistema en vivo</h2>
      <div className="sistema-vm">
        <h3>VM1 <span>192.168.56.10</span></h3>
        <ul>
          <Linea nombre="API Gateway" estado={s.gateway} />
          <Linea nombre="ms-negocio" estado={s.negocio} />
          <Linea nombre="PostgreSQL" estado={s.bdNegocio ?? s.negocio} />
        </ul>
      </div>
      <div className="sistema-vm">
        <h3>VM2 <span>192.168.56.20</span></h3>
        <ul>
          <Linea nombre="ms-reportes" estado={s.reportes} />
          <Linea nombre="RabbitMQ" estado={s.rabbitmq} extra={s.enEspera != null ? `${s.enEspera} en cola` : null} />
          <Linea nombre="Workers" extra={s.rabbitmq === 'ok' ? `${workers} de 2` : null}
            estado={s.rabbitmq === 'ok' ? (workers >= 2 ? 'ok' : workers === 1 ? 'error' : 'caido') : s.rabbitmq} />
        </ul>
      </div>
    </section>
  )
}

export default function App() {
  return (
    <div className="marco">
      <aside className="lateral">
        <NavLink className="marca" to="/">
          <span className="marca-logo"><i className="bi bi-shop" /></span>
          <span>Tienda Express</span>
        </NavLink>
        <nav className="menu" aria-label="Secciones">
          {MENU.map((m) => (
            <NavLink key={m.ruta} to={m.ruta} end className="menu-enlace">
              <i className={`bi ${m.icono}`} />
              <span>{m.texto}</span>
            </NavLink>
          ))}
        </nav>
        <SistemaEnVivo />
      </aside>

      <main className="trabajo">
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/productos" element={<Productos />} />
          <Route path="/ventas" element={<Ventas />} />
          <Route path="/ventas/nueva" element={<NuevaVenta />} />
          <Route path="/reportes" element={<Reportes />} />
          <Route path="/rendimiento" element={<Rendimiento />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
