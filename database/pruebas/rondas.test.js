// Pruebas de las funciones puras que arman rondas y métricas a partir de los eventos.
// Montaje actual: UNA sola estación (A). Correr desde la raíz del repo:  node --test database/pruebas/
import { test } from "node:test";
import assert from "node:assert/strict";

import { ESTACIONES, armarRondas, calcularMetricas } from "../rondas.js";

// Fila de la tabla eventos. recibido_ms = 1000 * seq para que las cuentas sean fáciles.
let id = 0;
function ev(seq, tipo, extra = {}) {
  id++;
  return {
    id,
    boot: "b1",
    seq,
    tipo,
    estacion: "-",
    anterior: null,
    nuevo: null,
    detalle: null,
    t_ms: seq * 1000,
    recibido_ms: seq * 1000,
    ...extra,
  };
}

// SALIDA, APROXIMACION A, LLEGADA A, ENTREGA A, REINGRESO
function rondaCompleta(desde = 1, { lluvia = false } = {}) {
  const s = desde;
  return [
    ev(s, "SALIDA"),
    ...(lluvia ? [ev(s + 0.5, "LLUVIA_DETECTADA")] : []),
    ev(s + 1, "APROXIMACION", { estacion: "A" }),
    ev(s + 2, "LLEGADA", { estacion: "A" }),
    ev(s + 4, "ENTREGA", { estacion: "A" }),
    ev(s + 5, "REINGRESO"),
  ];
}

test("una sola estación configurada: A", () => {
  assert.deepEqual(ESTACIONES, ["A"]);
});

test("ronda completa: entregó en A y volvió; duración y horas de la estación", () => {
  const [r, ...resto] = armarRondas(rondaCompleta());
  assert.equal(resto.length, 0);
  assert.equal(r.id, "b1-1");
  assert.equal(r.numero, 1);
  assert.equal(r.entregas, 1);
  assert.equal(r.cierre, "REINGRESO");
  assert.equal(r.inicio, 1000);
  assert.equal(r.fin, 6000);
  assert.equal(r.duracion_ms, 5000);
  assert.equal(r.estaciones.A.llegada, 3000);
  assert.equal(r.estaciones.A.entrega, 5000);
  assert.deepEqual(Object.keys(r.estaciones), ["A"]);
  assert.equal(r.con_lluvia, false);
  assert.equal(r.eventos.length, 5);
});

test("eventos de la estación B (simulador viejo) no cuentan como entrega ni rompen nada", () => {
  const [r] = armarRondas([
    ev(1, "SALIDA"),
    ev(2, "ENTREGA", { estacion: "A" }),
    ev(3, "APROXIMACION", { estacion: "B" }),
    ev(4, "ENTREGA", { estacion: "B" }),
    ev(5, "REINGRESO"),
  ]);
  assert.equal(r.entregas, 1);
  assert.equal(r.cierre, "REINGRESO");
});

test("ronda con lluvia", () => {
  const [r] = armarRondas(rondaCompleta(1, { lluvia: true }));
  assert.equal(r.con_lluvia, true);
});

test("ronda que vuelve sin entregar", () => {
  const [r] = armarRondas([ev(1, "SALIDA"), ev(2, "APROXIMACION", { estacion: "A" }), ev(3, "REINGRESO")]);
  assert.equal(r.entregas, 0);
  assert.equal(r.cierre, "REINGRESO");
});

test("ronda cancelada por el operario", () => {
  const [r] = armarRondas([ev(1, "SALIDA"), ev(2, "RECORRIDO_CANCELADO")]);
  assert.equal(r.cierre, "CANCELADA");
  assert.equal(r.duracion_ms, 1000);
});

test("reinicio del ESP32 a mitad de ronda: la ronda queda INTERRUMPIDA y la siguiente queda EN_CURSO", () => {
  const rondas = armarRondas([
    ev(1, "SALIDA"),
    ev(2, "APROXIMACION", { estacion: "A" }),
    ev(1, "SALIDA", { boot: "b2", recibido_ms: 5000 }),
  ]);
  assert.equal(rondas.length, 2);
  assert.equal(rondas[0].cierre, "INTERRUMPIDA");
  assert.equal(rondas[0].fin, 2000);
  assert.equal(rondas[0].duracion_ms, 1000);
  assert.equal(rondas[1].id, "b2-1");
  assert.equal(rondas[1].numero, 2);
  assert.equal(rondas[1].cierre, "EN_CURSO");
  assert.equal(rondas[1].fin, null);
  assert.equal(rondas[1].duracion_ms, null);
});

test("SALIDA con otra ronda abierta del mismo arranque: la anterior queda INTERRUMPIDA", () => {
  const rondas = armarRondas([ev(1, "SALIDA"), ev(2, "SALIDA")]);
  assert.equal(rondas.length, 2);
  assert.equal(rondas[0].cierre, "INTERRUMPIDA");
  assert.equal(rondas[1].cierre, "EN_CURSO");
});

test("IGNORADA no cuenta y los eventos fuera de ronda (sin anterior/nuevo/detalle) no rompen nada", () => {
  const rondas = armarRondas([
    ev(1, "ACCESO_DENEGADO"),
    ev(2, "TEMP_ALTA", { anterior: undefined, nuevo: undefined, detalle: undefined }),
    ev(3, "SALIDA"),
    ev(4, "IGNORADA"),
    ev(5, "REINGRESO"),
  ]);
  assert.equal(rondas.length, 1);
  assert.deepEqual(
    rondas[0].eventos.map((e) => e.tipo),
    ["SALIDA", "REINGRESO"],
  );
});

test("orden por recibido_ms y luego id, aunque lleguen desordenados", () => {
  const rondas = armarRondas([...rondaCompleta()].reverse());
  assert.equal(rondas.length, 1);
  assert.equal(rondas[0].entregas, 1);
  assert.equal(rondas[0].cierre, "REINGRESO");
});

test("sin eventos: sin rondas y métricas en cero o null", () => {
  assert.deepEqual(armarRondas([]), []);
  const m = calcularMetricas([], []);
  assert.equal(m.total_rondas, 0);
  assert.equal(m.completas, 0);
  assert.equal(m.sin_entregas, 0);
  assert.equal(m.duracion_promedio_ms, null);
  assert.equal(m.tramo_bodega_a_promedio_ms, null);
  assert.deepEqual(m.espera_promedio_ms, { A: null });
  assert.equal(m.porcentaje_con_lluvia, null);
  assert.equal(m.accesos_denegados, 0);
  assert.equal(m.alarmas_temperatura, 0);
});

test("métricas: dos rondas completas (una con lluvia) + alertas", () => {
  const eventos = [
    ...rondaCompleta(1), // tramo 2000, espera 2000, duración 5000
    ...rondaCompleta(20, { lluvia: true }), // tramo 2000, espera 2000, duración 5000
    ev(40, "ACCESO_DENEGADO"),
    ev(41, "TEMP_ALTA", { detalle: "temp=31.0C" }),
    ev(42, "IGNORADA"),
  ];
  const m = calcularMetricas(armarRondas(eventos), eventos);
  assert.equal(m.total_rondas, 2);
  assert.equal(m.completas, 2);
  assert.equal(m.sin_entregas, 0);
  assert.equal(m.parciales, undefined); // con una estación no hay parciales
  assert.equal(m.duracion_promedio_ms, 5000);
  assert.equal(m.tramo_bodega_a_promedio_ms, 2000);
  assert.deepEqual(m.espera_promedio_ms, { A: 2000 });
  assert.equal(m.porcentaje_con_lluvia, 50);
  assert.equal(m.accesos_denegados, 1);
  assert.equal(m.alarmas_temperatura, 1);
});

test("métricas: sin_entregas, canceladas, interrumpidas y en curso se cuentan aparte", () => {
  const eventos = [
    ev(1, "SALIDA"),
    ev(2, "REINGRESO"), // sin entregas
    ev(3, "SALIDA"),
    ev(4, "RECORRIDO_CANCELADO"),
    ev(5, "SALIDA"),
    ev(1, "SALIDA", { boot: "b2", recibido_ms: 9000 }), // interrumpe la anterior y queda en curso
  ];
  const m = calcularMetricas(armarRondas(eventos), eventos);
  assert.equal(m.total_rondas, 4);
  assert.equal(m.completas, 0);
  assert.equal(m.sin_entregas, 1);
  assert.equal(m.canceladas, 1);
  assert.equal(m.interrumpidas, 1);
  assert.equal(m.en_curso, 1);
  assert.equal(m.duracion_promedio_ms, 1000); // solo las cerradas con REINGRESO
  assert.equal(m.porcentaje_con_lluvia, 0); // sobre las 3 rondas cerradas
});
