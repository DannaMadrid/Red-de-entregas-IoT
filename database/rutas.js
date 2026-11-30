// Rutas de solo lectura para la página (historial y métricas). Se registran
// en backend/src/index.js. No tocan /api/esp32/sync ni /api/robot/estado.
import { alertas, listarRondas, metricas, obtenerRonda, temperaturas } from "./consultas.js";

export function registrarRutas(app) {
  app.get("/api/rondas", (req, res) => res.json(listarRondas()));

  app.get("/api/rondas/:id", (req, res) => {
    const ronda = obtenerRonda(req.params.id);
    if (!ronda) return res.status(404).json({ error: "Ronda no encontrada" });
    res.json(ronda);
  });

  app.get("/api/metricas", (req, res) => res.json(metricas()));

  app.get("/api/temperaturas", (req, res) => res.json(temperaturas(req.query.horas)));

  app.get("/api/alertas", (req, res) => res.json(alertas()));
}
