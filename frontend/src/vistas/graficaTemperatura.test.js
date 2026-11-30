// Pruebas de los cálculos de la gráfica de temperatura (sin navegador).
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { prepararGrafica } from './graficaTemperatura.js'

const M = (s, t, alarma = false) => ({ recibido_ms: s * 1000, temperatura: t, alarma })
const CAJA = { ancho: 600, alto: 200, margen: { arriba: 10, derecha: 10, abajo: 30, izquierda: 40 } }

test('sin muestras: null (la vista muestra un mensaje)', () => {
  assert.equal(prepararGrafica([], { ...CAJA, umbral: 30 }), null)
})

test('el eje Y incluye siempre el umbral y redondea a grados enteros con margen', () => {
  const g = prepararGrafica([M(0, 24.2), M(30, 25.1)], { ...CAJA, umbral: 30 })
  assert.equal(g.yMin, 23)
  assert.equal(g.yMax, 31)
  assert.ok(g.ticksY.includes(24) && g.ticksY.includes(30))
})

test('la primera muestra va al borde izquierdo y la última al derecho; más calor = más arriba', () => {
  const g = prepararGrafica([M(0, 24), M(60, 28)], { ...CAJA, umbral: 30 })
  assert.equal(g.puntos[0].x, 40)
  assert.equal(g.puntos[1].x, 590)
  assert.ok(g.puntos[1].y < g.puntos[0].y)
  assert.match(g.ruta, /^M40(\.0+)?,[\d.]+ L590(\.0+)?,[\d.]+$/)
  assert.ok(g.yUmbral < g.puntos[1].y) // 30 °C está por encima de 28 °C
})

test('una sola muestra queda centrada (no divide por cero)', () => {
  const g = prepararGrafica([M(0, 25)], { ...CAJA, umbral: 30 })
  assert.equal(g.puntos.length, 1)
  assert.equal(g.puntos[0].x, 315)
  assert.ok(Number.isFinite(g.puntos[0].y))
})

test('masCercano: el índice de la muestra más cercana a una x de la pantalla', async () => {
  const { masCercano } = await import('./graficaTemperatura.js')
  const g = prepararGrafica([M(0, 24), M(30, 25), M(60, 26)], { ...CAJA, umbral: 30 })
  assert.equal(masCercano(g.puntos, 0), 0)
  assert.equal(masCercano(g.puntos, 330), 1)
  assert.equal(masCercano(g.puntos, 1000), 2)
})
