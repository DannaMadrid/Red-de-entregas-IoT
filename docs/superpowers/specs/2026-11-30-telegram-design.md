# Avisos por Telegram (conductor, bodega, estación A)

Fecha: 2026-11-30 · Responsable: Michel · Tamaño: cambio pequeño · Aprobado por Michel.

## Para qué
Que tres personas reciban en su Telegram los avisos de la ronda que les tocan (en la presentación
habrá tres Telegram distintos): el **conductor**, la **bodega** y la **estación A**.

## Mensajes (aprobados)
| Para | Cuándo (evento del servidor) | Mensaje |
|---|---|---|
| Conductor | la orden al robot pasa a `LENTO` | 🐢 Baja la velocidad: llegando a la estación A · o · está lloviendo |
| Conductor | `ENTREGA` en A | 📦 Entrega confirmada en A. Regresa a la bodega |
| Bodega | `SALIDA` | 🚚 El conductor salió de la bodega (ronda #N) |
| Bodega | `ENTREGA` en A | ✅ El conductor entregó en la estación A |
| Bodega | `REINGRESO` | 🏠 El conductor regresó a la bodega (con entrega / sin entrega) |
| Bodega | `LLUVIA_DETECTADA` | 🌧️ Está lloviendo en la pista |
| Bodega | `TEMP_ALTA` | 🔥 Alarma de calor en la bodega: 31,2 °C |
| Estación A | `APROXIMACION` A | 📍 El conductor está cerca |
| Estación A | `LLEGADA` A | 🛑 El conductor llegó a la estación |
| Estación A | `ENTREGA` A | ✅ Paquete recibido correctamente |

## Metas / no metas / anti-metas
- Metas: los 10 avisos de la tabla, a tres chats distintos, con un solo bot.
- No metas: recibir comandos desde Telegram, reintentar mensajes fallidos, cambiar firmware o robot.
- Anti-meta: que Telegram (sin internet, token malo) afecte al ESP32, al robot o a la página. No tocar el firewall.

## Restricciones
- Solo conexiones de **salida** a `api.telegram.org` (HTTPS); sin webhook. Node ≥ 22 (`fetch` incluido), sin dependencias nuevas.
- El token y los chats van en un archivo **fuera de git**. Sin configuración el servidor arranca igual ("Telegram desactivado").
- `backend/src/index.js` es compartido con Danna: cambio mínimo y avisarle.

## Enfoques
- **Servidor Node envía con la Bot API (`sendMessage`) desde el enganche `alRecibirSync`** ✔ (elegido): todos los
  eventos ya llegan ahí; no toca firmware.
- ESP32 envía directo: descartado (cambia firmware y guarda el token en la placa).
- Librería de bots (telegraf, node-telegram-bot-api): descartada (solo se envía; una dependencia innecesaria).

## Diseño
- `notificaciones/avisos.js` (puro, probado con `node --test`): `crearAvisador()` devuelve
  `avisos({ eventosNuevos, esp32 }) -> [{ para: "conductor"|"bodega"|"estacion", texto }]`. Guarda la orden anterior
  para detectar el paso a `LENTO` (usa `calcularOrden` de `backend/src/logica.js`); el motivo es "llegando a la
  estación A" si el estado es `APROXIMANDO_A`, si no "está lloviendo". Solo estación A (eventos de B se ignoran).
- `notificaciones/telegram.js`: lee `notificaciones/telegram.json` (`{ token, chats: { conductor, bodega, estacion } }`,
  fuera de git; plantilla `telegram.ejemplo.json`); `crearNotificador()` devuelve la función para `alRecibirSync`
  o `null` si no hay configuración. Envía con `fetch` (timeout 5 s), sin esperar ni reintentar; un error se
  escribe una vez en consola por tipo.
- `notificaciones/ids.js` (`npm run telegram:ids` en backend): lee `getUpdates` y lista nombre + chat id de quien
  le escribió al bot.
- `backend/src/index.js`: `alRecibirSync` llama a `guardarSync` y luego al notificador (si existe).

## Queda a criterio de quien construye
Redacción exacta menor de los textos, formato de la temperatura, nombre de las funciones internas.
