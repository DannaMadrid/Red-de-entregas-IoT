// =====================================================================
//  Rutas HTTP del servidor puente (Express). La lógica está en logica.js.
//
//  POST /api/esp32/sync   ESP32 -> latido + eventos pendientes; responde { ack }
//  GET  /api/robot/estado Robot -> { conectado, orden, liberaciones, estado }
//  GET  /api/estado       Todo, para mirar en el navegador y para la página web
//
//  Punto de enganche para la base de datos / Socket.IO: la opción
//  alRecibirSync (ver crearApp). NO cambien las dos primeras rutas: las
//  usan el ESP32 y el robot (contrato en backend/README.md).
// =====================================================================
import express from "express";

import { crearMemoria, procesarSync, validarSync, vistaCompleta, vistaRobot } from "./logica.js";

/**
 * Crea la aplicación.
 *
 * Opciones (todas opcionales):
 * - alRecibirSync({ eventosNuevos, esp32, boot, recibidoMs }): se llama
 *   después de CADA sync válido del ESP32 (≈1 por segundo).
 *     eventosNuevos: eventos que llegaron por primera vez (lista vacía en
 *       un latido sin novedades; nunca trae repetidos).
 *     esp32: la foto actual (estado, liberaciones, temperatura...).
 *     boot: arranque actual del ESP32.  recibidoMs: hora del servidor.
 *   Aquí se conectan la base de datos y Socket.IO. Si lanza un error, se
 *   anota en consola y el ESP32 recibe su respuesta igual (un fallo de la
 *   base de datos no debe detener el sistema físico).
 * - reloj, registrar, memoria: se reemplazan en las pruebas.
 *
 * Devuelve: { app, memoria }. Se pueden agregar rutas nuevas a app
 * (p. ej. app.get("/api/rondas", ...)) desde index.js.
 */
export function crearApp({
  memoria = crearMemoria(),
  reloj = () => Date.now(),
  registrar = console.log,
  alRecibirSync = null,
} = {}) {
  const app = express();
  app.use(express.json({ limit: "32kb" }));

  app.post("/api/esp32/sync", (req, res) => {
    const error = validarSync(req.body);
    if (error) {
      registrar(`[esp32] sync rechazado: ${error}`);
      return res.status(400).json({ error });
    }
    const estadoAnterior = memoria.esp32?.estado;
    const bootAnterior = memoria.boot;
    const recibidoMs = reloj();
    const { ack, nuevos } = procesarSync(memoria, req.body, recibidoMs);
    const eventosNuevos = memoria.eventos.slice(memoria.eventos.length - nuevos);

    if (bootAnterior !== memoria.boot) registrar(`[esp32] arranque nuevo (boot=${memoria.boot})`);
    for (const ev of eventosNuevos) {
      const cambio = ev.anterior && ev.nuevo ? ` ${ev.anterior} -> ${ev.nuevo}` : "";
      const est = ev.estacion && ev.estacion !== "-" ? ` est=${ev.estacion}` : "";
      registrar(`[esp32] EV #${ev.seq} ${ev.tipo}${est}${cambio}${ev.detalle ? ` (${ev.detalle})` : ""}`);
    }
    if (estadoAnterior !== memoria.esp32.estado) {
      const robot = vistaRobot(memoria, reloj());
      registrar(`[esp32] estado ${memoria.esp32.estado} lib=${memoria.esp32.liberaciones} -> orden ${robot.orden}`);
    }
    if (alRecibirSync) {
      try {
        alRecibirSync({ eventosNuevos, esp32: memoria.esp32, boot: memoria.boot, recibidoMs });
      } catch (err) {
        registrar(`[servidor] error en alRecibirSync (el ESP32 no se ve afectado): ${err.message}`);
      }
    }
    return res.json({ ack });
  });

  app.get("/api/robot/estado", (req, res) => {
    memoria.ultimaConsultaRobotMs = reloj();
    res.json(vistaRobot(memoria, reloj()));
  });

  app.get("/api/estado", (req, res) => {
    res.json(vistaCompleta(memoria, reloj()));
  });

  // JSON mal formado u otro error: responder en JSON, no en HTML.
  app.use((err, req, res, next) => {
    registrar(`[servidor] error: ${err.message}`);
    res.status(err.status ?? 500).json({ error: err.message });
  });

  return { app, memoria };
}
