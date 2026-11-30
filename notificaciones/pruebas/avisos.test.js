// Pruebas de qué avisos de Telegram salen con cada sync del ESP32 (sin red).
// Correr desde la raíz del repo:  node --test notificaciones/pruebas/
import { test } from "node:test";
import assert from "node:assert/strict";

import { crearAvisador } from "../avisos.js";

const ev = (tipo, extra = {}) => ({ tipo, estacion: "-", ...extra });
const foto = (estado, extra = {}) => ({ estado, recorrido: 1, lluvia_recorrido: false, temperatura: 24.5, ...extra });
const para = (avisos, quien) => avisos.filter((a) => a.para === quien).map((a) => a.texto);

test("SALIDA: aviso a la bodega con el número de ronda", () => {
  const avisar = crearAvisador();
  const a = avisar({ eventosNuevos: [ev("SALIDA")], esp32: foto("SALIDA_AUTORIZADA", { recorrido: 3 }) });
  assert.deepEqual(para(a, "bodega"), ["🚚 El conductor salió de la bodega (ronda #3)"]);
  assert.deepEqual(para(a, "estacion"), []);
});

test("APROXIMACION A: estación 'está cerca' y conductor 'baja la velocidad: llegando a la estación A'", () => {
  const avisar = crearAvisador();
  avisar({ eventosNuevos: [ev("SALIDA")], esp32: foto("SALIDA_AUTORIZADA") });
  const a = avisar({ eventosNuevos: [ev("APROXIMACION", { estacion: "A" })], esp32: foto("APROXIMANDO_A") });
  assert.deepEqual(para(a, "estacion"), ["📍 El conductor está cerca"]);
  assert.deepEqual(para(a, "conductor"), ["🐢 Baja la velocidad: llegando a la estación A"]);
});

test("LLEGADA A: estación 'llegó'", () => {
  const avisar = crearAvisador();
  const a = avisar({ eventosNuevos: [ev("LLEGADA", { estacion: "A" })], esp32: foto("EN_ESTACION_A") });
  assert.deepEqual(para(a, "estacion"), ["🛑 El conductor llegó a la estación"]);
});

test("ENTREGA A: un aviso para cada uno", () => {
  const avisar = crearAvisador();
  const a = avisar({ eventosNuevos: [ev("ENTREGA", { estacion: "A" })], esp32: foto("ENTREGADO_A") });
  assert.deepEqual(para(a, "conductor"), ["📦 Entrega confirmada en A. Regresa a la bodega"]);
  assert.deepEqual(para(a, "bodega"), ["✅ El conductor entregó en la estación A"]);
  assert.deepEqual(para(a, "estacion"), ["✅ Paquete recibido correctamente"]);
});

test("REINGRESO: dice si la ronda tuvo entrega o no", () => {
  const avisar = crearAvisador();
  avisar({ eventosNuevos: [ev("SALIDA"), ev("ENTREGA", { estacion: "A" })], esp32: foto("ENTREGADO_A") });
  let a = avisar({ eventosNuevos: [ev("REINGRESO")], esp32: foto("EN_BODEGA") });
  assert.deepEqual(para(a, "bodega"), ["🏠 El conductor regresó a la bodega (con entrega)"]);

  avisar({ eventosNuevos: [ev("SALIDA")], esp32: foto("SALIDA_AUTORIZADA") }); // nueva ronda: sin entrega aún
  a = avisar({ eventosNuevos: [ev("REINGRESO")], esp32: foto("EN_BODEGA") });
  assert.deepEqual(para(a, "bodega"), ["🏠 El conductor regresó a la bodega (sin entrega)"]);
});

test("lluvia en la ronda: bodega 'está lloviendo' y conductor 'baja la velocidad: está lloviendo'", () => {
  const avisar = crearAvisador();
  avisar({ eventosNuevos: [ev("SALIDA")], esp32: foto("SALIDA_AUTORIZADA") });
  const a = avisar({
    eventosNuevos: [ev("LLUVIA_DETECTADA")],
    esp32: foto("SALIDA_AUTORIZADA", { lluvia_recorrido: true }),
  });
  assert.deepEqual(para(a, "bodega"), ["🌧️ Está lloviendo en la pista"]);
  assert.deepEqual(para(a, "conductor"), ["🐢 Baja la velocidad: está lloviendo"]);
});

test("si la orden ya era LENTO (lluvia) no se repite al acercarse a A", () => {
  const avisar = crearAvisador();
  avisar({ eventosNuevos: [ev("LLUVIA_DETECTADA")], esp32: foto("SALIDA_AUTORIZADA", { lluvia_recorrido: true }) });
  const a = avisar({
    eventosNuevos: [ev("APROXIMACION", { estacion: "A" })],
    esp32: foto("APROXIMANDO_A", { lluvia_recorrido: true }),
  });
  assert.deepEqual(para(a, "conductor"), []);
  assert.deepEqual(para(a, "estacion"), ["📍 El conductor está cerca"]);
});

test("se vuelve a avisar LENTO después de pasar por otra orden (siguiente ronda)", () => {
  const avisar = crearAvisador();
  avisar({ eventosNuevos: [], esp32: foto("APROXIMANDO_A") });
  avisar({ eventosNuevos: [], esp32: foto("EN_ESTACION_A") });
  avisar({ eventosNuevos: [], esp32: foto("EN_BODEGA") });
  const a = avisar({ eventosNuevos: [], esp32: foto("APROXIMANDO_A") });
  assert.deepEqual(para(a, "conductor"), ["🐢 Baja la velocidad: llegando a la estación A"]);
});

test("latido sin cambios: ningún aviso", () => {
  const avisar = crearAvisador();
  avisar({ eventosNuevos: [], esp32: foto("APROXIMANDO_A") });
  assert.deepEqual(avisar({ eventosNuevos: [], esp32: foto("APROXIMANDO_A") }), []);
});

test("alarma de calor: con la temperatura del evento, o sin ella", () => {
  const avisar = crearAvisador();
  let a = avisar({ eventosNuevos: [ev("TEMP_ALTA", { detalle: "temp=31.2C" })], esp32: foto("EN_BODEGA") });
  assert.deepEqual(para(a, "bodega"), ["🔥 Alarma de calor en la bodega: 31,2 °C"]);
  a = avisar({ eventosNuevos: [ev("TEMP_ALTA", { detalle: "calor simulado por el operario" })], esp32: foto("EN_BODEGA") });
  assert.deepEqual(para(a, "bodega"), ["🔥 Alarma de calor en la bodega"]);
});

test("estación B (simulador viejo): sin avisos de estación, entrega ni velocidad", () => {
  const avisar = crearAvisador();
  avisar({ eventosNuevos: [], esp32: foto("ENTREGADO_A") });
  const a = avisar({
    eventosNuevos: [ev("APROXIMACION", { estacion: "B" }), ev("LLEGADA", { estacion: "B" }), ev("ENTREGA", { estacion: "B" })],
    esp32: foto("APROXIMANDO_B"),
  });
  assert.deepEqual(a, []);
});

test("varios eventos en un mismo sync (reenvío tras una caída): un aviso por evento, en orden", () => {
  const avisar = crearAvisador();
  const a = avisar({
    eventosNuevos: [ev("SALIDA"), ev("APROXIMACION", { estacion: "A" }), ev("LLEGADA", { estacion: "A" })],
    esp32: foto("EN_ESTACION_A"),
  });
  assert.deepEqual(para(a, "bodega"), ["🚚 El conductor salió de la bodega (ronda #1)"]);
  assert.deepEqual(para(a, "estacion"), ["📍 El conductor está cerca", "🛑 El conductor llegó a la estación"]);
});

test("sin foto del ESP32 (null) o sin eventos: no rompe", () => {
  const avisar = crearAvisador();
  assert.deepEqual(avisar({ eventosNuevos: [], esp32: null }), []);
  assert.deepEqual(avisar({ eventosNuevos: undefined, esp32: foto("EN_BODEGA") }), []);
});
