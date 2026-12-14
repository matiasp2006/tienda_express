import { createContext, useCallback, useContext, useState } from 'react'

// Mensajes de confirmación o error (toasts de Bootstrap) disponibles en toda la app.
const AvisosContext = createContext(() => {})

export function useAvisos() {
  return useContext(AvisosContext)
}

const ESTILOS = {
  exito: { clase: 'text-bg-success', icono: 'bi-check-circle' },
  error: { clase: 'text-bg-danger', icono: 'bi-exclamation-triangle' },
  info: { clase: 'text-bg-primary', icono: 'bi-info-circle' },
}

export function AvisosProvider({ children }) {
  const [avisos, setAvisos] = useState([])

  const quitar = useCallback((id) => setAvisos((lista) => lista.filter((a) => a.id !== id)), [])

  const avisar = useCallback(
    (texto, tipo = 'exito') => {
      const id = Date.now() + Math.random()
      setAvisos((lista) => [...lista, { id, texto, tipo }])
      setTimeout(() => quitar(id), tipo === 'error' ? 7000 : 4000)
    },
    [quitar],
  )

  return (
    <AvisosContext.Provider value={avisar}>
      {children}
      <div className="toast-container position-fixed top-0 end-0 p-3" style={{ zIndex: 2000 }}>
        {avisos.map((a) => (
          <div key={a.id} className={`toast show align-items-center border-0 ${ESTILOS[a.tipo].clase}`} role="alert">
            <div className="d-flex">
              <div className="toast-body">
                <i className={`bi ${ESTILOS[a.tipo].icono} me-2`} />
                {a.texto}
              </div>
              <button type="button" className="btn-close btn-close-white me-2 m-auto" onClick={() => quitar(a.id)} />
            </div>
          </div>
        ))}
      </div>
    </AvisosContext.Provider>
  )
}
