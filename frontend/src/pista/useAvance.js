// =====================================================================
//  Anima el avance del carro por la pista hacia la posición que
//  corresponde al estado de la ronda, siempre hacia adelante.
//  Devuelve los cm recorridos (puede pasar de una vuelta; puntoEn()
//  se encarga de dar la vuelta).
// =====================================================================
import { useEffect, useRef, useState } from 'react'
import { VUELTA, siguienteObjetivo } from './geometria.js'

// Velocidad del dibujo en cm por segundo según la orden del robot
const VELOCIDAD = { NORMAL: 35, LENTO: 14, DETENERSE: 14 }

export function useAvance(estado, orden) {
  const [avanzado, setAvanzado] = useState(null) // null = todavía no hay datos
  const actual = useRef(null)
  const objetivo = useRef(null)
  const ordenRef = useRef(orden)
  ordenRef.current = orden

  // 1. Cada vez que cambia el estado, se calcula el nuevo objetivo
  useEffect(() => {
    if (!estado) return
    if (actual.current === null) {
      // Primer dato (p. ej. se abrió la página a mitad de una ronda): el carro aparece ahí, sin animar
      const inicio = siguienteObjetivo(0, estado) % VUELTA
      actual.current = inicio
      objetivo.current = inicio
      setAvanzado(inicio)
      return
    }
    objetivo.current = siguienteObjetivo(actual.current, estado)
  }, [estado])

  // 2. Un ciclo de animación (requestAnimationFrame) mueve el carro hacia el objetivo
  useEffect(() => {
    const sinAnimacion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let anterior = performance.now()
    let id

    function cuadro(ahora) {
      const dt = Math.min((ahora - anterior) / 1000, 0.1) // segundos desde el cuadro anterior
      anterior = ahora
      if (actual.current !== null && objetivo.current !== null && actual.current < objetivo.current) {
        const falta = objetivo.current - actual.current
        let velocidad = VELOCIDAD[ordenRef.current] ?? VELOCIDAD.NORMAL
        if (falta > VUELTA / 3) velocidad *= 3 // si el dibujo se atrasó mucho, se pone al día
        const paso = sinAnimacion ? falta : Math.min(falta, velocidad * dt)
        actual.current += paso
        setAvanzado(actual.current)
      }
      id = requestAnimationFrame(cuadro)
    }

    id = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(id)
  }, [])

  return avanzado
}
