import { NavLink, Navigate, Route, Routes } from 'react-router-dom'

import Inicio from './pages/Inicio.jsx'
import NuevaVenta from './pages/NuevaVenta.jsx'
import Productos from './pages/Productos.jsx'
import Rendimiento from './pages/Rendimiento.jsx'
import Reportes from './pages/Reportes.jsx'
import Ventas from './pages/Ventas.jsx'

const MENU = [
  { ruta: '/', texto: 'Inicio', icono: 'bi-house' },
  { ruta: '/productos', texto: 'Productos', icono: 'bi-box-seam' },
  { ruta: '/ventas/nueva', texto: 'Nueva venta', icono: 'bi-cart-plus' },
  { ruta: '/ventas', texto: 'Ventas', icono: 'bi-receipt' },
  { ruta: '/reportes', texto: 'Reportes', icono: 'bi-bar-chart-line' },
  { ruta: '/rendimiento', texto: 'Rendimiento', icono: 'bi-speedometer2' },
]

export default function App() {
  return (
    <>
      <nav className="navbar navbar-expand-lg navbar-dark bg-primary shadow-sm">
        <div className="container-fluid">
          <NavLink className="navbar-brand fw-semibold" to="/">
            <i className="bi bi-shop me-2" />Tienda Express
          </NavLink>
          <div className="navbar-nav flex-row flex-wrap gap-1">
            {MENU.map((m) => (
              <NavLink key={m.ruta} to={m.ruta} end className="nav-link px-2">
                <i className={`bi ${m.icono} me-1`} />{m.texto}
              </NavLink>
            ))}
          </div>
        </div>
      </nav>

      <main className="container-fluid py-4 px-lg-4">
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

      <footer className="text-center text-muted small pb-3">
        Tienda Express · React + Bootstrap → API Gateway → microservicios en 2 VMs
      </footer>
    </>
  )
}
