# frontend/ — página web

- **Responsable:** compañera de web (también `../database/`).
- **Tecnología acordada:** React + Vite.
- **Vistas previstas:** estado en vivo de la ronda, historial de rondas y métricas.

Antes de empezar, lee en el [README principal](../README.md) cómo funciona el sistema y las reglas
para trabajar con la misma cuenta de GitHub.

---

## 1. De dónde salen los datos

Todo lo que la página necesita lo da el servidor de [`../backend/`](../backend/README.md), en la misma
laptop, puerto **3000**. **No necesitas el ESP32 ni el robot** para desarrollar:

```powershell
cd backend
npm install          # primera vez
npm start            # terminal 1: servidor en http://localhost:3000
npm run simular      # terminal 2: ESP32 de mentira (espacio = siguiente paso de la ronda)
```

El simulador envía exactamente los mismos datos que el ESP32 real.

### `GET /api/estado`: todo lo que la página necesita en vivo

Respuesta real (servidor con el ESP32 a mitad de una ronda):

```json
{
  "robot":  { "conectado": true, "orden": "LENTO", "liberaciones": 1, "estado": "APROXIMANDO_A" },
  "esp32":  { "estado": "APROXIMANDO_A", "liberaciones": 1, "recorrido": 1, "paquetes": 2,
              "mojado": false, "lluvia_recorrido": false, "temperatura": 24.5, "alarma": false },
  "esp32_conectado": true,
  "ms_desde_latido": 23,
  "ms_desde_consulta_robot": 3,
  "boot": "975fb93c",
  "ultimo_seq": 2,
  "total_eventos": 2,
  "eventos": [
    { "seq": 1, "t_ms": 140195, "tipo": "SALIDA", "estacion": "-",
      "anterior": "EN_BODEGA", "nuevo": "SALIDA_AUTORIZADA", "detalle": "RFID",
      "boot": "975fb93c", "recibidoMs": 1795733286646 },
    { "seq": 2, "t_ms": 141987, "tipo": "APROXIMACION", "estacion": "A",
      "anterior": "SALIDA_AUTORIZADA", "nuevo": "APROXIMANDO_A", "detalle": "ultrasonico",
      "boot": "975fb93c", "recibidoMs": 1795733286646 }
  ]
}
```

| Campo | Qué es | Idea para mostrarlo |
|---|---|---|
| `esp32` | `null` si el ESP32 nunca se ha conectado desde que arrancó el servidor | "Esperando al ESP32..." |
| `esp32.estado` | Estado de la ronda (ver la tabla de abajo) | Mapa de la pista con el carro en su tramo |
| `esp32.recorrido` | Número de ronda desde que se encendió el ESP32 (0 = ninguna aún) | "Ronda #3" |
| `esp32.paquetes` | Paquetes que faltan por entregar (2 en bodega, 1 tras A, 0 tras B) | Lo mismo que el display de 7 segmentos |
| `esp32.liberaciones` | Autorizaciones dadas (tarjeta y pulsadores) desde que arrancó el ESP32 | Detalle técnico, opcional |
| `esp32.mojado` | El sensor de lluvia está mojado **ahora** | Ícono de lluvia |
| `esp32.lluvia_recorrido` | Llovió en esta ronda: el robot sigue lento hasta volver a la bodega | "Ronda con lluvia" |
| `esp32.temperatura` | °C de la bodega (DHT11). **Puede ser `null`** si el sensor no ha leído | Termómetro; mostrar "—" si es null |
| `esp32.alarma` | Temperatura alta en la bodega (cadena de frío); el buzzer está sonando | Alerta roja |
| `esp32_conectado` | El ESP32 envió un latido en los últimos 3 s | Indicador verde/rojo |
| `robot.orden` | `NORMAL`, `LENTO` o `DETENERSE`: lo que el sistema le ordena al robot | Semáforo |
| `robot.conectado` | Igual que `esp32_conectado` (sin ESP32, el robot ignora el sistema) | |
| `ms_desde_consulta_robot` | Hace cuánto preguntó el robot. Si pasa de ~1000, el robot no está corriendo. `null` si nunca preguntó | Indicador del robot |
| `eventos` | **Solo los últimos 20**, del más viejo al más nuevo | Bitácora en vivo |
| `total_eventos` | Cuántos eventos guarda el servidor en memoria (máximo 500) | |

### Los eventos

| Campo | Qué es |
|---|---|
| `seq` | Número del evento: 1, 2, 3... **Vuelve a 1 cuando el ESP32 se reinicia** |
| `boot` | Identificador del arranque del ESP32. Cambia en cada reinicio. **Un evento se identifica por `boot` + `seq`** (solo `seq` se repite) |
| `tipo` | Qué pasó (tabla abajo) |
| `estacion` | `"A"`, `"B"` o `"-"` si no aplica |
| `anterior`, `nuevo` | Estado antes y después. **No vienen** en `TEMP_ALTA` / `TEMP_NORMAL` |
| `detalle` | Quién lo provocó: `RFID`, `ultrasonico`, `fotocelda`, `pulsador A`, `sensor lluvia`, `simulada` (comando escrito en el monitor), `operario`, o `temp=31.0C`. **Puede no venir** (el simulador no lo envía) |
| `t_ms` | Milisegundos desde que arrancó el ESP32 (sirve para duraciones dentro de un arranque) |
| `recibidoMs` | Hora en que lo recibió el servidor, en ms desde 1970: `new Date(ev.recibidoMs)`. **Usar esta para mostrar fecha y hora** |

| `tipo` | Significado | Cambia el estado |
|---|---|---|
| `SALIDA` | Tarjeta autorizada en la bodega: empieza la ronda, sube la barrera | sí |
| `APROXIMACION` | El ultrasónico de una estación detectó el carro | sí |
| `LLEGADA` | La fotocelda confirmó el carro en la estación | sí |
| `ENTREGA` | Se presionó el pulsador: paquete entregado | sí |
| `REINGRESO` | Tarjeta al volver: termina la ronda (con 0, 1 o 2 entregas) | sí |
| `RECORRIDO_CANCELADO` | El operario canceló la ronda | sí |
| `ACCESO_DENEGADO` | Tarjeta no autorizada | no |
| `LLUVIA_DETECTADA` / `LLUVIA_CESO` | El sensor de lluvia se mojó / se secó | no |
| `TEMP_ALTA` / `TEMP_NORMAL` | La bodega pasó el umbral de temperatura / volvió a la normalidad | no |
| `IGNORADA` | Llegó una entrada fuera de orden (p. ej. pulsador sin carro). Solo para depurar; se puede ocultar | no |

### Estados de la ronda (en orden)

`EN_BODEGA` → `SALIDA_AUTORIZADA` → `APROXIMANDO_A` → `EN_ESTACION_A` → `ENTREGADO_A` →
`APROXIMANDO_B` → `EN_ESTACION_B` → `ENTREGADO_B` → `EN_BODEGA`

Son los mismos nombres en el ESP32, el servidor y el robot: úsenlos tal cual (no los traduzcan en los
datos; en la pantalla sí pueden mostrar textos bonitos).

---

## 2. Conectar React con el servidor

### Crear el proyecto (dentro de esta carpeta)

```powershell
cd frontend
npm create vite@latest . -- --template react
npm install
npm run dev          # http://localhost:5173
```

> ⚠ Como la carpeta no está vacía (tiene este README), Vite pregunta qué hacer. Elijan
> **"Ignore files and continue"**. **No** elijan "Remove existing files": borraría este README.

### Usar el proxy de Vite (evita el error de CORS)

La página corre en el puerto 5173 y el servidor en el 3000. Si React llama directo a
`http://localhost:3000`, el navegador lo bloquea (CORS). La solución sin tocar el servidor: que Vite
reenvíe `/api`. En `frontend/vite.config.js`:

```js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": "http://localhost:3000" },
  },
});
```

Y en React se llama a la ruta relativa:

```js
const respuesta = await fetch("/api/estado");
const datos = await respuesta.json();
```

### Actualizar en vivo

Mientras no exista Socket.IO (ver abajo), basta con preguntar cada segundo, igual que el robot:

```jsx
import { useEffect, useState } from "react";

export function useEstado() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let activo = true;
    async function consultar() {
      try {
        const r = await fetch("/api/estado");
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        if (activo) { setDatos(d); setError(null); }
      } catch (e) {
        if (activo) setError("Sin conexión con el servidor");
      }
    }
    consultar();
    const id = setInterval(consultar, 1000);
    return () => { activo = false; clearInterval(id); };
  }, []);

  return { datos, error };
}
```

---

## 3. Lo que todavía NO existe en el servidor

| Qué | Para qué | Dónde se conecta |
|---|---|---|
| Base de datos | Historial de rondas y métricas (el servidor solo guarda 500 eventos y los pierde al cerrarse) | Ver [`../database/README.md`](../database/README.md) |
| Rutas de historial (p. ej. `GET /api/rondas`) | Que la página lea de la base de datos | `backend/src/servidor.js`, junto a las rutas que ya existen |
| Socket.IO | Empujar los eventos a la página al instante en vez de preguntar cada segundo | El mismo punto que la base de datos (ver `database/README.md`) |

Esas partes tocan `backend/`. **Coordinen con Danna antes de editar esos archivos** (README principal,
sección "Trabajar en equipo"), y no cambien las rutas que ya usan el ESP32 y el robot
(`/api/esp32/sync` y `/api/robot/estado`): si cambian, el sistema físico deja de funcionar.

Después de cualquier cambio en `backend/`: `npm test` debe seguir pasando.
