// Etapa 0 — ESP32 sola: comunicación serial, LED integrado y radio WiFi.
// Conexión: SOLO el cable USB (de datos). Nada más en la placa.
// Éxito: el LED integrado parpadea y el monitor muestra datos del chip y redes WiFi.
#include <Arduino.h>
#include <WiFi.h>
#include "pines.h"

void setup() {
  Serial.begin(115200);
  delay(1000);
  pinMode(PIN_LED_INTEGRADO, OUTPUT);

  Serial.println("\n=== Etapa 0: prueba del ESP32 ===");
  Serial.printf("Chip: %s (rev %d), %d nucleos a %lu MHz\n",
                ESP.getChipModel(), ESP.getChipRevision(), ESP.getChipCores(),
                (unsigned long)ESP.getCpuFreqMHz());
  Serial.printf("Memoria flash: %lu MB\n",
                (unsigned long)(ESP.getFlashChipSize() / (1024 * 1024)));

  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  delay(100);
  Serial.println("Escaneando redes WiFi...");
  int n = WiFi.scanNetworks();
  if (n <= 0) {
    Serial.println("  No se encontraron redes. Revisen la placa o acerquenla al router.");
  } else {
    for (int i = 0; i < n; i++) {
      Serial.printf("  %2d) %-32s %4d dBm\n", i + 1, WiFi.SSID(i).c_str(), WiFi.RSSI(i));
    }
  }
  Serial.println("Si ven redes y el LED parpadea: la placa esta OK. Pasen a la etapa 2.");
}

void loop() {
  digitalWrite(PIN_LED_INTEGRADO, HIGH);
  delay(500);
  digitalWrite(PIN_LED_INTEGRADO, LOW);
  delay(500);
}
