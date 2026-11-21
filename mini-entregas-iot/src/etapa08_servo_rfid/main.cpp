// Etapa 8 — Servo SG90 + RFID: puerta de la bodega (prueba 1 del protocolo).
// Conexión servo: naranja (señal) -> 13, rojo -> 5 V EXTERNOS, marrón -> GND común con el ESP32.
//                 Si por ahora usan VIN, pongan un condensador de 470-1000 uF entre 5 V y GND del servo.
// RFID: igual que en la etapa 7. Copien aquí el mismo UID_AUTORIZADO.
// Éxito: al arrancar hace un barrido de prueba; luego, tarjeta autorizada -> baja el "Pare"
//        durante TIEMPO_LIBRE_MS y vuelve a subirlo. Tarjeta no autorizada -> no se mueve.
// Si el ESP32 se reinicia al mover el servo ("Brownout detector"), el servo necesita fuente externa.
#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ESP32Servo.h>
#include "pines.h"

const char* UID_AUTORIZADO = "00 00 00 00";  // el mismo de la etapa 7

const int ANGULO_PARE  = 0;    // señal levantada: bloquea la salida
const int ANGULO_LIBRE = 90;   // señal retirada: el carro puede pasar
const unsigned long TIEMPO_LIBRE_MS = 5000;

MFRC522 rfid(PIN_RFID_SS, PIN_RFID_RST);
Servo servo;

bool pasoLibre = false;
unsigned long tApertura = 0;
bool carroEnRuta = false;  // alterna: 1a lectura = salida, 2a = reingreso
unsigned int salidas = 0, reingresos = 0, rechazos = 0;

String uidComoTexto(const MFRC522::Uid& uid) {
  String s;
  for (byte i = 0; i < uid.size; i++) {
    if (i > 0) s += ' ';
    if (uid.uidByte[i] < 0x10) s += '0';
    s += String(uid.uidByte[i], HEX);
  }
  s.toUpperCase();
  return s;
}

void moverLento(int desde, int hasta) {
  int paso = (hasta > desde) ? 2 : -2;
  for (int a = desde; a != hasta; a += paso) {
    servo.write(a);
    delay(15);
  }
  servo.write(hasta);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== Etapa 8: servo + RFID (puerta de la bodega) ===");

  servo.setPeriodHertz(50);
  servo.attach(PIN_SERVO, 500, 2400);
  servo.write(ANGULO_PARE);
  delay(500);

  Serial.println("Barrido de prueba del servo...");
  moverLento(ANGULO_PARE, ANGULO_LIBRE);
  delay(500);
  moverLento(ANGULO_LIBRE, ANGULO_PARE);
  Serial.println("Barrido terminado. Senal de PARE activa.");

  SPI.begin();
  rfid.PCD_Init();
  delay(50);
  byte version = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  if (version == 0x00 || version == 0xFF)
    Serial.println("ERROR: no se detecta el RC522. Revisen la etapa 7.");
  else
    Serial.println("RFID listo. Acerquen la tarjeta del carro.");
}

void loop() {
  if (pasoLibre && millis() - tApertura > TIEMPO_LIBRE_MS) {
    moverLento(ANGULO_LIBRE, ANGULO_PARE);
    pasoLibre = false;
    Serial.println("  -> Senal de PARE activa de nuevo.");
  }

  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  String uid = uidComoTexto(rfid.uid);
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();

  if (uid.equalsIgnoreCase(UID_AUTORIZADO)) {
    carroEnRuta = !carroEnRuta;
    carroEnRuta ? salidas++ : reingresos++;
    Serial.printf("[%8lu ms] UID %s AUTORIZADO -> %s (salidas %u | reingresos %u)\n", millis(),
                  uid.c_str(), carroEnRuta ? "SALIDA" : "REINGRESO", salidas, reingresos);
    if (!pasoLibre) {
      moverLento(ANGULO_PARE, ANGULO_LIBRE);
      pasoLibre = true;
    }
    tApertura = millis();
  } else {
    rechazos++;
    Serial.printf("[%8lu ms] UID %s RECHAZADO -> el PARE se mantiene (rechazos %u)\n", millis(),
                  uid.c_str(), rechazos);
  }
  delay(800);
}
