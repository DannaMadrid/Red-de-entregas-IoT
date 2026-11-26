# database/ — base de datos

- **Responsable:** compañera de web (junto con `../frontend/`).
- **Motor acordado:** SQLite con el módulo **`node:sqlite`** que ya trae Node.js 22.13 o más nuevo. No
  hay que instalar nada; el archivo `.db` se crea solo y **no se sube a git** (`*.db` está en `.gitignore`).
- **Para qué:** hoy el servidor guarda los eventos **solo en memoria**: máximo 500, y se pierden al
  cerrarlo. La base de datos da el historial de rondas y las métricas para la página y el artículo.

Antes de empezar, lee en el [README principal](../README.md) cómo funciona el sistema y las reglas para
trabajar con la misma cuenta. Los campos de cada evento y los estados están explicados en
[`../frontend/README.md`](../frontend/README.md#los-eventos).

---

## 1. Dónde se conecta: `alRecibirSync`

El servidor (`../backend/src/servidor.js`) ya tiene un **punto de enganche**: una función que se llama
cada vez que el ESP32 envía datos (≈1 vez por segundo). **No hace falta editar la lógica del servidor**,
solo pasarle esa función al crearlo, en `../backend/src/index.js` (el lugar está marcado con un
comentario):

```js
import { guardarSync } from "../../database/guardar.js";
const { app, memoria } = crearApp({ alRecibirSync: guardarSync });
```

La función recibe un objeto con:

| Campo | Qué es |
|---|---|
| `eventosNuevos` | Lista de eventos que llegaron **por primera vez**. Vacía en los latidos sin novedad. **Nunca trae repetidos**, aunque el ESP32 reenvíe: el servidor ya los filtra |
| `esp32` | Foto actual: `estado`, `recorrido`, `paquetes`, `liberaciones`, `mojado`, `lluvia_recorrido`, `temperatura` (puede ser `null`), `alarma` |
| `boot` | Arranque actual del ESP32 |
| `recibidoMs` | Hora del servidor (ms desde 1970) |

Si la función lanza un error, el servidor lo escribe en consola y **el ESP32 recibe su respuesta
igual**: un fallo de la base de datos nunca detiene el sistema físico. Esto lo comprueba una prueba
automática (`npm test` en `backend/`).

Cada evento de `eventosNuevos` tiene: `seq`, `boot`, `tipo`, `estacion`, `t_ms`, `recibidoMs` y,
según el tipo, `anterior`, `nuevo`, `detalle`. **La clave única de un evento es (`boot`, `seq`)**:
`seq` vuelve a 1 cada vez que el ESP32 se reinicia.

---

## 2. Ejemplo mínimo para arrancar

Es solo un punto de partida para ver datos guardados. El diseño de las tablas lo decide la responsable.

`database/schema.sql`:

```sql
CREATE TABLE IF NOT EXISTS eventos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  boot        TEXT    NOT NULL,
  seq         INTEGER NOT NULL,
  tipo        TEXT    NOT NULL,       -- SALIDA, ENTREGA, LLEGADA... (ver frontend/README.md)
  estacion    TEXT,                   -- 'A', 'B' o '-'
  anterior    TEXT,                   -- estado antes (NULL en TEMP_ALTA/TEMP_NORMAL)
  nuevo       TEXT,                   -- estado después
  detalle     TEXT,                   -- RFID, pulsador A, temp=31.0C...
  t_ms        INTEGER,                -- ms desde que arrancó el ESP32
  recibido_ms INTEGER NOT NULL,       -- hora real (ms desde 1970)
  UNIQUE (boot, seq)                  -- un evento nunca se guarda dos veces
);
```

`database/guardar.js`:

```js
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

// Rutas relativas a ESTE archivo (database/), sin importar desde dónde se ejecute npm start.
const db = new DatabaseSync(fileURLToPath(new URL("./entregas.db", import.meta.url)));
db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));

const insertar = db.prepare(`
  INSERT OR IGNORE INTO eventos (boot, seq, tipo, estacion, anterior, nuevo, detalle, t_ms, recibido_ms)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);

export function guardarSync({ eventosNuevos }) {
  for (const e of eventosNuevos) {
    insertar.run(e.boot, e.seq, e.tipo, e.estacion ?? null, e.anterior ?? null, e.nuevo ?? null,
                 e.detalle ?? null, e.t_ms ?? null, e.recibidoMs);
  }
}
```

Para probar sin hardware: `npm start` y `npm run simular` en `backend/` (ver README principal), dar una
ronda con espacio y revisar que la tabla `eventos` tenga filas. Este ejemplo se probó así contra el
servidor real: guarda cada evento una sola vez aunque el ESP32 lo reenvíe.

Al arrancar, Node muestra `ExperimentalWarning: SQLite is an experimental feature`. Es normal en Node 22:
el módulo funciona; solo avisa que su API todavía puede cambiar.

---

## 3. Ideas para las métricas (de los eventos)

| Métrica | Cómo sale |
|---|---|
| Duración de una ronda | `recibido_ms` del `REINGRESO` − el del `SALIDA` anterior |
| Tiempo entre estaciones | `LLEGADA` de B − `ENTREGA` de A |
| Espera en cada estación | `ENTREGA` − `LLEGADA` de la misma estación |
| Rondas completas vs. incompletas | Cuántas `ENTREGA` hubo entre `SALIDA` y `REINGRESO` (0, 1 o 2) |
| Rondas con lluvia | Hubo `LLUVIA_DETECTADA` entre `SALIDA` y `REINGRESO` |
| Accesos denegados | Cantidad de `ACCESO_DENEGADO` |
| Alarmas de temperatura | `TEMP_ALTA` (con `detalle` = temperatura) |

Los eventos `IGNORADA` son entradas fuera de orden (para depurar); conviene excluirlos de las métricas.
La temperatura **actual** no llega como evento: viene en `esp32.temperatura` en cada sync. Si quieren
graficarla, guárdenla cada cierto tiempo (no hace falta cada segundo).

---

## 4. Reglas para no romper nada

- **No cambien** `/api/esp32/sync` ni `/api/robot/estado` (las usan el ESP32 y el robot) ni los
  nombres de estados y eventos.
- Después de cualquier cambio en `backend/`, `npm test` debe seguir pasando (17 pruebas).
- `backend/src/index.js` es el archivo que se comparte: **avisen a Danna antes de subir cambios ahí**.
