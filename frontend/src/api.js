// Consulta una ruta del servidor (/api/...) y, si se pide, la repite cada cierto tiempo.
// Devuelve { datos, error, cargando }. Si una consulta repetida falla, se conservan los
// datos anteriores. Al cambiar de ruta no se muestran los datos de la ruta anterior.
import { useEffect, useState } from 'react'

export function useConsulta(ruta, cadaMs = null) {
  // Una sola pieza de estado, con la ruta a la que pertenece la respuesta.
  const [resultado, setResultado] = useState({ ruta: null, datos: null, error: null })

  useEffect(() => {
    let activo = true
    async function consultar() {
      try {
        const respuesta = await fetch(ruta)
        const json = await respuesta.json().catch(() => null)
        if (!respuesta.ok) throw new Error(json?.error ?? `HTTP ${respuesta.status}`)
        if (activo) setResultado({ ruta, datos: json, error: null })
      } catch (e) {
        const error = e.message === 'Failed to fetch' ? 'Sin conexión con el servidor' : e.message
        if (activo) setResultado((r) => ({ ruta, datos: r.ruta === ruta ? r.datos : null, error }))
      }
    }
    consultar()
    const id = cadaMs ? setInterval(consultar, cadaMs) : null
    return () => {
      activo = false
      if (id) clearInterval(id)
    }
  }, [ruta, cadaMs])

  const esDeEstaRuta = resultado.ruta === ruta
  return {
    datos: esDeEstaRuta ? resultado.datos : null,
    error: esDeEstaRuta ? resultado.error : null,
    cargando: !esDeEstaRuta,
  }
}
