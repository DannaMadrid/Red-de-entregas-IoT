# Red de mini-entregas IoT

Proyecto de Fundamentos de IoT (Universidad de Caldas).

Un robot mBot sale de una **bodega** con control de acceso RFID. Entrega paquetes simbólicos en dos
**estaciones** (A y B), va más lento si "llueve" y vuelve a la bodega. Todo queda registrado y se ve en
una **página web**.

> **¿Vas a trabajar en la página web o en la base de datos?** Lee primero
> [Trabajar en equipo con la misma cuenta](#trabajar-en-equipo-con-la-misma-cuenta) y luego
> [`frontend/README.md`](frontend/README.md) / [`database/README.md`](database/README.md).
> **No necesitas el robot ni el ESP32**: hay un simulador.

---

## Cómo funciona (vista general)

```
                         hotspot de Windows de la laptop (192.168.137.x, 2,4 GHz)
 ┌──────────────────────┐                                    ┌─────────────────────────────┐
 │ ESP32 (bodega)       │  POST /api/esp32/sync  cada 1 s    │ LAPTOP                      │
 │ RFID, barrera, LEDs, │ ─────────────────────────────────► │  backend/  (Node + Express) │
 │ sensores A y B,      │ ◄───────────────────────────────── │  puerto 3000                │
 │ lluvia, DHT11...     │        {"ack": N}                  │    │            ▲           │
 └──────────────────────┘                                    │    │ GET /api/estado        │
                                                             │    ▼            │           │
 ┌──────────────────────┐  GET /api/robot/estado cada 0,2 s  │  frontend/ (React + Vite)   │
 │ Robot (Python)       │ ─────────────────────────────────► │  database/ (SQLite)         │
 │ cámara del celular + │ ◄───────────────────────────────── │                             │
 │ CNN, mBot Bluetooth  │  {conectado, orden, liberaciones}  │  robot (Python) también     │
 └──────────────────────┘                                    │  corre en la laptop         │
                                                             └─────────────────────────────┘
```

- **El ESP32 manda en la ronda.** Él decide en qué estado está (`EN_BODEGA`, `APROXIMANDO_A`...) y le
  envía al servidor un **latido** cada segundo y cada **evento** apenas ocurre (tarjeta, llegada,
  entrega, lluvia...).
- **El servidor** (`backend/`) guarda lo último que dijo el ESP32. Con eso calcula la **orden** del
  robot (NORMAL / LENTO / DETENERSE) y se la entrega cuando el robot pregunta.
- **El robot** sigue la línea con la cámara, reconoce señales con una red neuronal y obedece la orden.
  En un PARE solo sigue si el sistema lo autorizó (tarjeta o pulsador de la estación).
- **La página web** lee del servidor el estado en vivo y el historial.

### Ronda normal (nombres exactos que usan todas las partes)

| # | Estado | Qué lo provoca | Orden al robot |
|---|---|---|---|
| 1 | `EN_BODEGA` | arranque / tarjeta al volver | DETENERSE |
| 2 | `SALIDA_AUTORIZADA` | tarjeta RFID autorizada (sube la barrera) | NORMAL |
| 3 | `APROXIMANDO_A` | ultrasónico de la estación A | LENTO |
| 4 | `EN_ESTACION_A` | fotocelda de A (carro en posición) | DETENERSE |
| 5 | `ENTREGADO_A` | pulsador de A (paquete entregado) | NORMAL |
| 6 | `APROXIMANDO_B` | ultrasónico de B | LENTO |
| 7 | `EN_ESTACION_B` | fotocelda de B | DETENERSE |
| 8 | `ENTREGADO_B` | pulsador de B | NORMAL |
| → 1 | `EN_BODEGA` | tarjeta RFID de regreso (reingreso) | DETENERSE |

Si "llueve" durante la ronda, toda orden NORMAL pasa a LENTO hasta volver a la bodega.

---

## Mapa del repositorio

| Carpeta | Qué hay | Quién | Estado |
|---|---|---|---|
| [`backend/`](backend/README.md) | Servidor puente: Node + Express. Contrato de la API y simulador del ESP32. También guarda en la BD y sirve la página | Danna | Funciona y probado con el ESP32 real |
| [`frontend/`](frontend/README.md) | Página web y aplicación para el celular (React + Vite): En vivo, Historial, Métricas, Sistema | Michel | Hecha (2026-11-30); falta revisarla en el celular con el ESP32 real |
| [`database/`](database/README.md) | Base de datos SQLite (`node:sqlite`): eventos y temperatura; rondas y métricas calculadas | Michel | Hecha y probada con el simulador (2026-11-30) |
| [`notificaciones/`](notificaciones/README.md) | Avisos por Telegram a conductor, bodega y estación A | Michel | Hecho (2026-11-30); falta configurar el bot y probar con internet del hotspot |
| [`mini-entregas-iot/`](mini-entregas-iot/README.md) | Firmware del ESP32 (PlatformIO). `src/integrado/` es el programa completo con WiFi | Danna | Funciona; falta calibrar en la maqueta |
| `mBot/proyectoRobot/visionRobot1/` | Robot: Python, OpenCV, red neuronal de señales, Bluetooth al mBot | Danna | Funciona; falta ensayo del PARE con el trípode |
| [`CLAUDE.md`](CLAUDE.md) | Contexto técnico completo del proyecto (para Claude Code y para quien quiera el detalle) | — | Vigente |

---

## Probar el sistema sin hardware (5 minutos)

Necesitas **Node.js 22.13 o más nuevo** (`node --version`). Abre **dos terminales** en la carpeta `backend`:

```powershell
# Terminal 1: el servidor
cd backend
npm install        # solo la primera vez
npm start          # queda escuchando en http://localhost:3000

# Terminal 2: un ESP32 de mentira
cd backend
npm run simular    # espacio = siguiente paso de la ronda, l = lluvia, p = cortar latidos, q = salir
```

Abre en el navegador **http://localhost:3000/api/estado**. Cada vez que presiones espacio en el
simulador y recargues la página, cambian el estado, la orden y la lista de eventos.

**La página web** (después de `npm run build` en `frontend/`, una vez): **http://localhost:3000**. En el
**celular**, conectado al mismo hotspot: `http://IP_DE_LA_LAPTOP:3000` (la IP de la línea `(Wi-Fi)` del
servidor). Todo queda guardado en `database/entregas.db`: pestañas Historial y Métricas.

Pruebas automáticas: `npm test` en `backend/` (17) y `node --test database/pruebas/` desde la raíz (19).
La maqueta usa **una sola estación (A)**: el simulador todavía recorre la estación B, pero la página y la base
de datos ignoran esos pasos (la ronda cuenta como completa al entregar en A).

---

## Trabajar en equipo con la misma cuenta

Las dos personas suben al **mismo repositorio de GitHub con la misma cuenta** (`DannaMadrid`), cada una
desde su PC. GitHub no puede distinguir quién hizo qué, y si las dos trabajan a la vez sin avisarse
es fácil pisarse el trabajo. Estas reglas lo evitan:

### 1. Que cada commit diga quién lo hizo (una sola vez por PC)

Dentro de la carpeta del repo, **en el PC de cada persona**:

```powershell
git config user.name "Nombre Apellido"
```

Sin `--global`, así que solo afecta a este repo. La cuenta para subir sigue siendo la misma, pero en el
historial (`git log`) cada commit muestra el nombre de quien lo hizo.

### 2. Cada quien trabaja en sus carpetas

| Persona | Carpetas que modifica |
|---|---|
| Danna | `mBot/`, `mini-entregas-iot/`, `backend/` |
| Compañera de web | `frontend/`, `database/` |

Para conectar la base de datos o el envío en vivo hay que tocar **un solo punto** de `backend/`
(ver [`database/README.md`](database/README.md)). **Avisen antes de tocarlo** para no editarlo las dos
a la vez.

### 3. Siempre `pull` antes de empezar y antes de subir

```powershell
git checkout main
git pull                 # 1) traer lo último ANTES de empezar a trabajar
# ... trabajar ...
git add frontend         # solo tus carpetas, no "git add ." a ciegas
git commit -m "web: vista en vivo de la ronda"
git pull                 # 2) traer lo que la otra persona haya subido mientras tanto
git push
```

- Empiecen el mensaje del commit con la parte: `web:`, `bd:`, `robot:`, `esp32:`, `servidor:`.
- Si `git pull` dice **CONFLICT**, no borren nada ni usen `--force`. Paren y revisen juntas qué cambió.
- **Nunca** `git push --force` en `main`.

### 4. Lo que NO se sube al repo (cada PC tiene su propia copia)

| Archivo | Para qué | Cómo crearlo |
|---|---|---|
| `mini-entregas-iot/include/credenciales.h` | Clave del WiFi del ESP32 | Copiar `credenciales.ejemplo.h` |
| `mBot/proyectoRobot/visionRobot1/.env` | IP de la cámara y MAC del mBot | Ver el README del robot |
| `node_modules/`, `.venv/`, `.pio/` | Dependencias | `npm install`, etc. |
| `*.db` | La base de datos SQLite | Se crea sola al correr |

Están en `.gitignore`. Si `git status` los muestra como "por agregar", algo está mal: no los suban.

### 5. Si usan Claude Code

[`CLAUDE.md`](CLAUDE.md) le da a Claude el contexto del proyecto en cualquier PC. Lo que Claude
"recuerde" en un PC **no pasa al otro**: si algo importante se decide, que quede escrito en
`CLAUDE.md` o en el README de la carpeta.

---

## Red para los ensayos

El WiFi de la universidad bloquea la comunicación entre dispositivos, así que se usa un hotspot propio.
El sistema **no necesita internet**: solo que todos estén en la misma red.

**Recomendado: todo en el hotspot del celular** (laptop, ESP32 y el celular de la cámara es el mismo
hotspot). El video de la cámara llega sin retraso.
1. Hotspot del celular en **2,4 GHz** (el ESP32 no ve 5 GHz).
2. Conectar la laptop a ese hotspot y arrancar el servidor (`npm start`): anotar la IP de la línea `(Wi-Fi)`.
3. En el monitor del ESP32 (una sola vez por red): `#wifi NOMBRE`, `#clave CLAVE`, `#servidor IP_DE_LA_LAPTOP`.
   Ver [`mini-entregas-iot/README.md`](mini-entregas-iot/README.md#6-firmware-integrado-envintegrado).
4. El robot corre en la laptop: `--servidor http://127.0.0.1:3000`.

**Alternativa: hotspot de Windows de la laptop** (laptop = siempre `192.168.137.1`, la URL por defecto
del ESP32). Probado el 2026-11-26, pero **con la laptop conectada al celular por WiFi el video de la
cámara se retrasa** y el robot se desvía: la misma tarjeta WiFi hace de cliente y de punto de acceso.
El hotspot de Windows no enciende sin una conexión a internet que compartir, y esta laptop no soporta
la red hospedada de `netsh`.

La página web en la misma laptop usa simplemente `http://localhost:3000`.
