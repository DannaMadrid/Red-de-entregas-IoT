// =====================================================================
//  Arranque del servidor puente:  npm start   (o  node src/index.js)
//  Puerto: variable PUERTO, por defecto 3000. Escucha en todas las
//  interfaces para que el ESP32 y el celular lo alcancen por el hotspot.
// =====================================================================
import os from "node:os";

import { esp32Conectado } from "./logica.js";
import { crearApp } from "./servidor.js";

const PUERTO = Number(process.env.PUERTO ?? 3000);

// ---------------------------------------------------------------------
//  AQUÍ se conectan la base de datos y Socket.IO (página web).
//  Ejemplo (ver database/README.md):
//
//    import { guardarSync } from "../../database/guardar.js";
//    const { app, memoria } = crearApp({ alRecibirSync: guardarSync });
//
//  Rutas nuevas para la página (historial, métricas) también van aquí,
//  antes de app.listen:   app.get("/api/rondas", (req, res) => { ... });
// ---------------------------------------------------------------------
const { app, memoria } = crearApp();

app.listen(PUERTO, "0.0.0.0", () => {
  console.log(`[servidor] escuchando en el puerto ${PUERTO}`);
  for (const [nombre, direcciones] of Object.entries(os.networkInterfaces())) {
    for (const d of direcciones ?? []) {
      if (d.family === "IPv4" && !d.internal) console.log(`  http://${d.address}:${PUERTO}  (${nombre})`);
    }
  }
  console.log("  Hotspot de Windows: el ESP32 debe usar http://192.168.137.1:" + PUERTO);
  console.log("  Estado completo:    GET /api/estado");
});

// Avisar en consola cuando el ESP32 aparece o deja de enviar latidos.
let conectadoAntes = false;
setInterval(() => {
  const conectado = esp32Conectado(memoria, Date.now());
  if (conectado !== conectadoAntes) {
    console.log(conectado ? "[esp32] CONECTADO" : "[esp32] SIN LATIDO: el robot pasa a modo degradado");
    conectadoAntes = conectado;
  }
}, 500);
