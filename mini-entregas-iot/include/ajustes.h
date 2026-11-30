// =====================================================================
//  Ajustes del firmware integrado (env:integrado)
//  Aquí van TODOS los valores que se calibran en la maqueta. Vienen de
//  las etapas de prueba; si en una etapa ajustaron un valor, cópienlo aquí.
// =====================================================================
#pragma once
#include <Arduino.h>

// ---------------- RFID (etapa 7) ----------------
constexpr const char* UID_AUTORIZADO = "43 EC 00 2E";
constexpr unsigned long RFID_IGNORAR_REPETIDA_MS = 2000;  // la misma tarjeta apoyada no cuenta dos veces

// ---------------- Barrera / servo (etapa 8) ----------------
constexpr int ANGULO_PARE = 0;    // brazo acostado sobre la vía (señal plana sobre la línea)
constexpr int ANGULO_LIBRE = 90;  // brazo vertical (señal de canto, fuera de la cámara)
constexpr unsigned long SERVO_PASO_MS = 15;  // 2° cada 15 ms ≈ 0.7 s de recorrido completo
constexpr unsigned long SERVO_SOLTAR_MS = 500;  // quieto en su posición este tiempo: se suelta (no tiembla)

// ---------------- Ultrasónicos (etapa 5) ----------------
constexpr float DIST_CERCA_CM = 15.0;           // a menos de esto: "carro cerca"
constexpr uint8_t LECTURAS_CERCA = 3;           // lecturas seguidas para confirmar
constexpr unsigned long TIMEOUT_ECO_US = 5000;  // ~85 cm: el programa nunca se bloquea más de 5 ms
constexpr unsigned long PERIODO_ULTRASONICO_MS = 60;

// Llegada a la estación con el ultrasónico (reemplaza a la fotocelda). El sensor está
// montado DE LADO: no sabe a qué distancia viene el carro, pero sí CUÁNTO TIEMPO está
// frente a él. true = en APROXIMANDO_x, si el carro sigue cerca (< DIST_CERCA_CM) durante
// TIEMPO_EN_ESTACION_MS, se marca la llegada (EN_ESTACION_x -> el robot recibe DETENERSE).
// TIEMPO_EN_ESTACION_MS debe ser MAYOR que lo que tarda el carro en pasar frente al sensor
// sin detenerse (medirlo en la maqueta). Se cuenta después de las LECTURAS_CERCA de la
// aproximación, así que el carro debe estar ~0,7 s frente al sensor en total.
// Con un PARE impreso en la estación (robot: SISTEMA_PARE_EN_ESTACIONES = True) se puede subir a ~2000.
constexpr bool LLEGADA_POR_ULTRASONICO = true;
// 2026-11-30 (video, sin PARE impreso en la estación): 0 = la llegada se marca en la
// lectura siguiente a la aproximación (~60 ms), así el robot recibe DETENERSE apenas
// pasa frente al sensor. Con 500 el carro (que no se detiene solo) se podía pasar.
constexpr unsigned long TIEMPO_EN_ESTACION_MS = 0;
constexpr uint8_t LECTURAS_FALLIDAS_TOLERADAS = 2;  // sin eco / ruido: más de esto seguidas = el carro se fue

// Maqueta con UNA sola estación (2026-11-30): false = después de entregar en A no se
// mide el ultrasónico B (su eco en el pin 35 está suelto y podría inventar una
// aproximación a B que pondría al robot en LENTO de regreso).
constexpr bool USAR_ESTACION_B = false;

// ---------------- Fotoceldas (etapa 4) ----------------
// false = el firmware no las lee (montaje sin fotoceldas): la llegada a la estación se
// simula con los comandos A / B del monitor. Con los pines 36/39 sueltos, dejarlas en true
// hace que la ronda salte sola a EN_ESTACION_x (ensayo 2026-11-30).
constexpr bool USAR_FOTOCELDAS = false;
// ⚠ Pongan aquí los umbrales que midieron en la pista (punto medio luz/carro).
constexpr int UMBRAL_FOTO_A = 2000;
constexpr int UMBRAL_FOTO_B = 2000;
constexpr bool SOMBRA_BAJA_EL_VALOR = true;
constexpr unsigned long FOTO_ESTABLE_MS = 300;  // tapada este tiempo seguido = carro en posición

// ---------------- Pulsadores (etapa 3) ----------------
constexpr unsigned long ANTIRREBOTE_MS = 50;

// ---------------- Lluvia (etapa 6) ----------------
// Medido: seco 0-4, agua 2500-3000. Dos umbrales (histéresis) para que no parpadee.
constexpr int UMBRAL_LLUVIA_ON = 1500;
constexpr int UMBRAL_LLUVIA_OFF = 800;
constexpr bool MOJADO_BAJA_EL_VALOR = false;  // sensor de 3 pines: el agua SUBE el valor
constexpr unsigned long LLUVIA_ESTABLE_MS = 500;

// ---------------- DHT22 + buzzer (etapa 10) ----------------
// El tipo de sensor (TIPO_DHT = 22) está en include/pines.h.
constexpr float UMBRAL_TEMP_C = 30.0;
constexpr float HISTERESIS_TEMP_C = 1.0;
constexpr bool BUZZER_PASIVO = false;

// ---------------- Display 7 segmentos (etapa 9) ----------------
constexpr bool ANODO_COMUN = false;

// ---------------- Registro por Serial ----------------
constexpr unsigned long PERIODO_LATIDO_MS = 5000;  // línea de estado cada 5 s

// ---------------- WiFi y servidor (contrato en backend/README.md) ----------------
// El nombre y la clave del WiFi están en include/credenciales.h (fuera de git).
// La laptop es 192.168.137.1 en su propio hotspot de Windows; el servidor
// es el de backend/ (npm start, puerto 3000).
constexpr const char* SERVIDOR_SYNC_URL = "http://192.168.137.1:3000/api/esp32/sync";
constexpr unsigned long PERIODO_SYNC_MS = 1000;        // latido: el servidor da al ESP32 por perdido a los 3 s
constexpr unsigned long TIMEOUT_HTTP_MS = 700;         // menor que el periodo: un envío nunca tapa al siguiente
constexpr unsigned long REINTENTO_WIFI_MS = 15000;     // sin WiFi tanto tiempo: pedir reconexión
constexpr unsigned int MAX_EVENTOS_POR_SYNC = 8;       // si hay más pendientes, salen en los siguientes envíos
