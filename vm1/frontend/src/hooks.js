import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Carga datos con una función async y los vuelve a pedir cuando cambian las dependencias.
 * Si se indica `intervalo` (ms), refresca periódicamente (seguimiento de reportes).
 */
export function useDatos(cargar, dependencias = [], { intervalo } = {}) {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)
  const [cargando, setCargando] = useState(true)
  const cargarRef = useRef(cargar)
  cargarRef.current = cargar

  const recargar = useCallback(async () => {
    try {
      const resultado = await cargarRef.current()
      setDatos(resultado)
      setError(null)
    } catch (e) {
      setError(e.message)
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    setCargando(true)
    recargar()
    if (!intervalo) return undefined
    const id = setInterval(recargar, intervalo)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencias, intervalo])

  return { datos, error, cargando, recargar }
}
