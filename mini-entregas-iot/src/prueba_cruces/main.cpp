// Prueba de cruces entre LEDs y pulsadores (diagnóstico de la etapa 3).
//
// Síntoma que busca: al presionar un pulsador cambia el LED de la OTRA
// estación, o se apagan ambos. El programa de la etapa 3 solo cambia la
// estación cuyo pin leyó "presionado", así que la causa es eléctrica:
//   1) Un cable de pulsador comparte fila de protoboard (o hace contacto)
//      con un LED u otro cable: al apagarse ese LED, el pulsador lee LOW.
//   2) El ESP32 se reinicia al presionar (p. ej. el pulsador une 3.3 V con
//      GND): al arrancar, ambas estaciones vuelven a rojo.
//
// Qué hace (NO presionen nada al principio):
//   - Dice por qué arrancó el ESP32 (encendido normal, brownout, etc.).
//   - Pone cada pin de LED en LOW, uno por uno (los demás en HIGH), y lee
//     los dos pulsadores. Si un pulsador lee LOW sin presionarlo, ese LED
//     y ese pulsador están cruzados.
//   - Luego deja los 4 LEDs ENCENDIDOS y muestra cada cambio de los
//     pulsadores: presionen A y luego B. Debe cambiar solo el que presionan
//     y NINGÚN LED debe parpadear (si parpadea: falso contacto).
#include <Arduino.h>
#include <esp_system.h>
#include "pines.h"

struct Pin {
  uint8_t gpio;
  const char* nombre;
};

const Pin LEDS[] = {
    {PIN_LED_A_ROJO, "LED A rojo"},
    {PIN_LED_A_VERDE, "LED A verde"},
    {PIN_LED_B_ROJO, "LED B rojo"},
    {PIN_LED_B_VERDE, "LED B verde"},
};
const Pin BOTONES[] = {
    {PIN_BTN_A, "pulsador A"},
    {PIN_BTN_B, "pulsador B"},
};

const char* motivoArranque() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON: return "encendido normal";
    case ESP_RST_SW: return "reinicio por software";
    case ESP_RST_PANIC: return "ERROR del programa (panic)";
    case ESP_RST_BROWNOUT: return "BROWNOUT: bajó el voltaje (¿un corto o mucho consumo?)";
    case ESP_RST_EXT: return "botón EN / reset externo";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT: return "watchdog";
    default: return "otro";
  }
}

void todosLosLeds(uint8_t nivel) {
  for (const Pin& l : LEDS) digitalWrite(l.gpio, nivel);
}

int anterior[2];

void setup() {
  Serial.begin(115200);
  delay(800);
  Serial.println("\n=== Prueba de cruces LEDs / pulsadores ===");
  Serial.printf("Motivo del arranque: %s\n", motivoArranque());
  Serial.println("NO presionen nada durante los primeros segundos.\n");

  for (const Pin& b : BOTONES) pinMode(b.gpio, INPUT_PULLUP);
  for (const Pin& l : LEDS) pinMode(l.gpio, OUTPUT);

  // 1) Sin LEDs encendidos: los pulsadores sueltos deben leer HIGH.
  todosLosLeds(LOW);
  delay(20);
  bool algunoMal = false;
  for (const Pin& b : BOTONES) {
    if (digitalRead(b.gpio) == LOW) {
      Serial.printf("PROBLEMA: %s (GPIO %d) lee PRESIONADO sin tocarlo -> pegado a GND o pulsador mal orientado\n",
                    b.nombre, b.gpio);
      algunoMal = true;
    }
  }

  // 2) Cada LED en LOW y los demás en HIGH: ¿algún pulsador "se presiona" solo?
  for (const Pin& l : LEDS) {
    todosLosLeds(HIGH);
    digitalWrite(l.gpio, LOW);
    delay(20);
    for (const Pin& b : BOTONES) {
      if (digitalRead(b.gpio) == LOW) {
        Serial.printf("CRUCE: con %s (GPIO %d) apagado, %s (GPIO %d) lee PRESIONADO.\n", l.nombre, l.gpio, b.nombre,
                      b.gpio);
        Serial.println("       Revisen que esos dos cables no compartan fila en la protoboard ni se toquen.");
        algunoMal = true;
      }
    }
  }
  if (!algunoMal) Serial.println("Sin cruces entre LEDs y pulsadores: el cableado de pines está bien.");

  // 3) Los 4 LEDs encendidos mientras se presionan los pulsadores: si alguno
  //    parpadea al presionar, es un falso contacto (la protoboard se hunde).
  todosLosLeds(HIGH);
  delay(20);
  for (int i = 0; i < 2; i++) anterior[i] = digitalRead(BOTONES[i].gpio);
  Serial.println("\nLos 4 LEDs quedan ENCENDIDOS. Presionen A y luego B varias veces:");
  Serial.println("  - debe cambiar SOLO el pulsador que presionan;");
  Serial.println("  - si algun LED parpadea o se apaga al presionar -> falso contacto en ese LED.");
  Serial.println("Si el ESP32 se reinicia al presionar, vuelve a salir el título con el motivo.\n");
}

void loop() {
  for (int i = 0; i < 2; i++) {
    int lectura = digitalRead(BOTONES[i].gpio);
    if (lectura != anterior[i]) {
      anterior[i] = lectura;
      Serial.printf("[%7lu ms] %s: %s   |  A=%s  B=%s\n", millis(), BOTONES[i].nombre,
                    lectura == LOW ? "PRESIONADO" : "suelto", digitalRead(PIN_BTN_A) == LOW ? "abajo" : "arriba",
                    digitalRead(PIN_BTN_B) == LOW ? "abajo" : "arriba");
    }
  }
  delay(5);
}
