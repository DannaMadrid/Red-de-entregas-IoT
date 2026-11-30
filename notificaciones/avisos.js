// =====================================================================
//  Qué avisos de Telegram salen con cada sync del ESP32 (sin red: se
//  prueba con node --test notificaciones/pruebas/).
//
//  Tres destinatarios (spec: docs/superpowers/specs/2026-11-30-telegram-design.md):
//    conductor: baja la velocidad (orden LENTO) y entrega confirmada
//    bodega:    salida, entrega, regreso, lluvia y alarma de calor
//    estacion:  el conductor está cerca, llegó y paquete recibido (pulsador)
//  Montaje actual: una sola estación (A); los eventos de B no avisan.
// =====================================================================
import { calcularOrden } from "../backend/src/logica.js";

/** "temp=31.2C" -> "31,2 °C"; null si el detalle no trae temperatura. */
function temperaturaDelDetalle(detalle) {
  const m = /temp=(-?\d+(?:\.\d+)?)C/.exec(detalle ?? "");
  return m ? `${Number(m[1]).toFixed(1).replace(".", ",")} °C` : null;
}

/**
 * Crea un avisador con memoria (orden anterior y si hubo entrega en la ronda).
 * @returns (sync: { eventosNuevos, esp32 }) => [{ para: "conductor"|"bodega"|"estacion", texto }]
 */
export function crearAvisador() {
  let ordenAnterior = null;
  let entregoEnRonda = false;

  return function avisos({ eventosNuevos, esp32 }) {
    const salida = [];
    const aviso = (para, texto) => salida.push({ para, texto });

    for (const e of eventosNuevos ?? []) {
      const enA = e.estacion === "A";
      switch (e.tipo) {
        case "SALIDA":
          entregoEnRonda = false;
          aviso("bodega", `🚚 El conductor salió de la bodega (ronda #${esp32?.recorrido ?? "?"})`);
          break;
        case "APROXIMACION":
          if (enA) aviso("estacion", "📍 El conductor está cerca");
          break;
        case "LLEGADA":
          if (enA) aviso("estacion", "🛑 El conductor llegó a la estación");
          break;
        case "ENTREGA":
          if (!enA) break;
          entregoEnRonda = true;
          aviso("conductor", "📦 Entrega confirmada en A. Regresa a la bodega");
          aviso("bodega", "✅ El conductor entregó en la estación A");
          aviso("estacion", "✅ Paquete recibido correctamente");
          break;
        case "REINGRESO":
          aviso("bodega", `🏠 El conductor regresó a la bodega (${entregoEnRonda ? "con entrega" : "sin entrega"})`);
          break;
        case "LLUVIA_DETECTADA":
          aviso("bodega", "🌧️ Está lloviendo en la pista");
          break;
        case "TEMP_ALTA": {
          const t = temperaturaDelDetalle(e.detalle);
          aviso("bodega", t ? `🔥 Alarma de calor en la bodega: ${t}` : "🔥 Alarma de calor en la bodega");
          break;
        }
        default:
          break;
      }
    }

    // Conductor: avisar solo cuando la orden CAMBIA a LENTO (no en cada latido).
    if (esp32) {
      const orden = calcularOrden(esp32.estado, esp32.lluvia_recorrido);
      if (orden === "LENTO" && ordenAnterior !== "LENTO") {
        if (esp32.estado === "APROXIMANDO_A") aviso("conductor", "🐢 Baja la velocidad: llegando a la estación A");
        else if (esp32.lluvia_recorrido) aviso("conductor", "🐢 Baja la velocidad: está lloviendo");
        // APROXIMANDO_B sin lluvia (estación B no usada): sin aviso
      }
      ordenAnterior = orden;
    }
    return salida;
  };
}
