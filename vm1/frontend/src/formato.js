const numero = new Intl.NumberFormat('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const entero = new Intl.NumberFormat('es')

export const dinero = (valor) => (valor == null ? '—' : `$ ${numero.format(valor)}`)
export const cantidad = (valor) => (valor == null ? '—' : entero.format(valor))
export const porcentaje = (valor) => (valor == null ? '—' : `${numero.format(valor)} %`)

export const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es') : '—')
export const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es') : '—')

export const duracion = (ms) => {
  if (ms == null) return '—'
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`
}

// Fecha local en formato AAAA-MM-DD (para <input type="date">)
export const hoyISO = (diasAtras = 0) => {
  const d = new Date()
  d.setDate(d.getDate() - diasAtras)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}
