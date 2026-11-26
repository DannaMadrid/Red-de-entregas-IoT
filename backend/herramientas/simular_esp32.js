// =====================================================================
//  Simulador del ESP32 de la bodega, para ensayar sin hardware.
//
//  Envía al servidor el mismo sync que enviará el firmware (latido cada
//  1 s + eventos pendientes, reenviados hasta recibir el ack). Copia las
//  reglas de mini-entregas-iot/lib/recorrido para la ronda NORMAL:
//  liberaciones, paquetes y lluvia. No simula entradas fuera de orden
//  (eso está probado en pruebas_pc/prueba_recorrido.cpp).
//
//  Uso:  npm run simular                      (servidor en 127.0.0.1:3000)
//        node herramientas/simular_esp32.js http://192.168.137.1:3000
//
//  Teclas:
//    espacio  siguiente paso de la ronda (RFID, ultrasónico, fotocelda, pulsador...)
//    l        alternar lluvia (sensor mojado / seco)
//    p        pausar / reanudar latidos (simula que el ESP32 perdió el WiFi)
//    r        reiniciar el ESP32 (boot nuevo, liberaciones en 0)
//    q        salir
// =====================================================================
import readline from "node:readline";

const URL_SERVIDOR = (process.argv[2] ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const PERIODO_LATIDO_MS = 1000;

// Paso de la ronda: estado al que se llega, evento que se registra,
// estación y si ese evento libera un PARE.
const PASOS = [
  { nuevo: "SALIDA_AUTORIZADA", tipo: "SALIDA", estacion: "-", libera: true, entrada: "RFID" },
  { nuevo: "APROXIMANDO_A", tipo: "APROXIMACION", estacion: "A", libera: false, entrada: "ultrasónico A" },
  { nuevo: "EN_ESTACION_A", tipo: "LLEGADA", estacion: "A", libera: false, entrada: "fotocelda A" },
  { nuevo: "ENTREGADO_A", tipo: "ENTREGA", estacion: "A", libera: true, entrada: "pulsador A" },
  { nuevo: "APROXIMANDO_B", tipo: "APROXIMACION", estacion: "B", libera: false, entrada: "ultrasónico B" },
  { nuevo: "EN_ESTACION_B", tipo: "LLEGADA", estacion: "B", libera: false, entrada: "fotocelda B" },
  { nuevo: "ENTREGADO_B", tipo: "ENTREGA", estacion: "B", libera: true, entrada: "pulsador B" },
  { nuevo: "EN_BODEGA", tipo: "REINGRESO", estacion: "-", libera: false, entrada: "RFID (regreso)" },
];

function entregasHechas(estado) {
  if (["ENTREGADO_A", "APROXIMANDO_B", "EN_ESTACION_B"].includes(estado)) return 1;
  if (estado === "ENTREGADO_B") return 2;
  return 0;
}

function nuevoEsp32() {
  return {
    boot: Math.floor(Math.random() * 0xffffffff).toString(16),
    inicio: Date.now(),
    seq: 0,
    estado: "EN_BODEGA",
    paso: 0,
    recorrido: 0,
    liberaciones: 0,
    mojado: false,
    lluviaRecorrido: false,
    pendientes: [],
  };
}

let esp = nuevoEsp32();
let pausado = false;
let enviando = false;

function registrar(tipo, estacion, anterior, nuevo, detalle) {
  esp.seq += 1;
  esp.pendientes.push({ seq: esp.seq, t_ms: Date.now() - esp.inicio, tipo, estacion, anterior, nuevo, detalle });
}

function avanzar() {
  const paso = PASOS[esp.paso];
  const anterior = esp.estado;
  esp.estado = paso.nuevo;
  if (paso.libera) esp.liberaciones += 1;
  if (paso.tipo === "SALIDA") {
    esp.recorrido += 1;
    esp.lluviaRecorrido = esp.mojado; // si ya está mojado al salir, sale lento
  }
  if (paso.tipo === "REINGRESO") esp.lluviaRecorrido = false;
  registrar(paso.tipo, paso.estacion, anterior, esp.estado);
  esp.paso = (esp.paso + 1) % PASOS.length;
  console.log(`[sim] ${paso.entrada}: ${anterior} -> ${esp.estado}  lib=${esp.liberaciones}`);
  enviar();
}

function alternarLluvia() {
  esp.mojado = !esp.mojado;
  if (esp.mojado && esp.estado !== "EN_BODEGA") esp.lluviaRecorrido = true;
  registrar(esp.mojado ? "LLUVIA_DETECTADA" : "LLUVIA_CESO", "-", esp.estado, esp.estado);
  console.log(`[sim] sensor de lluvia ${esp.mojado ? "MOJADO" : "seco"}  (lluvia en la ronda=${esp.lluviaRecorrido})`);
  enviar();
}

async function enviar() {
  if (pausado || enviando) return;
  enviando = true;
  const cuerpo = {
    boot: esp.boot,
    estado: esp.estado,
    recorrido: esp.recorrido,
    paquetes: esp.estado === "EN_BODEGA" ? 2 : 2 - entregasHechas(esp.estado),
    liberaciones: esp.liberaciones,
    mojado: esp.mojado,
    lluvia_recorrido: esp.lluviaRecorrido,
    temperatura: 24.0,
    alarma: false,
    eventos: esp.pendientes,
  };
  try {
    const r = await fetch(`${URL_SERVIDOR}/api/esp32/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(800),
    });
    const datos = await r.json();
    if (!r.ok) {
      console.log(`[sim] el servidor rechazó el sync: ${datos.error}`);
    } else {
      esp.pendientes = esp.pendientes.filter((ev) => ev.seq > datos.ack);
    }
  } catch (error) {
    console.log(`[sim] sin respuesta del servidor (${error.message}); ${esp.pendientes.length} evento(s) en cola`);
  } finally {
    enviando = false;
  }
}

console.log(`[sim] ESP32 simulado -> ${URL_SERVIDOR}  (boot=${esp.boot})`);
console.log("[sim] espacio=siguiente paso  l=lluvia  p=pausar latidos  r=reiniciar ESP32  q=salir");
console.log(`[sim] estado inicial EN_BODEGA. Próximo: ${PASOS[0].entrada}`);

setInterval(enviar, PERIODO_LATIDO_MS);
enviar();

readline.emitKeypressEvents(process.stdin);
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.on("keypress", (texto, tecla) => {
  if (tecla?.ctrl && tecla.name === "c") process.exit(0);
  switch (tecla?.name ?? texto) {
    case "space":
      avanzar();
      break;
    case "l":
      alternarLluvia();
      break;
    case "p":
      pausado = !pausado;
      console.log(pausado ? "[sim] latidos PAUSADOS (el servidor dejará de verlo en 3 s)" : "[sim] latidos reanudados");
      if (!pausado) enviar();
      break;
    case "r":
      esp = nuevoEsp32();
      console.log(`[sim] ESP32 REINICIADO (boot=${esp.boot}): EN_BODEGA, liberaciones 0`);
      enviar();
      break;
    case "q":
      process.exit(0);
  }
});
