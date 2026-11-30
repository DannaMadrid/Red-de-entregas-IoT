// Conexión a la base de datos (un solo archivo SQLite). Necesita Node >= 22.13.
// El archivo es database/entregas.db (fuera de git); las pruebas usan otro con BD_ARCHIVO.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const archivo = process.env.BD_ARCHIVO ?? fileURLToPath(new URL("./entregas.db", import.meta.url));

export const db = new DatabaseSync(archivo);
db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
