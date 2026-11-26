// Pruebas de las rutas HTTP con un servidor real en un puerto libre.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { crearApp } from "../src/servidor.js";

let servidor;
let base;
let ahora = 1_000_000;

before(async () => {
  const { app } = crearApp({ reloj: () => ahora, registrar: () => {} });
  await new Promise((listo) => {
    servidor = app.listen(0, "127.0.0.1", listo);
  });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => servidor.close());

async function post(ruta, cuerpo, crudo = false) {
  const r = await fetch(base + ruta, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: crudo ? cuerpo : JSON.stringify(cuerpo),
  });
  return { status: r.status, json: await r.json() };
}

async function get(ruta) {
  const r = await fetch(base + ruta);
  return { status: r.status, json: await r.json() };
}

test("el robot ve SIN_ESP32 antes del primer latido", async () => {
  const r = await get("/api/robot/estado");
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { conectado: false, orden: "NORMAL", liberaciones: 0, estado: "SIN_ESP32" });
});

test("sync del ESP32 -> ack, y el robot recibe la orden", async () => {
  const r = await post("/api/esp32/sync", {
    boot: "abc", estado: "SALIDA_AUTORIZADA", liberaciones: 1, lluvia_recorrido: true,
    eventos: [{ seq: 1, tipo: "SALIDA", estacion: "-", anterior: "EN_BODEGA", nuevo: "SALIDA_AUTORIZADA" }],
  });
  assert.deepEqual(r, { status: 200, json: { ack: 1 } });

  const robot = await get("/api/robot/estado");
  assert.deepEqual(robot.json, { conectado: true, orden: "LENTO", liberaciones: 1, estado: "SALIDA_AUTORIZADA" });

  const todo = await get("/api/estado");
  assert.equal(todo.json.ultimo_seq, 1);
  assert.equal(todo.json.eventos[0].tipo, "SALIDA");
  assert.equal(todo.json.ms_desde_consulta_robot, 0);
});

test("sync inválido -> 400 con el motivo", async () => {
  const r = await post("/api/esp32/sync", { boot: "abc", estado: "OTRO", liberaciones: 0 });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /estado/);
});

test("JSON mal formado -> 400 en JSON", async () => {
  const r = await post("/api/esp32/sync", "{no es json", true);
  assert.equal(r.status, 400);
  assert.ok(r.json.error);
});

test("si el ESP32 deja de enviar, el robot queda desconectado", async () => {
  ahora += 10_000;
  const robot = await get("/api/robot/estado");
  assert.equal(robot.json.conectado, false);
});
