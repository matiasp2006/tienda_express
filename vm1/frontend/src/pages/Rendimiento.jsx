import { useEffect, useState } from 'react'

import { api } from '../api.js'
import { useAvisos } from '../components/Avisos.jsx'
import { Cargando, Encabezado, ErrorCarga, EstadoBadge, Modal, WorkerBadge } from '../components/Comunes.jsx'
import { CamposParametros, parametrosIniciales, resumenParametros } from '../components/Parametros.jsx'
import { duracion, fechaHora } from '../formato.js'
import { useDatos } from '../hooks.js'

// Prueba obligatoria del enunciado (§7): procesar al menos 10 tareas con 1 Worker y con 2 Workers
// y comparar el tiempo total.

function Progreso({ lote }) {
  const hechos = lote.finalizados + lote.errores
  const pct = lote.cantidad ? Math.round((hechos / lote.cantidad) * 100) : 0
  return (
    <div className="progress" style={{ height: 18 }}>
      <div className={`progress-bar ${lote.completo ? 'bg-success' : 'progress-bar-striped progress-bar-animated'}`} style={{ width: `${pct}%` }}>
        {hechos}/{lote.cantidad}
      </div>
    </div>
  )
}

// Solo tiene sentido comparar lotes con el mismo trabajo: misma cantidad de tareas y mismo tipo de reporte.
function agruparLotes(lotes) {
  const grupos = new Map()
  for (const l of lotes) {
    if (!l.completo || l.tiempo_total_s == null) continue
    const clave = `${l.cantidad}|${l.tipo}`
    if (!grupos.has(clave)) grupos.set(clave, { cantidad: l.cantidad, tipo: l.tipo, lotes: [] })
    grupos.get(clave).lotes.push(l)
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, lotes: g.lotes.sort((a, b) => b.tiempo_total_s - a.tiempo_total_s) }))
    .sort((a, b) => a.cantidad - b.cantidad || a.tipo.localeCompare(b.tipo))
}

function GrupoComparacion({ grupo }) {
  const masLento = grupo.lotes[0]
  return (
    <div className="mb-3">
      <h6 className="small fw-bold mb-2">
        {grupo.cantidad} tareas <span className="text-muted fw-normal">· {grupo.tipo}</span>
      </h6>
      {grupo.lotes.map((l) => {
        const workers = Object.keys(l.por_worker).length
        return (
          <div key={l.id} className="mb-2">
            <div className="d-flex justify-content-between small">
              <span>{l.descripcion} <span className="text-muted">({workers} worker/s)</span></span>
              <span className="fw-semibold">
                {l.tiempo_total_s.toFixed(2)} s
                {l.id === masLento.id
                  ? grupo.lotes.length > 1 && <span className="text-muted fw-normal ms-2">referencia</span>
                  : <span className="text-success ms-2">×{(masLento.tiempo_total_s / l.tiempo_total_s).toFixed(2)} más rápido</span>}
              </span>
            </div>
            <div className="barra-fondo" style={{ height: '1rem' }}>
              <div className={`barra ${workers > 1 ? 'bg-success' : 'bg-primary'}`}
                style={{ width: `${(l.tiempo_total_s / masLento.tiempo_total_s) * 100}%` }} />
            </div>
          </div>
        )
      })}
      {grupo.lotes.length === 1 && (
        <p className="small text-muted mb-0">Lanza otro lote de {grupo.cantidad} tareas del mismo tipo para comparar.</p>
      )}
    </div>
  )
}

function Comparacion({ lotes }) {
  const grupos = agruparLotes(lotes)
  if (!grupos.some((g) => g.lotes.length > 1)) {
    return (
      <p className="text-muted small mb-0">
        Cuando haya al menos 2 lotes terminados con la misma cantidad de tareas y el mismo tipo se comparan aquí.
      </p>
    )
  }
  return (
    <>
      {grupos.map((g) => <GrupoComparacion key={`${g.cantidad}|${g.tipo}`} grupo={g} />)}
      <p className="small text-muted mt-2 mb-0">
        Solo se comparan lotes con la misma cantidad de tareas y el mismo tipo de reporte.
        Speedup = tiempo del lote más lento del grupo ÷ tiempo del lote. Con 2 Workers no siempre se llega a ×2:
        dependen de las 2 vCPU de VM2 y comparten ms-negocio y PostgreSQL en VM1.
      </p>
    </>
  )
}

export default function Rendimiento() {
  const avisar = useAvisos()
  const tipos = useDatos(api.tiposReporte)
  const lotes = useDatos(api.lotes, [], { intervalo: 2000 })
  const [form, setForm] = useState({ descripcion: '10 tareas - 2 workers', cantidad: 10, tipo: 'VENTAS_TOTALES' })
  const [parametros, setParametros] = useState({})
  const [enviando, setEnviando] = useState(false)
  const [detalle, setDetalle] = useState(null)

  const tipo = tipos.datos?.find((t) => t.tipo === form.tipo)
  useEffect(() => setParametros(parametrosIniciales(tipo)), [tipo])

  const lanzar = async (e) => {
    e.preventDefault()
    setEnviando(true)
    try {
      const lote = await api.crearLote({ ...form, cantidad: Number(form.cantidad), parametros })
      avisar(`Lote "${lote.descripcion}" publicado: ${lote.cantidad} tareas en la cola`, 'info')
      lotes.recargar()
    } catch (err) {
      avisar(err.message, 'error')
    } finally {
      setEnviando(false)
    }
  }

  const verLote = async (id) => {
    try {
      setDetalle(await api.lote(id))
    } catch (err) {
      avisar(err.message, 'error')
    }
  }

  // El detalle abierto se refresca mientras el lote no termina.
  useEffect(() => {
    if (!detalle || detalle.completo) return undefined
    const id = setInterval(async () => setDetalle(await api.lote(detalle.id).catch(() => detalle)), 2000)
    return () => clearInterval(id)
  }, [detalle])

  return (
    <>
      <Encabezado icono="bi-speedometer2" titulo="Prueba de rendimiento"
        subtitulo="Lanza N reportes iguales a la cola y mide cuánto tardan en terminar todos" />

      <div className="row g-3">
        <div className="col-xl-4">
          <div className="card mb-3"><div className="card-body">
            <h5 className="card-title">Lanzar lote</h5>
            <form onSubmit={lanzar}>
              <div className="mb-2">
                <label className="form-label small mb-1">Descripción</label>
                <input className="form-control" required maxLength={100} value={form.descripcion}
                  onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
              </div>
              <div className="row g-2 mb-2">
                <div className="col-4">
                  <label className="form-label small mb-1">Tareas</label>
                  <input type="number" className="form-control" min="1" max="100" required value={form.cantidad}
                    onChange={(e) => setForm({ ...form, cantidad: e.target.value })} />
                </div>
                <div className="col-8">
                  <label className="form-label small mb-1">Tipo de reporte</label>
                  <select className="form-select" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                    {(tipos.datos || []).map((t) => <option key={t.tipo} value={t.tipo}>{t.nombre}</option>)}
                  </select>
                </div>
              </div>
              <div className="mb-3"><CamposParametros tipo={tipo} valores={parametros} onCambiar={setParametros} /></div>
              <button className="btn btn-primary w-100" disabled={enviando || !tipo}>
                {enviando ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="bi bi-rocket-takeoff me-1" />}
                Lanzar {form.cantidad} tareas
              </button>
            </form>
          </div></div>

          <div className="card"><div className="card-body small">
            <h6><i className="bi bi-terminal me-1" />Cómo hacer la comparación (en VM2)</h6>
            <ol className="ps-3 mb-0">
              <li>Detener un Worker: <code>docker compose stop worker2</code></li>
              <li>Lanzar un lote «10 tareas - 1 worker» y esperar a que termine.</li>
              <li>Volver a encenderlo: <code>docker compose start worker2</code></li>
              <li>Lanzar el mismo lote como «10 tareas - 2 workers».</li>
              <li>Comparar los tiempos en el panel de la derecha.</li>
            </ol>
          </div></div>
        </div>

        <div className="col-xl-8">
          <div className="card mb-3"><div className="card-body">
            <h5 className="card-title">Comparación de tiempos</h5>
            <Comparacion lotes={lotes.datos || []} />
          </div></div>

          <div className="card"><div className="card-body">
            <h5 className="card-title">Lotes <small className="text-muted fs-6"><i className="bi bi-arrow-repeat ms-2 me-1" />cada 2 s</small></h5>
            <ErrorCarga error={lotes.error} />
            {lotes.cargando && !lotes.datos ? <Cargando /> : (
              <div className="table-responsive">
                <table className="table table-hover table-sm">
                  <thead className="table-light">
                    <tr><th>Lote</th><th style={{ width: 160 }}>Progreso</th><th>Por worker</th>
                      <th className="text-end">Tiempo total</th><th className="text-end">Prom./tarea</th><th /></tr>
                  </thead>
                  <tbody>
                    {(lotes.datos || []).map((l) => (
                      <tr key={l.id}>
                        <td>{l.descripcion}<div className="small text-muted">{l.tipo} · {fechaHora(l.creado_en)}</div></td>
                        <td><Progreso lote={l} />{l.errores > 0 && <small className="text-danger">{l.errores} con error</small>}</td>
                        <td>
                          {Object.entries(l.por_worker).map(([w, n]) => (
                            <span key={w} className="me-1"><WorkerBadge worker={w} /> {n}</span>
                          ))}
                        </td>
                        <td className="text-end fw-semibold">{l.tiempo_total_s != null ? `${l.tiempo_total_s.toFixed(2)} s` : '—'}</td>
                        <td className="text-end small">{duracion(l.duracion_promedio_ms && Math.round(l.duracion_promedio_ms))}</td>
                        <td className="text-end">
                          <button className="btn btn-sm btn-outline-primary" onClick={() => verLote(l.id)}><i className="bi bi-list-ul" /></button>
                        </td>
                      </tr>
                    ))}
                    {lotes.datos?.length === 0 && (
                      <tr><td colSpan="6" className="text-center text-muted py-4">Todavía no hay lotes</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div></div>
        </div>
      </div>

      <Modal titulo={`Lote: ${detalle?.descripcion}`} abierto={!!detalle} onCerrar={() => setDetalle(null)} tamano="modal-xl">
        {detalle && (
          <>
            <p className="small text-muted">{detalle.tipo} · {resumenParametros(detalle.reportes[0]?.parametros)}</p>
            <table className="table table-sm">
              <thead className="table-light">
                <tr><th>#</th><th>Estado</th><th>Worker</th><th>Inicio</th><th>Fin</th><th className="text-end">Duración</th></tr>
              </thead>
              <tbody>
                {detalle.reportes.map((r, i) => (
                  <tr key={r.id}>
                    <td>{i + 1}</td>
                    <td><EstadoBadge estado={r.estado} /></td>
                    <td><WorkerBadge worker={r.worker} /></td>
                    <td className="small">{r.inicio ? new Date(r.inicio).toLocaleTimeString('es') : '—'}</td>
                    <td className="small">{r.fin ? new Date(r.fin).toLocaleTimeString('es') : '—'}</td>
                    <td className="text-end small">{duracion(r.duracion_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Modal>
    </>
  )
}
