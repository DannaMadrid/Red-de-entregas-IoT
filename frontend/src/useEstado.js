// =====================================================================
//  Hook que pregunta al servidor cada segundo: GET /api/estado
//  (el mismo dato que ven el ESP32 y el robot; ver backend/README.md).
//
//  Devuelve:
//    datos       la última respuesta buena (se conserva si luego falla)
//    error       texto si la última consulta falló, si no null
//    actualizado hora (ms) de la última respuesta buena
// =====================================================================
import { useEffect, useState } from 'react'

export const PERIODO_MS = 1000

export function useEstado() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)
  const [actualizado, setActualizado] = useState(null)

  useEffect(() => {
    let activo = true // evita actualizar el estado si el componente ya se desmontó

    async function consultar() {
      try {
        const respuesta = await fetch('/api/estado')
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`)
        const json = await respuesta.json()
        if (!activo) return
        setDatos(json)
        setError(null)
        setActualizado(Date.now())
      } catch {
        if (activo) setError('Sin conexión con el servidor (¿está corriendo npm start en backend/?)')
      }
    }

    consultar()
    const id = setInterval(consultar, PERIODO_MS)
    return () => {
      activo = false
      clearInterval(id)
    }
  }, [])

  return { datos, error, actualizado }
}
