// Cálculos de la gráfica de temperatura (puros: se prueban sin navegador).
// Convierte muestras { recibido_ms, temperatura, alarma } en coordenadas SVG.

const redondear = (n) => Number(n.toFixed(1))

/**
 * @returns null si no hay muestras; si no { puntos: [{x, y, ...muestra}], ruta, yMin, yMax,
 *   ticksY: [°C], ticksX: [{ x, ms }], yUmbral, area: { x0, x1, y0, y1 } }
 */
export function prepararGrafica(muestras, { ancho, alto, margen, umbral }) {
  if (!muestras || muestras.length === 0) return null

  const temps = muestras.map((m) => m.temperatura)
  // El umbral siempre se ve: así se entiende qué tan cerca está la alarma.
  const yMin = Math.floor(Math.min(...temps, umbral) - 1)
  const yMax = Math.ceil(Math.max(...temps, umbral) + 1)
  const x0 = margen.izquierda
  const x1 = ancho - margen.derecha
  const y0 = margen.arriba
  const y1 = alto - margen.abajo

  const tIni = muestras[0].recibido_ms
  const tFin = muestras.at(-1).recibido_ms
  const xDe = (ms) => (tFin === tIni ? (x0 + x1) / 2 : x0 + ((ms - tIni) / (tFin - tIni)) * (x1 - x0))
  const yDe = (t) => y0 + ((yMax - t) / (yMax - yMin)) * (y1 - y0)

  const puntos = muestras.map((m) => ({ ...m, x: redondear(xDe(m.recibido_ms)), y: redondear(yDe(m.temperatura)) }))
  const ruta = puntos.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')

  const rango = yMax - yMin
  const paso = rango <= 6 ? 1 : rango <= 14 ? 2 : 5
  const ticksY = []
  for (let t = Math.ceil(yMin / paso) * paso; t <= yMax; t += paso) ticksY.push(t)

  // Cuatro marcas de hora repartidas en el tiempo (una sola si hay una muestra).
  const ticksX =
    tFin === tIni
      ? [{ x: redondear(xDe(tIni)), ms: tIni }]
      : [0, 1 / 3, 2 / 3, 1].map((f) => {
          const ms = tIni + f * (tFin - tIni)
          return { x: redondear(xDe(ms)), ms }
        })

  return { puntos, ruta, yMin, yMax, ticksY, ticksX, yUmbral: redondear(yDe(umbral)), area: { x0, x1, y0, y1 } }
}

/** Índice del punto con la x más cercana (para la cruz al pasar el dedo o el ratón). */
export function masCercano(puntos, x) {
  let mejor = 0
  for (let i = 1; i < puntos.length; i++) {
    if (Math.abs(puntos[i].x - x) < Math.abs(puntos[mejor].x - x)) mejor = i
  }
  return mejor
}
