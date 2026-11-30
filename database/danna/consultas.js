// =====================================================================
//  Consultas para la página web (historial y métricas). Solo LEEN la BD.
//
//  Duraciones: se calculan con el reloj del ESP32 (t_ms), que es exacto
//  aunque los eventos lleguen tarde al servidor. Si falta t_ms, se usa la
//  hora real de llegada (recibido_ms).
// =====================================================================

/** Resta b - a si los dos existen; si no, null. */
function diferencia(a, b) {
  return a === null || a === undefined || b === null || b === undefined ? null : b - a;
}

function promedio(valores) {
  const v = valores.filter((x) => x !== null && x !== undefined);
  return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null;
}

/** Agrega a una entrega sus duraciones (ms) respecto a la salida de la ronda. */
function conDuraciones(entrega, recorrido) {
  return {
    ...entrega,
    viaje_ms: diferencia(recorrido.inicio_t_ms, entrega.llegada_t_ms),    // bodega -> fotocelda
    espera_ms: diferencia(entrega.llegada_t_ms, entrega.entrega_t_ms),    // fotocelda -> pulsador
  };
}

/** Agrega al recorrido su duración total (ms). */
function conDuracion(recorrido) {
  const exacta = diferencia(recorrido.inicio_t_ms, recorrido.fin_t_ms);
  return { ...recorrido, duracion_ms: exacta ?? diferencia(recorrido.inicio_ms, recorrido.fin_ms) };
}

/** @param {import("node:sqlite").DatabaseSync} db */
export function crearConsultas(db) {
  const sql = {
    recorridos: db.prepare("SELECT * FROM recorridos ORDER BY id DESC LIMIT ?"),
    recorrido: db.prepare("SELECT * FROM recorridos WHERE id = ?"),
    entregasDe: db.prepare("SELECT * FROM entregas WHERE recorrido_id = ? ORDER BY estacion"),
    eventosDe: db.prepare("SELECT * FROM eventos WHERE recorrido_id = ? ORDER BY boot, seq"),
    eventos: db.prepare("SELECT * FROM eventos ORDER BY recibido_ms DESC, id DESC LIMIT ?"),
    lecturas: db.prepare("SELECT * FROM lecturas WHERE recibido_ms >= ? ORDER BY recibido_ms"),
    porEstado: db.prepare("SELECT estado, COUNT(*) AS n FROM recorridos GROUP BY estado"),
    conLluvia: db.prepare("SELECT COUNT(*) AS n FROM recorridos WHERE hubo_lluvia = 1 AND estado <> 'en_curso'"),
    cerrados: db.prepare("SELECT * FROM recorridos WHERE estado IN ('completado', 'incompleto')"),
    entregasCerradas: db.prepare(`
      SELECT e.*, r.inicio_t_ms FROM entregas e JOIN recorridos r ON r.id = e.recorrido_id
      WHERE r.estado IN ('completado', 'incompleto')`),
    contarTipo: db.prepare("SELECT COUNT(*) AS n FROM eventos WHERE tipo = ?"),
    tempMax: db.prepare("SELECT MAX(temperatura) AS max FROM lecturas"),
  };

  return {
    /** Últimas rondas, la más nueva primero, cada una con sus entregas. */
    listarRecorridos(limite = 50) {
      return sql.recorridos.all(limite).map((r) => ({
        ...conDuracion(r),
        detalle_entregas: sql.entregasDe.all(r.id).map((e) => conDuraciones(e, r)),
      }));
    },

    /** Una ronda con sus entregas y todos sus eventos, o null si no existe. */
    detalleRecorrido(id) {
      const r = sql.recorrido.get(id);
      if (!r) return null;
      return {
        ...conDuracion(r),
        detalle_entregas: sql.entregasDe.all(id).map((e) => conDuraciones(e, r)),
        eventos: sql.eventosDe.all(id),
      };
    },

    /** Últimos eventos de la bitácora (el más nuevo primero). */
    listarEventos(limite = 100) {
      return sql.eventos.all(limite);
    },

    /** Lecturas de los últimos `minutos` (para graficar temperatura y lluvia). */
    listarLecturas(minutos = 30, ahoraMs = Date.now()) {
      return sql.lecturas.all(ahoraMs - minutos * 60_000);
    },

    /** Números para la página y para el artículo. */
    metricas() {
      const porEstado = Object.fromEntries(sql.porEstado.all().map((f) => [f.estado, f.n]));
      const cerrados = sql.cerrados.all().map(conDuracion);
      const entregas = sql.entregasCerradas.all();
      const porEstacion = {};
      for (const est of [...new Set(entregas.map((e) => e.estacion))].sort()) {
        const deEsta = entregas.filter((e) => e.estacion === est).map((e) => conDuraciones(e, e));
        porEstacion[est] = {
          entregas: deEsta.filter((e) => e.entrega_ms !== null).length,
          viaje_promedio_ms: promedio(deEsta.map((e) => e.viaje_ms)),
          espera_promedio_ms: promedio(deEsta.map((e) => e.espera_ms)),
        };
      }
      return {
        rondas: {
          total: Object.values(porEstado).reduce((s, n) => s + n, 0),
          completadas: porEstado.completado ?? 0,
          incompletas: porEstado.incompleto ?? 0,
          canceladas: porEstado.cancelado ?? 0,
          interrumpidas: porEstado.interrumpido ?? 0,
          en_curso: porEstado.en_curso ?? 0,
          con_lluvia: sql.conLluvia.get().n,
        },
        duracion_promedio_ms: promedio(cerrados.map((r) => r.duracion_ms)),
        duracion_promedio_con_lluvia_ms: promedio(cerrados.filter((r) => r.hubo_lluvia).map((r) => r.duracion_ms)),
        duracion_promedio_sin_lluvia_ms: promedio(cerrados.filter((r) => !r.hubo_lluvia).map((r) => r.duracion_ms)),
        por_estacion: porEstacion,
        accesos_denegados: sql.contarTipo.get("ACCESO_DENEGADO").n,
        alarmas_temperatura: sql.contarTipo.get("TEMP_ALTA").n,
        temperatura_maxima: sql.tempMax.get().max,
      };
    },
  };
}
