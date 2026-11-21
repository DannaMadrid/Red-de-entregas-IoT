// Prueba aislada de los pulsadores (no usa los LEDs de la protoboard).
// Conexión: una pata del pulsador al pin, la pata en DIAGONAL a GND. Sin resistencia.
// Qué muestra:
//   - Cada 0.5 s, el estado de cada pin: "suelto" (HIGH) o "PRESIONADO" (LOW).
//   - Un aviso inmediato cada vez que un pin cambia.
//   - El LED integrado de la placa (GPIO2) se enciende mientras haya algún pulsador presionado.
// Prueba sin pulsador: toquen GND directamente con el cable del pin. Si así sí dice
// PRESIONADO, el cableado al ESP32 está bien y el problema es el pulsador o su orientación.
#include <Arduino.h>
#include "pines.h"

const uint8_t BOTONES[] = {PIN_BTN_A, PIN_BTN_B};
const char* NOMBRES[] = {"A", "B"};
const int N = sizeof(BOTONES) / sizeof(BOTONES[0]);

int anterior[N];
unsigned long tReporte = 0;

const char* texto(int lectura) { return lectura == LOW ? "PRESIONADO" : "suelto"; }

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(PIN_LED_INTEGRADO, OUTPUT);
  for (int i = 0; i < N; i++) {
    pinMode(BOTONES[i], INPUT_PULLUP);
    anterior[i] = digitalRead(BOTONES[i]);
  }
  Serial.println("\n=== Prueba de pulsadores ===");
  Serial.printf("Pulsador A -> GPIO %d | Pulsador B -> GPIO %d\n", PIN_BTN_A, PIN_BTN_B);
  Serial.println("Sin tocar nada deben decir 'suelto'. Al presionar: 'PRESIONADO'.\n");
}

void loop() {
  bool alguno = false;
  for (int i = 0; i < N; i++) {
    int lectura = digitalRead(BOTONES[i]);
    if (lectura == LOW) alguno = true;
    if (lectura != anterior[i]) {
      Serial.printf(">>> Cambio en %s (GPIO %d): %s\n", NOMBRES[i], BOTONES[i], texto(lectura));
      anterior[i] = lectura;
    }
  }
  digitalWrite(PIN_LED_INTEGRADO, alguno ? HIGH : LOW);

  if (millis() - tReporte >= 500) {
    tReporte = millis();
    Serial.printf("A (GPIO %d): %-10s | B (GPIO %d): %-10s\n", PIN_BTN_A, texto(anterior[0]),
                  PIN_BTN_B, texto(anterior[1]));
  }
  delay(5);
}
