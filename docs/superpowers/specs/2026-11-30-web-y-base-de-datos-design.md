# Página web + aplicación + base de datos (IoT y Automatización)

Fecha: 2026-11-30 · Entrega: **hoy 23:59** · Responsable: Michel (frontend/ y database/)

## Para qué
Cumplir en dos materias con una sola entrega:
- **IoT:** "página web y aplicación" + base de datos. La aplicación puede ser la misma web usada en el celular.
- **Automatización:** "página web, wiki, aplicación u otro" + base de datos.

Los enunciados no piden nada más concreto. Éxito = en la sustentación se abre la página en el computador y en
el celular, se ve la ronda en vivo y se ve lo que quedó guardado (historial y métricas).

## Metas / no metas
- Metas, en orden de prioridad (si se acaba el tiempo, se corta por abajo):
  1. La base de datos guarda todo lo que envía el ESP32.
  2. Sección **Historial** (rondas armadas desde la BD + detalle de cada ronda + alertas).
  3. Sección **Métricas** (indicadores + gráfica de temperatura).
  4. Página **usable en el celular** y servida por el servidor en `http://IP_laptop:3000`; se puede agregar a la
     pantalla de inicio (manifest + ícono).
  5. Sección **Sistema** (tipo wiki: máquina de estados, sensores, arquitectura). Opcional.
- No metas: controlar la maqueta desde la web, usuarios/contraseñas, publicar en internet, Socket.IO.
- Anti-meta: romper el sistema físico. `/api/esp32/sync` y `/api/robot/estado` no cambian; un fallo de la BD
  nunca afecta al ESP32 (el servidor ya lo garantiza con `alRecibirSync`).

## Restricciones
- SQLite con `node:sqlite` → **Node ≥ 22.13** (el PC de Michel tiene 20.19: actualizar).
- `backend/src/index.js` es compartido con Danna: cambios mínimos y avisarle. `npm test` del backend (17) sigue pasando.
- Nombres de estados y eventos tal cual (`lib/recorrido`, `frontend/README.md`).

## Enfoques (elegidos por Michel)
1. **SQLite:** a) actualizar Node y usar `node:sqlite` ✔ — b) `better-sqlite3` en Node 20 (se aparta de las guías).
2. **Celular:** a) el servidor (3000) entrega también la página compilada ✔ — b) Vite dev en 5173 (dos procesos, dos direcciones).
3. **Rondas:** a) se guardan solo eventos y las rondas se arman al consultar ✔ — b) tabla de rondas en vivo (más piezas, más riesgo).
En vivo: se sigue consultando `/api/estado` cada 1 s (sin Socket.IO).

## Diseño
### database/
- `schema.sql`
  - `eventos`: como en `database/README.md` (boot, seq, tipo, estacion, anterior, nuevo, detalle, t_ms,
    recibido_ms, `UNIQUE(boot, seq)`).
  - `temperaturas` (recibido_ms, temperatura, alarma): una muestra cada **30 s** como máximo, solo si
    `esp32.temperatura` no es null (decisión de Claude: suficiente para graficar sin llenar la BD).
- `guardar.js` → `guardarSync({ eventosNuevos, esp32, recibidoMs })`: `INSERT OR IGNORE` de eventos y muestreo de temperatura.
- `rondas.js` (funciones puras, probadas con `node --test`):
  - `armarRondas(eventos)`: recorre los eventos en orden (recibido_ms, id); `SALIDA` abre una ronda;
    `APROXIMACION` / `LLEGADA` / `ENTREGA` guardan la hora por estación; `LLUVIA_DETECTADA` con ronda abierta =
    con lluvia; `REINGRESO` la cierra (`cierre = REINGRESO`), `RECORRIDO_CANCELADO` (`CANCELADA`); si cambia el
    `boot` con una ronda abierta, esa ronda queda `INTERRUMPIDA` (el ESP32 se reinició); la última abierta queda
    `EN_CURSO`. `IGNORADA` no cuenta.
    Cada ronda: id (= `boot-seq` del SALIDA), número, inicio, fin, duración, entregas (0–2), con_lluvia, cierre,
    horas por estación, eventos.
  - `calcularMetricas(rondas, eventos)`: total de rondas; completas (2 entregas), parciales, sin entregas,
    canceladas/interrumpidas; duración promedio de rondas cerradas con REINGRESO; tramo bodega→A
    (LLEGADA A − SALIDA); espera promedio por estación (ENTREGA − LLEGADA); % con lluvia; accesos denegados;
    alarmas de temperatura.
- `rutas.js` → `registrarRutas(app)`: `GET /api/rondas` (más nuevas primero, máx. 100, sin eventos),
  `GET /api/rondas/:id` (con eventos), `GET /api/metricas`, `GET /api/temperaturas?horas=24`,
  `GET /api/alertas` (ACCESO_DENEGADO, TEMP_ALTA/NORMAL, LLUVIA; últimas 50).
- La BD es `database/entregas.db` (fuera de git).

### backend/src/index.js (cambio mínimo)
`crearApp({ alRecibirSync: guardarSync })`, `registrarRutas(app)` y servir `frontend/dist` (estático + volver a
`index.html` para rutas que no son `/api`). Si `frontend/dist` no existe, el servidor arranca igual.

### frontend/
- Navegación por pestañas con `#/vivo`, `#/historial`, `#/metricas`, `#/sistema` (sin librería de rutas);
  barra inferior en el celular, superior en el computador.
- **En vivo:** lo que ya existe, ajustado al celular.
- **Historial:** lista de rondas (número, fecha/hora, duración, entregas, lluvia, cierre); al tocar una, el detalle
  con la línea de tiempo de sus eventos. Debajo, alertas recientes.
- **Métricas:** tarjetas con los indicadores + gráfica de temperatura (SVG propio, sin librería de gráficas).
- **Sistema:** contenido fijo (máquina de estados, sensores/actuadores, arquitectura).
- `manifest.webmanifest` + íconos. Nota: por `http://` (sin HTTPS) Chrome en Android permite "Agregar a la
  pantalla de inicio", pero no la instalación completa como app; para la entrega es suficiente.
- Se compila con `npm run build` (→ `frontend/dist`); `npm run dev` sigue sirviendo para desarrollar (proxy `/api`).

## Cómo se prueba
- `node --test` de `rondas.js` (casos: ronda completa, parcial, cancelada, reinicio del ESP32, en curso, lluvia).
- Backend: `npm test` (17) sigue pasando.
- Integración sin hardware: `npm start` + `npm run simular` en `backend/`, dar 2–3 rondas, revisar las rutas nuevas
  y la página. Luego con el ESP32 real y desde el celular por el hotspot.

## Queda a criterio de quien construye
Estilos y textos de la página, el orden de las tarjetas, el formato de fechas y duraciones.
