// Etapa 10 — DHT11 + buzzer: alerta de sobrecalentamiento (prueba de mesa).
// Conexión DHT11: DATA -> 15, VCC -> 3V3, GND. Si es el sensor suelto (sin plaquita),
//                 añadan una resistencia de 10k entre DATA y 3V3.
// Conexión buzzer (activo de 5 V): pin 2 -> 1k -> base de un NPN (2N2222/BC547);
//                 buzzer entre 5 V y colector; emisor a GND.
// Éxito: al arrancar suena un pitido corto; al calentar el sensor por encima de UMBRAL_C
//        (mano o secador suave) suena la alarma, y se apaga cuando baja de UMBRAL_C - HISTERESIS.
#include <Arduino.h>
#include <DHT.h>
#include "pines.h"

const float UMBRAL_C = 30.0;    // temperatura de "sobrecalentamiento" para la prueba
const float HISTERESIS = 1.0;   // evita que la alarma se prenda y apague sin parar
const bool BUZZER_PASIVO = false;  // si su buzzer solo hace "clic", es pasivo: pongan true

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
  Serial.println("\n=== Etapa 10: DHT11 + buzzer ===");
  Serial.println("Pitido de prueba...");
  buzzer(true);
  delay(300);
  buzzer(false);
}

void loop() {
  // El DHT11 solo entrega una lectura nueva cada ~2 s
  if (millis() - tLectura >= 2000) {
    tLectura = millis();
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    if (isnan(t) || isnan(h)) {
      Serial.println("Error de lectura del DHT11: revisen DATA, VCC y la resistencia pull-up.");
    } else {
      bool antes = alarma;
      if (!alarma && t >= UMBRAL_C) alarma = true;
      if (alarma && t < UMBRAL_C - HISTERESIS) alarma = false;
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
