// =====================================================================
//  Arranque del servidor puente:  npm start   (o  node src/index.js)
//  Puerto: variable PUERTO, por defecto 3000. Escucha en todas las
//  interfaces para que el ESP32 y el celular lo alcancen por el hotspot.
// =====================================================================
import { existsSync } from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";

import express from "express";

import { guardarSync } from "../../database/guardar.js";
import { registrarRutas } from "../../database/rutas.js";
import { conectarBaseDatos } from "../../database/danna/index.js";
import { crearNotificador } from "../../notificaciones/telegram.js";
import { esp32Conectado } from "./logica.js";
import { crearApp } from "./servidor.js";

const PUERTO = Number(process.env.PUERTO ?? 3000);

// ---------------------------------------------------------------------
//  Base de datos (database/): guarda cada sync del ESP32 y agrega las
//  rutas de historial y métricas (/api/rondas, /api/metricas, ...).
//  Avisos por Telegram (notificaciones/): conductor, bodega y estación.
//  Un fallo de cualquiera de los dos no afecta al ESP32 ni al otro.
// ---------------------------------------------------------------------
//  Hay DOS bases de datos en paralelo (2026-11-30), cada una en su archivo:
//   - database/ (Michel): eventos + temperaturas; la usa la página
//     (/api/rondas, /api/metricas, /api/temperaturas, /api/alertas).
//   - database/danna/ (Danna): recorridos, entregas (viaje/espera) y
//     lecturas, para el artículo (/api/recorridos, /api/recorridos/metricas,
//     /api/eventos, /api/lecturas). Archivo: database/danna/entregas.db.
//  Cada una guarda por separado: si una falla, la otra sigue guardando.
// ---------------------------------------------------------------------
const bdDanna = conectarBaseDatos();

const notificarTelegram = crearNotificador();
console.log(
  notificarTelegram
    ? "[telegram] avisos activados (notificaciones/telegram.json)"
    : "[telegram] desactivado: falta notificaciones/telegram.json (ver notificaciones/README.md)",
);

function alRecibirSync(sync) {
  for (const [nombre, guardar] of [["bd", guardarSync], ["bd danna", bdDanna.guardarSync]]) {
    try {
      guardar(sync);
    } catch (error) {
      console.log(`[${nombre}] no se pudo guardar el sync: ${error.message}`);
    }
  }
  // Aunque una BD falle, los avisos salen (y no se espera a Telegram).
  notificarTelegram?.(sync);
}

const { app, memoria } = crearApp({ alRecibirSync });
registrarRutas(app);
bdDanna.agregarRutas(app);

// ---------------------------------------------------------------------
//  Página web (frontend/ compilado con npm run build): la misma dirección
//  sirve para el computador y para el celular por el hotspot.
// ---------------------------------------------------------------------
const DIST = fileURLToPath(new URL("../../frontend/dist", import.meta.url));
if (existsSync(DIST)) {
  app.use(express.static(DIST));
  // Rutas de la página que no son archivos (p. ej. al recargar): devolver la página.
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile("index.html", { root: DIST }));
} else {
  console.log("[web] frontend/dist no existe: ejecuten npm run build en frontend/ para servir la página");
}

app.listen(PUERTO, "0.0.0.0", () => {
  console.log(`[servidor] escuchando en el puerto ${PUERTO}`);
  for (const [nombre, direcciones] of Object.entries(os.networkInterfaces())) {
    for (const d of direcciones ?? []) {
      if (d.family === "IPv4" && !d.internal) console.log(`  http://${d.address}:${PUERTO}  (${nombre})`);
    }
  }
  console.log("  Hotspot de Windows: el ESP32 debe usar http://192.168.137.1:" + PUERTO);
  console.log("  Estado completo:    GET /api/estado");
  console.log("  Página web:         la misma dirección en el navegador (computador o celular)");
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
