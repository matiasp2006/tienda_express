import { createContext, useContext } from 'react'

import { api } from './api.js'
import { useDatos } from './hooks.js'

// Estado de la arquitectura (GET /api/health), pedido una sola vez cada 5 s
// y compartido por el menú lateral y el panel principal.
const SaludContexto = createContext(null)

export function SaludProvider({ children }) {
  const salud = useDatos(api.salud, [], { intervalo: 5000 })
  return <SaludContexto.Provider value={salud}>{children}</SaludContexto.Provider>
}

export function useSalud() {
  const salud = useContext(SaludContexto)
  const servicios = salud.datos?.servicios
  const negocio = servicios?.['ms-negocio']
  const reportes = servicios?.['ms-reportes']
  const rabbit = reportes?.detalle?.rabbitmq
  const rabbitOk = rabbit && typeof rabbit === 'object'
  return {
    ...salud,
    gateway: salud.datos ? 'ok' : salud.error ? 'caido' : null,
    negocio: negocio?.estado ?? (salud.error ? 'caido' : null),
    bdNegocio: negocio?.detalle?.bd,
    reportes: reportes?.estado ?? (salud.error ? 'caido' : null),
    bdReportes: reportes?.detalle?.bd,
    rabbitmq: rabbitOk ? 'ok' : reportes ? 'caido' : null,
    cola: rabbitOk ? rabbit.cola : null,
    enEspera: rabbitOk ? rabbit.mensajes_en_espera : null,
    workers: rabbitOk ? rabbit.workers_conectados : null,
    urlReportes: reportes?.url,
  }
}
