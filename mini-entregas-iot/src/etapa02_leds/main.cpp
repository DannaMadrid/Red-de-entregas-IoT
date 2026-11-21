// Etapa 2 — LEDs de estado de las estaciones.
// Conexión: pin -> resistencia 220-330 ohm -> pata larga del LED; pata corta a GND.
// Éxito: se enciende cada LED, uno por uno, en el orden que imprime el monitor.
#include <Arduino.h>
#include "pines.h"

const uint8_t LEDS[] = {PIN_LED_A_ROJO, PIN_LED_A_VERDE, PIN_LED_B_ROJO, PIN_LED_B_VERDE};
const char* NOMBRES[] = {"A rojo", "A verde", "B rojo", "B verde"};
const int N = sizeof(LEDS) / sizeof(LEDS[0]);

void todos(bool encendido) {
  for (int i = 0; i < N; i++) digitalWrite(LEDS[i], encendido ? HIGH : LOW);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  for (int i = 0; i < N; i++) {
    pinMode(LEDS[i], OUTPUT);
    digitalWrite(LEDS[i], LOW);
  }
  Serial.println("\n=== Etapa 2: LEDs ===");
}

void loop() {
  for (int i = 0; i < N; i++) {
    Serial.printf("Encendido: LED %-8s (GPIO %d)\n", NOMBRES[i], LEDS[i]);
    digitalWrite(LEDS[i], HIGH);
    delay(800);
    digitalWrite(LEDS[i], LOW);
    delay(200);
  }
  Serial.println("Todos encendidos");
  todos(true);
  delay(1000);
  todos(false);
  Serial.println("---");
  delay(1000);
}
