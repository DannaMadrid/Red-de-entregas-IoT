# database/ — base de datos

- **Motor:** SQLite con el módulo **`node:sqlite`** que ya trae Node.js 22.13 o más nuevo. No hay que
  instalar nada; el archivo `entregas.db` se crea solo y **no se sube a git** (ver `.gitignore`).
- **Origen del diseño:** el backend con SQLite de Michel (`Proyecto-IoT-Auto`), adaptado al formato real
  que envía el ESP32 (`../backend/README.md`). Ronda de **una sola parada** (estación A, decisión del
  2026-11-29); para volver a dos estaciones: `ESTACIONES_DE_LA_RONDA` en `guardar.js`.
- **No cambia** `/api/esp32/sync` ni `/api/robot/estado`. Si la BD falla, el servidor lo anota en consola
  y el ESP32 y el robot siguen funcionando.

## Archivos

| Archivo | Qué hace |
|---|---|
| `schema.sql` | Tablas: `recorridos` (rondas), `entregas` (tiempos por estación), `eventos` (bitácora completa), `lecturas` (temperatura y lluvia cada 5 s) |
| `bd.js` | Abre/crea el archivo y aplica el esquema |
| `guardar.js` | `guardarSync`: recibe lo del enganche `alRecibirSync` y arma rondas y entregas a partir de los eventos |
| `consultas.js` | Lecturas para la web: historial, detalle de una ronda, métricas |
| `rutas.js` | Rutas de solo lectura: `GET /api/recorridos`, `/api/recorridos/:id`, `/api/eventos`, `/api/lecturas`, `/api/recorridos/metricas` |
| `index.js` | `conectarBaseDatos()`: lo único que importa el servidor |
| `ver.js` | Visor de consola de SOLO LECTURA: qué hay guardado y qué cambia en vivo |
| `pruebas/bd.test.js` | 8 pruebas sin servidor ni hardware (BD temporal en memoria) |

## Cómo se conecta al servidor (`../backend/src/index.js`)

```js
import { conectarBaseDatos } from "../../database/index.js";

const bd = conectarBaseDatos();
const { app, memoria } = crearApp({ alRecibirSync: bd.guardarSync });
bd.agregarRutas(app);
```

## Cómo se arma una ronda a partir de los eventos

| Evento del ESP32 | Efecto en la BD |
|---|---|
| `SALIDA` | Abre un recorrido (`en_curso`) |
| `APROXIMACION` / `LLEGADA` / `ENTREGA` con estación | Guarda el tiempo de esa etapa en `entregas` (solo la primera vez) |
| `REINGRESO` | Cierra: `completado` si hubo todas las entregas, `incompleto` si no |
| `RECORRIDO_CANCELADO` | Cierra: `cancelado` |
| `LLUVIA_DETECTADA` (o `lluvia_recorrido` en el latido) | Marca la ronda con lluvia |
| `TEMP_ALTA` (o la temperatura del latido) | Temperatura máxima de la ronda |
| Latido o evento con otro `boot` y una ronda abierta | El ESP32 se reinició: `interrumpido` |
| Los demás (`ACCESO_DENEGADO`, `IGNORADA`, ...) | Solo quedan en la bitácora |

Un evento se identifica por (`boot`, `seq`): nunca se guarda dos veces. Las **duraciones** se calculan con el
reloj del ESP32 (`t_ms`), que es exacto aunque un evento llegue tarde al servidor.

## Ver qué se está guardando (`ver.js`)

Solo lee: se puede usar con el servidor corriendo, en otra terminal, desde `database/`.

```powershell
node ver.js                        # resumen: filas por tabla, últimas rondas y eventos
node ver.js vivo                   # cada fila nueva (+) o cambiada (~) apenas se guarda
node ver.js vivo --sin-lecturas    # igual, sin las lecturas de cada 5 s
node ver.js ronda 3                # una ronda paso a paso, con tiempos y qué hizo cada evento
node ver.js sql "SELECT tipo, COUNT(*) AS n FROM eventos GROUP BY tipo"
```

La BD usa el modo **WAL** de SQLite: quien lee no bloquea al servidor que escribe. Por eso, junto a
`entregas.db` aparecen `entregas.db-wal` y `entregas.db-shm`. Para copiar la BD a otro lado, cerrar
antes el servidor (así todo queda dentro de `entregas.db`).

Para verla como tablas en una ventana: **DB Browser for SQLite** (gratis), abriendo `entregas.db` en
modo solo lectura ("Open Database Read Only").

## Probar

```powershell
cd database
node --test                 # 8 pruebas

cd ..\backend
npm test                    # las 17 del servidor siguen pasando
npm start                   # terminal 1 (debe decir "[bd] base de datos: ...\entregas.db")
npm run simular             # terminal 2: dar una ronda con espacio
```

Luego abrir `http://localhost:3000/api/recorridos` y `http://localhost:3000/api/recorridos/metricas`.
Para empezar de cero: cerrar el servidor y borrar `database/entregas.db`.
Para mirar las tablas a mano sirve la extensión "SQLite Viewer" de VS Code.

Al arrancar, Node muestra `ExperimentalWarning: SQLite is an experimental feature`. Es normal en Node 22.
