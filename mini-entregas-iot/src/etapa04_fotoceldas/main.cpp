// Etapa 4 — Fotoceldas (confirman la posición exacta del carro en la estación).
// Conexión (LDR suelta): 3V3 -> LDR -> pin -> resistencia 10k -> GND.
//           (módulo):     VCC a 3V3, GND, AO al pin.
// Uso: anoten el valor con luz normal y con el carro encima. Escriban "r" en el
//      monitor para reiniciar mínimos/máximos. El umbral sugerido es el punto medio.
#include <Arduino.h>
#include "pines.h"

// Ajusten estos valores con lo que midan en la pista real:
int UMBRAL_A = 2000;
int UMBRAL_B = 2000;
// Con el divisor de arriba, la sombra BAJA el valor. Si con su módulo SUBE, pongan false.
const bool SOMBRA_BAJA_EL_VALOR = true;

int minA = 4095, maxA = 0, minB = 4095, maxB = 0;

int leerPromedio(uint8_t pin, int muestras = 16) {
  long suma = 0;
  for (int i = 0; i < muestras; i++) {
    suma += analogRead(pin);
    delay(2);
  }
  return suma / muestras;
}

bool detectado(int valor, int umbral) {
  return SOMBRA_BAJA_EL_VALOR ? (valor < umbral) : (valor > umbral);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  analogReadResolution(12);  // 0..4095
  Serial.println("\n=== Etapa 4: fotoceldas ===");
  Serial.println("Escriban 'r' para reiniciar min/max.");
}

void loop() {
  if (Serial.available() && Serial.read() == 'r') {
    minA = minB = 4095;
    maxA = maxB = 0;
    Serial.println(">> min/max reiniciados");
  }

  int a = leerPromedio(PIN_LDR_A);
  int b = leerPromedio(PIN_LDR_B);
  minA = min(minA, a); maxA = max(maxA, a);
  minB = min(minB, b); maxB = max(maxB, b);

  Serial.printf("A: %4d [min %4d max %4d sugerido %4d] %-10s | B: %4d [min %4d max %4d sugerido %4d] %s\n",
                a, minA, maxA, (minA + maxA) / 2, detectado(a, UMBRAL_A) ? "CARRO" : "libre",
                b, minB, maxB, (minB + maxB) / 2, detectado(b, UMBRAL_B) ? "CARRO" : "libre");
  delay(300);
}
