// =====================================================================
//  Abre la base de datos SQLite y aplica el esquema (schema.sql).
//  Usa node:sqlite, que viene con Node.js 22.13 o más nuevo: no hay que
//  instalar nada. Al arrancar, Node muestra "ExperimentalWarning: SQLite
//  is an experimental feature": es normal, solo avisa que la API es nueva.
// =====================================================================
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

// Rutas relativas a ESTE archivo (database/), sin importar desde dónde se ejecute npm start.
export const RUTA_BD_POR_DEFECTO = fileURLToPath(new URL("./entregas.db", import.meta.url));
const ESQUEMA = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");

/**
 * Abre (o crea) la base de datos.
 * @param {string} ruta  archivo .db, o ":memory:" para las pruebas (BD temporal en RAM)
 */
export function abrirBd(ruta = RUTA_BD_POR_DEFECTO) {
  const db = new DatabaseSync(ruta);
  db.exec("PRAGMA foreign_keys = ON;");
  // WAL: se puede MIRAR la BD (ver.js, DB Browser...) mientras el servidor escribe, sin bloquearlo.
  // Crea dos archivos de apoyo, entregas.db-wal y entregas.db-shm (no van a git).
  db.exec("PRAGMA journal_mode = WAL;");
  // Si alguien está leyendo justo en ese instante, esperar hasta 2 s en vez de fallar.
  db.exec("PRAGMA busy_timeout = 2000;");
  db.exec(ESQUEMA);
  return db;
}

/**
 * Ejecuta fn dentro de una transacción: o se guarda todo, o nada.
 * Así un evento nunca queda guardado a medias (p. ej. el recorrido creado
 * pero el evento no).
 */
export function enTransaccion(db, fn) {
  db.exec("BEGIN");
  try {
    const resultado = fn();
    db.exec("COMMIT");
    return resultado;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
