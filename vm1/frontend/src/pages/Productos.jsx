import { useState } from 'react'

import { api } from '../api.js'
import { useAvisos } from '../components/Avisos.jsx'
import { Cargando, Confirmar, Encabezado, ErrorCarga, Modal, Paginacion } from '../components/Comunes.jsx'
import { dinero } from '../formato.js'
import { useDatos } from '../hooks.js'

const VACIO = { codigo: '', nombre: '', categoria: '', precio: '', stock: '', activo: true }
const TAMANO = 15

function FormProducto({ inicial, categorias, ocupado, onGuardar, onCancelar }) {
  const [datos, setDatos] = useState(inicial)
  const [validado, setValidado] = useState(false)
  const cambiar = (campo) => (e) =>
    setDatos({ ...datos, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  const enviar = (e) => {
    e.preventDefault()
    setValidado(true)
    if (!e.currentTarget.checkValidity()) return
    onGuardar({ ...datos, precio: Number(datos.precio), stock: Number(datos.stock) })
  }

  return (
    <form noValidate className={validado ? 'was-validated' : ''} onSubmit={enviar}>
      <div className="row g-3">
        <div className="col-sm-4">
          <label className="form-label">Código</label>
          <input className="form-control" value={datos.codigo} onChange={cambiar('codigo')} required maxLength={20} placeholder="P-0001" />
          <div className="invalid-feedback">Obligatorio</div>
        </div>
        <div className="col-sm-8">
          <label className="form-label">Nombre</label>
          <input className="form-control" value={datos.nombre} onChange={cambiar('nombre')} required maxLength={100} />
          <div className="invalid-feedback">Obligatorio</div>
        </div>
        <div className="col-sm-6">
          <label className="form-label">Categoría</label>
          <input className="form-control" list="lista-categorias" value={datos.categoria} onChange={cambiar('categoria')} required maxLength={50} />
          <datalist id="lista-categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
          <div className="invalid-feedback">Obligatoria</div>
        </div>
        <div className="col-sm-3">
          <label className="form-label">Precio</label>
          <input type="number" className="form-control" value={datos.precio} onChange={cambiar('precio')} required min="0.01" step="0.01" />
          <div className="invalid-feedback">Mayor a 0</div>
        </div>
        <div className="col-sm-3">
          <label className="form-label">Stock</label>
          <input type="number" className="form-control" value={datos.stock} onChange={cambiar('stock')} required min="0" step="1" />
          <div className="invalid-feedback">Entero ≥ 0</div>
        </div>
        <div className="col-12">
          <div className="form-check form-switch">
            <input className="form-check-input" type="checkbox" id="activo" checked={datos.activo} onChange={cambiar('activo')} />
            <label className="form-check-label" htmlFor="activo">Producto activo (se puede vender)</label>
          </div>
        </div>
      </div>
      <div className="d-flex justify-content-end gap-2 mt-4">
        <button type="button" className="btn btn-secondary" onClick={onCancelar} disabled={ocupado}>Cancelar</button>
        <button type="submit" className="btn btn-primary" disabled={ocupado}>
          {ocupado && <span className="spinner-border spinner-border-sm me-2" />}Guardar
        </button>
      </div>
    </form>
  )
}

export default function Productos() {
  const avisar = useAvisos()
  const [filtros, setFiltros] = useState({ buscar: '', categoria: '', incluir_inactivos: false })
  const [pagina, setPagina] = useState(1)
  const [editando, setEditando] = useState(null) // null | 'nuevo' | producto
  const [aEliminar, setAEliminar] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  const lista = useDatos(() => api.productos({ ...filtros, page: pagina, size: TAMANO }), [filtros, pagina])
  const categorias = useDatos(api.categorias)

  const filtrar = (campo, valor) => {
    setFiltros({ ...filtros, [campo]: valor })
    setPagina(1)
  }

  const guardar = async (datos) => {
    setOcupado(true)
    try {
      if (editando === 'nuevo') {
        const p = await api.crearProducto(datos)
        avisar(`Producto ${p.codigo} registrado`)
      } else {
        const p = await api.modificarProducto(editando.id, datos)
        avisar(`Producto ${p.codigo} actualizado`)
      }
      setEditando(null)
      lista.recargar()
      categorias.recargar()
    } catch (e) {
      avisar(e.message, 'error')
    } finally {
      setOcupado(false)
    }
  }

  const eliminar = async () => {
    setOcupado(true)
    try {
      await api.eliminarProducto(aEliminar.id)
      avisar(`Producto ${aEliminar.codigo} desactivado`)
      setAEliminar(null)
      lista.recargar()
    } catch (e) {
      avisar(e.message, 'error')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <Encabezado icono="bi-box-seam" titulo="Productos" subtitulo="Catálogo de la tienda (ms-negocio · db_negocio)">
        <button className="btn btn-primary" onClick={() => setEditando('nuevo')}>
          <i className="bi bi-plus-lg me-1" />Nuevo producto
        </button>
      </Encabezado>

      <div className="card mb-3"><div className="card-body">
        <div className="row g-2 align-items-center">
          <div className="col-md-5">
            <div className="input-group">
              <span className="input-group-text"><i className="bi bi-search" /></span>
              <input className="form-control" placeholder="Buscar por nombre o código" value={filtros.buscar}
                onChange={(e) => filtrar('buscar', e.target.value)} />
            </div>
          </div>
          <div className="col-md-4">
            <select className="form-select" value={filtros.categoria} onChange={(e) => filtrar('categoria', e.target.value)}>
              <option value="">Todas las categorías</option>
              {(categorias.datos || []).map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="col-md-3">
            <div className="form-check form-switch">
              <input className="form-check-input" type="checkbox" id="inactivos" checked={filtros.incluir_inactivos}
                onChange={(e) => filtrar('incluir_inactivos', e.target.checked)} />
              <label className="form-check-label" htmlFor="inactivos">Mostrar inactivos</label>
            </div>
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
                  <tr><th>Código</th><th>Nombre</th><th>Categoría</th><th className="text-end">Precio</th>
                    <th className="text-end">Stock</th><th>Estado</th><th className="text-end">Acciones</th></tr>
                </thead>
                <tbody>
                  {lista.datos?.items.map((p) => (
                    <tr key={p.id} className={p.activo ? '' : 'text-muted'}>
                      <td className="text-mono">{p.codigo}</td>
                      <td>{p.nombre}</td>
                      <td>{p.categoria}</td>
                      <td className="text-end">{dinero(p.precio)}</td>
                      <td className="text-end">
                        <span className={p.stock <= 10 ? 'badge text-bg-warning' : ''}>{p.stock}</span>
                      </td>
                      <td>{p.activo ? <span className="badge text-bg-success">Activo</span> : <span className="badge text-bg-secondary">Inactivo</span>}</td>
                      <td className="text-end text-nowrap">
                        <button className="btn btn-sm btn-outline-primary me-1" title="Editar" onClick={() => setEditando(p)}>
                          <i className="bi bi-pencil" />
                        </button>
                        <button className="btn btn-sm btn-outline-danger" title="Desactivar" disabled={!p.activo} onClick={() => setAEliminar(p)}>
                          <i className="bi bi-trash" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {lista.datos?.items.length === 0 && (
                    <tr><td colSpan="7" className="text-center text-muted py-4">No hay productos con esos filtros</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {lista.datos && <Paginacion pagina={pagina} tamano={TAMANO} total={lista.datos.total} onCambiar={setPagina} />}
          </>
        )}
      </div></div>

      <Modal titulo={editando === 'nuevo' ? 'Nuevo producto' : `Editar ${editando?.codigo}`} abierto={!!editando}
        onCerrar={() => !ocupado && setEditando(null)} tamano="modal-lg">
        {editando && (
          <FormProducto
            inicial={editando === 'nuevo' ? VACIO : { ...editando }}
            categorias={categorias.datos || []}
            ocupado={ocupado}
            onGuardar={guardar}
            onCancelar={() => setEditando(null)}
          />
        )}
      </Modal>

      <Confirmar
        abierto={!!aEliminar}
        titulo="Desactivar producto"
        mensaje={`¿Desactivar "${aEliminar?.nombre}"? No se podrá vender, pero se conserva en el historial de ventas y reportes.`}
        textoBoton="Desactivar"
        ocupado={ocupado}
        onConfirmar={eliminar}
        onCerrar={() => setAEliminar(null)}
      />
    </>
  )
}
