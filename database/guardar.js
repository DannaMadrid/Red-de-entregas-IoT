// Guarda lo que manda el ESP32. El servidor llama a guardarSync en cada sync
// (≈ 1 vez por segundo) a través de alRecibirSync (backend/src/servidor.js).
// Si esto lanza un error, el ESP32 recibe su respuesta igual.
import { db } from "./db.js";

const MUESTRA_TEMPERATURA_MS = 30_000; // como máximo una muestra cada 30 s

const insertarEvento = db.prepare(`
  INSERT OR IGNORE INTO eventos (boot, seq, tipo, estacion, anterior, nuevo, detalle, t_ms, recibido_ms)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const insertarTemperatura = db.prepare(
  "INSERT INTO temperaturas (recibido_ms, temperatura, alarma) VALUES (?, ?, ?)",
);

let ultimaMuestraMs = null;

export function guardarSync({ eventosNuevos, esp32, recibidoMs }) {
  for (const e of eventosNuevos ?? []) {
    insertarEvento.run(
      e.boot,
      e.seq,
      e.tipo,
      e.estacion ?? null,
      e.anterior ?? null,
      e.nuevo ?? null,
      e.detalle ?? null,
      e.t_ms ?? null,
      e.recibidoMs,
    );
  }

  const temperatura = esp32?.temperatura;
  if (temperatura == null) return;
  if (ultimaMuestraMs !== null && recibidoMs - ultimaMuestraMs < MUESTRA_TEMPERATURA_MS) return;
  insertarTemperatura.run(recibidoMs, temperatura, esp32.alarma ? 1 : 0);
  ultimaMuestraMs = recibidoMs;
}
