// Pruebas de guardado y consultas contra una base de datos SQLite temporal.
// Correr desde la raíz del repo:  node --test database/pruebas/
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// La BD se elige al importar db.js: hay que fijar el archivo ANTES de importar.
const archivo = join(tmpdir(), `entregas-prueba-${process.pid}-${Date.now()}.db`);
process.env.BD_ARCHIVO = archivo;
const { db } = await import("../db.js");
const { guardarSync } = await import("../guardar.js");
const { listarRondas, obtenerRonda, metricas, temperaturas, alertas } = await import("../consultas.js");

after(() => {
  db.close();
  rmSync(archivo, { force: true });
});

const T0 = Date.now() - 60_000; // hace un minuto: dentro de la ventana de 24 h
const foto = (temperatura = 24.5, alarma = false) => ({ temperatura, alarma });
let seq = 0;
function evento(tipo, extra = {}) {
  seq++;
  return { seq, boot: "aa11", tipo, estacion: "-", t_ms: seq * 100, recibidoMs: T0 + seq * 1000, ...extra };
}

test("BD vacía: todas las consultas responden sin romperse", () => {
  assert.deepEqual(listarRondas(), []);
  assert.equal(obtenerRonda("nada-1"), null);
  assert.equal(metricas().total_rondas, 0);
  assert.deepEqual(temperaturas(24), []);
  assert.deepEqual(alertas(), []);
});

test("guarda los eventos una sola vez aunque el ESP32 los reenvíe", () => {
  const ronda = [
    evento("SALIDA", { anterior: "EN_BODEGA", nuevo: "SALIDA_AUTORIZADA", detalle: "RFID" }),
    evento("APROXIMACION", { estacion: "A", detalle: "ultrasonico" }),
    evento("LLEGADA", { estacion: "A", detalle: "ultrasonico" }),
    evento("ENTREGA", { estacion: "A", detalle: "pulsador A" }),
    evento("REINGRESO", { detalle: "RFID" }),
  ];
  guardarSync({ eventosNuevos: ronda, esp32: foto(), recibidoMs: T0 });
  guardarSync({ eventosNuevos: ronda, esp32: foto(), recibidoMs: T0 + 1 });

  const lista = listarRondas();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].entregas, 1);
  assert.equal(lista[0].cierre, "REINGRESO");
  assert.equal(lista[0].eventos, undefined); // la lista no trae los eventos

  const detalle = obtenerRonda(lista[0].id);
  assert.equal(detalle.eventos.length, 5);
  assert.equal(detalle.eventos[0].detalle, "RFID");
});

test("eventos sin anterior/nuevo/detalle (TEMP_ALTA) se guardan con NULL y salen en las alertas", () => {
  guardarSync({ eventosNuevos: [evento("TEMP_ALTA", { detalle: "temp=31.0C" })], esp32: foto(31, true), recibidoMs: T0 });
  guardarSync({ eventosNuevos: [evento("ACCESO_DENEGADO")], esp32: foto(), recibidoMs: T0 });
  guardarSync({ eventosNuevos: [evento("IGNORADA")], esp32: foto(), recibidoMs: T0 });
  const a = alertas();
  assert.deepEqual(
    a.map((e) => e.tipo),
    ["ACCESO_DENEGADO", "TEMP_ALTA"], // nuevas primero, sin IGNORADA
  );
  assert.equal(a[1].anterior, null);
  assert.equal(metricas().accesos_denegados, 1);
});

test("la temperatura se guarda como máximo cada 30 s y solo si no es null", () => {
  const base = T0 + 5 * 60_000; // después de las muestras que dejaron las pruebas anteriores (en T0)
  guardarSync({ eventosNuevos: [], esp32: foto(24.0), recibidoMs: base });
  guardarSync({ eventosNuevos: [], esp32: foto(24.5), recibidoMs: base + 10_000 }); // muy pronto
  guardarSync({ eventosNuevos: [], esp32: foto(null), recibidoMs: base + 40_000 }); // sin lectura
  guardarSync({ eventosNuevos: [], esp32: foto(25.0, true), recibidoMs: base + 45_000 });
  guardarSync({ eventosNuevos: [], esp32: null, recibidoMs: base + 90_000 }); // ESP32 sin foto
  const t = temperaturas(24).filter((m) => m.recibido_ms >= base);
  assert.deepEqual(
    t.map((m) => [m.temperatura, m.alarma]),
    [
      [24.0, false],
      [25.0, true],
    ],
  );
});

test("temperaturas: solo las de la ventana pedida", () => {
  const vieja = Date.now() - 30 * 3_600_000; // hace 30 h
  db.prepare("INSERT INTO temperaturas (recibido_ms, temperatura, alarma) VALUES (?, ?, 0)").run(vieja, 20);
  assert.ok(temperaturas(24).every((m) => m.recibido_ms > vieja));
  assert.ok(temperaturas(48).some((m) => m.recibido_ms === vieja));
});

test("listarRondas: más nuevas primero y máximo 100", () => {
  const muchas = [];
  for (let i = 0; i < 105; i++) {
    muchas.push(evento("SALIDA"), evento("REINGRESO"));
  }
  guardarSync({ eventosNuevos: muchas, esp32: foto(), recibidoMs: T0 });
  const lista = listarRondas();
  assert.equal(lista.length, 100);
  assert.ok(lista[0].inicio > lista[1].inicio);
  assert.equal(metricas().total_rondas, 106);
});
