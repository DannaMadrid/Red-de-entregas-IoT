// Consultas de solo lectura para la página (las usa database/rutas.js).
import { db } from "./db.js";
import { armarRondas, calcularMetricas } from "./rondas.js";

const MAX_RONDAS = 100;
const MAX_ALERTAS = 50;
const MAX_HORAS = 168; // una semana
const TIPOS_ALERTA = ["ACCESO_DENEGADO", "TEMP_ALTA", "TEMP_NORMAL", "LLUVIA_DETECTADA", "LLUVIA_CESO"];

const todosLosEventos = db.prepare("SELECT * FROM eventos ORDER BY recibido_ms, id");
const ultimasAlertas = db.prepare(`
  SELECT * FROM eventos WHERE tipo IN (${TIPOS_ALERTA.map(() => "?").join(", ")})
  ORDER BY recibido_ms DESC, id DESC LIMIT ${MAX_ALERTAS}`);
const temperaturasDesde = db.prepare(
  "SELECT recibido_ms, temperatura, alarma FROM temperaturas WHERE recibido_ms >= ? ORDER BY recibido_ms",
);

// Con cientos o pocos miles de eventos, armar todas las rondas es instantáneo.
function rondas() {
  return armarRondas(todosLosEventos.all());
}

/** Últimas rondas, más nuevas primero, sin sus eventos. */
export function listarRondas() {
  return rondas()
    .reverse()
    .slice(0, MAX_RONDAS)
    .map(({ eventos, boot, ...resumen }) => resumen);
}

/** Una ronda con todos sus eventos, o null si no existe. */
export function obtenerRonda(id) {
  return rondas().find((r) => r.id === id) ?? null;
}

export function metricas() {
  const eventos = todosLosEventos.all();
  return calcularMetricas(armarRondas(eventos), eventos);
}

/** Muestras de temperatura de las últimas `horas` (1 a 168), en orden cronológico. */
export function temperaturas(horas = 24) {
  const h = Math.min(Math.max(Number(horas) || 24, 1), MAX_HORAS);
  return temperaturasDesde
    .all(Date.now() - h * 3_600_000)
    .map((m) => ({ recibido_ms: m.recibido_ms, temperatura: m.temperatura, alarma: m.alarma === 1 }));
}

/** Últimas alertas (accesos denegados, temperatura, lluvia), nuevas primero. */
export function alertas() {
  return ultimasAlertas.all(...TIPOS_ALERTA);
}
