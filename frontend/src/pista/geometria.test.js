// Pruebas de la geometría de la pista. Correr desde frontend/:  node --test src/pista/geometria.test.js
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
  assert.ok(cerca(a.x, 60) && cerca(a.y, 60)) // parada A
  const b = puntoEn(LUGARES.paradaB)
  assert.ok(cerca(b.x, 38) && cerca(b.y, 60)) // parada B
  assert.ok(cerca(puntoEn(LUGARES.barrera).x, 60)) // la barrera cruza en x = 60
  const fin = puntoEn(VUELTA)
  assert.ok(cerca(fin.x, 50) && cerca(fin.y, 10)) // una vuelta completa vuelve al inicio
})

test('la curva superior derecha va de (72,10) a (90,28) en sentido horario', () => {
  const medio = puntoEn(22 + (Math.PI * 18) / 4)
  assert.ok(cerca(medio.x, 72 + 18 * Math.cos(-Math.PI / 4)) && cerca(medio.y, 28 + 18 * Math.sin(-Math.PI / 4)))
  assert.ok(cerca(medio.angulo, 45)) // a mitad de la curva el carro mira en diagonal hacia abajo-derecha
})

test('el carro siempre avanza: nunca retrocede', () => {
  assert.equal(siguienteObjetivo(0, 'EN_BODEGA'), 0) // quieto en la bodega
  assert.equal(siguienteObjetivo(0, 'SALIDA_AUTORIZADA'), O.SALIDA_AUTORIZADA)
  assert.equal(siguienteObjetivo(LUGARES.paradaA, 'ENTREGADO_A'), O.ENTREGADO_A)
  assert.ok(O.ENTREGADO_A > LUGARES.paradaA && O.ENTREGADO_A < LUGARES.ultrasonicoB) // entre A y el ultrasónico B
  assert.equal(siguienteObjetivo(VUELTA - 12, 'EN_BODEGA'), VUELTA) // reingreso: completa la vuelta
  assert.equal(siguienteObjetivo(VUELTA, 'SALIDA_AUTORIZADA'), VUELTA + O.SALIDA_AUTORIZADA) // segunda ronda
  assert.equal(siguienteObjetivo(LUGARES.paradaA, 'EN_BODEGA'), VUELTA) // cancelada en A: vuelve por delante
})

test('LEDs y barrera iguales al firmware', () => {
  assert.deepEqual(['EN_BODEGA', 'SALIDA_AUTORIZADA', 'ENTREGADO_A', 'ENTREGADO_B'].map((e) => led(e, 'A')),
    ['APAGADO', 'ROJO', 'VERDE', 'VERDE'])
  assert.deepEqual(['SALIDA_AUTORIZADA', 'ENTREGADO_A', 'EN_ESTACION_B', 'ENTREGADO_B'].map((e) => led(e, 'B')),
    ['ROJO', 'ROJO', 'ROJO', 'VERDE'])
  assert.equal(barreraArriba('SALIDA_AUTORIZADA'), true)
  assert.equal(barreraArriba('APROXIMANDO_A'), false)
})
