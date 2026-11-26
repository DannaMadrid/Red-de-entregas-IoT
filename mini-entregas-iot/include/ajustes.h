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

// ---------------- Ultrasónicos (etapa 5) ----------------
constexpr float DIST_CERCA_CM = 15.0;           // a menos de esto: "carro cerca"
constexpr uint8_t LECTURAS_CERCA = 3;           // lecturas seguidas para confirmar
constexpr unsigned long TIMEOUT_ECO_US = 5000;  // ~85 cm: el programa nunca se bloquea más de 5 ms
constexpr unsigned long PERIODO_ULTRASONICO_MS = 60;

// ---------------- Fotoceldas (etapa 4) ----------------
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

// ---------------- DHT11 + buzzer (etapa 10) ----------------
constexpr float UMBRAL_TEMP_C = 30.0;
constexpr float HISTERESIS_TEMP_C = 1.0;
constexpr bool BUZZER_PASIVO = false;

// ---------------- Display 7 segmentos (etapa 9) ----------------
constexpr bool ANODO_COMUN = false;

// ---------------- Registro por Serial ----------------
constexpr unsigned long PERIODO_LATIDO_MS = 5000;  // línea de estado cada 5 s
