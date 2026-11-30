// Pruebas de la base de datos, sin servidor ni hardware (BD temporal en memoria).
// Correr desde database/:   node --test
import assert from "node:assert/strict";
import { test } from "node:test";

import { abrirBd } from "../bd.js";
import { crearConsultas } from "../consultas.js";
import { crearGuardador, temperaturaDelDetalle } from "../guardar.js";
import { agregarRutasHistorial } from "../rutas.js";

// ---------------------------------------------------------------------
//  Un "ESP32 de mentira" que arma lo mismo que le pasa el servidor a
//  alRecibirSync: { eventosNuevos, esp32, boot, recibidoMs }
// ---------------------------------------------------------------------
function crearPrueba(opciones) {
  const db = abrirBd(":memory:");
  const guardarSync = crearGuardador(db, opciones);
  const consultas = crearConsultas(db);
  let seq = 0;
  let boot = "aaaa0001";
  let reloj = 1_800_000_000_000; // hora real (ms)
  let tMs = 10_000;              // reloj del ESP32
  const foto = { estado: "EN_BODEGA", recorrido: 0, liberaciones: 0, mojado: false,
    lluvia_recorrido: false, temperatura: 24, alarma: false };

  return {
    db, consultas, guardarSync, foto,
    /** Avanza los dos relojes. */
    esperar(ms) { reloj += ms; tMs += ms; },
    /** Simula un reinicio del ESP32. */
    reiniciar() { boot = "bbbb0002"; seq = 0; tMs = 1000; Object.assign(foto, { estado: "EN_BODEGA", recorrido: 0 }); },
    /** Un sync con estos eventos (ya filtrados por el servidor). */
    sync(...eventos) {
      const eventosNuevos = eventos.map(([tipo, estacion = "-", detalle]) => {
        seq += 1;
        return { seq, t_ms: tMs, tipo, estacion, detalle, boot, recibidoMs: reloj };
      });
      guardarSync({ eventosNuevos, esp32: { ...foto }, boot, recibidoMs: reloj });
      return eventosNuevos;
    },
    /** Reenvía eventos ya enviados (como si el servidor se hubiera reiniciado). */
    reenviar(eventosNuevos) {
      guardarSync({ eventosNuevos, esp32: { ...foto }, boot, recibidoMs: reloj });
    },
    unaRonda({ entregar = true } = {}) {
      Object.assign(foto, { estado: "SALIDA_AUTORIZADA", recorrido: foto.recorrido + 1 });
      this.sync(["SALIDA", "-", "RFID"]);
      this.esperar(4000); foto.estado = "APROXIMANDO_A"; this.sync(["APROXIMACION", "A", "ultrasonico"]);
      this.esperar(2000); foto.estado = "EN_ESTACION_A"; this.sync(["LLEGADA", "A", "fotocelda"]);
      if (entregar) { this.esperar(5000); foto.estado = "ENTREGADO_A"; this.sync(["ENTREGA", "A", "pulsador A"]); }
      this.esperar(9000); foto.estado = "EN_BODEGA"; this.sync(["REINGRESO", "-", "RFID"]);
    },
  };
}

const filas = (db, tabla) => db.prepare(`SELECT * FROM ${tabla} ORDER BY id`).all();

test("una ronda de una sola parada queda completa, con tiempos del reloj del ESP32", () => {
  const p = crearPrueba();
  p.unaRonda();
  const [r] = filas(p.db, "recorridos");
  assert.equal(r.estado, "completado");
  assert.equal(r.entregas, 1);
  assert.equal(r.numero, 1);
  const [detalle] = p.consultas.listarRecorridos();
  assert.equal(detalle.duracion_ms, 20_000);                // 4 + 2 + 5 + 9 s
  const [a] = detalle.detalle_entregas;
  assert.equal(a.estacion, "A");
  assert.equal(a.viaje_ms, 6000);                            // salida -> fotocelda
  assert.equal(a.espera_ms, 5000);                           // fotocelda -> pulsador
  assert.equal(filas(p.db, "eventos").length, 5);
  assert.ok(filas(p.db, "eventos").every((e) => e.recorrido_id === r.id));
});

test("un evento repetido no se guarda dos veces ni abre otra ronda", () => {
  const p = crearPrueba();
  Object.assign(p.foto, { estado: "SALIDA_AUTORIZADA", recorrido: 1 });
  const enviados = p.sync(["SALIDA", "-", "RFID"]);
  p.reenviar(enviados);
  assert.equal(filas(p.db, "eventos").length, 1);
  assert.equal(filas(p.db, "recorridos").length, 1);
});

test("volver sin entregar = incompleto; cancelar = cancelado", () => {
  const p = crearPrueba();
  p.unaRonda({ entregar: false });
  p.foto.estado = "SALIDA_AUTORIZADA"; p.sync(["SALIDA", "-", "RFID"]);
  p.foto.estado = "EN_BODEGA"; p.sync(["RECORRIDO_CANCELADO", "-", "operario"]);
  assert.deepEqual(filas(p.db, "recorridos").map((r) => r.estado), ["incompleto", "cancelado"]);
});

test("si el ESP32 se reinicia a mitad de ronda, esa ronda queda interrumpida", () => {
  const p = crearPrueba();
  p.foto.estado = "SALIDA_AUTORIZADA"; p.sync(["SALIDA", "-", "RFID"]);
  p.reiniciar();
  p.sync(); // primer latido del arranque nuevo, sin eventos
  assert.equal(filas(p.db, "recorridos")[0].estado, "interrumpido");
  p.unaRonda(); // la siguiente ronda funciona normal (seq vuelve a 1 con otro boot)
  assert.deepEqual(filas(p.db, "recorridos").map((r) => r.estado), ["interrumpido", "completado"]);
});

test("lluvia y temperatura de la ronda", () => {
  const p = crearPrueba();
  p.foto.estado = "SALIDA_AUTORIZADA"; p.sync(["SALIDA", "-", "RFID"]);
  p.foto.mojado = true; p.foto.lluvia_recorrido = true; p.sync(["LLUVIA_DETECTADA", "-", "sensor lluvia"]);
  p.sync(["TEMP_ALTA", "-", "temp=31.5C"]);
  p.foto.temperatura = 26; p.sync();
  const [r] = filas(p.db, "recorridos");
  assert.equal(r.hubo_lluvia, 1);
  assert.equal(r.temp_max_c, 31.5);
  assert.equal(temperaturaDelDetalle("temp=-2.5C"), -2.5);
  assert.equal(temperaturaDelDetalle(undefined), null);
});

test("las lecturas se guardan cada 5 s o cuando cambia el estado, no cada segundo", () => {
  const p = crearPrueba();
  p.sync();                                           // 1.ª lectura
  for (let i = 0; i < 3; i++) { p.esperar(1000); p.sync(); } // 3 s sin cambios: nada
  p.esperar(2000); p.sync();                          // 5 s: 2.ª lectura
  p.foto.estado = "SALIDA_AUTORIZADA"; p.sync(["SALIDA"]); // cambio de estado: 3.ª
  assert.equal(filas(p.db, "lecturas").length, 3);
});

test("con dos estaciones, la ronda está completa solo con las dos entregas", () => {
  const p = crearPrueba({ estaciones: ["A", "B"] });
  p.unaRonda();
  assert.equal(filas(p.db, "recorridos")[0].estado, "incompleto");
});

test("métricas y rutas de historial", () => {
  const p = crearPrueba();
  p.unaRonda();
  p.foto.mojado = true; p.foto.lluvia_recorrido = true;
  p.unaRonda();
  p.sync(["ACCESO_DENEGADO", "-", "RFID"]);
  const m = p.consultas.metricas();
  assert.equal(m.rondas.total, 2);
  assert.equal(m.rondas.completadas, 2);
  assert.equal(m.rondas.con_lluvia, 1);
  assert.equal(m.duracion_promedio_ms, 20_000);
  assert.equal(m.por_estacion.A.entregas, 2);
  assert.deepEqual(filas(p.db, "entregas").map((e) => e.id), [1, 2]); // ids seguidos, sin saltos
  assert.equal(m.por_estacion.A.espera_promedio_ms, 5000);
  assert.equal(m.accesos_denegados, 1);

  // Las rutas, con un "app" de mentira que guarda las funciones
  const rutas = {};
  agregarRutasHistorial({ get: (ruta, fn) => { rutas[ruta] = fn; } }, p.consultas, () => {});
  const pedir = (ruta, params = {}, query = {}) => {
    const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(d) { this.datos = d; return this; } };
    rutas[ruta]({ params, query, path: ruta }, res);
    return res;
  };
  assert.equal(pedir("/api/recorridos").datos.length, 2);
  assert.equal(pedir("/api/recorridos/:id", { id: "1" }).datos.eventos.length, 5);
  assert.equal(pedir("/api/recorridos/:id", { id: "99" }).codigo, 404);
  assert.equal(pedir("/api/recorridos/:id", { id: "abc" }).codigo, 404);
  assert.equal(pedir("/api/eventos", {}, { limite: "3" }).datos.length, 3);
  assert.equal(pedir("/api/recorridos/metricas").datos.rondas.total, 2);
});
