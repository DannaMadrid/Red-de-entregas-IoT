// Etapa 9b — Display LCD 16x2 con módulo I2C (PCF8574) en la bodega.
// Conexión: VCC -> VIN (5 V), GND, SDA -> 21, SCL -> 22.
// Si se enciende la luz pero no se ve texto: giren el potenciómetro azul de atrás (contraste).
// Éxito: muestra el estado de la bodega y el contador de paquetes baja 2 -> 1 -> 0.
#include <Arduino.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include "pines.h"

const uint8_t DIRECCION = 0x27;  // la que encontró el escáner (0x27 o 0x3F)

LiquidCrystal_I2C lcd(DIRECCION, 16, 2);
int paquetes = 2;

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== Etapa 9b: LCD 16x2 ===");
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Mini-entregas");
  lcd.setCursor(0, 1);
  lcd.print("Iniciando...");
  delay(1500);
}

void loop() {
  const char* estado = (paquetes == 2) ? "en bodega " : (paquetes == 0 ? "regresando" : "en ruta   ");
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Veh: ");
  lcd.print(estado);
  lcd.setCursor(0, 1);
  lcd.print("Paquetes: ");
  lcd.print(paquetes);
  Serial.printf("Pantalla: %s, paquetes %d\n", estado, paquetes);
  paquetes = (paquetes == 0) ? 2 : paquetes - 1;
  delay(2000);
}
