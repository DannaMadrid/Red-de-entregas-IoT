// Etapa 9a — Escáner I2C: confirma que el display está bien cableado y muestra su dirección.
// Conexión: SDA -> 21, SCL -> 22, VCC (OLED: 3V3 | LCD: 5 V), GND.
// Éxito: aparece 0x3C (OLED) o 0x27 / 0x3F (LCD). Usen esa dirección en la etapa 9b.
#include <Arduino.h>
#include <Wire.h>
#include "pines.h"

void setup() {
  Serial.begin(115200);
  delay(500);
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  Serial.println("\n=== Etapa 9a: escaner I2C ===");
}

void loop() {
  int encontrados = 0;
  for (uint8_t dir = 1; dir < 127; dir++) {
    Wire.beginTransmission(dir);
    if (Wire.endTransmission() == 0) {
      Serial.printf("  Dispositivo en 0x%02X", dir);
      if (dir == 0x3C || dir == 0x3D) Serial.print("  (probablemente OLED SSD1306)");
      if (dir == 0x27 || dir == 0x3F) Serial.print("  (probablemente LCD con PCF8574)");
      Serial.println();
      encontrados++;
    }
  }
  if (encontrados == 0)
    Serial.println("  Ningun dispositivo. Revisen SDA/SCL (no invertidos), VCC y GND.");
  Serial.println("---");
  delay(3000);
}
