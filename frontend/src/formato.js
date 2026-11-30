// =====================================================================
//  Formatos para mostrar en pantalla (fechas, duraciones, textos de
//  eventos y de rondas). Los datos usan los nombres del ESP32 tal cual;
//  aquí solo se traducen. Pruebas: node --test src/formato.test.js
// =====================================================================

export const PESTANAS = ['vivo', 'historial', 'metricas', 'sistema']

/** '#/historial' -> 'historial'. Cualquier otra cosa -> 'vivo'. */
export function rutaDesdeHash(hash) {
  const nombre = (hash ?? '').replace(/^#\/?/, '')
  return PESTANAS.includes(nombre) ? nombre : 'vivo'
}

const dos = (n) => String(n).padStart(2, '0')

/** 3230 -> '3 s', 65000 -> '1 min 05 s', 3725000 -> '1 h 02 min'. null -> '—'. */
export function duracion(ms) {
  if (ms === null || ms === undefined) return '—'
  const s = Math.max(1, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  const min = Math.floor(s / 60)
  if (min < 60) return `${min} min ${dos(s % 60)} s`
  return `${Math.floor(min / 60)} h ${dos(min % 60)} min`
}

/** Fecha y hora local, p. ej. '30/11/2026, 21:05:12'. */
export function fechaHora(ms) {
  return ms ? new Date(ms).toLocaleString('es-CO') : '—'
}

/** Solo la hora, p. ej. '21:05:12'. */
export function hora(ms) {
  return ms ? new Date(ms).toLocaleTimeString('es-CO') : '—'
}

const EVENTOS = {
  SALIDA: 'Salida de la bodega',
  APROXIMACION: 'Se acerca a la estación',
  LLEGADA: 'Llegó a la estación',
  ENTREGA: 'Paquete entregado',
  REINGRESO: 'Regresó a la bodega',
  RECORRIDO_CANCELADO: 'Ronda cancelada',
  ACCESO_DENEGADO: 'Tarjeta no autorizada',
  LLUVIA_DETECTADA: 'Empezó a llover',
  LLUVIA_CESO: 'Dejó de llover',
  TEMP_ALTA: 'Temperatura alta en la bodega',
  TEMP_NORMAL: 'Temperatura normal',
  IGNORADA: 'Entrada fuera de orden (ignorada)',
}

export function textoEvento(tipo) {
  return EVENTOS[tipo] ?? tipo
}

const CIERRES = {
  REINGRESO: 'Regresó a la bodega',
  CANCELADA: 'Cancelada',
  INTERRUMPIDA: 'Interrumpida (se reinició el ESP32)',
  EN_CURSO: 'En curso',
}

export function textoCierre(cierre) {
  return CIERRES[cierre] ?? cierre
}

/**
 * Etiqueta corta de una ronda para el historial: { texto, clase de color }.
 * Montaje actual: una sola estación (A), así que entregar en A = ronda completa.
 */
export function resumenRonda({ cierre, entregas }) {
  if (cierre === 'EN_CURSO') return { texto: 'En curso', clase: 'azul' }
  if (cierre === 'CANCELADA') return { texto: 'Cancelada', clase: 'gris' }
  if (cierre === 'INTERRUMPIDA') return { texto: 'Interrumpida', clase: 'gris' }
  if (entregas >= 1) return { texto: 'Completa', clase: 'verde' }
  return { texto: 'Sin entrega', clase: 'rojo' }
}
