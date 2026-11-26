// =====================================================================
//  Rutas HTTP del servidor puente (Express). La lógica está en logica.js.
//
//  POST /api/esp32/sync   ESP32 -> latido + eventos pendientes; responde { ack }
//  GET  /api/robot/estado Robot -> { conectado, orden, liberaciones, estado }
//  GET  /api/estado       Todo, para mirar en el navegador mientras se ensaya
// =====================================================================
import express from "express";

import { crearMemoria, procesarSync, validarSync, vistaCompleta, vistaRobot } from "./logica.js";

/**
 * Crea la aplicación. reloj y registrar se pueden reemplazar en las pruebas.
 * Devuelve: { app, memoria }.
 */
export function crearApp({ memoria = crearMemoria(), reloj = () => Date.now(), registrar = console.log } = {}) {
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
    const { ack, nuevos } = procesarSync(memoria, req.body, reloj());

    if (bootAnterior !== memoria.boot) registrar(`[esp32] arranque nuevo (boot=${memoria.boot})`);
    for (const ev of memoria.eventos.slice(memoria.eventos.length - nuevos)) {
      const cambio = ev.anterior && ev.nuevo ? ` ${ev.anterior} -> ${ev.nuevo}` : "";
      const est = ev.estacion && ev.estacion !== "-" ? ` est=${ev.estacion}` : "";
      registrar(`[esp32] EV #${ev.seq} ${ev.tipo}${est}${cambio}${ev.detalle ? ` (${ev.detalle})` : ""}`);
    }
    if (estadoAnterior !== memoria.esp32.estado) {
      const robot = vistaRobot(memoria, reloj());
      registrar(`[esp32] estado ${memoria.esp32.estado} lib=${memoria.esp32.liberaciones} -> orden ${robot.orden}`);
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
