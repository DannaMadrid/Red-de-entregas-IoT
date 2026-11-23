// Etapa 7 — Lector RFID RC522 (credencial del carro en la bodega).
// Conexión: 3.3V -> 3V3 (¡NUNCA 5 V!), GND, RST -> 27, SDA -> 5, SCK -> 18, MOSI -> 23,
//           MISO -> 19, IRQ sin conectar.
// Uso: acerquen la tarjeta, copien el UID que imprime y péguenlo en UID_AUTORIZADO.
//      Vuelvan a subir el programa y comprueben: tarjeta del carro = AUTORIZADA, otra = RECHAZADA.
#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>
#include "pines.h"

// Reemplacen por el UID de la tarjeta del carro (formato exacto que imprime el monitor):
const char* UID_AUTORIZADO = "43 EC 00 2E";

MFRC522 rfid(PIN_RFID_SS, PIN_RFID_RST);
unsigned int lecturas = 0, autorizadas = 0, rechazadas = 0;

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

void setup() {
  Serial.begin(115200);
  delay(500);
  SPI.begin();  // SCK 18, MISO 19, MOSI 23
  rfid.PCD_Init();
  delay(50);
  Serial.println("\n=== Etapa 7: RFID RC522 ===");
  byte version = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  if (version == 0x00 || version == 0xFF) {
    Serial.println("ERROR: no se detecta el RC522. Revisen cables SPI, RST y que este a 3.3 V.");
  } else {
    Serial.printf("RC522 detectado (version 0x%02X). Acerquen una tarjeta...\n", version);
  }
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;

  String uid = uidComoTexto(rfid.uid);
  bool ok = uid.equalsIgnoreCase(UID_AUTORIZADO);
  lecturas++;
  ok ? autorizadas++ : rechazadas++;

  Serial.printf("[%8lu ms] UID: %-14s -> %s   (lecturas %u | aut %u | rech %u)\n", millis(),
                uid.c_str(), ok ? "AUTORIZADA" : "RECHAZADA", lecturas, autorizadas, rechazadas);

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(800);  // evita leer la misma tarjeta varias veces seguidas
}
