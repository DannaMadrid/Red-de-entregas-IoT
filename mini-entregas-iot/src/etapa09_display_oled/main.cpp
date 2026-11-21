// Etapa 9b — Display OLED SSD1306 (I2C) en la bodega.
// Conexión: VCC -> 3V3, GND, SDA -> 21, SCL -> 22.
// Éxito: muestra el estado de la bodega y el contador de paquetes baja 2 -> 1 -> 0.
#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "pines.h"

const uint8_t DIRECCION = 0x3C;  // la que encontró el escáner
const int ANCHO = 128;
const int ALTO = 64;             // si su pantalla es 128x32, pongan 32

Adafruit_SSD1306 pantalla(ANCHO, ALTO, &Wire, -1);
int paquetes = 2;

void dibujar(const char* estado, int pendientes) {
  pantalla.clearDisplay();
  pantalla.setTextColor(SSD1306_WHITE);
  pantalla.setTextSize(1);
  pantalla.setCursor(0, 0);
  pantalla.println("BODEGA - MINI ENTREGAS");
  pantalla.println();
  pantalla.print("Vehiculo: ");
  pantalla.println(estado);
  pantalla.setTextSize(2);
  pantalla.setCursor(0, ALTO > 32 ? 36 : 16);
  pantalla.print("Paq: ");
  pantalla.print(pendientes);
  pantalla.display();
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== Etapa 9b: OLED ===");
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  if (!pantalla.begin(SSD1306_SWITCHCAPVCC, DIRECCION)) {
    Serial.println("ERROR: no inicia el OLED. Revisen la direccion con la etapa 9a.");
    while (true) delay(1000);
  }
  Serial.println("OLED iniciado.");
}

void loop() {
  const char* estado = (paquetes == 2) ? "en bodega" : (paquetes == 0 ? "regresando" : "en ruta");
  dibujar(estado, paquetes);
  Serial.printf("Pantalla: %s, paquetes %d\n", estado, paquetes);
  paquetes = (paquetes == 0) ? 2 : paquetes - 1;
  delay(2000);
}
