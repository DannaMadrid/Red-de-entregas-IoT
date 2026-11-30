// =====================================================================
//  Visor de la base de datos: muestra QUÉ se guarda y CÓMO se guarda.
//  Solo LEE (abre el archivo en modo lectura): no cambia nada y se puede
//  usar con el servidor corriendo.
//
//  Uso (desde la carpeta database/):
//    node ver.js                   resumen: cuántas filas hay y las últimas
//    node ver.js vivo              cada cambio en la BD apenas ocurre (dejarlo abierto
//                                  en otra terminal mientras corre la ronda)
//    node ver.js vivo --sin-lecturas   igual, sin las lecturas de cada 5 s
//    node ver.js ronda 3           una ronda completa, paso a paso, con sus tiempos
//    node ver.js sql "SELECT * FROM eventos WHERE tipo = 'ENTREGA'"   consulta libre
// =====================================================================
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { RUTA_BD_POR_DEFECTO } from "./bd.js";
import { crearConsultas } from "./consultas.js";

const RUTA = process.env.RUTA_BD ?? RUTA_BD_POR_DEFECTO;
const [comando = "resumen", ...args] = process.argv.slice(2);

if (!existsSync(RUTA)) {
  console.log(`No existe ${RUTA}.\nSe crea sola la primera vez que corre el servidor (npm start en backend/).`);
  process.exit(1);
}
const db = new DatabaseSync(RUTA, { readOnly: true });
db.exec("PRAGMA busy_timeout = 2000;");

// ------------------------------------------------------------ formato
const hora = (ms) =>
  ms == null ? "—" : new Date(ms).toLocaleTimeString("es-CO", { hour12: false });
const seg = (ms) => (ms == null ? "—" : `${(ms / 1000).toFixed(1)} s`);
// Columnas con hora real (ms desde 1970): se muestran como hora
const ES_HORA = new Set(["inicio_ms", "fin_ms", "entrega_ms", "recibido_ms"]);
const valor = (col, v) => (v == null ? "null" : ES_HORA.has(col) ? `${v} (${hora(v)})` : String(v));

// Qué hace cada tipo de evento en las otras tablas (guardar.js)
const EFECTO = {
  SALIDA: "abre una ronda nueva en recorridos",
  APROXIMACION: "anota aproximacion_t_ms de la estación en entregas",
  LLEGADA: "anota llegada_t_ms de la estación en entregas",
  ENTREGA: "anota entrega_t_ms y suma 1 a recorridos.entregas",
  REINGRESO: "cierra la ronda: completado o incompleto",
  RECORRIDO_CANCELADO: "cierra la ronda como cancelado",
  LLUVIA_DETECTADA: "marca hubo_lluvia = 1 en la ronda",
  TEMP_ALTA: "actualiza temp_max_c de la ronda",
};
const efecto = (tipo) => EFECTO[tipo] ?? "solo queda en la bitácora";

function lineaEvento(e) {
  const est = e.estacion ? ` est=${e.estacion}` : "";
  const cambio = e.anterior && e.nuevo && e.anterior !== e.nuevo ? `  ${e.anterior} -> ${e.nuevo}` : "";
  const ronda = e.recorrido_id ? `ronda ${e.recorrido_id}` : "sin ronda";
  return `#${e.id} ${e.tipo}${est}${cambio}  (boot ${e.boot}, seq ${e.seq}, t_ms ${e.t_ms ?? "—"}, ${ronda})`;
}

const contar = (tabla) => db.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).get().n;
const porId = (tabla) => new Map(db.prepare(`SELECT * FROM ${tabla}`).all().map((f) => [f.id, f]));
const maxId = (tabla) => db.prepare(`SELECT COALESCE(MAX(id), 0) AS m FROM ${tabla}`).get().m;

// ============================================================== resumen
function resumen() {
  console.log(`Base de datos: ${RUTA}\n`);
  console.table(Object.fromEntries(["recorridos", "entregas", "eventos", "lecturas"].map((t) => [t, { filas: contar(t) }])));

  console.log("\nÚltimas rondas (tabla recorridos):");
  const rondas = crearConsultas(db).listarRecorridos(5);
  console.table(rondas.map((r) => ({
    id: r.id, numero: r.numero, salida: hora(r.inicio_ms), regreso: hora(r.fin_ms), estado: r.estado,
    entregas: r.entregas, lluvia: r.hubo_lluvia ? "sí" : "no", duracion: seg(r.duracion_ms),
  })));

  console.log("\nÚltimos eventos (tabla eventos):");
  const eventos = db.prepare("SELECT * FROM eventos ORDER BY id DESC LIMIT 10").all().reverse();
  console.table(eventos.map((e) => ({
    id: e.id, hora: hora(e.recibido_ms), tipo: e.tipo, estacion: e.estacion ?? "", de: e.anterior ?? "",
    a: e.nuevo ?? "", seq: e.seq, ronda: e.recorrido_id ?? "",
  })));

  const l = db.prepare("SELECT * FROM lecturas ORDER BY id DESC LIMIT 1").get();
  if (l) {
    console.log(`\nÚltima lectura (${hora(l.recibido_ms)}): estado ${l.estado}, ${l.temperatura ?? "—"} °C, ` +
      `mojado=${l.mojado}, lluvia en la ronda=${l.lluvia_recorrido}, liberaciones=${l.liberaciones}`);
  }
  console.log("\nMás detalle:  node ver.js ronda <id>   |   en vivo:  node ver.js vivo");
}

// ============================================================== ronda N
function ronda(id) {
  const r = crearConsultas(db).detalleRecorrido(Number(id));
  if (!r) return console.log(`No hay una ronda con id ${id}. Ver: node ver.js`);
  console.log(`RONDA ${r.id}  (fila de la tabla recorridos)`);
  for (const [col, v] of Object.entries(r)) {
    if (!["detalle_entregas", "eventos", "duracion_ms"].includes(col)) console.log(`  ${col.padEnd(12)} ${valor(col, v)}`);
  }
  console.log(`  -> duración (fin_t_ms - inicio_t_ms): ${seg(r.duracion_ms)}`);

  for (const e of r.detalle_entregas) {
    console.log(`\nESTACIÓN ${e.estacion}  (fila #${e.id} de la tabla entregas)`);
    for (const col of ["aproximacion_t_ms", "llegada_t_ms", "entrega_t_ms", "entrega_ms"]) {
      console.log(`  ${col.padEnd(18)} ${valor(col, e[col])}`);
    }
    console.log(`  -> bodega hasta la fotocelda (llegada_t_ms - inicio_t_ms): ${seg(e.viaje_ms)}`);
    console.log(`  -> espera en la estación (entrega_t_ms - llegada_t_ms):    ${seg(e.espera_ms)}`);
  }

  console.log(`\nEVENTOS de la ronda (tabla eventos; +t = segundos desde la salida, reloj del ESP32)`);
  for (const e of r.eventos) {
    const mas = r.inicio_t_ms != null && e.t_ms != null ? `+${seg(e.t_ms - r.inicio_t_ms)}` : "";
    console.log(`  ${hora(e.recibido_ms)} ${mas.padStart(8)}  ${lineaEvento(e)}`);
    console.log(`  ${" ".repeat(18)}  => ${efecto(e.tipo)}`);
  }
}

// ============================================================== vivo
function vivo() {
  const conLecturas = !args.includes("--sin-lecturas");
  let ultimoEvento = maxId("eventos");
  let ultimaLectura = maxId("lecturas");
  let recorridos = porId("recorridos");
  let entregas = porId("entregas");
  console.log(`Mirando ${RUTA}`);
  console.log("Cada cambio aparece aquí apenas el servidor lo guarda. Ctrl+C para salir.");
  console.log("  + fila nueva   ~ fila que cambió (columna: antes -> ahora)\n");

  function cambios(tabla, antes, ahora) {
    const lineas = [];
    for (const [id, fila] of ahora) {
      const vieja = antes.get(id);
      if (!vieja) {
        const datos = Object.entries(fila).filter(([c]) => c !== "id").map(([c, v]) => `${c}=${valor(c, v)}`);
        lineas.push(`  + ${tabla} #${id}: ${datos.join(", ")}`);
        continue;
      }
      const dif = Object.keys(fila).filter((c) => fila[c] !== vieja[c]).map((c) => `${c}: ${valor(c, vieja[c])} -> ${valor(c, fila[c])}`);
      if (dif.length) lineas.push(`  ~ ${tabla} #${id}: ${dif.join(", ")}`);
    }
    return lineas;
  }

  setInterval(() => {
    try {
      const lineas = [];
      for (const e of db.prepare("SELECT * FROM eventos WHERE id > ? ORDER BY id").all(ultimoEvento)) {
        lineas.push(`  + eventos ${lineaEvento(e)}`, `      => ${efecto(e.tipo)}`);
        ultimoEvento = e.id;
      }
      const recAhora = porId("recorridos");
      const entAhora = porId("entregas");
      lineas.push(...cambios("recorridos", recorridos, recAhora), ...cambios("entregas", entregas, entAhora));
      recorridos = recAhora;
      entregas = entAhora;
      for (const l of db.prepare("SELECT * FROM lecturas WHERE id > ? ORDER BY id").all(ultimaLectura)) {
        if (conLecturas) {
          lineas.push(`  + lecturas #${l.id}: ${l.estado}, ${l.temperatura ?? "—"} °C, mojado=${l.mojado}, ` +
            `lluvia_recorrido=${l.lluvia_recorrido}, liberaciones=${l.liberaciones}`);
        }
        ultimaLectura = l.id;
      }
      if (lineas.length) console.log(`[${hora(Date.now())}]\n${lineas.join("\n")}`);
    } catch (error) {
      // El servidor estaba escribiendo justo en ese instante: se reintenta en el siguiente segundo
      if (!/locked|busy/i.test(error.message)) console.log(`(no se pudo leer: ${error.message})`);
    }
  }, 1000);
}

// ============================================================== sql libre
function sql(consulta) {
  if (!consulta) return console.log('Ejemplo: node ver.js sql "SELECT tipo, COUNT(*) AS n FROM eventos GROUP BY tipo"');
  console.table(db.prepare(consulta).all());
}

switch (comando) {
  case "resumen": resumen(); break;
  case "vivo": vivo(); break;
  case "ronda": ronda(args[0]); break;
  case "sql": sql(args.join(" ")); break;
  default:
    console.log("Comandos: resumen | vivo [--sin-lecturas] | ronda <id> | sql \"SELECT ...\"");
}
