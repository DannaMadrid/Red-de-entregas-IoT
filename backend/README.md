# backend/ — servidor puente

Servidor local en la laptop (hotspot de Windows, `192.168.137.1`), sin internet.
Une el ESP32 de la bodega con el robot. **Versión puente:** los datos viven en memoria
(se pierden al cerrarlo). La base de datos (`../database/`) y Socket.IO para el frontend vienen después.

- Node.js ≥ 22.13 (probado con 22.18) + Express 5.
- El **ESP32** lleva la máquina de la ronda y el contador de liberaciones; el servidor no los recalcula.
- El servidor **guarda** los eventos (sin repetidos), **calcula la orden** y **decide si hay conexión**.

## Cómo usarlo

```powershell
cd backend
npm install          # solo la primera vez (necesita internet)
npm test             # pruebas sin hardware (16)
npm start            # servidor en el puerto 3000 (otro: $env:PUERTO=3001; npm start)
```

Para ensayar sin ESP32, en otra terminal: `npm run simular`. Teclas: `espacio` siguiente paso de la
ronda, `l` lluvia, `p` pausar latidos (ESP32 sin WiFi), `r` reiniciar ESP32, `q` salir.
Para ver todo lo que sabe el servidor: abrir `http://localhost:3000/api/estado` en el navegador.

**Firewall de Windows:** la primera vez que se ejecute `npm start`, Windows pregunta si permite que Node
acepte conexiones. Hay que permitirlo en **redes privadas**; si no, el ESP32 y el robot no lo alcanzan
aunque desde la misma laptop sí funcione.

## Contrato

### ESP32 → servidor: `POST /api/esp32/sync` (cada 1 s, y enseguida si hay un evento nuevo)

Un solo mensaje sirve de latido y lleva los eventos pendientes:

```json
{
  "boot": "82120cf8",
  "estado": "APROXIMANDO_A",
  "recorrido": 3,
  "paquetes": 2,
  "liberaciones": 4,
  "mojado": false,
  "lluvia_recorrido": true,
  "temperatura": 24.0,
  "alarma": false,
  "eventos": [
    { "seq": 17, "t_ms": 51234, "tipo": "APROXIMACION", "estacion": "A",
      "anterior": "SALIDA_AUTORIZADA", "nuevo": "APROXIMANDO_A" }
  ]
}
```

| Campo | Obligatorio | Origen en el firmware |
|---|---|---|
| `boot` | sí | número aleatorio elegido en `setup()` (`esp_random()`); cambia en cada arranque |
| `estado` | sí | `nombreEstado(recorrido.estado())` |
| `liberaciones` | sí | `recorrido.liberaciones()` |
| `recorrido`, `paquetes` | no | `numeroRecorrido()`, `paquetesPendientes()` |
| `mojado`, `lluvia_recorrido` | no | `mojadoAhora()`, `lluviaEnRecorrido()` |
| `temperatura`, `alarma` | no | DHT11 y alarma de cadena de frío |
| `eventos[].seq` | sí | contador `secuencia` (empieza en 1 en cada arranque) |
| `eventos[].tipo` | sí | `nombreEvento(...)` u otro texto (p. ej. alarma de temperatura) |
| `eventos[].estacion`, `anterior`, `nuevo`, `t_ms`, `detalle` | no | |

Respuesta: `{"ack": 17}`, el mayor `seq` guardado de este `boot`. El ESP32 **borra de su cola los
eventos con `seq <= ack`** y reenvía el resto en el siguiente sync. Si una respuesta se pierde, el
reenvío no duplica nada: el servidor ignora los `seq` que ya tiene. Con un `boot` nuevo, el `seq`
vuelve a contar desde 1. Un cuerpo inválido responde `400 {"error": "..."}`.

### Robot → servidor: `GET /api/robot/estado` (cada ~200 ms)

```json
{ "conectado": true, "orden": "LENTO", "liberaciones": 4, "estado": "APROXIMANDO_A" }
```

- `conectado`: `false` si el ESP32 lleva más de **3 s** sin sync (o nunca llegó: `estado` = `SIN_ESP32`).
  Sin conexión el robot ignora la orden y usa el PARE de 3 s (modo degradado). Si el robot no logra
  hablar con el servidor, también debe tratarlo como `conectado: false`.
- `orden`: `EN_BODEGA`/`EN_ESTACION_x` → `DETENERSE`; `APROXIMANDO_x` o lluvia en la ronda → `LENTO`;
  si no, `NORMAL`. DETENERSE manda sobre LENTO.
- `liberaciones`: el contador del ESP32 tal cual. El robot (`control/sistema.py:PermisoPare`) lleva las
  que ya usó.

### Depuración: `GET /api/estado`

Todo lo anterior más la última foto del ESP32, los milisegundos desde el último latido y desde la
última consulta del robot, y los últimos 20 eventos.

## Archivos

| Archivo | Qué hace |
|---|---|
| `src/logica.js` | Orden, conexión y eventos sin repetidos. Sin red: se prueba con `node --test` |
| `src/servidor.js` | Rutas Express |
| `src/index.js` | Arranque, IPs de la laptop, aviso cuando el ESP32 aparece o se pierde |
| `herramientas/simular_esp32.js` | ESP32 de mentira con las reglas de `lib/recorrido` para la ronda normal |
| `pruebas/` | `logica.test.js` (11) y `http.test.js` (5) |
