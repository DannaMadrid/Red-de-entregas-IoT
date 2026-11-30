// Pruebas del notificador de Telegram con un envío falso (sin internet).
// Correr desde la raíz del repo:  node --test notificaciones/pruebas/
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { crearNotificador } from "../telegram.js";

const archivo = join(tmpdir(), `telegram-prueba-${process.pid}.json`);
const CONFIG = { token: "123:ABC", chats: { conductor: 11, bodega: 22, estacion: 33 } };
writeFileSync(archivo, JSON.stringify(CONFIG));
after(() => rmSync(archivo, { force: true }));

const salida = { eventosNuevos: [{ tipo: "SALIDA", estacion: "-" }], esp32: { estado: "SALIDA_AUTORIZADA", recorrido: 1 } };
const silencio = () => {}; // para que las pruebas no llenen la consola

test("sin archivo de configuración: null (Telegram desactivado)", () => {
  assert.equal(crearNotificador({ archivo: join(tmpdir(), "no-existe-telegram.json"), registrar: silencio }), null);
});

test("archivo sin token o sin chats: null", () => {
  const malo = join(tmpdir(), `telegram-malo-${process.pid}.json`);
  writeFileSync(malo, JSON.stringify({ chats: {} }));
  try {
    assert.equal(crearNotificador({ archivo: malo, registrar: silencio }), null);
  } finally {
    rmSync(malo, { force: true });
  }
});

test("envía cada aviso al chat de su destinatario", async () => {
  const enviados = [];
  const notificar = crearNotificador({ archivo, registrar: silencio, enviar: async (...a) => enviados.push(a) });
  await notificar(salida);
  assert.deepEqual(enviados, [["123:ABC", 22, "🚚 El conductor salió de la bodega (ronda #1)"]]);
});

test("los mensajes a un mismo chat salen en orden", async () => {
  const enviados = [];
  const notificar = crearNotificador({
    archivo,
    registrar: silencio,
    // el primero tarda más: si se enviaran en paralelo llegarían al revés
    enviar: (t, chat, texto) =>
      new Promise((ok) => setTimeout(() => ok(enviados.push(texto)), texto.includes("cerca") ? 30 : 1)),
  });
  await notificar({
    eventosNuevos: [{ tipo: "APROXIMACION", estacion: "A" }, { tipo: "LLEGADA", estacion: "A" }],
    esp32: { estado: "EN_ESTACION_A" },
  });
  assert.deepEqual(enviados, ["📍 El conductor está cerca", "🛑 El conductor llegó a la estación"]);
});

test("si Telegram falla no lanza error y lo escribe una sola vez", async () => {
  const mensajes = [];
  const notificar = crearNotificador({
    archivo,
    registrar: (m) => mensajes.push(m),
    enviar: async () => {
      throw new Error("sin internet");
    },
  });
  await notificar(salida);
  await notificar(salida);
  assert.equal(mensajes.filter((m) => m.includes("sin internet")).length, 1);
});

test("un destinatario sin chat configurado se salta", async () => {
  const parcial = join(tmpdir(), `telegram-parcial-${process.pid}.json`);
  writeFileSync(parcial, JSON.stringify({ token: "123:ABC", chats: { bodega: 22 } }));
  try {
    const enviados = [];
    const notificar = crearNotificador({ archivo: parcial, registrar: silencio, enviar: async (...a) => enviados.push(a) });
    await notificar({ eventosNuevos: [{ tipo: "ENTREGA", estacion: "A" }], esp32: { estado: "ENTREGADO_A" } });
    assert.deepEqual(
      enviados.map((a) => a[1]),
      [22],
    );
  } finally {
    rmSync(parcial, { force: true });
  }
});
