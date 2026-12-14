import { useState } from 'react'
import { Link } from 'react-router-dom'

import { api } from '../api.js'
import { useAvisos } from '../components/Avisos.jsx'
import { Cargando, Confirmar, Encabezado, ErrorCarga, EstadoBadge, Modal, Paginacion } from '../components/Comunes.jsx'
import { dinero, fechaHora } from '../formato.js'
import { useDatos } from '../hooks.js'

const TAMANO = 15

function DetalleVenta({ venta }) {
  return (
    <>
      <div className="row mb-3 small">
        <div className="col-sm-4"><span className="text-muted">Fecha:</span> {fechaHora(venta.fecha)}</div>
        <div className="col-sm-4"><span className="text-muted">Cliente:</span> {venta.cliente || '—'}</div>
        <div className="col-sm-4"><span className="text-muted">Estado:</span> <EstadoBadge estado={venta.estado} /></div>
      </div>
      <table className="table table-sm">
        <thead className="table-light">
          <tr><th>Producto</th><th>Categoría</th><th className="text-end">Cant.</th>
            <th className="text-end">P. unit.</th><th className="text-end">Subtotal</th></tr>
        </thead>
        <tbody>
          {venta.items.map((i) => (
            <tr key={i.producto_id}>
              <td><span className="text-mono me-2">{i.codigo}</span>{i.nombre}</td>
              <td>{i.categoria}</td>
              <td className="text-end">{i.cantidad}</td>
              <td className="text-end">{dinero(i.precio_unitario)}</td>
              <td className="text-end">{dinero(i.subtotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><th colSpan="4" className="text-end">Total</th><th className="text-end">{dinero(venta.total)}</th></tr>
        </tfoot>
      </table>
    </>
  )
}

export default function Ventas() {
  const avisar = useAvisos()
  const [filtros, setFiltros] = useState({ desde: '', hasta: '', estado: '' })
  const [pagina, setPagina] = useState(1)
  const [detalle, setDetalle] = useState(null)
  const [aAnular, setAAnular] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  const lista = useDatos(() => api.ventas({ ...filtros, page: pagina, size: TAMANO }), [filtros, pagina])

  const filtrar = (campo, valor) => {
    setFiltros({ ...filtros, [campo]: valor })
    setPagina(1)
  }

  const verDetalle = async (id) => {
    try {
      setDetalle(await api.venta(id))
    } catch (e) {
      avisar(e.message, 'error')
    }
  }

  const anular = async () => {
    setOcupado(true)
    try {
      await api.anularVenta(aAnular.id)
      avisar(`Venta #${aAnular.id} anulada; el stock fue devuelto`)
      setAAnular(null)
      lista.recargar()
    } catch (e) {
      avisar(e.message, 'error')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <Encabezado icono="bi-receipt" titulo="Ventas" subtitulo="Operaciones registradas (ms-negocio · db_negocio)">
        <Link to="/ventas/nueva" className="btn btn-primary"><i className="bi bi-cart-plus me-1" />Nueva venta</Link>
      </Encabezado>

      <div className="card mb-3"><div className="card-body">
        <div className="row g-2 align-items-end">
          <div className="col-sm-4 col-md-3">
            <label className="form-label small mb-1">Desde</label>
            <input type="date" className="form-control" value={filtros.desde} onChange={(e) => filtrar('desde', e.target.value)} />
          </div>
          <div className="col-sm-4 col-md-3">
            <label className="form-label small mb-1">Hasta</label>
            <input type="date" className="form-control" value={filtros.hasta} onChange={(e) => filtrar('hasta', e.target.value)} />
          </div>
          <div className="col-sm-4 col-md-3">
            <label className="form-label small mb-1">Estado</label>
            <select className="form-select" value={filtros.estado} onChange={(e) => filtrar('estado', e.target.value)}>
              <option value="">Todos</option>
              <option>REGISTRADA</option>
              <option>ANULADA</option>
            </select>
          </div>
          <div className="col-md-3">
            <button className="btn btn-outline-secondary w-100" onClick={() => { setFiltros({ desde: '', hasta: '', estado: '' }); setPagina(1) }}>
              <i className="bi bi-x-circle me-1" />Limpiar filtros
            </button>
          </div>
        </div>
      </div></div>

      <ErrorCarga error={lista.error} onReintentar={lista.recargar} />

      <div className="card"><div className="card-body">
        {lista.cargando && !lista.datos ? <Cargando /> : (
          <>
            <div className="table-responsive">
              <table className="table table-hover table-sm">
                <thead className="table-light">
                  <tr><th>#</th><th>Fecha</th><th>Cliente</th><th className="text-end">Total</th><th>Estado</th><th className="text-end">Acciones</th></tr>
                </thead>
                <tbody>
                  {lista.datos?.items.map((v) => (
                    <tr key={v.id}>
                      <td className="text-mono">{v.id}</td>
                      <td>{fechaHora(v.fecha)}</td>
                      <td>{v.cliente || <span className="text-muted">—</span>}</td>
                      <td className="text-end">{dinero(v.total)}</td>
                      <td><EstadoBadge estado={v.estado} /></td>
                      <td className="text-end text-nowrap">
                        <button className="btn btn-sm btn-outline-primary me-1" title="Ver detalle" onClick={() => verDetalle(v.id)}>
                          <i className="bi bi-eye" />
                        </button>
                        <button className="btn btn-sm btn-outline-danger" title="Anular" disabled={v.estado === 'ANULADA'} onClick={() => setAAnular(v)}>
                          <i className="bi bi-x-circle" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {lista.datos?.items.length === 0 && (
                    <tr><td colSpan="6" className="text-center text-muted py-4">No hay ventas con esos filtros</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {lista.datos && <Paginacion pagina={pagina} tamano={TAMANO} total={lista.datos.total} onCambiar={setPagina} />}
          </>
        )}
      </div></div>

      <Modal titulo={`Venta #${detalle?.id}`} abierto={!!detalle} onCerrar={() => setDetalle(null)} tamano="modal-lg">
        {detalle && <DetalleVenta venta={detalle} />}
      </Modal>

      <Confirmar
        abierto={!!aAnular}
        titulo="Anular venta"
        mensaje={`¿Anular la venta #${aAnular?.id} por ${dinero(aAnular?.total)}? El stock de sus productos se devolverá.`}
        textoBoton="Anular venta"
        ocupado={ocupado}
        onConfirmar={anular}
        onCerrar={() => setAAnular(null)}
      />
    </>
  )
}
