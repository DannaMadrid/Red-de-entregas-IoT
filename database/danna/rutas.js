// =====================================================================
//  Rutas de solo lectura para la página web. Se agregan al servidor
//  desde backend/src/index.js (no cambian /api/esp32/sync ni
//  /api/robot/estado, que usan el ESP32 y el robot).
//
//    GET /api/recorridos?limite=50   últimas rondas con sus entregas
//    GET /api/recorridos/:id         una ronda con entregas y eventos
//    GET /api/eventos?limite=100     bitácora guardada
//    GET /api/lecturas?minutos=30    temperatura / lluvia en el tiempo
//    GET /api/recorridos/metricas    resumen para la página y el artículo
// =====================================================================

/** Entero entre min y max; si no viene o es inválido, el valor por defecto. */
function entero(texto, porDefecto, min, max) {
  const n = Number.parseInt(texto, 10);
  return Number.isInteger(n) ? Math.min(Math.max(n, min), max) : porDefecto;
}

/**
 * @param {import("express").Express} app
 * @param {ReturnType<import("./consultas.js").crearConsultas>} consultas
 * @param {(texto: string) => void} registrar
 */
export function agregarRutasHistorial(app, consultas, registrar = console.log) {
  // Un error de la BD responde 500 en JSON y no tumba el servidor
  const seguro = (fn) => (req, res) => {
    try {
      fn(req, res);
    } catch (error) {
      registrar(`[bd] error en ${req.path}: ${error.message}`);
      res.status(500).json({ error: "error al consultar la base de datos" });
    }
  };

  app.get("/api/recorridos", seguro((req, res) => {
    res.json(consultas.listarRecorridos(entero(req.query.limite, 50, 1, 500)));
  }));

  // Antes de /api/recorridos/:id: si no, "metricas" se tomaría como un id.
  app.get("/api/recorridos/metricas", seguro((req, res) => {
    res.json(consultas.metricas());
  }));

  app.get("/api/recorridos/:id", seguro((req, res) => {
    const id = entero(req.params.id, null, 1, Number.MAX_SAFE_INTEGER);
    const detalle = id === null ? null : consultas.detalleRecorrido(id);
    if (!detalle) return res.status(404).json({ error: "recorrido no encontrado" });
    res.json(detalle);
  }));

  app.get("/api/eventos", seguro((req, res) => {
    res.json(consultas.listarEventos(entero(req.query.limite, 100, 1, 1000)));
  }));

  app.get("/api/lecturas", seguro((req, res) => {
    res.json(consultas.listarLecturas(entero(req.query.minutos, 30, 1, 24 * 60)));
  }));
}
