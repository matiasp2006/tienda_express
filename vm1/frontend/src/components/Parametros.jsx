import { hoyISO } from '../formato.js'

// Valores iniciales de los parámetros de un tipo de reporte (según GET /api/tipos).
export function parametrosIniciales(tipo) {
  const valores = {}
  for (const p of tipo?.parametros || []) {
    if (p.nombre === 'desde') valores.desde = hoyISO(365)
    else if (p.nombre === 'hasta') valores.hasta = hoyISO()
    else if (p.defecto !== undefined) valores[p.nombre] = p.defecto
  }
  return valores
}

// Campos del formulario generados a partir de la descripción del tipo de reporte.
export function CamposParametros({ tipo, valores, onCambiar }) {
  if (!tipo) return null
  return (
    <div className="row g-2">
      {tipo.parametros.map((p) => (
        <div className="col-sm-6" key={p.nombre}>
          <label className="form-label small mb-1 text-capitalize">{p.nombre}</label>
          <input
            className="form-control"
            type={p.tipo === 'fecha' ? 'date' : 'number'}
            min={p.min}
            max={p.max}
            step={p.tipo === 'entero' ? 1 : undefined}
            value={valores[p.nombre] ?? ''}
            onChange={(e) => onCambiar({ ...valores, [p.nombre]: p.tipo === 'entero' ? Number(e.target.value) : e.target.value })}
            required
            title={p.descripcion}
          />
        </div>
      ))}
    </div>
  )
}

export function resumenParametros(parametros) {
  return Object.entries(parametros || {})
    .map(([k, v]) => `${k}: ${v}`)
    .join(' · ')
}
