// =====================================================================
//  Mapa de pines — Red de mini-entregas IoT (ESP32 DevKit / esp32dev)
//  Todos los programas de prueba usan este archivo. Si cambian un cable
//  de pin, cámbienlo SOLO aquí.
// =====================================================================
#pragma once
#include <Arduino.h>

// ---------------- Bodega ----------------
// RFID RC522 (bus SPI) — ALIMENTAR SOLO A 3.3 V NARANJA
constexpr uint8_t PIN_RFID_SS  = 5;   // pin rotulado "SDA" en el módulo
constexpr uint8_t PIN_RFID_RST = 27;
// SCK = 18, MOSI = 23, MISO = 19 -> bus SPI por defecto del ESP32

// Display 7 segmentos (1 dígito) a través de un 74HC595, chip a 3.3 V
constexpr uint8_t PIN_7SEG_DATOS = 21;  // -> pin 14 (DS) del 74HC595
constexpr uint8_t PIN_7SEG_RELOJ = 22;  // -> pines 11 (SH_CP) Y 12 (ST_CP) del 74HC595, unidos

// Servomotor SG90 (señal "Pare"). Alimentación 5 V externa + GND común NARANJA
constexpr uint8_t PIN_SERVO = 13;

// ---------------- Estación A ----------------
constexpr uint8_t PIN_US_A_TRIG   = 25; //CAFE
constexpr uint8_t PIN_US_A_ECHO   = 34;  // ¡con divisor 1k/2k! (entrada solamente) CAFE
constexpr uint8_t PIN_LDR_A       = 36;  // VP (ADC1, entrada solamente) BLANCO
constexpr uint8_t PIN_BTN_A       = 17;  // TX2 en la placa. A GND, INPUT_PULLUP.
                                         // (Antes era el 16, pero el GPIO 16 de nuestra placa no lee: 2026-11-29)
constexpr uint8_t PIN_LED_A_ROJO  = 12;  // GPIO12: SOLO un LED hacia GND (debe estar en bajo al arrancar) //VERDE
constexpr uint8_t PIN_LED_A_VERDE = 4; //VERDE

// ---------------- Estación B ----------------
constexpr uint8_t PIN_US_B_TRIG   = 26;
constexpr uint8_t PIN_US_B_ECHO   = 35;  // ¡con divisor 1k/2k! (entrada solamente) CAFE
constexpr uint8_t PIN_LDR_B       = 39;  // VN (ADC1, entrada solamente)    blanco
constexpr uint8_t PIN_BTN_B       = 16;  // RX2 en la placa. A GND, INPUT_PULLUP BLANCO.
                                         // ¡OJO! El GPIO 16 de nuestra placa parece dañado: si se usa la
                                         // estación B con esta placa, hay que moverlo a otro pin libre.
constexpr uint8_t PIN_LED_B_ROJO  = 33;
constexpr uint8_t PIN_LED_B_VERDE = 14;  //VERDE

// ---------------- Pista ----------------
constexpr uint8_t PIN_LLUVIA = 32;       // salida AO del módulo (ADC1), módulo a 3.3 V MORADO

// ---------------- Prueba de mesa (en el diseño van a bordo del carro) ----------------
constexpr uint8_t PIN_DHT    = 15;  //
// Tipo de sensor de temperatura: 11 = DHT11 (azul), 22 = DHT22/AM2302 (blanco).
// El de la maqueta es DHT22: leído como DHT11, la humedad se queda en 26,2 % y la temperatura
// "da vueltas" entre 0 y 2,5 °C (prueba de la etapa 10, 2026-11-27).
constexpr uint8_t TIPO_DHT   = 22;
constexpr uint8_t PIN_BUZZER = 2;        // vía transistor NPN; GPIO2 también es el LED integrado

// LED integrado de la mayoría de DevKit (solo para la etapa 0)
constexpr uint8_t PIN_LED_INTEGRADO = 2;
