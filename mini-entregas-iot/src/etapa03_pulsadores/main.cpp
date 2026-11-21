// Etapa 3 — Pulsadores de confirmación + LEDs (lógica local de cada estación).
// Conexión: una pata del pulsador al pin, la otra (en diagonal) a GND. Sin resistencia.
// Éxito: cada pulsación cambia la estación de PENDIENTE (rojo) a ENTREGADO (verde) y
//        viceversa, y el contador sube de UNO en UNO (si salta de dos, hay rebote).
#include <Arduino.h>
#include "pines.h"

const unsigned long ANTIRREBOTE_MS = 50;

struct Estacion {
  const char* nombre;
  uint8_t pinBoton, pinRojo, pinVerde;
  bool entregado;
  int ultimaLectura;
  int estadoEstable;
  unsigned long tCambio;
  unsigned int pulsaciones;
};

Estacion estaciones[] = {
  {"A", PIN_BTN_A, PIN_LED_A_ROJO, PIN_LED_A_VERDE, false, HIGH, HIGH, 0, 0},
  {"B", PIN_BTN_B, PIN_LED_B_ROJO, PIN_LED_B_VERDE, false, HIGH, HIGH, 0, 0},
};

void mostrar(const Estacion& e) {
  digitalWrite(e.pinRojo, e.entregado ? LOW : HIGH);
  digitalWrite(e.pinVerde, e.entregado ? HIGH : LOW);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  for (auto& e : estaciones) {
    pinMode(e.pinBoton, INPUT_PULLUP);
    pinMode(e.pinRojo, OUTPUT);
    pinMode(e.pinVerde, OUTPUT);
    mostrar(e);
  }
  Serial.println("\n=== Etapa 3: pulsadores + LEDs ===");
  Serial.println("Ambas estaciones en PENDIENTE (rojo). Presionen los pulsadores.");
}

void loop() {
  for (auto& e : estaciones) {
    int lectura = digitalRead(e.pinBoton);
    if (lectura != e.ultimaLectura) {
      e.tCambio = millis();
      e.ultimaLectura = lectura;
    }
    if (millis() - e.tCambio > ANTIRREBOTE_MS && lectura != e.estadoEstable) {
      e.estadoEstable = lectura;
      if (lectura == LOW) {  // presionado (INPUT_PULLUP: presionado = LOW)
        e.pulsaciones++;
        e.entregado = !e.entregado;
        mostrar(e);
        Serial.printf("[%8lu ms] Estacion %s -> %s  (pulsacion #%u)\n", millis(), e.nombre,
                      e.entregado ? "ENTREGADO (verde)" : "PENDIENTE (rojo)", e.pulsaciones);
      }
    }
  }
}
