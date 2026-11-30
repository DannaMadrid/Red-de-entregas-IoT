// =====================================================================
//  Rondas y métricas a partir de los eventos guardados (funciones puras:
//  no tocan la base de datos; pruebas en database/pruebas/rondas.test.js).
//
//  La BD guarda solo EVENTOS (lo que manda el ESP32). Las rondas se arman
//  al consultar: así nunca quedan a medias aunque el servidor se cierre en
//  mitad de una ronda.
//
//  Fila de evento: { id, boot, seq, tipo, estacion, anterior, nuevo,
//                    detalle, t_ms, recibido_ms }
// =====================================================================

// Estaciones de la maqueta. Montaje actual (2026-11-30): UNA sola estación, A.
// Una ronda es "completa" si entregó en todas. Los eventos de otras estaciones
// (p. ej. B, que el simulador todavía envía) se guardan pero no cuentan.
export const ESTACIONES = ["A"];

// Qué hora se guarda por estación para cada tipo de evento.
const CAMPO_ESTACION = { APROXIMACION: "aproximacion", LLEGADA: "llegada", ENTREGA: "entrega" };

function estacionVacia() {
  return { aproximacion: null, llegada: null, entrega: null };
}

function estacionesVacias() {
  return Object.fromEntries(ESTACIONES.map((e) => [e, estacionVacia()]));
}

function promedio(valores) {
  if (valores.length === 0) return null;
  return Math.round(valores.reduce((a, b) => a + b, 0) / valores.length);
}

/**
 * Arma las rondas en orden cronológico.
 * - SALIDA abre una ronda; REINGRESO la cierra (cierre "REINGRESO") y
 *   RECORRIDO_CANCELADO también ("CANCELADA").
 * - Si el ESP32 se reinicia (cambia boot) o llega otra SALIDA con una ronda
 *   abierta, esa ronda queda "INTERRUMPIDA" (fin = su último evento).
 * - La que sigue abierta al final queda "EN_CURSO".
 * - IGNORADA no cuenta; los eventos fuera de una ronda no pertenecen a ninguna.
 */
export function armarRondas(eventos) {
  const ordenados = [...eventos].sort((a, b) => a.recibido_ms - b.recibido_ms || a.id - b.id);
  const rondas = [];
  let abierta = null;

  function cerrar(cierre, fin) {
    abierta.cierre = cierre;
    abierta.fin = fin;
    abierta.duracion_ms = fin - abierta.inicio;
    abierta = null;
  }

  for (const e of ordenados) {
    if (e.tipo === "IGNORADA") continue;

    // El ESP32 se reinició con una ronda abierta: esa ronda no terminó.
    if (abierta && e.boot !== abierta.boot) cerrar("INTERRUMPIDA", abierta.eventos.at(-1).recibido_ms);

    if (e.tipo === "SALIDA") {
      if (abierta) cerrar("INTERRUMPIDA", abierta.eventos.at(-1).recibido_ms);
      abierta = {
        id: `${e.boot}-${e.seq}`,
        numero: rondas.length + 1,
        boot: e.boot,
        inicio: e.recibido_ms,
        fin: null,
        duracion_ms: null,
        entregas: 0,
        con_lluvia: false,
        cierre: "EN_CURSO",
        estaciones: estacionesVacias(),
        eventos: [],
      };
      rondas.push(abierta);
    }
    if (!abierta) continue;

    abierta.eventos.push(e);
    const campo = CAMPO_ESTACION[e.tipo];
    const estacion = abierta.estaciones[e.estacion]; // undefined si no es una estación de la maqueta
    if (campo && estacion && estacion[campo] === null) estacion[campo] = e.recibido_ms;
    if (e.tipo === "ENTREGA" && estacion) abierta.entregas++;
    if (e.tipo === "LLUVIA_DETECTADA") abierta.con_lluvia = true;
    if (e.tipo === "REINGRESO") cerrar("REINGRESO", e.recibido_ms);
    else if (e.tipo === "RECORRIDO_CANCELADO") cerrar("CANCELADA", e.recibido_ms);
  }
  return rondas;
}

/**
 * Indicadores para la página y el artículo. Los promedios son null si no hay datos.
 * - completas / sin_entregas: rondas cerradas con REINGRESO que entregaron en todas las
 *   estaciones / en ninguna (con una sola estación no existen las "parciales").
 * - duracion_promedio_ms: solo rondas cerradas con REINGRESO.
 * - espera_promedio_ms: { A: ... } (una clave por estación).
 * - porcentaje_con_lluvia: sobre las rondas ya cerradas (no las EN_CURSO).
 */
export function calcularMetricas(rondas, eventos) {
  const conReingreso = rondas.filter((r) => r.cierre === "REINGRESO");
  const cerradas = rondas.filter((r) => r.cierre !== "EN_CURSO");
  const contar = (lista, condicion) => lista.filter(condicion).length;
  const esperas = (est) =>
    rondas
      .filter((r) => r.estaciones[est].llegada !== null && r.estaciones[est].entrega !== null)
      .map((r) => r.estaciones[est].entrega - r.estaciones[est].llegada);

  const metricas = {
    total_rondas: rondas.length,
    completas: contar(conReingreso, (r) => r.entregas >= ESTACIONES.length),
    sin_entregas: contar(conReingreso, (r) => r.entregas === 0),
    canceladas: contar(rondas, (r) => r.cierre === "CANCELADA"),
    interrumpidas: contar(rondas, (r) => r.cierre === "INTERRUMPIDA"),
    en_curso: contar(rondas, (r) => r.cierre === "EN_CURSO"),
    duracion_promedio_ms: promedio(conReingreso.map((r) => r.duracion_ms)),
    tramo_bodega_a_promedio_ms: promedio(
      rondas.filter((r) => r.estaciones.A.llegada !== null).map((r) => r.estaciones.A.llegada - r.inicio),
    ),
    espera_promedio_ms: Object.fromEntries(ESTACIONES.map((e) => [e, promedio(esperas(e))])),
    porcentaje_con_lluvia:
      cerradas.length === 0 ? null : Math.round((100 * contar(cerradas, (r) => r.con_lluvia)) / cerradas.length),
    accesos_denegados: contar(eventos, (e) => e.tipo === "ACCESO_DENEGADO"),
    alarmas_temperatura: contar(eventos, (e) => e.tipo === "TEMP_ALTA"),
  };
  // Con varias estaciones vuelven a existir las rondas parciales (entregaron en algunas).
  if (ESTACIONES.length > 1) {
    metricas.parciales = contar(conReingreso, (r) => r.entregas > 0 && r.entregas < ESTACIONES.length);
  }
  return metricas;
}
