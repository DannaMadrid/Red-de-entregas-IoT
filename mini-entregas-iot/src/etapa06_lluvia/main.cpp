// Etapa 6 — Sensor de lluvia/humedad (condición "carretera mojada").
// Conexión: placa sensora -> módulo comparador; módulo VCC a 3V3 (¡no a 5 V!), GND, AO al pin 32.
// Uso: anoten el valor seco y el valor tras pasar un dedo húmedo. Ajusten UMBRAL al punto medio.
//      Escriban "r" para reiniciar min/max. Sequen la placa después de cada prueba.
#include <Arduino.h>
#include "pines.h"

int UMBRAL = 1500;  // medido: seco 0-4, agua 2500-3000; alto para que un dedo seco no lo active
// En la mayoría de módulos (FC-37 / YL-83) el agua BAJA el valor. Si en el suyo SUBE, pongan false.
const bool MOJADO_BAJA_EL_VALOR = false;  // sensor de 3 pines (S + -): el agua SUBE el valor

int minV = 4095, maxV = 0;
bool estabaMojado = false;

int leerPromedio(uint8_t pin, int muestras = 16) {
  long suma = 0;
  for (int i = 0; i < muestras; i++) {
    suma += analogRead(pin);
    delay(2);
  }
  return suma / muestras;
}

void setup() {
  Serial.begin(115200);
  delay(500);
  analogReadResolution(12);
  Serial.println("\n=== Etapa 6: sensor de lluvia ===");
  Serial.println("Escriban 'r' para reiniciar min/max.");
}

void loop() {
  if (Serial.available() && Serial.read() == 'r') {
    minV = 4095;
    maxV = 0;
    Serial.println(">> min/max reiniciados");
  }
  int v = leerPromedio(PIN_LLUVIA);
  minV = min(minV, v);
  maxV = max(maxV, v);
  bool mojado = MOJADO_BAJA_EL_VALOR ? (v < UMBRAL) : (v > UMBRAL);

  Serial.printf("Valor: %4d [min %4d max %4d sugerido %4d] -> %s\n", v, minV, maxV,
                (minV + maxV) / 2, mojado ? "MOJADO (reducir velocidad)" : "seco");
  if (mojado != estabaMojado) {
    Serial.printf(">> EVENTO [%lu ms]: carretera %s\n", millis(), mojado ? "MOJADA" : "SECA");
    estabaMojado = mojado;
  }
  delay(500);
}
