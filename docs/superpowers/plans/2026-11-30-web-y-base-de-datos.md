# Página web + aplicación + base de datos — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guardar en SQLite todo lo que envía el ESP32 y mostrarlo en una página (computador y celular) con pestañas En vivo, Historial, Métricas y Sistema.

**Architecture:** `database/` es un módulo ESM con funciones puras (`rondas.js`) y la parte con SQLite (`guardar.js`, `rutas.js`); `backend/src/index.js` lo engancha con `alRecibirSync`, registra las rutas de solo lectura y sirve `frontend/dist`. El frontend React agrega navegación por hash y tres vistas nuevas que leen las rutas nuevas.

**Tech Stack:** Node ≥ 22.13 (`node:sqlite`, `node --test`), Express 5, React 19 + Vite 8, SVG propio para la gráfica.

**Spec:** `docs/superpowers/specs/2026-11-30-web-y-base-de-datos-design.md`

## Global Constraints
- **Sin commits** en ninguna tarea hasta que Michel lo pida: cada tarea termina avisando qué archivos cambiaron.
- No cambiar `/api/esp32/sync` ni `/api/robot/estado`; `npm test` en `backend/` sigue en 17/17.
- `backend/src/index.js` (compartido con Danna): solo las líneas de enganche; avisar a Danna.
- Nombres de estados y eventos tal cual (`frontend/README.md`); en pantalla se muestran en español legible.
- Muestra de temperatura: máximo una cada **30 000 ms**, solo si `esp32.temperatura !== null`.
- `/api/rondas`: máximo **100**, más nuevas primero, sin eventos. `/api/alertas`: últimas **50**.
- Todo el código y los comentarios en español.

## Review Focus
- BD vacía (primera vez, sin ESP32): todas las rutas responden 200 con listas vacías / métricas en 0 o null; la página muestra "Todavía no hay rondas" en vez de romperse. → test en Task 1 (`armarRondas([])`, `calcularMetricas([], [])`) y verificación en Task 2.
- El ESP32 se reinicia a mitad de una ronda (cambia `boot`): esa ronda queda `INTERRUMPIDA` y la siguiente SALIDA abre una nueva. → test en Task 1.
- Eventos sin `anterior`/`nuevo`/`detalle` (TEMP_ALTA, simulador): se guardan con NULL y no rompen el armado. → test en Task 1.
- `/api/rondas/:id` con un id que no existe → 404 con `{ error }`, y la página lo muestra. → verificación en Task 2.
- El servidor arranca sin `frontend/dist` (nadie compiló): `/api/*` funciona igual. → verificación en Task 2.

---

### Task 0: Activar Node ≥ 22.13 en la terminal

**Files:** ninguno del repo (perfil de PowerShell del usuario).

- [ ] **Step 1:** `fnm list` muestra `v26.13.1 default`, pero `node --version` da `v20.19.0` porque fnm no está activado en PowerShell. Agregar al perfil (`$PROFILE`) la línea `fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression` (pedir permiso a Michel antes de editar su perfil).
- [ ] **Step 2:** Abrir una terminal nueva. Run: `node --version` → Expected: `v26.13.1` (o ≥ 22.13). Run: `node -e "require('node:sqlite'); console.log('sqlite ok')"` → Expected: `sqlite ok`.
- [ ] **Step 3:** En `backend/`: `npm test` → Expected: 17 pass (ahora `npm test` funciona sin listar archivos).

### Task 1: Armar rondas y métricas (funciones puras)

**Files:**
- Create: `database/package.json` (`{ "type": "module", "private": true }`)
- Create: `database/rondas.js`
- Test: `database/pruebas/rondas.test.js`

**Interfaces:**
- Produces:
  - Fila de evento (como sale de la BD): `{ id, boot, seq, tipo, estacion, anterior, nuevo, detalle, t_ms, recibido_ms }`.
  - `armarRondas(eventos: Fila[]) -> Ronda[]` en orden cronológico. `Ronda = { id: "boot-seq" del SALIDA, numero: 1.. (orden en la BD), inicio: ms, fin: ms|null, duracion_ms: number|null, entregas: 0|1|2, con_lluvia: bool, cierre: "REINGRESO"|"CANCELADA"|"INTERRUMPIDA"|"EN_CURSO", estaciones: { A: { aproximacion, llegada, entrega }, B: {...} } (ms|null), eventos: Fila[] }`.
  - `calcularMetricas(rondas: Ronda[], eventos: Fila[]) -> { total_rondas, completas, parciales, sin_entregas, canceladas, interrumpidas, en_curso, duracion_promedio_ms, tramo_bodega_a_promedio_ms, espera_promedio_ms: { A, B }, porcentaje_con_lluvia, accesos_denegados, alarmas_temperatura }` (promedios `null` si no hay datos; porcentaje sobre rondas cerradas).
- Reglas de armado: se recorre en orden `(recibido_ms, id)`; se ignoran `IGNORADA`; `SALIDA` abre (si había una abierta del mismo boot, la anterior queda `INTERRUMPIDA`); evento de otro `boot` con ronda abierta → esa ronda `INTERRUMPIDA` (fin = último evento propio); `APROXIMACION`/`LLEGADA`/`ENTREGA` guardan la primera hora en `estaciones[estacion]`; `ENTREGA` suma `entregas`; `LLUVIA_DETECTADA` con ronda abierta → `con_lluvia`; `REINGRESO`/`RECORRIDO_CANCELADO` cierran; `duracion_ms = fin - inicio`. Eventos fuera de ronda (ACCESO_DENEGADO, TEMP_*, lluvia en bodega) no pertenecen a ninguna.
- Métricas: duración promedio solo de `REINGRESO`; tramo = `A.llegada - inicio`; espera = `entrega - llegada` por estación; completas = `entregas === 2` y `REINGRESO`; parciales = 1 entrega cerrada; sin_entregas = 0 entregas cerradas con REINGRESO.

- [ ] **Step 1: Escribir las pruebas** (`node:test` + `assert/strict`), con un ayudante `ev(seq, tipo, extra)` que arma filas con `boot "b1"` y `recibido_ms = 1000 * seq`:
  - `ronda completa`: SALIDA, APROXIMACION A, LLEGADA A, ENTREGA A, APROXIMACION B, LLEGADA B, ENTREGA B, REINGRESO → 1 ronda, `entregas 2`, `cierre "REINGRESO"`, `duracion_ms 7000`, `estaciones.A.llegada 3000`.
  - `ronda parcial con lluvia`: SALIDA, LLUVIA_DETECTADA, APROXIMACION A, LLEGADA A, ENTREGA A, REINGRESO → `entregas 1`, `con_lluvia true`.
  - `cancelada`: SALIDA, RECORRIDO_CANCELADO → `cierre "CANCELADA"`.
  - `reinicio del ESP32`: SALIDA (b1), APROXIMACION A (b1), SALIDA (boot b2) → 2 rondas; la 1.ª `INTERRUMPIDA` con `fin 2000`; la 2.ª `EN_CURSO`, `fin null`.
  - `ignora IGNORADA y eventos fuera de ronda`: ACCESO_DENEGADO, TEMP_ALTA (sin anterior/nuevo/detalle), SALIDA, IGNORADA, REINGRESO → 1 ronda con 2 eventos.
  - `vacío`: `armarRondas([])` → `[]`; `calcularMetricas([], [])` → `total_rondas 0`, `duracion_promedio_ms null`, `porcentaje_con_lluvia null`.
  - `métricas`: con la completa + la parcial con lluvia + 1 ACCESO_DENEGADO + 1 TEMP_ALTA → `total_rondas 2`, `completas 1`, `parciales 1`, `porcentaje_con_lluvia 50`, `accesos_denegados 1`, `alarmas_temperatura 1`, `espera_promedio_ms.A` = promedio de las dos esperas.
- [ ] **Step 2:** Run (raíz del repo): `node --test database/pruebas/` → Expected: FAIL (no existe `rondas.js`).
- [ ] **Step 3:** Implementar `armarRondas` y `calcularMetricas` en `database/rondas.js` con las reglas de arriba.
- [ ] **Step 4:** Run: `node --test database/pruebas/` → Expected: todas pasan.
- [ ] **Step 5:** Avisar archivos creados (sin commit).

### Task 2: Base de datos, rutas y enganche en el servidor

**Files:**
- Create: `database/schema.sql`, `database/db.js`, `database/guardar.js`, `database/rutas.js`
- Modify: `backend/src/index.js:13-23` (zona marcada "AQUÍ se conectan…")
- Modify: `database/README.md` (cómo quedó: tablas, rutas, cómo probar)

**Interfaces:**
- Consumes: `armarRondas`, `calcularMetricas` (Task 1).
- Produces:
  - `database/db.js`: `export const db` (`DatabaseSync` en `database/entregas.db`, aplica `schema.sql`; la ruta se puede cambiar con la variable `BD_ARCHIVO` para pruebas).
  - `database/guardar.js`: `export function guardarSync({ eventosNuevos, esp32, recibidoMs })`.
  - `database/rutas.js`: `export function registrarRutas(app)` con:
    - `GET /api/rondas` → `[{ id, numero, inicio, fin, duracion_ms, entregas, con_lluvia, cierre }]` (máx. 100, nuevas primero).
    - `GET /api/rondas/:id` → la ronda completa con `eventos`; 404 `{ error: "Ronda no encontrada" }`.
    - `GET /api/metricas` → objeto de `calcularMetricas`.
    - `GET /api/temperaturas?horas=24` → `[{ recibido_ms, temperatura, alarma }]` en orden cronológico (`horas` por defecto 24, máx. 168).
    - `GET /api/alertas` → últimas 50 filas de eventos con tipo en (`ACCESO_DENEGADO`, `TEMP_ALTA`, `TEMP_NORMAL`, `LLUVIA_DETECTADA`, `LLUVIA_CESO`), nuevas primero.
  - Tablas: `eventos` (como `database/README.md`) y `temperaturas (id INTEGER PRIMARY KEY AUTOINCREMENT, recibido_ms INTEGER NOT NULL, temperatura REAL NOT NULL, alarma INTEGER NOT NULL)`.
- `index.js`: `crearApp({ alRecibirSync: guardarSync })`; `registrarRutas(app)`; si existe `frontend/dist`: `express.static(dist)` y, para GET que no empiece por `/api`, responder `dist/index.html`. Si no existe, imprimir `[web] frontend/dist no existe: ejecuten npm run build en frontend/`.

- [ ] **Step 1:** Escribir `schema.sql`, `db.js`, `guardar.js` (muestreo de temperatura con una variable `ultimaMuestraMs` en el módulo) y `rutas.js` (las rondas se arman leyendo todos los eventos con `ORDER BY recibido_ms, id`).
- [ ] **Step 2:** Modificar `backend/src/index.js` como arriba (importar `express` del backend para el estático).
- [ ] **Step 3:** Run en `backend/`: `npm test` → Expected: 17 pass.
- [ ] **Step 4: Verificación con BD vacía.** Borrar `database/entregas.db` si existe; `npm start`. Run: `curl.exe -s localhost:3000/api/rondas`, `/api/metricas`, `/api/temperaturas`, `/api/alertas`, `/api/rondas/nada-1` → Expected: `[]`, métricas con `total_rondas 0`, `[]`, `[]`, 404 con `error`. La consola dice que `frontend/dist` no existe y `/api/estado` responde.
- [ ] **Step 5: Verificación con datos.** Con `npm start` corriendo, `npm run simular` en otra terminal y dar 2 rondas completas (espacio). Expected: `/api/rondas` → 2 rondas `REINGRESO` con `entregas 2`; `/api/rondas/<id>` trae sus eventos; `/api/temperaturas` tiene ≥ 1 muestra si el simulador envía temperatura. Reiniciar el servidor y confirmar que las rondas siguen ahí.
- [ ] **Step 6:** Actualizar `database/README.md`. Avisar archivos cambiados y que `backend/src/index.js` cambió (para Danna). Sin commit.

### Task 3: Navegación, celular y página servida por el servidor

**Files:**
- Modify: `frontend/src/App.jsx` (pasa a ser el marco con pestañas; el contenido actual se mueve a `vistas/EnVivo.jsx`)
- Create: `frontend/src/vistas/EnVivo.jsx`, `frontend/src/useRuta.js`, `frontend/src/api.js`, `frontend/src/formato.js`
- Create: `frontend/public/manifest.webmanifest`, `frontend/public/icono.svg` (ícono propio; `sizes: "any"`, sin PNG: este PC no tiene con qué generarlos y para "Agregar a la pantalla de inicio" basta)
- Modify: `frontend/index.html` (manifest, `theme-color`, título), `frontend/src/index.css` (barra de pestañas y ajustes para pantallas < 640 px)

**Interfaces:**
- Produces:
  - `useRuta() -> "vivo" | "historial" | "metricas" | "sistema"` (lee `location.hash`, por defecto `vivo`; escucha `hashchange`).
  - `useConsulta(ruta: string, cadaMs?: number) -> { datos, error, cargando }` en `api.js` (fetch a `/api/...`; si `cadaMs`, repite).
  - `formato.js`: `fechaHora(ms)`, `hora(ms)`, `duracion(ms)` (`"1 min 05 s"`, `"—"` si null), `textoEvento(tipo)`, `textoCierre(cierre)`.
- Barra de pestañas: fija abajo en pantallas < 640 px, arriba en las demás. Los indicadores Servidor/ESP32/Robot siguen en el encabezado.

- [ ] **Step 1:** Mover el panel actual a `EnVivo.jsx` sin cambiar su comportamiento; `App.jsx` muestra la vista según `useRuta()` (Historial/Métricas/Sistema con un texto provisional).
- [ ] **Step 2:** Manifest (`name` "Red de mini-entregas IoT", `short_name` "Mini-entregas", `display` "standalone", `start_url` "/", ícono `icono.svg`) y CSS móvil.
- [ ] **Step 3:** Run en `frontend/`: `npm run lint` → sin errores; `npm run build` → crea `dist/`; `node --test src/pista/geometria.test.js` sigue pasando.
- [ ] **Step 4:** Reiniciar el servidor; abrir `http://localhost:3000/#/vivo` → el panel en vivo funciona; recargar en `#/historial` → muestra la pestaña (no 404). En el celular por el hotspot: `http://IP_laptop:3000` se ve con la barra abajo. Avisar archivos (sin commit).

### Task 4: Vista Historial

**Files:**
- Create: `frontend/src/vistas/Historial.jsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Consumes: `useConsulta`, `formato.js` (Task 3); `/api/rondas`, `/api/rondas/:id`, `/api/alertas` (Task 2).

- [ ] **Step 1:** Lista de rondas (actualiza cada 5 s): número, fecha/hora de inicio, duración, entregas `x/2`, etiqueta de lluvia y de cierre (En curso / Completa / Cancelada / Interrumpida). Lista vacía → "Todavía no hay rondas guardadas".
- [ ] **Step 2:** Al tocar una ronda: detalle con línea de tiempo (hora, `textoEvento`, estación, detalle) y botón "Volver". Error 404 → mensaje.
- [ ] **Step 3:** Debajo, "Alertas recientes" con `/api/alertas`.
- [ ] **Step 4:** `npm run lint` y `npm run build`; con el simulador, dar una ronda y verla aparecer en ≤ 5 s; abrir su detalle. Avisar archivos (sin commit).

### Task 5: Vista Métricas con gráfica de temperatura

**Files:**
- Create: `frontend/src/vistas/Metricas.jsx`, `frontend/src/vistas/GraficaTemperatura.jsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Consumes: `useConsulta`, `duracion` (Task 3); `/api/metricas`, `/api/temperaturas` (Task 2).
- Produces: `GraficaTemperatura({ muestras: [{ recibido_ms, temperatura, alarma }], umbral: 30 })` (SVG con eje de hora, línea de temperatura, línea punteada del umbral; "Sin datos de temperatura todavía" si está vacío).

- [ ] **Step 1:** Cargar la skill `dataviz` antes de dibujar la gráfica.
- [ ] **Step 2:** Tarjetas: rondas totales, completas/parciales/sin entregas, canceladas+interrumpidas, duración promedio, tramo bodega→A, espera en A y en B, % con lluvia, accesos denegados, alarmas de temperatura (null → "—").
- [ ] **Step 3:** Gráfica con las últimas 24 h; se actualiza cada 30 s.
- [ ] **Step 4:** `npm run lint`, `npm run build`; revisar con datos del simulador y con BD vacía. Avisar archivos (sin commit).

### Task 6 (opcional, si hay tiempo): Vista Sistema

**Files:**
- Create: `frontend/src/vistas/Sistema.jsx`
- Modify: `frontend/src/index.css`

- [ ] **Step 1:** Contenido fijo: qué hace la maqueta; la máquina de estados de la ronda (los 8 estados y qué sensor los dispara, según `CLAUDE.md`/`frontend/README.md`, con la llegada por ultrasónico); tabla de sensores y actuadores con su pin (`mini-entregas-iot/include/pines.h`); arquitectura ESP32 → servidor (+ BD) → robot / página; órdenes al robot.
- [ ] **Step 2:** `npm run lint`, `npm run build`, revisar en el celular. Avisar archivos (sin commit).

### Task 7: Cierre

**Files:**
- Modify: `frontend/README.md` (cómo correr: `npm run build` + `npm start`; pestañas), `README.md` (cómo abrir la página en el celular), `CLAUDE.md` (mapa: database/ y frontend/ con su estado)

- [ ] **Step 1:** `node --test database/pruebas/`, `npm test` en backend (17), `npm run lint` y `npm run build` en frontend → todo pasa.
- [ ] **Step 2:** Ensayo con el ESP32 real (si está disponible): una ronda real aparece en Historial y en Métricas; la página abre en el celular.
- [ ] **Step 3:** Actualizar la documentación y entregar a Michel la lista de archivos cambiados para que decida el commit.
