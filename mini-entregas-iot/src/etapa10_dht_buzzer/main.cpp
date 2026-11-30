// Etapa 10 — DHT22 + buzzer: alerta de sobrecalentamiento (prueba de mesa).
// Conexión DHT22: DATA -> 15, VCC -> 3V3, GND. Si es el sensor suelto (4 patas, sin plaquita),
//                 añadan una resistencia de 10k entre DATA y 3V3; la 3.ª pata no se conecta.
// Conexión buzzer (activo de 5 V): pin 2 -> 1k -> base de un NPN (2N2222/BC547);
//                 buzzer entre 5 V y colector; emisor a GND.
// Éxito: al arrancar suena un pitido corto; al calentar el sensor por encima de UMBRAL_TEMP_C
//        (mano o secador suave) suena la alarma, y se apaga cuando baja de
//        UMBRAL_TEMP_C - HISTERESIS_TEMP_C.
// El tipo de sensor (TIPO_DHT) está en include/pines.h. Los umbrales y BUZZER_PASIVO están en
// include/ajustes.h: los mismos que usa el firmware integrado.
#include <Arduino.h>
#include <DHT.h>
#include "pines.h"
#include "ajustes.h"

DHT dht(PIN_DHT, TIPO_DHT);  // tipo en pines.h (es un DHT22)
bool alarma = false;
unsigned long tLectura = 0, tPitido = 0;
bool buzzerEncendido = false;

void buzzer(bool on) {
  buzzerEncendido = on;
  if (BUZZER_PASIVO) {
    if (on) tone(PIN_BUZZER, 2000);
    else noTone(PIN_BUZZER);
  } else {
    digitalWrite(PIN_BUZZER, on ? HIGH : LOW);
  }
}

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(PIN_BUZZER, OUTPUT);
  buzzer(false);
  dht.begin();
  Serial.printf("\n=== Etapa 10: DHT%d + buzzer ===\n", TIPO_DHT);
  Serial.printf("Alarma a partir de %.1f C, se apaga bajo %.1f C\n", UMBRAL_TEMP_C,
                UMBRAL_TEMP_C - HISTERESIS_TEMP_C);
  Serial.println("Pitido de prueba...");
  buzzer(true);
  delay(300);
  buzzer(false);
}

void loop() {
  // El DHT22 entrega una lectura nueva como mucho cada 2 s
  if (millis() - tLectura >= 2000) {
    tLectura = millis();
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    if (isnan(t) || isnan(h)) {
      Serial.println("Error de lectura del DHT22: revisen DATA, VCC y la resistencia pull-up.");
    } else {
      bool antes = alarma;
      if (!alarma && t >= UMBRAL_TEMP_C) alarma = true;
      if (alarma && t < UMBRAL_TEMP_C - HISTERESIS_TEMP_C) alarma = false;
      Serial.printf("Temp: %5.1f C  Humedad: %5.1f %%  -> %s\n", t, h,
                    alarma ? "SOBRECALENTAMIENTO" : "normal");
      if (alarma != antes)
        Serial.printf(">> EVENTO [%lu ms]: alarma %s\n", millis(), alarma ? "ACTIVADA" : "DESACTIVADA");
    }
  }

  // Pitido intermitente (sin bloquear el programa) mientras haya alarma
  if (alarma) {
    if (millis() - tPitido >= 250) {
      tPitido = millis();
      buzzer(!buzzerEncendido);
    }
  } else if (buzzerEncendido) {
    buzzer(false);
  }
}
