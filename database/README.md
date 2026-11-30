# database/ — base de datos

- **Responsable:** compañera de web (junto con `../frontend/`).
- **Motor:** SQLite con el módulo **`node:sqlite`** que trae Node.js **22.13 o más nuevo** (no hay que instalar
  nada). El archivo `entregas.db` se crea solo al arrancar el servidor y **no se sube a git** (`*.db`).
- **Qué guarda:** todos los **eventos** que envía el ESP32 y una **muestra de temperatura** cada 30 s.
  Las **rondas** y las **métricas** no se guardan: se calculan al consultar a partir de los eventos, así nunca
  quedan a medias aunque el servidor se cierre en mitad de una ronda.

## Archivos

| Archivo | Qué hace |
|---|---|
| `schema.sql` | Tablas `eventos` (clave única `boot` + `seq`) y `temperaturas`. Se aplica solo al arrancar |
| `db.js` | Abre `entregas.db` (o el archivo de la variable `BD_ARCHIVO`, que usan las pruebas) |
| `guardar.js` | `guardarSync(...)`: lo llama el servidor en cada sync del ESP32 (`alRecibirSync`) |
| `rondas.js` | Funciones puras: `armarRondas(eventos)` y `calcularMetricas(rondas, eventos)` |
| `consultas.js` | Consultas de solo lectura (rondas, detalle, métricas, temperaturas, alertas) |
| `rutas.js` | `registrarRutas(app)`: las rutas HTTP de abajo |
| `pruebas/` | `node --test database/pruebas/` (desde la raíz del repo): 19 pruebas |

El enganche está en `../backend/src/index.js` (`crearApp({ alRecibirSync: guardarSync })` y
`registrarRutas(app)`). Si la BD falla, el servidor lo escribe en consola y **el ESP32 recibe su respuesta
igual**: el sistema físico nunca se detiene por la BD.

## Rutas para la página (solo lectura)

| Ruta | Respuesta |
|---|---|
| `GET /api/rondas` | Últimas 100 rondas, más nuevas primero: `id`, `numero`, `inicio`, `fin`, `duracion_ms`, `entregas` (0–1), `con_lluvia`, `cierre`, `estaciones` (`{ A: { aproximacion, llegada, entrega } }`) |
| `GET /api/rondas/:id` | Una ronda con todos sus `eventos`. 404 `{ "error": "Ronda no encontrada" }` |
| `GET /api/metricas` | `total_rondas`, `completas`, `sin_entregas`, `canceladas`, `interrumpidas`, `en_curso`, `duracion_promedio_ms`, `tramo_bodega_a_promedio_ms`, `espera_promedio_ms` `{A}`, `porcentaje_con_lluvia`, `accesos_denegados`, `alarmas_temperatura` (promedios `null` si no hay datos) |

**Una sola estación (2026-11-30):** `ESTACIONES = ["A"]` en `rondas.js`. Una ronda es **completa** si entregó en
A. Los eventos de otras estaciones (el simulador todavía recorre B) se guardan pero no cuentan como entrega ni
como estación. Si algún día vuelve la estación B: `ESTACIONES = ["A", "B"]` (y reaparece `parciales`).
| `GET /api/temperaturas?horas=24` | Muestras `{ recibido_ms, temperatura, alarma }` de las últimas N horas (1 a 168) |
| `GET /api/alertas` | Últimos 50 eventos de tipo `ACCESO_DENEGADO`, `TEMP_ALTA`, `TEMP_NORMAL`, `LLUVIA_DETECTADA`, `LLUVIA_CESO` |

### Cómo se arma una ronda (`rondas.js`)
- `SALIDA` abre una ronda; `REINGRESO` la cierra (`cierre: "REINGRESO"`) y `RECORRIDO_CANCELADO` también
  (`"CANCELADA"`).
- Si el ESP32 se reinicia (cambia `boot`) o llega otra `SALIDA` con una ronda abierta, esa ronda queda
  `"INTERRUMPIDA"`. La que sigue abierta al final queda `"EN_CURSO"`.
- `IGNORADA` no cuenta. Los eventos fuera de una ronda (tarjeta rechazada en la bodega, temperatura) no
  pertenecen a ninguna, pero sí salen en las alertas y en las métricas.
- Métricas: completas / sin entregas = rondas cerradas con `REINGRESO` que entregaron / no entregaron en A;
  duración promedio solo de esas; tramo bodega→A = `LLEGADA` A − `SALIDA`; espera = `ENTREGA` − `LLEGADA`;
  % con lluvia sobre las rondas ya cerradas.

## Cómo probar sin hardware

```powershell
node --test database/pruebas/          # desde la raíz del repo (Node >= 22.13)
cd backend
npm start                              # terminal 1
npm run simular                        # terminal 2: espacio = siguiente paso, l = lluvia
```

Después de una ronda: `http://localhost:3000/api/rondas` y `http://localhost:3000/api/metricas`. Para empezar
de cero, cerrar el servidor y borrar `database/entregas.db`.

Al arrancar, algunas versiones de Node muestran `ExperimentalWarning: SQLite is an experimental feature`. Es
normal: el módulo funciona.

## Reglas para no romper nada

- **No cambien** `/api/esp32/sync` ni `/api/robot/estado` (las usan el ESP32 y el robot) ni los nombres de
  estados y eventos.
- Después de cualquier cambio en `backend/`, `npm test` debe seguir pasando (17 pruebas).
- `backend/src/index.js` es el archivo que se comparte: **avisen a Danna antes de subir cambios ahí**.
