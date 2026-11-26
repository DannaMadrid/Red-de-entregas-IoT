// Etapa 9 — Display de 7 segmentos (1 dígito) con 74HC595: paquetes en la bodega.
//
// Conexión 74HC595 (muesca hacia arriba; pin 1 arriba a la izquierda):
//   16 VCC -> 3V3        8 GND -> GND
//   10 MR  -> 3V3       13 OE  -> GND
//   14 DS  -> GPIO 21
//   11 SH_CP y 12 ST_CP -> UNIDOS entre sí -> GPIO 22
//   15 Q0 -> segmento a     1 Q1 -> b     2 Q2 -> c     3 Q3 -> d
//    4 Q4 -> e              5 Q5 -> f     6 Q6 -> g     (7 Q7 = punto, opcional; 9 sin conectar)
//   Cada salida Q pasa por una resistencia de 220-330 ohm antes del segmento.
//
// Display (de frente, punto abajo a la derecha). Fila de arriba: 10 g, 9 f, 8 COM, 7 a, 6 b.
//                                                Fila de abajo:   1 e, 2 d, 3 COM, 4 c, 5 punto.
//   COM (3 u 8, basta una) -> GND si es cátodo común, -> 3V3 si es ánodo común.
//
// Éxito: al arrancar enciende todos los segmentos ("8") 2 s, luego cuenta 0-9 y después muestra
//        los paquetes 2 -> 1 -> 0 cada 2 s. Escriban un número 0-9 en el monitor para mostrarlo.
// Si en el arranque se ve al revés (apagado cuando dice ENCENDIDOS), cambien ANODO_COMUN.
#include <Arduino.h>
#include "pines.h"

const bool ANODO_COMUN = false;  // false = cátodo común (COM a GND); true = ánodo común (COM a 3V3)

// Bit 0 = segmento a ... bit 6 = segmento g (cátodo común: 1 = encendido)
const uint8_t DIGITOS[10] = {
    0x3F, 0x06, 0x5B, 0x4F, 0x66,  // 0 1 2 3 4
    0x6D, 0x7D, 0x07, 0x7F, 0x6F,  // 5 6 7 8 9
};

int paquetes = 2;
unsigned long tUltimo = 0;
bool modoManual = false;

void pulsoReloj() {
  digitalWrite(PIN_7SEG_RELOJ, HIGH);
  delayMicroseconds(1);
  digitalWrite(PIN_7SEG_RELOJ, LOW);
  delayMicroseconds(1);
}

// Como SH_CP y ST_CP están unidos, la salida va un pulso atrasada: se envían los 8 bits
// y luego un pulso extra para que aparezcan en Q0-Q7.
void escribirSegmentos(uint8_t segmentos) {
  if (ANODO_COMUN) segmentos = ~segmentos;
  for (int bit = 7; bit >= 0; bit--) {
    digitalWrite(PIN_7SEG_DATOS, (segmentos >> bit) & 1);
    pulsoReloj();
  }
  pulsoReloj();  // pulso extra
}

void mostrarDigito(int n) { escribirSegmentos(DIGITOS[n]); }

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(PIN_7SEG_DATOS, OUTPUT);
  pinMode(PIN_7SEG_RELOJ, OUTPUT);
  Serial.println("\n=== Etapa 9: display 7 segmentos (74HC595) ===");

  Serial.println("Prueba: TODOS ENCENDIDOS (debe verse un 8)");
  escribirSegmentos(0x7F);
  delay(2000);
  Serial.println("Prueba: TODOS APAGADOS");
  escribirSegmentos(0x00);
  delay(1000);
  Serial.println("Prueba: contando 0-9");
  for (int i = 0; i <= 9; i++) {
    mostrarDigito(i);
    delay(500);
  }
  Serial.println("Listo. Mostrando paquetes 2 -> 1 -> 0. Escriban 0-9 para mostrar un número, 'a' para volver.");
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    if (c >= '0' && c <= '9') {
      modoManual = true;
      mostrarDigito(c - '0');
      Serial.printf(">> Mostrando %c (manual)\n", c);
    } else if (c == 'a') {
      modoManual = false;
      tUltimo = 0;
      Serial.println(">> Volviendo al conteo automático");
    }
  }

  if (!modoManual && millis() - tUltimo >= 2000) {
    tUltimo = millis();
    const char* estado = (paquetes == 2) ? "en bodega" : (paquetes == 0 ? "regresando" : "en ruta");
    mostrarDigito(paquetes);
    Serial.printf("Display: %d  (vehiculo %s)\n", paquetes, estado);
    paquetes = (paquetes == 0) ? 2 : paquetes - 1;
  }
}
