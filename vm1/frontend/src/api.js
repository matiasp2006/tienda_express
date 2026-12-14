// Único cliente HTTP del frontend.
// Todas las llamadas van al API Gateway (/api/...): nunca a PostgreSQL ni a RabbitMQ.
const BASE = import.meta.env.VITE_API_URL || '/api'

function mensajeDeError(datos, status) {
  const detalle = datos?.detail
  if (Array.isArray(detalle)) {
    // Errores de validación de FastAPI (422)
    return detalle.map((e) => `${e.loc?.slice(1).join('.') || 'dato'}: ${e.msg}`).join(' · ')
  }
  return detalle || `Error ${status}`
}

async function solicitar(metodo, ruta, { params, body } = {}) {
  const url = new URL(BASE + ruta, window.location.origin)
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v)
  })

  let respuesta
  try {
    respuesta = await fetch(url, {
      method: metodo,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error('No se pudo conectar con el API Gateway')
  }

  const texto = await respuesta.text()
  let datos = null
  try {
    datos = texto ? JSON.parse(texto) : null
  } catch {
    datos = { detail: texto }
  }
  if (!respuesta.ok) throw new Error(mensajeDeError(datos, respuesta.status))
  return datos
}

export const api = {
  salud: () => solicitar('GET', '/health'),

  // ms-negocio
  productos: (params) => solicitar('GET', '/productos', { params }),
  producto: (id) => solicitar('GET', `/productos/${id}`),
  crearProducto: (datos) => solicitar('POST', '/productos', { body: datos }),
  modificarProducto: (id, datos) => solicitar('PUT', `/productos/${id}`, { body: datos }),
  eliminarProducto: (id) => solicitar('DELETE', `/productos/${id}`),
  categorias: () => solicitar('GET', '/categorias'),

  ventas: (params) => solicitar('GET', '/ventas', { params }),
  venta: (id) => solicitar('GET', `/ventas/${id}`),
  registrarVenta: (datos) => solicitar('POST', '/ventas', { body: datos }),
  anularVenta: (id) => solicitar('DELETE', `/ventas/${id}`),

  // ms-reportes
  tiposReporte: () => solicitar('GET', '/tipos'),
  reportes: (params) => solicitar('GET', '/reportes', { params }),
  reporte: (id) => solicitar('GET', `/reportes/${id}`),
  solicitarReporte: (tipo, parametros) => solicitar('POST', '/reportes', { body: { tipo, parametros } }),

  lotes: () => solicitar('GET', '/lotes'),
  lote: (id) => solicitar('GET', `/lotes/${id}`),
  crearLote: (datos) => solicitar('POST', '/lotes', { body: datos }),
}
