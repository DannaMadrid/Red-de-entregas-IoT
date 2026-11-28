// =====================================================================
//  Textos para mostrar en pantalla. Los DATOS usan los nombres del
//  ESP32 tal cual (EN_BODEGA, LENTO...); aquí solo se traducen para el
//  usuario. Si el firmware agrega un estado, se agrega aquí.
// =====================================================================

// En el orden de la ronda (lib/recorrido)
export const ESTADOS = [
  { id: 'EN_BODEGA', corto: 'Bodega', texto: 'En la bodega', detalle: 'Esperando la tarjeta para salir' },
  { id: 'SALIDA_AUTORIZADA', corto: 'Salida', texto: 'Salida autorizada', detalle: 'Barrera arriba: el carro sale' },
  { id: 'APROXIMANDO_A', corto: 'Llega a A', texto: 'Llegando a la estación A', detalle: 'El ultrasónico de A vio el carro' },
  { id: 'EN_ESTACION_A', corto: 'En A', texto: 'En la estación A', detalle: 'Esperando que confirmen la entrega' },
  { id: 'ENTREGADO_A', corto: 'Entregó A', texto: 'Entrega A confirmada', detalle: 'Rumbo a la estación B' },
  { id: 'APROXIMANDO_B', corto: 'Llega a B', texto: 'Llegando a la estación B', detalle: 'El ultrasónico de B vio el carro' },
  { id: 'EN_ESTACION_B', corto: 'En B', texto: 'En la estación B', detalle: 'Esperando que confirmen la entrega' },
  { id: 'ENTREGADO_B', corto: 'Entregó B', texto: 'Entrega B confirmada', detalle: 'Regresando a la bodega' },
]

export function infoEstado(id) {
  return ESTADOS.find((e) => e.id === id) ?? { id, corto: id, texto: id, detalle: '' }
}

export const ORDENES = {
  NORMAL: { texto: 'Normal', detalle: 'Avanza a velocidad normal', clase: 'verde' },
  LENTO: { texto: 'Lento', detalle: 'Llegando a una estación o pista mojada', clase: 'amarillo' },
  DETENERSE: { texto: 'Detenerse', detalle: 'En la bodega o en una estación', clase: 'rojo' },
}
