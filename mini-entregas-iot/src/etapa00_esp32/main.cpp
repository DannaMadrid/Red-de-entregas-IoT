
#include <Arduino.h>
#include <WiFi.h>
#include "pines.h"

// Datos de la red Wi-Fi
const char* ssid = "Michi";
const char* password = "NeronYLulu";

// Configuración
const unsigned long TIEMPO_ESPERA = 20000;

void setup() {
  Serial.begin(115200);
  delay(1000);

  pinMode(PIN_LED_INTEGRADO, OUTPUT);

  Serial.println("\n=== Etapa 1: Conexion WiFi ESP32 ===");

  // Informacion del chip
  Serial.printf("Chip: %s\n", ESP.getChipModel());

  // Configurar ESP32 como cliente WiFi
  WiFi.mode(WIFI_STA);

  Serial.println("Conectando a la red...");
  Serial.print("SSID: ");
  Serial.println(ssid);

  WiFi.begin(ssid, password);

  // Esperar conexion
  unsigned long inicio = millis();

  while (WiFi.status() != WL_CONNECTED &&
         millis() - inicio < TIEMPO_ESPERA) {

    digitalWrite(PIN_LED_INTEGRADO, !digitalRead(PIN_LED_INTEGRADO));

    Serial.print(".");
    delay(500);
  }

  digitalWrite(PIN_LED_INTEGRADO, LOW);

  if (WiFi.status() == WL_CONNECTED) {

    Serial.println("\n\n¡WiFi conectado!");

    Serial.print("IP del ESP32: ");
    Serial.println(WiFi.localIP());

    Serial.print("Intensidad de senal: ");
    Serial.print(WiFi.RSSI());
    Serial.println(" dBm");

    Serial.println("Etapa 1 completada.");

  } else {

    Serial.println("\n\nERROR: No se pudo conectar al WiFi.");
    Serial.println("Revisar SSID, contrasena y banda 2.4 GHz.");
  }
}

void loop() {

  if (WiFi.status() == WL_CONNECTED) {
    digitalWrite(PIN_LED_INTEGRADO, HIGH);
    delay(1000);
    digitalWrite(PIN_LED_INTEGRADO, LOW);
    delay(1000);
  } else {
    Serial.println("WiFi desconectado. Reinicia para intentar nuevamente.");
    delay(3000);
  }
}
