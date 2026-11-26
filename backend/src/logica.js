// =====================================================================
//  Lógica del servidor puente, sin red ni Express (se prueba con
//  node --test, ver pruebas/logica.test.js).
//
//  El ESP32 es quien lleva la máquina de la ronda (lib/recorrido) y el
//  contador de liberaciones. El servidor solo:
//   1. guarda la última foto del ESP32 y sus eventos (sin repetidos),
//   2. calcula la ORDEN para el robot,
//   3. decide si el sistema está "conectado" (latido reciente).
// =====================================================================

// Mismos nombres que nombreEstado() en mini-entregas-iot/lib/recorrido.
export const ESTADOS = [
  "EN_BODEGA",
  "SALIDA_AUTORIZADA",
  "APROXIMANDO_A",
  "EN_ESTACION_A",
  "ENTREGADO_A",
  "APROXIMANDO_B",
  "EN_ESTACION_B",
  "ENTREGADO_B",
];

// El ESP32 envía un latido cada 1 s. Con 3 s sin latido se da por
// perdido (tolera 2 latidos perdidos) y el robot pasa a modo degradado
// (PARE de 3 s, como el original).
export const TIEMPO_SIN_LATIDO_MS = 3000;

// Solo en memoria mientras no exista la base de datos.
export const MAX_EVENTOS_MEMORIA = 500;

/** Devuelve la memoria vacía del servidor. */
export function crearMemoria() {
  return {
    esp32: null,               // última foto: estado, liberaciones, lluvia...
    ultimoLatidoMs: null,      // cuándo llegó el último sync del ESP32
    boot: null,                // identificador del arranque actual del ESP32
    ultimoSeq: 0,              // mayor seq guardado de ese arranque (= ack)
    eventos: [],               // eventos recibidos, el más viejo primero
    ultimaConsultaRobotMs: null,
  };
}

/**
 * Orden para el robot según el estado de la ronda (acordada en CLAUDE.md):
 * - EN_BODEGA o EN_ESTACION_x -> DETENERSE (respaldo si la cámara no vio la señal)
 * - APROXIMANDO_x o lluvia en la ronda -> LENTO
 * - si no -> NORMAL
 */
export function calcularOrden(estado, lluviaRecorrido) {
  if (estado === "EN_BODEGA" || estado === "EN_ESTACION_A" || estado === "EN_ESTACION_B") {
    return "DETENERSE";
  }
  if (estado === "APROXIMANDO_A" || estado === "APROXIMANDO_B" || lluviaRecorrido) {
    return "LENTO";
  }
  return "NORMAL";
}

function esEnteroNoNegativo(valor) {
  return Number.isInteger(valor) && valor >= 0;
}

/**
 * Revisa el cuerpo que manda el ESP32.
 * Devuelve: null si está bien, o un texto con el primer error.
 */
export function validarSync(cuerpo) {
  if (cuerpo === null || typeof cuerpo !== "object") return "el cuerpo debe ser un objeto JSON";
  if (!(typeof cuerpo.boot === "string" || Number.isInteger(cuerpo.boot)) || cuerpo.boot === "") {
    return "boot debe ser un texto o un entero";
  }
  if (!ESTADOS.includes(cuerpo.estado)) return `estado desconocido: ${cuerpo.estado}`;
  if (!esEnteroNoNegativo(cuerpo.liberaciones)) return "liberaciones debe ser un entero >= 0";
  if (cuerpo.eventos !== undefined) {
    if (!Array.isArray(cuerpo.eventos)) return "eventos debe ser una lista";
    for (const ev of cuerpo.eventos) {
      if (ev === null || typeof ev !== "object") return "cada evento debe ser un objeto";
      if (!Number.isInteger(ev.seq) || ev.seq < 1) return "cada evento necesita seq entero >= 1";
      if (typeof ev.tipo !== "string" || ev.tipo === "") return "cada evento necesita tipo";
    }
  }
  return null;
}

/**
 * Aplica un sync del ESP32 (ya validado).
 * Recibe: memoria (se modifica), cuerpo del ESP32, hora actual en ms.
 * Devuelve: { ack, nuevos } — ack = mayor seq guardado de este arranque;
 *   el ESP32 borra de su cola todo evento con seq <= ack.
 */
export function procesarSync(memoria, cuerpo, ahoraMs) {
  const boot = String(cuerpo.boot);
  if (boot !== memoria.boot) {
    // El ESP32 se reinició: su seq vuelve a empezar desde 1.
    memoria.boot = boot;
    memoria.ultimoSeq = 0;
  }

  let nuevos = 0;
  const eventos = [...(cuerpo.eventos ?? [])].sort((a, b) => a.seq - b.seq);
  for (const ev of eventos) {
    if (ev.seq <= memoria.ultimoSeq) continue; // reenvío de uno ya guardado
    memoria.eventos.push({ ...ev, boot, recibidoMs: ahoraMs });
    memoria.ultimoSeq = ev.seq;
    nuevos += 1;
  }
  if (memoria.eventos.length > MAX_EVENTOS_MEMORIA) {
    memoria.eventos.splice(0, memoria.eventos.length - MAX_EVENTOS_MEMORIA);
  }

  memoria.esp32 = {
    estado: cuerpo.estado,
    liberaciones: cuerpo.liberaciones,
    recorrido: cuerpo.recorrido ?? null,
    paquetes: cuerpo.paquetes ?? null,
    mojado: Boolean(cuerpo.mojado),
    lluvia_recorrido: Boolean(cuerpo.lluvia_recorrido),
    temperatura: typeof cuerpo.temperatura === "number" ? cuerpo.temperatura : null,
    alarma: Boolean(cuerpo.alarma),
  };
  memoria.ultimoLatidoMs = ahoraMs;
  return { ack: memoria.ultimoSeq, nuevos };
}

/** True si el último latido del ESP32 es reciente. */
export function esp32Conectado(memoria, ahoraMs) {
  return memoria.ultimoLatidoMs !== null && ahoraMs - memoria.ultimoLatidoMs <= TIEMPO_SIN_LATIDO_MS;
}

/**
 * Lo que recibe el robot (control/sistema.py:EstadoSistema).
 * Sin ESP32 reciente: conectado=false y el robot usa el PARE de 3 s.
 */
export function vistaRobot(memoria, ahoraMs) {
  const esp32 = memoria.esp32;
  if (!esp32Conectado(memoria, ahoraMs)) {
    return {
      conectado: false,
      orden: "NORMAL",
      liberaciones: esp32 ? esp32.liberaciones : 0,
      estado: esp32 ? esp32.estado : "SIN_ESP32",
    };
  }
  return {
    conectado: true,
    orden: calcularOrden(esp32.estado, esp32.lluvia_recorrido),
    liberaciones: esp32.liberaciones,
    estado: esp32.estado,
  };
}

/** Todo lo que sabe el servidor, para depurar en el navegador. */
export function vistaCompleta(memoria, ahoraMs, ultimosEventos = 20) {
  const edad = (ms) => (ms === null ? null : ahoraMs - ms);
  return {
    robot: vistaRobot(memoria, ahoraMs),
    esp32: memoria.esp32,
    esp32_conectado: esp32Conectado(memoria, ahoraMs),
    ms_desde_latido: edad(memoria.ultimoLatidoMs),
    ms_desde_consulta_robot: edad(memoria.ultimaConsultaRobotMs),
    boot: memoria.boot,
    ultimo_seq: memoria.ultimoSeq,
    total_eventos: memoria.eventos.length,
    eventos: memoria.eventos.slice(-ultimosEventos),
  };
}
