// Etapa 5 — Sensores ultrasónicos HC-SR04 (proximidad del carro a cada estación).
// Conexión: VCC -> VIN (5 V), GND, TRIG directo al pin,
//           ECHO -> 1k -> pin ESP32 -> 2k -> GND   (¡divisor obligatorio! ECHO da 5 V)
// Éxito: con un objeto a 5, 10, 20 y 30 cm (medidos con regla) el valor impreso coincide
//        con un error de ~1 cm. Si un sensor no está conectado, aparece "sin eco".
#include <Arduino.h>
#include "pines.h"

const float DIST_DETECCION_CM = 15.0;      // a menos de esto: "carro cerca"
const unsigned long TIMEOUT_US = 30000UL;  // ~5 m; evita que pulseIn se quede esperando

float medirCm(uint8_t trig, uint8_t echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  unsigned long duracion = pulseIn(echo, HIGH, TIMEOUT_US);
  if (duracion == 0) return -1;
  float cm = duracion * 0.0343f / 2.0f;  // velocidad del sonido ~343 m/s, ida y vuelta
  if (cm < 2.0f) return -1;  // el sensor no mide < 2 cm: es ruido de un pin sin sensor
  return cm;
}

// Mediana de 5 lecturas: descarta lecturas sueltas erróneas
float medianaCm(uint8_t trig, uint8_t echo) {
  float v[5];
  int n = 0;
  for (int i = 0; i < 5; i++) {
    float d = medirCm(trig, echo);
    if (d > 0) v[n++] = d;
    delay(30);
  }
  if (n == 0) return -1;
  for (int i = 0; i < n - 1; i++)
    for (int j = i + 1; j < n; j++)
      if (v[j] < v[i]) { float t = v[i]; v[i] = v[j]; v[j] = t; }
  return v[n / 2];
}

void imprimir(const char* nombre, float d) {
  if (d < 0) Serial.printf("%s: sin eco          ", nombre);
  else Serial.printf("%s: %6.1f cm %-8s", nombre, d, d < DIST_DETECCION_CM ? "CERCA" : "");
}

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(PIN_US_A_TRIG, OUTPUT);
  pinMode(PIN_US_B_TRIG, OUTPUT);
  pinMode(PIN_US_A_ECHO, INPUT);
  pinMode(PIN_US_B_ECHO, INPUT);
  digitalWrite(PIN_US_A_TRIG, LOW);
  digitalWrite(PIN_US_B_TRIG, LOW);
  Serial.println("\n=== Etapa 5: ultrasonicos ===");
}

void loop() {
  float a = medianaCm(PIN_US_A_TRIG, PIN_US_A_ECHO);
  delay(60);  // separa los disparos para que un sensor no oiga el eco del otro
  float b = medianaCm(PIN_US_B_TRIG, PIN_US_B_ECHO);
  imprimir("A", a);
  Serial.print(" | ");
  imprimir("B", b);
  Serial.println();
  delay(200);
}
