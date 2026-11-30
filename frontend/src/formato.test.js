// Pruebas de los formatos de pantalla (node --test, sin navegador).
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { duracion, rutaDesdeHash, textoCierre, textoEvento } from './formato.js'

test('duracion: segundos, minutos y horas legibles; null = guion', () => {
  assert.equal(duracion(null), '—')
  assert.equal(duracion(undefined), '—')
  assert.equal(duracion(3230), '3 s')
  assert.equal(duracion(500), '1 s')
  assert.equal(duracion(65_000), '1 min 05 s')
  assert.equal(duracion(3_725_000), '1 h 02 min')
})

test('rutaDesdeHash: las cuatro pestañas y "vivo" por defecto', () => {
  assert.equal(rutaDesdeHash('#/historial'), 'historial')
  assert.equal(rutaDesdeHash('#/metricas'), 'metricas')
  assert.equal(rutaDesdeHash('#/sistema'), 'sistema')
  assert.equal(rutaDesdeHash('#/vivo'), 'vivo')
  assert.equal(rutaDesdeHash(''), 'vivo')
  assert.equal(rutaDesdeHash('#/otra'), 'vivo')
})

test('textoEvento y textoCierre: en español, y el nombre crudo si no se conoce', () => {
  assert.equal(textoEvento('SALIDA'), 'Salida de la bodega')
  assert.equal(textoEvento('ACCESO_DENEGADO'), 'Tarjeta no autorizada')
  assert.equal(textoEvento('NUEVO_TIPO'), 'NUEVO_TIPO')
  assert.equal(textoCierre('REINGRESO'), 'Regresó a la bodega')
  assert.equal(textoCierre('EN_CURSO'), 'En curso')
  assert.equal(textoCierre('OTRO'), 'OTRO')
})

test('resumenRonda: etiqueta y color según cierre y entrega (una sola estación: A)', async () => {
  const { resumenRonda } = await import('./formato.js')
  assert.deepEqual(resumenRonda({ cierre: 'REINGRESO', entregas: 1 }), { texto: 'Completa', clase: 'verde' })
  assert.deepEqual(resumenRonda({ cierre: 'REINGRESO', entregas: 0 }), { texto: 'Sin entrega', clase: 'rojo' })
  assert.deepEqual(resumenRonda({ cierre: 'CANCELADA', entregas: 1 }), { texto: 'Cancelada', clase: 'gris' })
  assert.deepEqual(resumenRonda({ cierre: 'INTERRUMPIDA', entregas: 0 }), { texto: 'Interrumpida', clase: 'gris' })
  assert.deepEqual(resumenRonda({ cierre: 'EN_CURSO', entregas: 1 }), { texto: 'En curso', clase: 'azul' })
})
