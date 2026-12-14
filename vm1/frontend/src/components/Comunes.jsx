// Componentes pequeños reutilizables.

export function Modal({ titulo, abierto, onCerrar, children, pie, tamano = '' }) {
  if (!abierto) return null
  return (
    <>
      <div className="modal d-block" tabIndex="-1" onClick={onCerrar}>
        <div className={`modal-dialog modal-dialog-scrollable ${tamano}`} onClick={(e) => e.stopPropagation()}>
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title">{titulo}</h5>
              <button type="button" className="btn-close" onClick={onCerrar} />
            </div>
            <div className="modal-body">{children}</div>
            {pie && <div className="modal-footer">{pie}</div>}
          </div>
        </div>
      </div>
      <div className="modal-backdrop show" />
    </>
  )
}

export function Confirmar({ abierto, titulo, mensaje, textoBoton = 'Confirmar', ocupado, onConfirmar, onCerrar }) {
  return (
    <Modal
      titulo={titulo}
      abierto={abierto}
      onCerrar={onCerrar}
      pie={
        <>
          <button className="btn btn-secondary" onClick={onCerrar} disabled={ocupado}>Cancelar</button>
          <button className="btn btn-danger" onClick={onConfirmar} disabled={ocupado}>
            {ocupado && <span className="spinner-border spinner-border-sm me-2" />}
            {textoBoton}
          </button>
        </>
      }
    >
      <p className="mb-0">{mensaje}</p>
    </Modal>
  )
}

const COLORES_ESTADO = {
  PENDIENTE: 'secondary',
  PROCESANDO: 'warning',
  FINALIZADO: 'success',
  ERROR: 'danger',
  REGISTRADA: 'success',
  ANULADA: 'danger',
}

export function EstadoBadge({ estado }) {
  return (
    <span className={`badge text-bg-${COLORES_ESTADO[estado] || 'light'}`}>
      {estado === 'PROCESANDO' && <span className="spinner-grow spinner-grow-sm me-1" style={{ width: '.6rem', height: '.6rem' }} />}
      {estado}
    </span>
  )
}

export function WorkerBadge({ worker }) {
  if (!worker) return <span className="text-muted">—</span>
  const color = worker.endsWith('1') ? 'primary' : worker.endsWith('2') ? 'info' : 'dark'
  return (
    <span className={`badge rounded-pill text-bg-${color}`}>
      <i className="bi bi-cpu me-1" />
      {worker}
    </span>
  )
}

export function Cargando({ texto = 'Cargando...' }) {
  return (
    <div className="text-center text-muted py-4">
      <span className="spinner-border spinner-border-sm me-2" />
      {texto}
    </div>
  )
}

export function ErrorCarga({ error, onReintentar }) {
  if (!error) return null
  return (
    <div className="alert alert-danger d-flex align-items-center justify-content-between">
      <span><i className="bi bi-exclamation-triangle me-2" />{error}</span>
      {onReintentar && <button className="btn btn-sm btn-outline-danger" onClick={onReintentar}>Reintentar</button>}
    </div>
  )
}

export function Paginacion({ pagina, tamano, total, onCambiar }) {
  const paginas = Math.max(1, Math.ceil(total / tamano))
  return (
    <div className="d-flex justify-content-between align-items-center">
      <small className="text-muted">{total} registro(s) · página {pagina} de {paginas}</small>
      <div className="btn-group btn-group-sm">
        <button className="btn btn-outline-secondary" disabled={pagina <= 1} onClick={() => onCambiar(pagina - 1)}>
          <i className="bi bi-chevron-left" /> Anterior
        </button>
        <button className="btn btn-outline-secondary" disabled={pagina >= paginas} onClick={() => onCambiar(pagina + 1)}>
          Siguiente <i className="bi bi-chevron-right" />
        </button>
      </div>
    </div>
  )
}

export function Encabezado({ icono, titulo, subtitulo, children }) {
  return (
    <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
      <div>
        <h2 className="h4 mb-0"><i className={`bi ${icono} me-2 text-primary`} />{titulo}</h2>
        {subtitulo && <small className="text-muted">{subtitulo}</small>}
      </div>
      <div className="d-flex gap-2">{children}</div>
    </div>
  )
}
