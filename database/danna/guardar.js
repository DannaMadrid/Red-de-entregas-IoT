// =====================================================================
//  Guarda en la BD lo que manda el ESP32. Se conecta al servidor con el
//  enganche alRecibirSync de backend/src/servidor.js, que llama a
//  guardarSync después de cada sync válido (≈ 1 por segundo) con:
//    { eventosNuevos, esp32, boot, recibidoMs }
//  (ver database/README.md). El servidor ya quitó los eventos repetidos;
//  aun así aquí se revisa (boot, seq) por si el servidor se reinició.
//
//  De los eventos se derivan los RECORRIDOS (rondas) y las ENTREGAS,
//  con las mismas reglas que la máquina del ESP32 (lib/recorrido):
//    SALIDA               -> abre un recorrido
//    APROXIMACION/LLEGADA/ENTREGA (estación) -> tiempos de esa estación
//    REINGRESO            -> lo cierra: completado o incompleto
//    RECORRIDO_CANCELADO  -> lo cierra: cancelado
//    LLUVIA_DETECTADA     -> marca la ronda con lluvia
//    TEMP_ALTA            -> temperatura máxima de la ronda
//    boot distinto        -> el ESP32 se reinició a mitad de ronda: interrumpido
//  Los demás (ACCESO_DENEGADO, IGNORADA, LLUVIA_CESO, TEMP_NORMAL) solo
//  quedan en la bitácora.
// =====================================================================
import { enTransaccion } from "./bd.js";

// Estaciones que tiene la ronda. Decisión del 2026-11-29: UNA sola parada (A).
// Si vuelven a usar la estación B, cambiar a ["A", "B"].
export const ESTACIONES_DE_LA_RONDA = ["A"];

// Cada cuánto se guarda una foto del ESP32 en la tabla lecturas.
export const LECTURA_CADA_MS = 5000;

const TIEMPO_POR_TIPO = {
  APROXIMACION: "aproximacion_t_ms",
  LLEGADA: "llegada_t_ms",
  ENTREGA: "entrega_t_ms",
};

/** Número o null (SQLite no acepta undefined ni NaN). */
function numero(valor) {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

/** "temp=31.0C" -> 31 ; cualquier otra cosa -> null */
export function temperaturaDelDetalle(detalle) {
  const m = /temp=(-?\d+(?:\.\d+)?)/i.exec(detalle ?? "");
  return m ? Number(m[1]) : null;
}

/**
 * Crea la función guardarSync para una base de datos ya abierta.
 * @param {import("node:sqlite").DatabaseSync} db
 */
export function crearGuardador(db, { estaciones = ESTACIONES_DE_LA_RONDA, lecturaCadaMs = LECTURA_CADA_MS } = {}) {
  // Consultas preparadas una sola vez (más rápido y sin riesgo de inyección SQL)
  const sql = {
    existeEvento: db.prepare("SELECT 1 FROM eventos WHERE boot = ? AND seq = ?"),
    insertarEvento: db.prepare(`
      INSERT INTO eventos (boot, seq, tipo, estacion, anterior, nuevo, detalle, t_ms, recibido_ms, recorrido_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    enCurso: db.prepare("SELECT * FROM recorridos WHERE estado = 'en_curso' ORDER BY id DESC LIMIT 1"),
    crearRecorrido: db.prepare(`
      INSERT INTO recorridos (boot, numero, inicio_ms, inicio_t_ms, hubo_lluvia) VALUES (?, ?, ?, ?, ?)`),
    cerrarRecorrido: db.prepare("UPDATE recorridos SET estado = ?, fin_ms = ?, fin_t_ms = ? WHERE id = ?"),
    // Crea la fila de la estación solo si no existe (sin gastar números de id)
    crearEntrega: db.prepare(`
      INSERT INTO entregas (recorrido_id, estacion) SELECT ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM entregas WHERE recorrido_id = ? AND estacion = ?)`),
    // Cada tiempo se guarda solo la primera vez (si un sensor rebota, no se pisa)
    tiempoEntrega: Object.fromEntries(
      Object.values(TIEMPO_POR_TIPO).map((col) => [
        col,
        db.prepare(`UPDATE entregas SET ${col} = COALESCE(${col}, ?) WHERE recorrido_id = ? AND estacion = ?`),
      ]),
    ),
    horaEntrega: db.prepare(
      "UPDATE entregas SET entrega_ms = COALESCE(entrega_ms, ?) WHERE recorrido_id = ? AND estacion = ?"),
    contarEntregas: db.prepare(`
      UPDATE recorridos SET entregas =
        (SELECT COUNT(*) FROM entregas WHERE recorrido_id = ? AND entrega_ms IS NOT NULL)
      WHERE id = ?`),
    entregasDe: db.prepare("SELECT entregas FROM recorridos WHERE id = ?"),
    marcarLluvia: db.prepare("UPDATE recorridos SET hubo_lluvia = 1 WHERE id = ?"),
    tempMax: db.prepare("UPDATE recorridos SET temp_max_c = MAX(COALESCE(temp_max_c, ?), ?) WHERE id = ?"),
    insertarLectura: db.prepare(`
      INSERT INTO lecturas (recibido_ms, boot, estado, temperatura, mojado, lluvia_recorrido, alarma, liberaciones)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
  };

  let ultimaLecturaMs = -Infinity;
  let ultimoEstado = null;

  const enCurso = () => sql.enCurso.get() ?? null;

  function cerrar(recorrido, estado, recibidoMs, tMs) {
    sql.cerrarRecorrido.run(estado, recibidoMs, numero(tMs), recorrido.id);
  }

  /** Aplica UN evento nuevo: actualiza recorridos/entregas y lo anota en la bitácora. */
  function aplicarEvento(ev, esp32) {
    const boot = String(ev.boot);
    const recibidoMs = ev.recibidoMs;
    const tMs = numero(ev.t_ms);
    const estacion = ev.estacion === "A" || ev.estacion === "B" ? ev.estacion : null;

    let abierto = enCurso();
    // El ESP32 se reinició con una ronda abierta: esa ronda ya no va a terminar
    if (abierto && abierto.boot !== boot) {
      cerrar(abierto, "interrumpido", recibidoMs, null);
      abierto = null;
    }

    let recorridoId = abierto?.id ?? null;
    switch (ev.tipo) {
      case "SALIDA": {
        if (abierto) cerrar(abierto, "interrumpido", recibidoMs, tMs); // no debería pasar; por si acaso
        const r = sql.crearRecorrido.run(boot, numero(esp32?.recorrido), recibidoMs, tMs,
          esp32?.lluvia_recorrido ? 1 : 0);
        recorridoId = Number(r.lastInsertRowid);
        break;
      }
      case "APROXIMACION":
      case "LLEGADA":
      case "ENTREGA":
        if (abierto && estacion) {
          sql.crearEntrega.run(abierto.id, estacion, abierto.id, estacion);
          sql.tiempoEntrega[TIEMPO_POR_TIPO[ev.tipo]].run(tMs, abierto.id, estacion);
          if (ev.tipo === "ENTREGA") {
            sql.horaEntrega.run(recibidoMs, abierto.id, estacion);
            sql.contarEntregas.run(abierto.id, abierto.id);
          }
        }
        break;
      case "REINGRESO":
        if (abierto) {
          const { entregas } = sql.entregasDe.get(abierto.id);
          cerrar(abierto, entregas >= estaciones.length ? "completado" : "incompleto", recibidoMs, tMs);
        }
        break;
      case "RECORRIDO_CANCELADO":
        if (abierto) cerrar(abierto, "cancelado", recibidoMs, tMs);
        break;
      case "LLUVIA_DETECTADA":
        if (abierto) sql.marcarLluvia.run(abierto.id);
        break;
      case "TEMP_ALTA": {
        const t = temperaturaDelDetalle(ev.detalle);
        if (abierto && t !== null) sql.tempMax.run(t, t, abierto.id);
        break;
      }
      default:
        break; // solo bitácora
    }

    sql.insertarEvento.run(boot, ev.seq, ev.tipo, estacion, ev.anterior ?? null, ev.nuevo ?? null,
      ev.detalle ?? null, tMs, recibidoMs, recorridoId);
  }

  /** Lo que recibe el enganche alRecibirSync del servidor. */
  function guardarSync({ eventosNuevos = [], esp32 = null, boot = null, recibidoMs = Date.now() }) {
    const eventos = [...eventosNuevos].sort((a, b) => a.seq - b.seq);
    for (const ev of eventos) {
      // Cada evento en su propia transacción: si uno falla, los anteriores quedan guardados
      enTransaccion(db, () => {
        if (sql.existeEvento.get(String(ev.boot), ev.seq)) return; // ya estaba (servidor reiniciado)
        aplicarEvento(ev, esp32);
      });
    }

    if (!esp32) return;
    const abierto = enCurso();
    if (abierto && boot !== null && abierto.boot !== String(boot)) {
      // Llegó un latido de un arranque nuevo sin eventos: el ESP32 se reinició a mitad de ronda
      cerrar(abierto, "interrumpido", recibidoMs, null);
    } else if (abierto) {
      // La foto del ESP32 también cuenta: lluvia de la ronda y temperatura actual
      if (esp32.lluvia_recorrido) sql.marcarLluvia.run(abierto.id);
      const t = numero(esp32.temperatura);
      if (t !== null) sql.tempMax.run(t, t, abierto.id);
    }

    if (recibidoMs - ultimaLecturaMs >= lecturaCadaMs || esp32.estado !== ultimoEstado) {
      sql.insertarLectura.run(recibidoMs, boot === null ? null : String(boot), esp32.estado ?? null,
        numero(esp32.temperatura), esp32.mojado ? 1 : 0, esp32.lluvia_recorrido ? 1 : 0,
        esp32.alarma ? 1 : 0, numero(esp32.liberaciones));
      ultimaLecturaMs = recibidoMs;
      ultimoEstado = esp32.estado;
    }
  }

  return guardarSync;
}
