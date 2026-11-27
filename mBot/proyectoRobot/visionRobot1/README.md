# Robot de la red de mini-entregas IoT (mBot + cámara + CNN)

El robot sigue la línea con la cámara del celular, reconoce señales impresas en la pista con una red
neuronal (PARE, SIGA, VELOCIDAD_60, ZONA_ESCOLAR) y le envía al mBot comandos por Bluetooth. En este
proyecto además **obedece al sistema IoT**: el servidor de la laptop le dice si ir NORMAL, LENTO o
DETENERSE, y en un PARE solo sigue cuando el sistema lo autoriza (tarjeta RFID o pulsador de la estación).

Visión general del proyecto: [README principal](../../../README.md). Cómo se entrenaron las CNN:
[`docs/CNN_ENTRENAMIENTO.md`](docs/CNN_ENTRENAMIENTO.md).

> Todos los comandos se ejecutan **desde esta carpeta** (`mBot\proyectoRobot\visionRobot1`) y con
> **`.venv\Scripts\python.exe`**. No usar `..\.venv`: ese no tiene TensorFlow y da
> `ModuleNotFoundError: No module named 'keras'`.

---

## Hoja rápida de comandos

Cambia `192.168.137.XXX` por la IP que muestra la app **DroidCam** en el celular ("WiFi IP").

### 0. ¿El mBot responde? (sin cámara ni CNN)

```powershell
.venv\Scripts\python.exe -m pruebas.probar_conexion_mbot           # solo conecta y envía "parar"
.venv\Scripts\python.exe -m pruebas.probar_conexion_mbot --mover   # avance corto de 0,3 s
.venv\Scripts\python.exe -m pruebas.probar_conexion_mbot --mac 00:1B:10:21:2C:34 --mover   # otra MAC
```

### 1. Ver lo que ve la cámara, sin mover el robot (calibrar, revisar el PARE)

```powershell
.venv\Scripts\python.exe main.py --url "http://192.168.137.XXX:4747/video" --modelo resultados/senales_1/ResNet50/ResNet50.keras --etapa vision --debug
```

Empuja el robot con la mano hacia una señal: debe aparecer `disparo=True` en la ventana antes de que la
señal salga de la imagen.

### 2. Robot real con el teclado (ensayo sin ESP32 ni servidor)

```powershell
.venv\Scripts\python.exe main.py --url "http://192.168.137.XXX:4747/video" --modelo resultados/senales_1/ResNet50/ResNet50.keras --perfil agil --etapa completo --salida mbot --debug --sistema teclado
```

### 3. Robot con el sistema completo (ESP32 + servidor)

Primero el servidor, en otra terminal: `cd ..\..\..\backend` y `npm start`. Sin ESP32, también
`npm run simular` en una tercera terminal.

```powershell
# Sin mover el mBot (los comandos se imprimen en la consola):
.venv\Scripts\python.exe main.py --url "http://192.168.137.XXX:4747/video" --modelo resultados/senales_1/ResNet50/ResNet50.keras --etapa completo --salida consola --debug --sistema servidor --servidor http://127.0.0.1:3000

# Con el mBot:
.venv\Scripts\python.exe main.py --url "http://192.168.137.XXX:4747/video" --modelo resultados/senales_1/ResNet50/ResNet50.keras --perfil agil --etapa completo --salida mbot --debug --sistema servidor --servidor http://127.0.0.1:3000
```

### 4. Robot como era antes del proyecto IoT (PARE de 3 s, sin sistema)

```powershell
.venv\Scripts\python.exe main.py --url "http://192.168.137.XXX:4747/video" --modelo resultados/senales_1/ResNet50/ResNet50.keras --perfil agil --etapa completo --salida mbot --debug --sistema ninguno
```

### Sin celular: cámara de la laptop

Cambia `--url "http://..."` por `--camara 0`. No hay pista que seguir, pero sirve para ver si el sistema
(órdenes, conexión con el servidor) funciona.

---

## Teclas (en la ventana del debug, no en la terminal)

| Tecla | Qué hace | Cuándo |
|---|---|---|
| `i` | **Arrancar**: empieza a enviar comandos al mBot (con `--salida mbot` arranca quieto) | Siempre |
| `q` o `Esc` | Salir (el mBot recibe "parar") | Siempre |
| `s` | Guardar una captura del mosaico en `capturas/` | Siempre |
| `l` | Liberar un PARE (como pasar la tarjeta o presionar el pulsador) | `--sistema teclado` |
| `r` | Lluvia sí/no (orden LENTO) | `--sistema teclado` |
| `d` | DETENERSE sí/no | `--sistema teclado` |
| `c` | Conexión sí/no (sin conexión = PARE de 3 s, como el robot original) | `--sistema teclado` |
| espacio / `n` | Pausar / avanzar un fotograma | Solo con `--video` |

Con `--sistema teclado`:
- Presiona `l` **cuando el robot ya esté detenido en el PARE**. Las `l` presionadas antes de `i` no cuentan.
- Cada `l` abre **un solo** PARE. Si presionas `l` antes de llegar a un PARE, ese PARE se pasará sin parar.

---

## Opciones de `main.py`

| Opción | Valores | Para qué |
|---|---|---|
| `--url` / `--camara` / `--video` | URL de DroidCam / índice / archivo | De dónde sale la imagen (**una** de las tres, obligatoria) |
| `--etapa` | `vision` (default), `comandos`, `completo` | `vision`: solo mira. `comandos`: decide pero no envía. `completo`: envía |
| `--salida` | `consola` (default), `mbot`, `registro`, `nula` | Adónde van los comandos. `mbot` = Bluetooth real |
| `--sistema` | `ninguno` (default), `teclado`, `servidor` | Quién da las órdenes del sistema IoT |
| `--servidor` | URL | Servidor para `--sistema servidor`. En la misma laptop: `http://127.0.0.1:3000` |
| `--perfil` | `agil` (default), `original` | Velocidades: ágil = avance cada 0,25 s (SIGA), 0,125 s (VELOCIDAD_60), 0,5 s (ZONA_ESCOLAR) |
| `--modelo` | ruta `.keras` | CNN de señales. Usar `resultados/senales_1/ResNet50/ResNet50.keras` |
| `--debug` | — | Muestra la ventana (sin ella no hay teclas) |

## Archivo `.env` (no se sube a git)

Copia `.env.example` como `.env` y completa:

| Variable | Qué es | ¿La usa `main.py`? |
|---|---|---|
| `MAC_MBOT` | MAC Bluetooth del mBot | **Sí** (con `--salida mbot`) |
| `SERVIDOR_URL` | Servidor por defecto para `--sistema servidor` | Sí, si no se pasa `--servidor` (default `http://192.168.137.1:3000`) |
| `CAMERA_URL` | URL de DroidCam | **No**: la cámara siempre se da con `--url` |

Para ver la MAC de cada mBot emparejado (en PowerShell):
`Get-PnpDevice -Class Bluetooth | Where-Object InstanceId -like 'BTHENUM\DEV_*' | Select FriendlyName, InstanceId`.
La MAC son los 12 caracteres después de `DEV_`. **Ojo: todos los mBot se llaman "Makeblock"**; si hay
varios emparejados, se distinguen solo por la MAC.

---

## Cómo saber qué está pasando

- **Franja inferior de la ventana** (con `--sistema`): estado del recorrido, orden, liberaciones y si
  el robot está `PARE: ESPERANDO LIBERACION` o `DETENIDO POR EL SISTEMA`.
- **Texto de la ventana:** `senal=PARE p=0.98 disparo=False` = ve el PARE pero aún no está lo bastante
  cerca para frenar; se detiene cuando `disparo=True` (línea naranja).
- **Consola:** `[sistema] orden NORMAL -> LENTO`, `[sistema] recorrido ... -> ...`, `[servidor] ...` y
  cada comando enviado (`Comando enviado: w`).
- **Telemetría:** cada ejecución crea `resultados/telemetria/<fecha_hora>/` con `comandos.csv` (cada
  comando con su estado e intervalo), `metricas_eventos.csv` (cambios de estado) y
  `metricas_fotogramas.csv` (señal vista, confianza, `en_disparo` por fotograma). La ruta se imprime
  al arrancar: `[main] registros: ...`.

---

## Problemas que ya nos pasaron

| Síntoma | Causa | Solución |
|---|---|---|
| `ModuleNotFoundError: No module named 'keras'` | Se usó `..\.venv` | Usar `.venv\Scripts\python.exe` |
| `No se pudo abrir la fuente de video` / `Failed to resolve hostname` | IP de la cámara mal escrita o celular en otra red | Copiar la IP de DroidCam; celular y laptop en el mismo hotspot |
| `TimeoutError: [WinError 10060]` al conectar | El mBot no está emparejado con esta laptop, está apagado o lo tiene otro programa (mBlock) | Emparejar en Configuración → Bluetooth; cerrar mBlock; probar con `probar_conexion_mbot` |
| **"Conexión establecida", salen `Comando enviado: w`, pero el mBot no se mueve** | **La MAC del `.env` es de otro mBot** (hay varios "Makeblock" emparejados), baterías bajas, o el mBot no tiene el firmware del docente | Apagar tu mBot: si `probar_conexion_mbot` igual conecta, esa MAC no es la tuya. Probar la otra con `--mac ... --mover`. Cambiar pilas. El firmware debe ser el que entiende `w s a d x` |
| La CNN ve el PARE (`senal=PARE`) pero nunca `disparo=True` y no se detiene | Cámara mal montada (más baja que en el trípode): la señal sale de la zona de señales antes de cruzar la línea naranja | Usar el **trípode**. No cambiar `Y_DISPARO` en `config.py` con un soporte provisional |
| Muchos `LINEA_PERDIDA` / giros de búsqueda | Cámara movida o inestable | Fijar el celular en el trípode |
| Termina en `DETENIDO` | Línea perdida más tiempo del máximo: protección del robot (no es el sistema) | Volver a poner el robot sobre la línea y reiniciar |
| La franja dice `sin conexion -> PARE de 3 s` con `--sistema servidor` | El servidor no está corriendo, URL equivocada, o el ESP32 lleva > 3 s sin latido | `npm start` en `backend`; usar `--servidor http://127.0.0.1:3000`; revisar el ESP32 |

---

## Pruebas sin hardware

```powershell
# Sistema IoT del robot (teclado, servidor, PARE condicionado, ronda completa): 29 pruebas
.venv\Scripts\python.exe -m unittest pruebas.test_estados_sistema pruebas.test_fuente_servidor -v
# Pruebas originales del robot (máquina de estados, controlador, salida Bluetooth): 21 pruebas
.venv\Scripts\python.exe -m unittest pruebas.test_estados pruebas.test_controlador pruebas.test_salida_asincrona -v
```

---

## Dónde está cada cosa (lo agregado para el proyecto IoT)

| Archivo | Qué hace |
|---|---|
| `control/sistema.py` | `EstadoSistema`, `PermisoPare` (cuenta liberaciones usadas), `FuenteTeclado` |
| `comunicacion/fuente_servidor.py` | `FuenteServidor`: pregunta al servidor cada 0,2 s en un hilo; > 1 s sin respuesta = sin conexión |
| `control/estados_sistema.py` | `MaquinaEstadosSistema`: la máquina original + PARE condicionado, LENTO y DETENERSE |
| `utils/visualizacion_sistema.py` | Franja con el estado del sistema en la ventana |
| `pruebas/probar_conexion_mbot.py` | Prueba aislada del Bluetooth |
| `config.py` | `SISTEMA_SENAL_LENTO`, `SERVIDOR_URL`, `SISTEMA_PERIODO_CONSULTA`, `SISTEMA_SIN_RESPUESTA`; y los parámetros de visión (`Y_DISPARO`, ROI...) que se calibran con el trípode |

Reglas del sistema (detalle en el `CLAUDE.md` del repo):
- **Orden:** bodega y estaciones → DETENERSE; aproximándose a una estación o lluvia en la ronda → LENTO;
  si no, NORMAL.
- **Liberaciones:** suben con la tarjeta de salida y con cada pulsador. Cada una abre un solo PARE.
- **Pista con un solo PARE (el de la barrera):** `config.SISTEMA_PARE_EN_ESTACIONES = False` (el valor
  actual). En las estaciones el robot se detiene por DETENERSE (fotocelda), y la liberación del pulsador
  se gasta al salir de la estación: así, al regresar, la barrera solo se abre con la tarjeta. Si algún
  día se pone una señal PARE en cada estación, cambiar a `True`.
- **Sin conexión:** el robot vuelve al PARE de 3 s del original.
