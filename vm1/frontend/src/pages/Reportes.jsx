import { useEffect, useState } from 'react'

import { api } from '../api.js'
import { useAvisos } from '../components/Avisos.jsx'
import { Cargando, Encabezado, ErrorCarga, EstadoBadge, Modal, WorkerBadge } from '../components/Comunes.jsx'
import { CamposParametros, parametrosIniciales, resumenParametros } from '../components/Parametros.jsx'
import ResultadoReporte from '../components/ResultadoReporte.jsx'
import { duracion, fechaHora } from '../formato.js'
import { useDatos } from '../hooks.js'

const REFRESCO_MS = 2000

export default function Reportes() {
  const avisar = useAvisos()
  const tipos = useDatos(api.tiposReporte)
  const [tipoSel, setTipoSel] = useState('')
  const [parametros, setParametros] = useState({})
  const [enviando, setEnviando] = useState(false)
  const [filtroEstado, setFiltroEstado] = useState('')
  const [abierto, setAbierto] = useState(null) // reporte con resultado

  // Seguimiento: la lista se refresca sola cada 2 s.
  const reportes = useDatos(() => api.reportes({ limite: 50, estado: filtroEstado }), [filtroEstado], { intervalo: REFRESCO_MS })

  const tipo = tipos.datos?.find((t) => t.tipo === tipoSel)

  useEffect(() => {
    if (!tipoSel && tipos.datos?.length) setTipoSel(tipos.datos[0].tipo)
  }, [tipos.datos, tipoSel])

  useEffect(() => {
    setParametros(parametrosIniciales(tipo))
  }, [tipo])

  const solicitar = async (e) => {
    e.preventDefault()
    setEnviando(true)
    try {
      const r = await api.solicitarReporte(tipoSel, parametros)
      avisar(`Reporte solicitado (${r.estado}). Puedes seguir usando la aplicación.`, 'info')
      reportes.recargar()
    } catch (err) {
      avisar(err.message, 'error')
      reportes.recargar()
    } finally {
      setEnviando(false)
    }
  }

  const verResultado = async (id) => {
    try {
      setAbierto(await api.reporte(id))
    } catch (err) {
      avisar(err.message, 'error')
    }
  }

  const nombreTipo = (clave) => tipos.datos?.find((t) => t.tipo === clave)?.nombre || clave
  const lista = reportes.datos || []
  const enCurso = lista.filter((r) => r.estado === 'PENDIENTE' || r.estado === 'PROCESANDO').length

  return (
    <>
      <Encabezado icono="bi-bar-chart-line" titulo="Reportes"
        subtitulo="Se procesan de forma asíncrona: ms-reportes → RabbitMQ → worker1 / worker2" />

      <div className="row g-3">
        <div className="col-xl-4">
          <div className="card"><div className="card-body">
            <h5 className="card-title">Solicitar reporte</h5>
            <ErrorCarga error={tipos.error} onReintentar={tipos.recargar} />
            {tipos.cargando && !tipos.datos ? <Cargando /> : (
              <form onSubmit={solicitar}>
                <div className="mb-2">
                  <label className="form-label small mb-1">Tipo de reporte</label>
                  <select className="form-select" value={tipoSel} onChange={(e) => setTipoSel(e.target.value)}>
                    {(tipos.datos || []).map((t) => <option key={t.tipo} value={t.tipo}>{t.nombre}</option>)}
                  </select>
                  {tipo && <div className="form-text">{tipo.descripcion}</div>}
                </div>
                <div className="mb-3">
                  <CamposParametros tipo={tipo} valores={parametros} onCambiar={setParametros} />
                </div>
                <button className="btn btn-primary w-100" type="submit" disabled={enviando || !tipo}>
                  {enviando ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="bi bi-send me-1" />}
                  Solicitar
                </button>
              </form>
            )}
          </div></div>
        </div>

        <div className="col-xl-8">
          <div className="card"><div className="card-body">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
              <h5 className="card-title mb-0">
                Seguimiento
                {enCurso > 0 && <span className="badge text-bg-warning ms-2">{enCurso} en curso</span>}
              </h5>
              <div className="d-flex align-items-center gap-2">
                <small className="text-muted"><i className="bi bi-arrow-repeat me-1" />cada 2 s</small>
                <select className="form-select form-select-sm" style={{ width: 160 }} value={filtroEstado}
                  onChange={(e) => setFiltroEstado(e.target.value)}>
                  <option value="">Todos los estados</option>
                  <option>PENDIENTE</option><option>PROCESANDO</option><option>FINALIZADO</option><option>ERROR</option>
                </select>
              </div>
            </div>
            <ErrorCarga error={reportes.error} />
            {reportes.cargando && !reportes.datos ? <Cargando /> : (
              <div className="table-responsive">
                <table className="table table-hover table-sm">
                  <thead className="table-light">
                    <tr><th>Solicitado</th><th>Tipo</th><th>Estado</th><th>Worker</th><th className="text-end">Duración</th><th /></tr>
                  </thead>
                  <tbody>
                    {lista.map((r) => (
                      <tr key={r.id}>
                        <td className="small">{fechaHora(r.creado_en)}</td>
                        <td>
                          {nombreTipo(r.tipo)}
                          <div className="small text-muted">{resumenParametros(r.parametros)}</div>
                          {r.error && <div className="small text-danger">{r.error}</div>}
                        </td>
                        <td><EstadoBadge estado={r.estado} /></td>
                        <td><WorkerBadge worker={r.worker} /></td>
                        <td className="text-end small">{duracion(r.duracion_ms)}</td>
                        <td className="text-end">
                          <button className="btn btn-sm btn-outline-primary" disabled={r.estado !== 'FINALIZADO'}
                            onClick={() => verResultado(r.id)}>
                            <i className="bi bi-eye me-1" />Ver
                          </button>
                        </td>
                      </tr>
                    ))}
                    {lista.length === 0 && (
                      <tr><td colSpan="6" className="text-center text-muted py-4">Todavía no hay reportes</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div></div>
        </div>
      </div>

      <Modal titulo={abierto ? nombreTipo(abierto.tipo) : ''} abierto={!!abierto} onCerrar={() => setAbierto(null)} tamano="modal-xl">
        {abierto && (
          <>
            <div className="d-flex flex-wrap gap-3 small text-muted mb-3">
              <span><i className="bi bi-sliders me-1" />{resumenParametros(abierto.parametros)}</span>
              <span>Procesado por <WorkerBadge worker={abierto.worker} /></span>
              <span><i className="bi bi-play me-1" />{fechaHora(abierto.inicio)}</span>
              <span><i className="bi bi-stop me-1" />{fechaHora(abierto.fin)}</span>
              <span><i className="bi bi-stopwatch me-1" />{duracion(abierto.duracion_ms)}</span>
            </div>
            <ResultadoReporte tipo={abierto.tipo} resultado={abierto.resultado} />
          </>
        )}
      </Modal>
    </>
  )
}
