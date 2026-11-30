// Pruebas de la geometría de la pista. Correr desde frontend/:  node --test src/pista/geometria.test.js
// Montaje actual: una sola estación (A), sin fotoceldas ni display.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { VUELTA, puntoEn, siguienteObjetivo, led, barreraArriba, LUGARES, OBJETIVO_POR_ESTADO as O } from './geometria.js'

const cerca = (a, b, tol = 0.01) => Math.abs(a - b) < tol

test('una vuelta mide 4 rectas + 4 curvas de R=18 (≈229 cm)', () => {
  assert.ok(cerca(VUELTA, 2 * 44 + 2 * 14 + 2 * Math.PI * 18, 1e-9))
})

test('los puntos clave caen donde están en la cartulina', () => {
  const p0 = puntoEn(0)
  assert.ok(cerca(p0.x, 50) && cerca(p0.y, 10) && cerca(p0.angulo, 0)) // bodega, mirando a la derecha
  const a = puntoEn(LUGARES.paradaA)
  assert.ok(cerca(a.x, 50) && cerca(a.y, 60)) // parada A, en el centro de la recta de abajo
  assert.ok(cerca(LUGARES.ultrasonicoA, LUGARES.paradaA)) // ultrasónico de lado, frente a la parada
  assert.ok(cerca(puntoEn(LUGARES.barrera).x, 60)) // la barrera cruza en x = 60
  const fin = puntoEn(VUELTA)
  assert.ok(cerca(fin.x, 50) && cerca(fin.y, 10)) // una vuelta completa vuelve al inicio
  assert.equal(LUGARES.paradaB, undefined) // ya no hay estación B
})

test('la curva superior derecha va de (72,10) a (90,28) en sentido horario', () => {
  const medio = puntoEn(22 + (Math.PI * 18) / 4)
  assert.ok(cerca(medio.x, 72 + 18 * Math.cos(-Math.PI / 4)) && cerca(medio.y, 28 + 18 * Math.sin(-Math.PI / 4)))
  assert.ok(cerca(medio.angulo, 45)) // a mitad de la curva el carro mira en diagonal hacia abajo-derecha
})

test('el carro siempre avanza: nunca retrocede', () => {
  assert.equal(siguienteObjetivo(0, 'EN_BODEGA'), 0) // quieto en la bodega
  assert.equal(siguienteObjetivo(0, 'SALIDA_AUTORIZADA'), O.SALIDA_AUTORIZADA)
  assert.ok(O.SALIDA_AUTORIZADA < O.APROXIMANDO_A && O.APROXIMANDO_A < O.EN_ESTACION_A) // se acerca a A
  assert.equal(siguienteObjetivo(LUGARES.paradaA, 'ENTREGADO_A'), O.ENTREGADO_A)
  assert.equal(siguienteObjetivo(VUELTA - 12, 'EN_BODEGA'), VUELTA) // reingreso: completa la vuelta
  assert.equal(siguienteObjetivo(VUELTA, 'SALIDA_AUTORIZADA'), VUELTA + O.SALIDA_AUTORIZADA) // segunda ronda
  assert.equal(siguienteObjetivo(LUGARES.paradaA, 'EN_BODEGA'), VUELTA) // cancelada en A: vuelve por delante
})

test('después de entregar en A el carro vuelve directo hacia la bodega', () => {
  const p = puntoEn(O.ENTREGADO_A)
  assert.ok(cerca(p.y, 10) && p.x < 50) // recta de arriba, antes de la barrera
})

test('estados de la estación B (simulador viejo) no mueven el carro hacia atrás ni lo dejan en B', () => {
  for (const e of ['APROXIMANDO_B', 'EN_ESTACION_B', 'ENTREGADO_B']) {
    assert.equal(siguienteObjetivo(O.ENTREGADO_A, e), O.ENTREGADO_A)
  }
})

test('LED de A y barrera iguales al firmware', () => {
  assert.deepEqual(
    ['EN_BODEGA', 'SALIDA_AUTORIZADA', 'APROXIMANDO_A', 'EN_ESTACION_A', 'ENTREGADO_A'].map((e) => led(e)),
    ['APAGADO', 'ROJO', 'ROJO', 'ROJO', 'VERDE'],
  )
  assert.equal(barreraArriba('SALIDA_AUTORIZADA'), true)
  assert.equal(barreraArriba('APROXIMANDO_A'), false)
})
