// Pestaña actual según la dirección (#/vivo, #/historial, #/metricas, #/sistema).
// Sin librería de rutas: el hash funciona igual en el computador y en el celular
// y al recargar la página no se pierde la pestaña.
import { useEffect, useState } from 'react'
import { rutaDesdeHash } from './formato.js'

export function useRuta() {
  const [ruta, setRuta] = useState(() => rutaDesdeHash(window.location.hash))
  useEffect(() => {
    const alCambiar = () => setRuta(rutaDesdeHash(window.location.hash))
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  return ruta
}
