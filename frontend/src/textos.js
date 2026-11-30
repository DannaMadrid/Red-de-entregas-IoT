// =====================================================================
//  Textos para mostrar en pantalla. Los DATOS usan los nombres del
//  ESP32 tal cual (EN_BODEGA, LENTO...); aquí solo se traducen para el
//  usuario. Si el firmware agrega un estado, se agrega aquí.
//  Montaje actual (2026-11-30): una sola estación (A).
// =====================================================================

// En el orden de la ronda (lib/recorrido): bodega → A → regreso
export const ESTADOS = [
  { id: 'EN_BODEGA', corto: 'Bodega', texto: 'En la bodega', detalle: 'Esperando la tarjeta para salir' },
  { id: 'SALIDA_AUTORIZADA', corto: 'Salida', texto: 'Salida autorizada', detalle: 'Barrera arriba: el carro sale' },
  { id: 'APROXIMANDO_A', corto: 'Llega a A', texto: 'Llegando a la estación A', detalle: 'El ultrasónico de A vio el carro' },
  { id: 'EN_ESTACION_A', corto: 'En A', texto: 'En la estación A', detalle: 'Esperando que confirmen la entrega con el pulsador' },
  { id: 'ENTREGADO_A', corto: 'Regreso', texto: 'Entrega confirmada', detalle: 'Regresando a la bodega' },
]

// Estados de la estación B: el firmware todavía los conoce (y el simulador los
// envía), pero la maqueta ya no tiene estación B. No salen en la barra de progreso.
const ESTADOS_B = [
  { id: 'APROXIMANDO_B', corto: 'B', texto: 'Estación B (no usada)', detalle: 'La maqueta solo tiene la estación A' },
  { id: 'EN_ESTACION_B', corto: 'B', texto: 'Estación B (no usada)', detalle: 'La maqueta solo tiene la estación A' },
  { id: 'ENTREGADO_B', corto: 'B', texto: 'Regresando a la bodega', detalle: 'La maqueta solo tiene la estación A' },
]

export function infoEstado(id) {
  return [...ESTADOS, ...ESTADOS_B].find((e) => e.id === id) ?? { id, corto: id, texto: id, detalle: '' }
}

export const ORDENES = {
  NORMAL: { texto: 'Normal', detalle: 'Avanza a velocidad normal', clase: 'verde' },
  LENTO: { texto: 'Lento', detalle: 'Llegando a la estación A o pista mojada', clase: 'amarillo' },
  DETENERSE: { texto: 'Detenerse', detalle: 'En la bodega o en la estación A', clase: 'rojo' },
}
