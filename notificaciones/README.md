# notificaciones/ — avisos por Telegram

El servidor (`backend/`) envía por Telegram los avisos de la ronda a **tres chats distintos**:

| Para | Cuándo | Mensaje |
|---|---|---|
| Conductor | La orden al robot pasa a LENTO | 🐢 Baja la velocidad: llegando a la estación A · o · está lloviendo |
| Conductor | Entrega en A | 📦 Entrega confirmada en A. Regresa a la bodega |
| Bodega | Sale | 🚚 El conductor salió de la bodega (ronda #N) |
| Bodega | Entrega en A | ✅ El conductor entregó en la estación A |
| Bodega | Vuelve | 🏠 El conductor regresó a la bodega (con entrega / sin entrega) |
| Bodega | Llueve | 🌧️ Está lloviendo en la pista |
| Bodega | Calor | 🔥 Alarma de calor en la bodega: 31,2 °C |
| Estación A | Se acerca | 📍 El conductor está cerca |
| Estación A | Llega | 🛑 El conductor llegó a la estación |
| Estación A | Pulsador | ✅ Paquete recibido correctamente |

- Solo **envía** (conexión de salida a `api.telegram.org`): **no hay que tocar el firewall**.
- La laptop necesita **internet**: con el hotspot del celular, los datos móviles. Algunas redes (p. ej. la
  WiFi de la universidad) **bloquean Telegram**: si los avisos no llegan, prueben abrir
  `https://api.telegram.org` en el navegador; si no carga, es la red.
- Sin configuración, o si Telegram falla, el servidor sigue igual (ESP32, robot y página no se enteran) y
  escribe **un** aviso en la consola. Los mensajes fallidos no se reintentan.

## Configurar (una sola vez, ~5 minutos)

1. **Crear el bot:** en Telegram, abrir **@BotFather** → `/newbot` → elegir un nombre (p. ej. "Mini-entregas")
   y un usuario terminado en `bot` (p. ej. `minientregas_iot_bot`). BotFather responde con un **token**
   parecido a `7123456789:AAH...`. Es secreto: no lo suban a git ni lo compartan.
2. **Archivo de configuración:** copiar `notificaciones/telegram.ejemplo.json` como
   `notificaciones/telegram.json` (este nombre está en `.gitignore`) y pegar el token.
3. **Cada persona le escribe al bot:** el conductor, la bodega y la estación buscan el bot por su usuario y le
   envían `/start` desde su Telegram (si no, Telegram no deja que el bot les escriba).
4. **Ver los números de chat:** en `backend/`, `npm run telegram:ids`. Muestra algo como
   ```
     123456789   Ana Pérez (@ana)
     987654321   Luis Gómez
   ```
5. **Copiar cada número** en `telegram.json`:
   ```json
   { "token": "7123456789:AAH...", "chats": { "conductor": 123456789, "bodega": 987654321, "estacion": 555666777 } }
   ```
   (Si una persona hace de dos papeles, pueden repetir el mismo número.)
6. **Reiniciar el servidor** (`npm start`): debe decir `[telegram] avisos activados`.

Para probar sin la maqueta: `npm run simular` en otra terminal y dar una ronda con espacio.

## Archivos

| Archivo | Qué hace |
|---|---|
| `avisos.js` | Decide qué aviso sale con cada sync del ESP32 (puro, sin red) |
| `telegram.js` | Lee `telegram.json` y envía con la Bot API (`sendMessage`); una cola por chat para que lleguen en orden |
| `ids.js` | `npm run telegram:ids`: lista quién le escribió al bot y su número de chat |
| `pruebas/` | `node --test notificaciones/pruebas/` desde la raíz del repo: 19 pruebas |

Se engancha en `backend/src/index.js` (junto a la base de datos) con `crearNotificador()`.
