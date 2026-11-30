.# Red de mini-entregas IoT — Programas de prueba del montaje físico

Proyecto de **PlatformIO para VS Code** con un programa de prueba por cada etapa del montaje.
Todas las etapas comparten el mapa de pines de `include/pines.h`: si cambian un cable de pin,
cámbienlo solo en ese archivo.

## 1. Preparar VS Code (una sola vez)

1. Instalen la extensión **PlatformIO IDE** desde el panel de extensiones de VS Code
   (la primera vez tarda unos minutos porque descarga sus herramientas).
2. Si el computador no reconoce el ESP32, instalen el driver USB de su placa:
   **CP210x** (Silicon Labs) o **CH340** (WCH). Lo ven en el chip junto al conector USB.
3. Abran esta carpeta con **File → Open Folder** (la carpeta que contiene `platformio.ini`).
   PlatformIO descarga la plataforma ESP32 y las librerías automáticamente la primera vez.

## 2. Cómo correr cada etapa

1. En la **barra inferior** de VS Code, hagan clic en `env:etapa00_esp32` (o similar) y elijan la etapa.
   También pueden usar el panel de PlatformIO (ícono de la hormiga) → *Project Tasks* → la etapa.
2. **Upload** (flecha →) para compilar y subir.
3. **Serial Monitor** (ícono del enchufe) para ver los resultados. La velocidad ya está en 115200.
4. En las etapas 4 y 6 pueden escribir `r` en el monitor para reiniciar mínimos y máximos.

Desde la terminal de VS Code también funciona:

```
pio run -e etapa05_ultrasonicos -t upload -t monitor
```

**Importante:** cierren el Serial Monitor antes de subir otro programa; si está abierto, el puerto queda ocupado.

## 3. Etapas

| Env | Qué conectar | Qué verificar |
|---|---|---|
| `etapa00_esp32` | Solo el USB | LED integrado parpadea, se ven datos del chip y redes WiFi |
| *(etapa 1)* | Protoboards y líneas de alimentación | Sin programa: multímetro (3.3 V, ~5 V, sin cortos) |
| `etapa02_leds` | 4 LEDs con resistencia | Cada LED enciende en el orden que imprime el monitor |
| `etapa03_pulsadores` | 2 pulsadores (+ los LEDs) | Rojo ↔ verde por pulsación; el contador sube de 1 en 1 |
| `etapa04_fotoceldas` | 2 fotoceldas | Anotar valor con luz y con el carro; ajustar `UMBRAL_A/B` |
| `etapa05_ultrasonicos` | 2 HC-SR04 **con divisor en ECHO** | Comparar con regla a 5, 10, 20 y 30 cm |
| `etapa06_lluvia` | Sensor de lluvia (a 3.3 V) | Valor seco vs. mojado; ajustar `UMBRAL` |
| `etapa07_rfid` | RC522 (**3.3 V**) | Copiar el UID de la tarjeta a `UID_AUTORIZADO` |
| `etapa08_servo_rfid` | Servo (+ RFID) | Tarjeta autorizada baja el "Pare"; otra tarjeta no lo mueve |
| `etapa09_7segmentos` | Display 7 segmentos + 74HC595 | Se ve el 8 completo; cuenta 0-9; muestra paquetes 2 → 1 → 0 |
| `etapa10_dht_buzzer` | DHT22 + buzzer (con transistor) | Pitido al arrancar; alarma al pasar `UMBRAL_TEMP_C` (en `ajustes.h`) |

Las constantes que hay que ajustar (umbrales, UID, ángulos del servo) están
al inicio de cada `main.cpp`, con comentarios.

## 4. Problemas comunes

- **"Failed to connect to ESP32 … Timed out waiting for packet header":** mantengan presionado
  el botón **BOOT** de la placa mientras dice "Connecting…". Si sigue fallando, desconecten lo que
  esté en los pines 2 y 12 y prueben de nuevo.
- **No aparece el puerto:** cable USB que solo carga (cámbienlo) o falta el driver.
- **El ESP32 se reinicia y dice "Brownout detector was triggered":** el servo pide más corriente
  de la que da el USB. Aliméntenlo con una fuente externa de 5 V y unan las tierras.
- **Error compilando ESP32Servo:** en `platformio.ini` cambien `ESP32Servo@^3.0.5` por `ESP32Servo@1.2.1`.
- **Lecturas analógicas en 0 o 4095 siempre:** cable suelto, o el sensor alimentado a 5 V.
- **DHT22 da error de lectura:** revisen la resistencia pull-up de 10k (si es el sensor suelto)
  y no lean más rápido que cada 2 segundos.
- **El DHT da valores absurdos (p. ej. 2 °C en un cuarto normal):** el tipo de sensor no coincide.
  Revisen `TIPO_DHT` en `include/ajustes.h` (`DHT22` o `DHT11`, según el que tengan).

## 5. Registro de pruebas (para el artículo)

Copien esta tabla y llénenla en cada etapa; serán los datos de la sección de resultados del Taller 3.

| Fecha | Etapa | Condición / prueba | Valor esperado | Valor medido | ¿OK? | Observaciones |
|---|---|---|---|---|---|---|
| | 04 Fotocelda A | Luz normal / carro encima | — | | | |
| | 05 Ultrasónico A | Objeto a 10 cm | 10 cm | | | |
| | 06 Lluvia | Seco / mojado | — | | | |
| | 07 RFID | Tarjeta autorizada (10 intentos) | 10/10 | | | |
| | 08 Servo + RFID | Tarjeta no autorizada (10 intentos) | 0 aperturas | | | |

## 6. Firmware integrado (`env:integrado`)

Todo el sistema de la bodega y las estaciones en un solo programa. Los eventos salen por el
Serial Monitor **y por WiFi** al servidor de la laptop (`../backend/`, contrato en su README).

- Lógica de la ronda: `lib/recorrido/` (C++ puro, sin Arduino). Pruebas en el PC:
  `g++ -std=c++17 -I lib/recorrido/src pruebas_pc/prueba_recorrido.cpp lib/recorrido/src/Recorrido.cpp -o prueba`
- Cola de eventos y JSON del enlace: `lib/enlace/` (C++ puro). Pruebas en el PC:
  `g++ -std=c++17 -I lib/enlace/src -I lib/recorrido/src pruebas_pc/prueba_enlace.cpp lib/enlace/src/Enlace.cpp lib/recorrido/src/Recorrido.cpp -o prueba_enlace`
- Llegada a la estación con el ultrasónico (montaje sin fotoceldas, sensor de lado): `lib/llegada/`
  (C++ puro). En `APROXIMANDO_x`, si el carro sigue a menos de `DIST_CERCA_CM` durante
  `TIEMPO_EN_ESTACION_MS` (500 ms, tolera `LECTURAS_FALLIDAS_TOLERADAS` lecturas malas seguidas), se
  marca la llegada como si fuera la fotocelda. Se activa con `LLEGADA_POR_ULTRASONICO` y las fotoceldas
  se apagan con `USAR_FOTOCELDAS` (ambos en `ajustes.h`). Pruebas en el PC:
  `g++ -std=c++17 -I lib/llegada/src pruebas_pc/prueba_llegada.cpp lib/llegada/src/Llegada.cpp -o prueba_llegada`
- Valores a calibrar: `include/ajustes.h` (umbrales, UID, ángulos, URL del servidor).
- Programa: `src/integrado/main.cpp`. El WiFi/HTTP corre en otra tarea (núcleo 0) para que el
  loop nunca espere a la red; sin WiFi todo funciona igual y los eventos esperan en la cola (32).

**WiFi (una sola vez):** copiar `include/credenciales.ejemplo.h` como `include/credenciales.h` y
poner el nombre y la clave del hotspot de Windows de la laptop. Ese archivo no se sube a git. El
hotspot debe estar en **2,4 GHz** (el ESP32 no ve 5 GHz). El servidor (`npm start` en `backend/`)
debe estar corriendo; el ESP32 le envía un latido cada 1 s y cada evento al instante.
En el monitor, `?` muestra también el estado del WiFi: `http=200` y `pendientes=0` = todo llega.

**Cambiar de red sin reprogramar** (por ejemplo, del hotspot de la laptop al del celular). En el monitor
se escribe la línea completa y Enter; queda guardado en la flash del ESP32 y sobrevive al apagado:

| Comando | Qué hace |
|---|---|
| `#wifi Galaxy A36` | Nombre de la red (puede tener espacios); reconecta |
| `#clave laclave` | Clave de la red; reconecta |
| `#servidor 192.168.43.25` | IP de la laptop en esa red (puerto 3000 por defecto; también `IP:puerto` o la URL completa) |
| `#red` | Muestra la red, el servidor y la IP del ESP32 |
| `#olvidar` | Borra lo guardado y vuelve a `credenciales.h` / `ajustes.h` |

La IP de la laptop la imprime el servidor al arrancar (`npm start`), en la línea `(Wi-Fi)`. Al cambiar
de red hay que repetir `#servidor` si esa IP cambió.

Comandos en el monitor para ensayar sin el carro: `t` tarjeta ok, `n` tarjeta mala,
`a`/`A`/`1` cerca/fotocelda/pulsador A, `b`/`B`/`2` lo mismo en B, `l` lluvia simulada,
`c` calor simulado, `x` cancelar ronda, `v` lecturas crudas, `?` estado.
