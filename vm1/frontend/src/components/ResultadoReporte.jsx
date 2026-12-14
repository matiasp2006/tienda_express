// Muestra el resultado calculado por un Worker según el tipo de reporte.
// El formato de cada resultado está documentado en README.md (contrato con los Workers).
import { cantidad, dinero, fecha, porcentaje } from '../formato.js'

function Indicadores({ items }) {
  return (
    <div className="row g-2 mb-3">
      {items.map(([titulo, valor]) => (
        <div className="col-6 col-md" key={titulo}>
          <div className="border rounded p-2 h-100 bg-light">
            <div className="text-muted small">{titulo}</div>
            <div className="fw-semibold fs-5">{valor}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

function Barra({ valor, maximo, color = 'primary' }) {
  const ancho = maximo > 0 ? Math.max(2, (valor / maximo) * 100) : 0
  return (
    <div className="barra-fondo" style={{ minWidth: 80 }}>
      <div className={`barra bg-${color}`} style={{ width: `${ancho}%` }} />
    </div>
  )
}

function VentasTotales({ r }) {
  const maximo = Math.max(...(r.por_dia || []).map((d) => d.total), 0)
  return (
    <>
      <Indicadores items={[
        ['Ventas', cantidad(r.num_ventas)],
        ['Total vendido', dinero(r.total_vendido)],
        ['Ticket promedio', dinero(r.ticket_promedio)],
        ['Venta máxima', dinero(r.venta_maxima)],
        ['Venta mínima', dinero(r.venta_minima)],
      ]} />
      <h6>Total por día ({r.por_dia?.length || 0} días con ventas)</h6>
      <div className="tabla-scroll">
        <table className="table table-sm">
          <thead className="table-light"><tr><th>Fecha</th><th className="text-end">Ventas</th><th className="text-end">Total</th><th /></tr></thead>
          <tbody>
            {(r.por_dia || []).map((d) => (
              <tr key={d.fecha}>
                <td>{fecha(`${d.fecha}T00:00:00`)}</td>
                <td className="text-end">{d.num_ventas}</td>
                <td className="text-end">{dinero(d.total)}</td>
                <td style={{ width: '35%' }}><Barra valor={d.total} maximo={maximo} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function TablaProductos({ titulo, filas, campo, formato, color }) {
  const maximo = Math.max(...filas.map((f) => f[campo]), 0)
  return (
    <div className="col-lg-6">
      <h6>{titulo}</h6>
      <table className="table table-sm">
        <thead className="table-light"><tr><th>#</th><th>Producto</th><th className="text-end">{campo === 'unidades' ? 'Unidades' : 'Ingresos'}</th><th /></tr></thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={f.producto_id}>
              <td>{i + 1}</td>
              <td>{f.nombre}<div className="small text-muted">{f.categoria}</div></td>
              <td className="text-end">{formato(f[campo])}</td>
              <td style={{ width: '25%' }}><Barra valor={f[campo]} maximo={maximo} color={color} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TopProductos({ r }) {
  return (
    <div className="row g-3">
      <TablaProductos titulo="Por unidades vendidas" filas={r.por_unidades || []} campo="unidades" formato={cantidad} color="primary" />
      <TablaProductos titulo="Por ingresos" filas={r.por_ingresos || []} campo="ingresos" formato={dinero} color="success" />
    </div>
  )
}

function PorCategoria({ r }) {
  return (
    <>
      <Indicadores items={[['Ingresos totales', dinero(r.total_ingresos)], ['Categorías', r.categorias?.length || 0]]} />
      <table className="table table-sm">
        <thead className="table-light"><tr><th>Categoría</th><th className="text-end">Unidades</th><th className="text-end">Ingresos</th><th className="text-end">%</th><th /></tr></thead>
        <tbody>
          {(r.categorias || []).map((c) => (
            <tr key={c.categoria}>
              <td>{c.categoria}</td>
              <td className="text-end">{cantidad(c.unidades)}</td>
              <td className="text-end">{dinero(c.ingresos)}</td>
              <td className="text-end">{porcentaje(c.porcentaje)}</td>
              <td style={{ width: '30%' }}><Barra valor={c.porcentaje} maximo={100} color="success" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Inventario({ r }) {
  return (
    <>
      <Indicadores items={[
        ['Productos activos', cantidad(r.total_productos)],
        ['Unidades en stock', cantidad(r.unidades_totales)],
        ['Valor del inventario', dinero(r.valor_total)],
        [`Stock ≤ ${r.umbral}`, cantidad(r.stock_bajo?.length)],
      ]} />
      <div className="row g-3">
        <div className="col-lg-6">
          <h6>Productos con stock bajo</h6>
          <div className="tabla-scroll">
            <table className="table table-sm">
              <thead className="table-light"><tr><th>Producto</th><th>Categoría</th><th className="text-end">Stock</th></tr></thead>
              <tbody>
                {(r.stock_bajo || []).map((p) => (
                  <tr key={p.codigo}>
                    <td><span className="text-mono me-2">{p.codigo}</span>{p.nombre}</td>
                    <td>{p.categoria}</td>
                    <td className="text-end"><span className={`badge text-bg-${p.stock === 0 ? 'danger' : 'warning'}`}>{p.stock}</span></td>
                  </tr>
                ))}
                {r.stock_bajo?.length === 0 && <tr><td colSpan="3" className="text-muted text-center">Ninguno</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="col-lg-6">
          <h6>Valor por categoría</h6>
          <table className="table table-sm">
            <thead className="table-light"><tr><th>Categoría</th><th className="text-end">Productos</th><th className="text-end">Unidades</th><th className="text-end">Valor</th></tr></thead>
            <tbody>
              {(r.por_categoria || []).map((c) => (
                <tr key={c.categoria}>
                  <td>{c.categoria}</td>
                  <td className="text-end">{c.productos}</td>
                  <td className="text-end">{cantidad(c.unidades)}</td>
                  <td className="text-end">{dinero(c.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

const VISTAS = {
  VENTAS_TOTALES: VentasTotales,
  TOP_PRODUCTOS: TopProductos,
  VENTAS_POR_CATEGORIA: PorCategoria,
  INVENTARIO: Inventario,
}

export default function ResultadoReporte({ tipo, resultado }) {
  if (!resultado) return <p className="text-muted mb-0">Sin resultado.</p>
  const Vista = VISTAS[tipo]
  return (
    <>
      {Vista ? <Vista r={resultado} /> : null}
      <details className="mt-3">
        <summary className="small text-muted">Ver JSON del resultado</summary>
        <pre className="bg-light p-2 rounded small mb-0" style={{ maxHeight: 250 }}>{JSON.stringify(resultado, null, 2)}</pre>
      </details>
    </>
  )
}
