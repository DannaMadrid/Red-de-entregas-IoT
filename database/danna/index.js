// =====================================================================
//  Punto de entrada de la base de datos. Lo único que necesita
//  backend/src/index.js:
//
//    import { conectarBaseDatos } from "../../database/index.js";
//    const bd = conectarBaseDatos();
//    const { app, memoria } = crearApp({ alRecibirSync: bd.guardarSync });
//    bd.agregarRutas(app);
//
//  El archivo se crea en database/entregas.db (o en la ruta de la variable
//  de entorno RUTA_BD). Para empezar de cero: cerrar el servidor y borrar
//  ese archivo.
// =====================================================================
import { abrirBd, RUTA_BD_POR_DEFECTO } from "./bd.js";
import { crearConsultas } from "./consultas.js";
import { crearGuardador } from "./guardar.js";
import { agregarRutasHistorial } from "./rutas.js";

export function conectarBaseDatos({ ruta = process.env.RUTA_BD ?? RUTA_BD_POR_DEFECTO, registrar = console.log } = {}) {
  const db = abrirBd(ruta);
  const consultas = crearConsultas(db);
  registrar(`[bd] base de datos: ${ruta}`);
  return {
    db,
    consultas,
    guardarSync: crearGuardador(db),
    agregarRutas: (app) => agregarRutasHistorial(app, consultas, registrar),
  };
}
