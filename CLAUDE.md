# Red de mini-entregas IoT — contexto para Claude Code

Proyecto de la materia Fundamentos de IoT (Universidad de Caldas). Equipo: Danna Madrid y Michel Arenas.
Un mBot (prestado, firmware sin modificar) sale de una bodega con control de acceso RFID, entrega
paquetes simbólicos en dos estaciones (A y B), va más lento si "llueve" y vuelve a la bodega.
Todo se registra en una base de datos y se ve en una aplicación web.

## Cómo trabajar en este repo
- Responder y comentar el código **en español**. Guiar paso a paso, explicar cada decisión técnica
  y cómo probarla. No asumir que algo está implementado sin revisarlo en el código.
- No proponer tecnologías sin evaluar antes las necesidades y los componentes disponibles.
- Cada cambio se prueba sin hardware primero (pruebas en PC) y luego en la maqueta.
- **No tocar** `C:\Users\Danna\Desktop\Semestre2026-2\VATR\...` (es otra materia). El robot de este
  proyecto es la copia en `mBot/proyectoRobot/visionRobot1` (tiene su propio `CLAUDE.md`, léanlo).
- **No modificar el firmware del mBot**: solo acepta 5 comandos por Bluetooth (`w s a d x`).

## Equipo y reparto (leer si trabajas desde otro PC)
- Dos personas suben al repo **con la misma cuenta de GitHub** (`DannaMadrid`) desde PCs distintos.
  Reglas en `README.md` (sección "Trabajar en equipo"): `git config user.name` propio por PC,
  `git pull` antes de empezar y antes de `push`, nunca `push --force`, `git add` solo de sus carpetas.
- **Danna:** robot (`mBot/`), ESP32 (`mini-entregas-iot/`), servidor puente (`backend/`), ensayos.
- **Michel (web):** `frontend/` y `database/`. Sus guías: `frontend/README.md` y `database/README.md`.
  Se conecta al servidor con `crearApp({ alRecibirSync })` en `backend/src/index.js` (único archivo
  de `backend/` que se comparte: coordinar antes de editarlo).
- **No romper el contrato** (`backend/README.md`): `/api/esp32/sync` y `/api/robot/estado` los usan el
  ESP32 y el robot; los nombres de estados y eventos son los de `lib/recorrido`.
- La memoria de Claude es local a cada PC: lo que se decida debe quedar escrito aquí o en los README.

## Mapa del repo
| Carpeta | Qué hay | Estado |
|---|---|---|
| `mini-entregas-iot/` | PlatformIO (VS Code), ESP32 DevKit `esp32dev`, framework Arduino | Etapas 00–10 probadas; firmware integrado escrito |
| `mini-entregas-iot/include/pines.h` | Mapa de pines (única fuente) | Vigente |
| `mini-entregas-iot/include/ajustes.h` | Umbrales, UID RFID, ángulos del servo | Calibrar fotoceldas (están en 2000) |
| `mini-entregas-iot/lib/recorrido/` | Máquina de estados de la ronda, C++ puro | 63/63 pruebas (`pruebas_pc/prueba_recorrido.cpp`, g++) |
| `mini-entregas-iot/src/integrado/` | `env:integrado`: todo el sistema + WiFi (tarea en núcleo 0 → `POST /api/esp32/sync`) | Probado con el ESP32 real (2026-11-26): WiFi + comandos por Serial; faltan los sensores reales en la maqueta |
| `mini-entregas-iot/lib/enlace/` | Cola de eventos (32) + JSON del sync + ack + comandos de red por Serial, C++ puro | 75/75 pruebas (`pruebas_pc/prueba_enlace.cpp`) |
| `mini-entregas-iot/lib/llegada/` | Detector de permanencia: llegada = ultrasónico cerca durante T (reemplaza a la fotocelda), C++ puro | `pruebas_pc/prueba_llegada.cpp` escrita (2026-11-30); **sin correr**: el PC de Michel no tiene g++. Compila para el ESP32 |
| `mBot/proyectoRobot/visionRobot1/` | Robot: Python 3.11 (venv en `mBot/proyectoRobot/visionRobot1/.venv`, el que tiene TensorFlow/Keras; `mBot/proyectoRobot/.venv` NO sirve para la CNN), OpenCV + CNN de señales, Bluetooth | Copia de IOT con PARE condicionado (ver abajo) |
| `README.md` | Vista general, cómo probar sin hardware y reglas de trabajo en equipo | Vigente |
| `backend/` | Servidor puente Node + Express 5, contrato en su README, simulador del ESP32 (`npm run simular`). `src/index.js` engancha la BD (`alRecibirSync`), registra sus rutas y sirve `frontend/dist` | 17/17 pruebas (`npm test`); probado con el ESP32 real y el robot |
| `database/` | SQLite (`node:sqlite`, Node ≥ 22.13): tablas `eventos` y `temperaturas`; rondas y métricas se arman al consultar (`rondas.js`); rutas `/api/rondas`, `/api/rondas/:id`, `/api/metricas`, `/api/temperaturas`, `/api/alertas` | 19/19 (`node --test database/pruebas/` desde la raíz); probado con el simulador (2026-11-30) |
| `database/danna/` | BD de Danna **en paralelo** (2026-11-30): recorridos, entregas con viaje/espera y lecturas, para el artículo. Archivo `database/danna/entregas.db`. Rutas `/api/recorridos`, `/api/recorridos/:id`, `/api/recorridos/metricas`, `/api/eventos`, `/api/lecturas`. `backend/src/index.js` guarda cada sync en las dos BD (si una falla la otra sigue) y luego avisa a Telegram | 8/8 (`node --test database/danna/pruebas/*.test.js`) |
| `frontend/` | React + Vite: pestañas En vivo / Historial / Métricas / Sistema (hash `#/...`), adaptada al celular + manifest. `npm run build` → la sirve el backend en `:3000` | Hecha 2026-11-30 (Michel); falta revisión visual en celular y con el ESP32 real |
| `notificaciones/` | Avisos por Telegram (un bot, 3 chats: conductor, bodega, estación A) desde `alRecibirSync`; token y chats en `telegram.json` (fuera de git); `npm run telegram:ids` en backend | 19/19 (`node --test notificaciones/pruebas/`); falta probar el envío real: la WiFi "Estudiantes" bloquea `api.telegram.org`, probar en el hotspot |
| `docs/superpowers/` | Diseño y plan de la web + BD y de Telegram (2026-11-30) | — |
| `simulador/` | **No existe**: el simulador está en `backend/herramientas/` | — |

## Hardware y decisiones fijadas
- Maqueta: cartulina ~100×70 cm, circuito cerrado sentido horario, curvas R=18 cm. Orden: bodega (barrera)
  → zona de lluvia → estación A → estación B → regreso a la barrera.
- Cámara = celular sobre el mBot (DroidCam) mirando el piso; señales impresas **planas sobre la línea**
  (CNN: PARE, SIGA, VELOCIDAD_60, ZONA_ESCOLAR). La velocidad del mBot = intervalo entre pulsos de avance
  (perfil ágil: SIGA 0,25 s, VELOCIDAD_60 0,125 s, ZONA_ESCOLAR 0,5 s).
- Barrera = servo tipo parqueadero: PARE (0°) brazo acostado con la señal sobre la línea; LIBRE (90°) vertical.
- ESP32 fijo en la bodega (2 protoboards, sin soldar). Display: 7 segmentos de 1 dígito con 74HC595
  (GPIO 21 datos, 22 reloj, SH_CP y ST_CP unidos), muestra paquetes pendientes. DHT22 (no DHT11: `TIPO_DHT` en `pines.h`) + buzzer fijos en la
  bodega (cadena de frío). Servo con fuente de 5 V aparte y GND común.
- Sensores analógicos solo en ADC1 (32–39) porque ADC2 no funciona con WiFi.

## Arquitectura acordada
- Red (2026-11-27): **todo en el hotspot del celular** (2,4 GHz). El ESP32 se configura por Serial sin
  reprogramar (`#wifi`, `#clave`, `#servidor IP_laptop`, guardado en flash; ver README de mini-entregas-iot);
  el robot usa `--servidor http://127.0.0.1:3000`. El hotspot de Windows de la laptop (192.168.137.1, URL por
  defecto del ESP32) funcionó, pero con la laptop conectada al celular por WiFi a la vez **retrasa el video
  de DroidCam** y el robot se desvía; el anclaje USB fue inestable y la tarjeta (MT7921) no soporta red
  hospedada. No volver a recomendar "WiFi del celular + compartir hotspot" para ensayos con cámara.
- Servidor local en la laptop: **Node.js + Express + Socket.IO**; BD **SQLite con `node:sqlite`** (Node ≥ 22.13);
  frontend **React + Vite**. (Verificar `node --version` en la laptop antes de empezar.)
- El **ESP32** lleva la máquina de la ronda y los actuadores, y envía al servidor latido (1 s) + eventos
  (`boot` + `seq`, reenvío hasta el ack). El **servidor** guarda, calcula la orden y la reparte. El **robot**
  (Python) consulta al servidor cada ~200 ms y decide su movimiento.
- Al robot le llegan: `conectado`, `orden`, `liberaciones`, `estado`.
  - Orden: EN_BODEGA / EN_ESTACION_x → DETENERSE; APROXIMANDO_x o lluvia en la ronda → LENTO; si no NORMAL.
  - **Liberaciones** (contador, NO booleano): sube en SALIDA (RFID), ENTREGA A y ENTREGA B; el reingreso no
    libera. En un PARE el robot sigue solo si hay una liberación nueva y la gasta. Un booleano dejaría pasar la
    barrera bajada al volver.
  - **Caducidad**: al entrar el ESP32 a EN_BODEGA, APROXIMANDO_x o EN_ESTACION_x, el robot descarta
    liberaciones no usadas. DETENERSE es respaldo de la cámara y no gasta liberaciones.
  - **Pista con un solo PARE** (la actual, `config.SISTEMA_PARE_EN_ESTACIONES = False`): en las estaciones
    lo detiene DETENERSE (fotocelda); al pasar a ENTREGADO_x, si el robot no está en PARE, la liberación del
    pulsador se da por usada. Sin esto sobraba y abría la barrera bajada al regresar (ensayo 2026-11-27,
    pruebas `PruebasPistaConUnSoloPare`). Con PARE impreso en cada estación: `True`.
  - Sin conexión: el robot vuelve al PARE original de 3 s (modo degradado).

## Máquina de la ronda (`lib/recorrido`)
EN_BODEGA →(RFID)→ SALIDA_AUTORIZADA →(ultrasónico A)→ APROXIMANDO_A →(fotocelda A)→ EN_ESTACION_A
→(pulsador A)→ ENTREGADO_A →(ultrasónico B)→ APROXIMANDO_B →(fotocelda B)→ EN_ESTACION_B →(pulsador B)→
ENTREGADO_B →(RFID)→ EN_BODEGA.
Reglas: la barrera sube solo en SALIDA_AUTORIZADA y baja al detectar APROXIMANDO_A; la fotocelda se acepta
sin ultrasónico previo; el pulsador solo cuenta en EN_ESTACION_x; RFID en ruta = reingreso (guarda entregas
hechas); 2.ª lectura en SALIDA_AUTORIZADA se ignora; lluvia en ruta se mantiene hasta el reingreso; LEDs
apagados en bodega, rojo pendiente, verde entregado. La futura máquina JS/servidor debe usar estos mismos nombres.

**Montaje actual sin fotoceldas (2026-11-30, `ajustes.h`):** `USAR_FOTOCELDAS = false` (con los pines 36/39
sueltos la ronda saltaba sola a EN_ESTACION_x) y `LLEGADA_POR_ULTRASONICO = true`: el ultrasónico va **de lado**
(no mide a qué distancia viene el carro), así que en APROXIMANDO_x la llegada se marca si el carro sigue cerca
`TIEMPO_EN_ESTACION_MS` (entra a la ronda como FOTOCELDA_x con origen `ultrasonico`; recorrido y contrato sin
cambios). **Video (2026-11-30, Danna): `TIEMPO_EN_ESTACION_MS = 0`** → la llegada sale ~100 ms después de la
aproximación y DETENERSE frena al robot frente al sensor (con 500 se podía pasar); **sin PARE impreso en la
estación**. Medido: mBot frente al sensor 6 cm, sin él 36 cm (`DIST_CERCA_CM` = 15 sirve). Con PARE impreso en
la estación (`SISTEMA_PARE_EN_ESTACIONES = True` en el robot) subir T a ~2000 ms.
`USAR_ESTACION_B = false`: tras ENTREGADO_A no se mide el ultrasónico B (eco suelto en el pin 35).
Servo: se suelta (`detach`) `SERVO_SOLTAR_MS` = 500 ms después de llegar (con WiFi temblaba quieto; en la etapa 8
no). RFID: vigilante cada 2 s que reinicia el RC522 si la antena se apaga (`v` muestra version/antena/reinicios).
**Ronda real probada (2026-11-30)** con RFID, ultrasónico, pulsador, lluvia y DHT22 reales y el mBot por el
servidor (`--salida mbot`: presionar `i` en la ventana del video). Pendiente: la lluvia se activa ~600 ms después
de cada SALIDA con el sensor seco (sospecha eléctrica: servo/LEDs, GPIO 33 junto al 32); medir con `v` antes y
después de `t`.
Pulsador A en GPIO 17 y B en GPIO 16 (el 16 de la placa de Michel parece dañado). Sensor de temperatura: DHT22.

**Decisión (2026-11-30): la maqueta tiene UNA sola estación (A), sin display ni fotoceldas.** `lib/recorrido` no
se cambió (sigue conociendo B: tras ENTREGADO_A la tarjeta cierra la ronda como REINGRESO y el Serial dice "1 de 2";
`USAR_ESTACION_B = false` evita que el ultrasónico B dispare APROXIMANDO_B). La web y la BD sí están adaptadas:
`database/rondas.js` `ESTACIONES = ["A"]` (completa = entregó en A; eventos de B se ignoran), la animación
(`frontend/src/pista/geometria.js`: A en el centro de la recta de abajo, ultrasónico de lado frente a la parada,
tras entregar vuelve a la bodega; estados B = tramo de regreso), textos, Historial, Métricas y Sistema.

Firmware integrado: comandos por Serial `t n x a A 1 b B 2 l c v ?` (ver README de mini-entregas-iot, sección 6).

## Robot (copia IOT de visionRobot1)
- `control/sistema.py` (`EstadoSistema`, `PermisoPare`, `FuenteTeclado`), `comunicacion/fuente_servidor.py`
  (`FuenteServidor`: GET `/api/robot/estado` cada 0,2 s en un hilo; >1 s sin respuesta = desconectado), `control/estados_sistema.py`
  (`MaquinaEstadosSistema`, hereda de `MaquinaEstados` sin modificarla), `utils/visualizacion_sistema.py`,
  `config.SISTEMA_SENAL_LENTO`, `config.SERVIDOR_URL` (o `SERVIDOR_URL` en `.env`), `main.py --sistema ninguno|teclado|servidor [--servidor URL]`.
- Pruebas: `.venv\Scripts\python.exe -m unittest pruebas.test_estados_sistema pruebas.test_fuente_servidor -v` (14 + 15) y las originales
  `pruebas.test_estados pruebas.test_controlador pruebas.test_salida_asincrona` (21).
- Ensayo: `.venv\Scripts\python.exe main.py --url "http://192.168.137.x:4747/video" --modelo resultados/senales_1/ResNet50/ResNet50.keras --perfil agil --etapa completo --salida mbot --debug --sistema teclado`
  Teclas: `i` arrancar, `l` liberar PARE, `r` lluvia/LENTO, `d` DETENERSE, `c` conexión.

## Plan de ensayo (orden elegido por Danna) — estado al 2026-11-26
1. mBot con teclado → probado en físico (2026-11-26): Bluetooth, DETENERSE, LENTO y modo sin conexión OK.
   **Falta el PARE condicionado**: la CNN ve el PARE pero sin el trípode nunca llega a `en_disparo`
   (no recalibrar `Y_DISPARO` sin el trípode).
2. Enlace real → **probado sin el mBot (2026-11-26)**: ESP32 real (firmware integrado con WiFi, comandos por
   Serial) → hotspot → servidor (`backend/`) → robot (`--sistema servidor --salida consola`). Ronda completa
   con órdenes y liberaciones correctas, 0 eventos perdidos. Falta repetirlo con el mBot y el PARE real.
3. RFID + servo (barrera). 4. Sensores restantes (lluvia, DHT22/buzzer, display). 5. Todo con la estación B.
Después: BD (`database/schema.sql`), frontend React (en vivo, historial, métricas) y datos para el artículo.

## Pendientes conocidos
- Calibrar fotoceldas en `ajustes.h`. WiFi del ESP32: `include/credenciales.h` (fuera de git, plantilla `credenciales.ejemplo.h`).
- Medir en la maqueta la distancia de disparo de la cámara y el campo de visión antes de ubicar las señales.
- El artículo dice "laptop con cámara integrada" y "base de datos en la nube": hay que corregirlo (celular + servidor local).
