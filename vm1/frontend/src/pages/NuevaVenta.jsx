import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { api } from '../api.js'
import { useAvisos } from '../components/Avisos.jsx'
import { Cargando, Encabezado, ErrorCarga } from '../components/Comunes.jsx'
import { dinero } from '../formato.js'
import { useDatos } from '../hooks.js'

export default function NuevaVenta() {
  const avisar = useAvisos()
  const navegar = useNavigate()
  const productos = useDatos(() => api.productos({ size: 1000 }))
  const [productoId, setProductoId] = useState('')
  const [cantidad, setCantidad] = useState(1)
  const [lineas, setLineas] = useState([]) // [{producto, cantidad}]
  const [cliente, setCliente] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const porId = useMemo(
    () => Object.fromEntries((productos.datos?.items || []).map((p) => [p.id, p])),
    [productos.datos],
  )
  const enCarrito = (id) => lineas.find((l) => l.producto.id === id)?.cantidad || 0
  const total = lineas.reduce((suma, l) => suma + l.producto.precio * l.cantidad, 0)

  const agregar = (e) => {
    e.preventDefault()
    const producto = porId[productoId]
    const cant = Number(cantidad)
    if (!producto || !(cant > 0)) return
    if (enCarrito(producto.id) + cant > producto.stock) {
      avisar(`Stock insuficiente de ${producto.nombre}: disponible ${producto.stock - enCarrito(producto.id)}`, 'error')
      return
    }
    setLineas((actuales) => {
      const existe = actuales.find((l) => l.producto.id === producto.id)
      if (existe) return actuales.map((l) => (l === existe ? { ...l, cantidad: l.cantidad + cant } : l))
      return [...actuales, { producto, cantidad: cant }]
    })
    setProductoId('')
    setCantidad(1)
  }

  const registrar = async () => {
    setOcupado(true)
    try {
      const venta = await api.registrarVenta({
        cliente: cliente.trim() || null,
        items: lineas.map((l) => ({ producto_id: l.producto.id, cantidad: l.cantidad })),
      })
      avisar(`Venta #${venta.id} registrada por ${dinero(venta.total)}`)
      setLineas([])
      setCliente('')
      productos.recargar() // stock actualizado
    } catch (e) {
      avisar(e.message, 'error')
      productos.recargar()
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <Encabezado icono="bi-cart-plus" titulo="Nueva venta" subtitulo="La venta descuenta el stock en una sola transacción">
        <button className="btn btn-outline-secondary" onClick={() => navegar('/ventas')}>
          <i className="bi bi-receipt me-1" />Ver ventas
        </button>
      </Encabezado>

      <ErrorCarga error={productos.error} onReintentar={productos.recargar} />

      <div className="row g-3">
        <div className="col-lg-5">
          <div className="card"><div className="card-body">
            <h5 className="card-title">Agregar producto</h5>
            {productos.cargando && !productos.datos ? <Cargando /> : (
              <form onSubmit={agregar}>
                <div className="mb-3">
                  <label className="form-label">Producto</label>
                  <select className="form-select" value={productoId} onChange={(e) => setProductoId(e.target.value)} required>
                    <option value="">Seleccione...</option>
                    {(productos.datos?.items || []).map((p) => (
                      <option key={p.id} value={p.id} disabled={p.stock - enCarrito(p.id) <= 0}>
                        {p.codigo} · {p.nombre} — {dinero(p.precio)} (stock {p.stock})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mb-3">
                  <label className="form-label">Cantidad</label>
                  <input type="number" className="form-control" min="1" step="1" value={cantidad}
                    onChange={(e) => setCantidad(e.target.value)} required />
                </div>
                <button className="btn btn-outline-primary w-100" type="submit" disabled={!productoId}>
                  <i className="bi bi-plus-lg me-1" />Agregar a la venta
                </button>
              </form>
            )}
          </div></div>
        </div>

        <div className="col-lg-7">
          <div className="card"><div className="card-body">
            <h5 className="card-title">Detalle de la venta</h5>
            <div className="mb-3">
              <label className="form-label">Cliente (opcional)</label>
              <input className="form-control" maxLength={100} value={cliente} onChange={(e) => setCliente(e.target.value)} />
            </div>
            <table className="table table-sm">
              <thead className="table-light">
                <tr><th>Producto</th><th className="text-end">Cant.</th><th className="text-end">P. unit.</th><th className="text-end">Subtotal</th><th /></tr>
              </thead>
              <tbody>
                {lineas.map((l) => (
                  <tr key={l.producto.id}>
                    <td>{l.producto.nombre}</td>
                    <td className="text-end">{l.cantidad}</td>
                    <td className="text-end">{dinero(l.producto.precio)}</td>
                    <td className="text-end">{dinero(l.producto.precio * l.cantidad)}</td>
                    <td className="text-end">
                      <button className="btn btn-sm btn-link text-danger" title="Quitar"
                        onClick={() => setLineas(lineas.filter((x) => x !== l))}>
                        <i className="bi bi-x-lg" />
                      </button>
                    </td>
                  </tr>
                ))}
                {lineas.length === 0 && (
                  <tr><td colSpan="5" className="text-center text-muted py-3">Agrega productos a la venta</td></tr>
                )}
              </tbody>
              <tfoot>
                <tr><th colSpan="3" className="text-end">Total</th><th className="text-end fs-5">{dinero(total)}</th><th /></tr>
              </tfoot>
            </table>
            <button className="btn btn-success w-100" disabled={lineas.length === 0 || ocupado} onClick={registrar}>
              {ocupado ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="bi bi-check-lg me-1" />}
              Registrar venta
            </button>
          </div></div>
        </div>
      </div>
    </>
  )
}
