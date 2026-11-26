// Pruebas de la lógica del servidor puente:  npm test
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ESTADOS,
  MAX_EVENTOS_MEMORIA,
  TIEMPO_SIN_LATIDO_MS,
  calcularOrden,
  crearMemoria,
  procesarSync,
  validarSync,
  vistaRobot,
} from "../src/logica.js";

function sync(campos = {}) {
  return { boot: "b1", estado: "EN_BODEGA", liberaciones: 0, eventos: [], ...campos };
}

test("orden de cada estado sin lluvia", () => {
  const esperado = {
    EN_BODEGA: "DETENERSE",
    SALIDA_AUTORIZADA: "NORMAL",
    APROXIMANDO_A: "LENTO",
    EN_ESTACION_A: "DETENERSE",
    ENTREGADO_A: "NORMAL",
    APROXIMANDO_B: "LENTO",
    EN_ESTACION_B: "DETENERSE",
    ENTREGADO_B: "NORMAL",
  };
  assert.deepEqual(Object.keys(esperado), ESTADOS);
  for (const estado of ESTADOS) assert.equal(calcularOrden(estado, false), esperado[estado], estado);
});

test("la lluvia vuelve LENTO lo que era NORMAL, pero no quita DETENERSE", () => {
  assert.equal(calcularOrden("SALIDA_AUTORIZADA", true), "LENTO");
  assert.equal(calcularOrden("ENTREGADO_B", true), "LENTO");
  assert.equal(calcularOrden("EN_ESTACION_A", true), "DETENERSE");
  assert.equal(calcularOrden("EN_BODEGA", true), "DETENERSE");
});

test("validarSync acepta un sync correcto y rechaza los malos", () => {
  assert.equal(validarSync(sync()), null);
  assert.equal(validarSync(sync({ boot: 12345 })), null);
  assert.match(validarSync(null), /objeto/);
  assert.match(validarSync(sync({ boot: "" })), /boot/);
  assert.match(validarSync(sync({ estado: "VOLANDO" })), /estado/);
  assert.match(validarSync(sync({ liberaciones: -1 })), /liberaciones/);
  assert.match(validarSync(sync({ liberaciones: 1.5 })), /liberaciones/);
  assert.match(validarSync(sync({ eventos: "x" })), /lista/);
  assert.match(validarSync(sync({ eventos: [{ tipo: "SALIDA" }] })), /seq/);
  assert.match(validarSync(sync({ eventos: [{ seq: 0, tipo: "SALIDA" }] })), /seq/);
  assert.match(validarSync(sync({ eventos: [{ seq: 1 }] })), /tipo/);
});

test("los eventos reenviados no se guardan dos veces y el ack es el mayor seq", () => {
  const m = crearMemoria();
  const ev1 = { seq: 1, tipo: "SALIDA" };
  const ev2 = { seq: 2, tipo: "APROXIMACION", estacion: "A" };
  assert.deepEqual(procesarSync(m, sync({ eventos: [ev1, ev2] }), 0), { ack: 2, nuevos: 2 });
  // La respuesta se perdió: el ESP32 reenvía 1 y 2 junto con el 3.
  const ev3 = { seq: 3, tipo: "LLEGADA", estacion: "A" };
  assert.deepEqual(procesarSync(m, sync({ eventos: [ev1, ev2, ev3] }), 1000), { ack: 3, nuevos: 1 });
  assert.deepEqual(m.eventos.map((e) => e.seq), [1, 2, 3]);
  // Latido sin eventos: el ack se mantiene.
  assert.deepEqual(procesarSync(m, sync(), 2000), { ack: 3, nuevos: 0 });
});

test("eventos desordenados se guardan en orden de seq", () => {
  const m = crearMemoria();
  procesarSync(m, sync({ eventos: [{ seq: 2, tipo: "B" }, { seq: 1, tipo: "A" }] }), 0);
  assert.deepEqual(m.eventos.map((e) => e.tipo), ["A", "B"]);
});

test("si el ESP32 se reinicia (boot nuevo), su seq vuelve a empezar", () => {
  const m = crearMemoria();
  procesarSync(m, sync({ boot: "b1", eventos: [{ seq: 1, tipo: "SALIDA" }, { seq: 2, tipo: "X" }] }), 0);
  const r = procesarSync(m, sync({ boot: "b2", eventos: [{ seq: 1, tipo: "SALIDA" }] }), 1000);
  assert.deepEqual(r, { ack: 1, nuevos: 1 });
  assert.equal(m.eventos.length, 3);
  assert.equal(m.eventos.at(-1).boot, "b2");
});

test("la memoria de eventos no crece sin límite", () => {
  const m = crearMemoria();
  const eventos = Array.from({ length: MAX_EVENTOS_MEMORIA + 10 }, (_, i) => ({ seq: i + 1, tipo: "X" }));
  procesarSync(m, sync({ eventos }), 0);
  assert.equal(m.eventos.length, MAX_EVENTOS_MEMORIA);
  assert.equal(m.eventos[0].seq, 11);
});

test("vista del robot: sin ESP32 nunca visto", () => {
  assert.deepEqual(vistaRobot(crearMemoria(), 0), {
    conectado: false, orden: "NORMAL", liberaciones: 0, estado: "SIN_ESP32",
  });
});

test("vista del robot: conectada, con orden y liberaciones del ESP32", () => {
  const m = crearMemoria();
  procesarSync(m, sync({ estado: "APROXIMANDO_A", liberaciones: 1 }), 10_000);
  assert.deepEqual(vistaRobot(m, 10_500), {
    conectado: true, orden: "LENTO", liberaciones: 1, estado: "APROXIMANDO_A",
  });
});

test("sin latido por más de TIEMPO_SIN_LATIDO_MS el robot queda desconectado", () => {
  const m = crearMemoria();
  procesarSync(m, sync({ estado: "EN_ESTACION_A", liberaciones: 1 }), 10_000);
  assert.equal(vistaRobot(m, 10_000 + TIEMPO_SIN_LATIDO_MS).conectado, true);
  const v = vistaRobot(m, 10_000 + TIEMPO_SIN_LATIDO_MS + 1);
  assert.equal(v.conectado, false);
  assert.equal(v.orden, "NORMAL"); // sin conexión el robot ignora la orden
  assert.equal(v.liberaciones, 1); // se informa el último valor conocido
});

test("ronda completa: las liberaciones suben en SALIDA, ENTREGA A y ENTREGA B", () => {
  // Lo que vería el robot en cada estado de una ronda normal.
  const m = crearMemoria();
  const pasos = [
    ["EN_BODEGA", 0, "DETENERSE"],
    ["SALIDA_AUTORIZADA", 1, "NORMAL"],
    ["APROXIMANDO_A", 1, "LENTO"],
    ["EN_ESTACION_A", 1, "DETENERSE"],
    ["ENTREGADO_A", 2, "NORMAL"],
    ["APROXIMANDO_B", 2, "LENTO"],
    ["EN_ESTACION_B", 2, "DETENERSE"],
    ["ENTREGADO_B", 3, "NORMAL"],
    ["EN_BODEGA", 3, "DETENERSE"], // el reingreso no libera
  ];
  pasos.forEach(([estado, liberaciones, orden], i) => {
    procesarSync(m, sync({ estado, liberaciones }), i * 1000);
    assert.deepEqual(vistaRobot(m, i * 1000), { conectado: true, orden, liberaciones, estado });
  });
});
