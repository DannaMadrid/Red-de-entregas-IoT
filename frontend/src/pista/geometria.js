// =====================================================================
//  Geometría de la maqueta (en centímetros, igual que la cartulina).
//  Origen: esquina superior izquierda; x hacia la derecha, y hacia abajo.
//  Medidas del documento de la maqueta: pliego 100 x 70, rectángulo de
//  80 x 50 con curvas de R = 18, sentido HORARIO.
//
//  Si en la maqueta real algo quedó en otro lugar, se ajusta SOLO aquí.
//  Funciones puras (sin React ni navegador): se prueban con
//    node --test src/pista/geometria.test.js
// =====================================================================

export const ANCHO = 100
export const ALTO = 70
export const R = 18

// Tramos de la línea en sentido horario, empezando en la parada de la
// bodega (50, 10). Cada tramo es una recta o un cuarto de círculo.
const CUARTO = (Math.PI * R) / 2 // largo de una curva ≈ 28,27 cm
const TRAMOS = [
  { tipo: 'recta', desde: [50, 10], hasta: [72, 10] },                 // arriba, hacia la derecha
  { tipo: 'curva', centro: [72, 28], anguloInicial: -90 },             // esquina superior derecha
  { tipo: 'recta', desde: [90, 28], hasta: [90, 42] },                 // lado derecho, hacia abajo
  { tipo: 'curva', centro: [72, 42], anguloInicial: 0 },               // esquina inferior derecha
  { tipo: 'recta', desde: [72, 60], hasta: [28, 60] },                 // abajo, hacia la izquierda
  { tipo: 'curva', centro: [28, 42], anguloInicial: 90 },              // esquina inferior izquierda
  { tipo: 'recta', desde: [10, 42], hasta: [10, 28] },                 // lado izquierdo, hacia arriba
  { tipo: 'curva', centro: [28, 28], anguloInicial: 180 },             // esquina superior izquierda
  { tipo: 'recta', desde: [28, 10], hasta: [50, 10] },                 // arriba, vuelve a la bodega
].map((t) => ({
  ...t,
  largo: t.tipo === 'curva' ? CUARTO : Math.hypot(t.hasta[0] - t.desde[0], t.hasta[1] - t.desde[1]),
}))

/** Largo de una vuelta completa (≈ 229 cm). */
export const VUELTA = TRAMOS.reduce((suma, t) => suma + t.largo, 0)

/** Trazo SVG de la línea (para dibujarla). */
export const TRAZO =
  'M 50 10 H 72 A 18 18 0 0 1 90 28 V 42 A 18 18 0 0 1 72 60 H 28 ' +
  'A 18 18 0 0 1 10 42 V 28 A 18 18 0 0 1 28 10 Z'

/**
 * Punto de la línea a `s` cm de la parada de la bodega, avanzando en
 * sentido horario. Devuelve { x, y, angulo } (angulo en grados, hacia
 * donde mira el carro: 0 = derecha, 90 = abajo).
 */
export function puntoEn(s) {
  let resto = ((s % VUELTA) + VUELTA) % VUELTA
  for (const t of TRAMOS) {
    if (resto <= t.largo) {
      const f = resto / t.largo
      if (t.tipo === 'recta') {
        const [x0, y0] = t.desde
        const [x1, y1] = t.hasta
        return {
          x: x0 + (x1 - x0) * f,
          y: y0 + (y1 - y0) * f,
          angulo: (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI,
        }
      }
      const grados = t.anguloInicial + 90 * f // horario en pantalla = ángulo creciente
      const rad = (grados * Math.PI) / 180
      return { x: t.centro[0] + R * Math.cos(rad), y: t.centro[1] + R * Math.sin(rad), angulo: grados + 90 }
    }
    resto -= t.largo
  }
  return { x: 50, y: 10, angulo: 0 }
}

// Distancias (cm desde la parada de la bodega) de lo que hay en la pista.
// La recta de abajo (donde está la estación A) empieza en (72, 60) y va hacia la izquierda.
const INICIO_ABAJO = 22 + CUARTO + 14 + CUARTO // ≈ 92,5 cm
const enRectaDeAbajo = (x) => INICIO_ABAJO + (72 - x)

// Montaje actual (2026-11-30): UNA sola estación (A), sin fotoceldas ni display.
// El ultrasónico de A está DE LADO, frente a la parada: detecta el carro cuando
// pasa junto a él, y si se queda ahí 0,5 s el ESP32 marca la llegada.
export const LUGARES = {
  bodega: 0,                          // parada frente a la barrera, en (50, 10)
  barrera: 10,                        // el brazo cruza la línea en x = 60
  lluviaDesde: 22 + CUARTO,           // lado derecho de la pista: zona de "carretera mojada"
  lluviaHasta: 22 + CUARTO + 14,
  paradaA: enRectaDeAbajo(50),        // (50, 60): centro de la recta de abajo
  ultrasonicoA: enRectaDeAbajo(50),   // de lado, frente a la parada
}

// Tramo de regreso: recta de arriba, antes de la barrera
const REGRESO = VUELTA - 12

/**
 * A dónde debe ir el carro en el dibujo según el estado de la ronda.
 * El sistema NO mide la posición exacta del carro: es una posición
 * representativa de cada tramo, para que se entienda la ronda.
 */
export const OBJETIVO_POR_ESTADO = {
  EN_BODEGA: VUELTA,                         // completa la vuelta hasta la parada de la bodega (= 0)
  SALIDA_AUTORIZADA: INICIO_ABAJO - 6,       // pasó la barrera y la zona de lluvia, rumbo a A
  APROXIMANDO_A: enRectaDeAbajo(54),         // empieza a pasar junto al ultrasónico A
  EN_ESTACION_A: LUGARES.paradaA,            // detenido frente al ultrasónico
  ENTREGADO_A: REGRESO,                      // entregó: vuelve por la izquierda y arriba hacia la bodega
  // La estación B ya no existe; si llegan estos estados (p. ej. del simulador),
  // el carro sigue en el tramo de regreso.
  APROXIMANDO_B: REGRESO,
  EN_ESTACION_B: REGRESO,
  ENTREGADO_B: REGRESO,
}

/**
 * Siguiente objetivo, siempre HACIA ADELANTE (el carro nunca retrocede):
 * si el punto del estado ya quedó atrás en esta vuelta, es el de la
 * vuelta siguiente.
 *   avanzado: cm recorridos en total (puede pasar de una vuelta)
 */
export function siguienteObjetivo(avanzado, estado) {
  const enVuelta = OBJETIVO_POR_ESTADO[estado]
  if (enVuelta === undefined) return avanzado // estado desconocido: el carro se queda quieto
  const inicioVuelta = Math.floor(avanzado / VUELTA) * VUELTA
  // Ya está parado en la bodega (inicio exacto de una vuelta): se queda ahí
  if (estado === 'EN_BODEGA' && avanzado - inicioVuelta < 0.01) return inicioVuelta
  let objetivo = inicioVuelta + enVuelta
  if (objetivo < avanzado - 0.01) objetivo += VUELTA
  return objetivo
}

// Estados en los que el paquete de A ya se entregó (igual que entregasHechas() >= 1 del firmware).
const A_ENTREGADO = ['ENTREGADO_A', 'APROXIMANDO_B', 'EN_ESTACION_B', 'ENTREGADO_B']

/** ¿Ya se entregó el paquete de la estación A en esta ronda? */
export function entregadoA(estado) {
  return A_ENTREGADO.includes(estado)
}

/** Color del LED de la estación A (igual que ledA() del firmware). */
export function led(estado) {
  if (estado === 'EN_BODEGA') return 'APAGADO'
  return entregadoA(estado) ? 'VERDE' : 'ROJO'
}

/** La barrera está arriba solo en SALIDA_AUTORIZADA (barreraArriba() del firmware). */
export function barreraArriba(estado) {
  return estado === 'SALIDA_AUTORIZADA'
}
