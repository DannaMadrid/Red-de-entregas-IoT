// =====================================================================
//  Firmware integrado — bodega + estaciones A y B en un solo programa
//  (env:integrado). Los eventos salen por Serial Y por WiFi al servidor
//  de la laptop (backend/, contrato en backend/README.md).
//
//  La lógica de la ronda vive en lib/recorrido y la cola de eventos +
//  JSON en lib/enlace (C++ puro, probados en el PC). Este archivo hace:
//    1) convertir lecturas de sensores en Entradas limpias (sin rebotes)
//    2) poner los actuadores según el estado del recorrido
//    3) enviar al servidor la foto del recorrido y los eventos (WiFi)
//
//  Nada bloquea más de ~5 ms: el loop da vueltas todo el tiempo, así un
//  pulsador o una tarjeta nunca se pierden mientras se mide otra cosa.
//  Por eso el WiFi/HTTP (que sí puede tardar cientos de ms) corre en
//  OTRA tarea, en el núcleo 0; el loop corre en el núcleo 1. Lo único
//  que comparten (cola y foto) se protege con un mutex.
//
//  Sin WiFi o sin servidor todo sigue funcionando igual: los eventos se
//  guardan en la cola (32) y salen cuando vuelva la conexión.
//
//  Comandos por el Serial Monitor (para ensayar sin mover el carro):
//    t tarjeta autorizada   n tarjeta NO autorizada   x cancelar ronda
//    a cerca A   A fotocelda A   1 pulsador A
//    b cerca B   B fotocelda B   2 pulsador B
//    l alterna lluvia simulada   c alterna calor simulado
//    v lecturas crudas de todos los sensores   ? ayuda + estado + WiFi
// =====================================================================
#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ESP32Servo.h>
#include <DHT.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <esp_random.h>
#include "pines.h"
#include "ajustes.h"
#include "Recorrido.h"
#include "Enlace.h"
#include "Llegada.h"

#if __has_include("credenciales.h")
#include "credenciales.h"
#else
#error "Falta include/credenciales.h: copien include/credenciales.ejemplo.h como credenciales.h y pongan el WiFi"
#endif

Recorrido recorrido;
MFRC522 rfid(PIN_RFID_SS, PIN_RFID_RST);
Servo servo;
DHT dht(PIN_DHT, TIPO_DHT);  // tipo en pines.h (es un DHT22)

unsigned long secuencia = 0;  // número del último evento desde que arrancó el ESP32 (= seq del enlace)
bool lluviaForzada = false;   // comando 'l'
bool calorForzado = false;    // comando 'c'

// =====================================================================
//  Enlace con el servidor: lo comparten el loop (núcleo 1) y la tarea
//  de red (núcleo 0). Todo acceso a cola/foto va entre tomar()/soltar().
// =====================================================================
ColaEventos cola;
FotoEnlace foto;
SemaphoreHandle_t candado = nullptr;
TaskHandle_t tareaRed = nullptr;
char boot[9];             // id de este arranque (8 hex aleatorios): el servidor reinicia el seq al verlo cambiar

// Red WiFi y servidor. Por defecto salen de credenciales.h y ajustes.h; con
// los comandos #wifi, #clave y #servidor del monitor se cambian sin
// reprogramar y quedan guardados en la flash (sobreviven al apagado).
// Los escribe solo el loop; la tarea de red los lee con tomar()/soltar().
Preferences preferencias;
char wifiSsid[33];
char wifiClave[65];
char servidorUrl[128];
bool hayNovedad = false;  // el loop registró un evento: avisar a la tarea de red

void tomar() { xSemaphoreTake(candado, portMAX_DELAY); }
void soltar() { xSemaphoreGive(candado); }

// Estadísticas del enlace (las escribe la tarea de red; el loop solo las imprime)
volatile int ultimoCodigoHttp = 0;      // 200 = ok; <0 = error de conexión de HTTPClient
volatile unsigned long syncsOk = 0, syncsFallidos = 0;
volatile unsigned long msUltimoSyncOk = 0;

// =====================================================================
//  Registro: por Serial y a la cola del enlace (mismo número de evento)
// =====================================================================
// tipo, anterior y nuevo deben ser textos FIJOS (literales o nombreEstado/
// nombreEvento): la cola guarda el puntero, no una copia.
void encolar(const char* tipo, char estacion, const char* anterior, const char* nuevo, const char* detalle) {
  tomar();
  secuencia = cola.agregar(millis(), tipo, estacion, anterior, nuevo, detalle);
  soltar();
  hayNovedad = true;
}

void registrar(const Resultado& r, const char* origen) {
  encolar(nombreEvento(r.evento), r.estacion, nombreEstado(r.anterior), nombreEstado(r.nuevo), origen);
  Serial.printf("EV #%lu t=%lums rec=%u %-19s est=%c %s -> %s | paquetes=%u lib=%u lluvia=%d origen=%s\n",
                secuencia, millis(), recorrido.numeroRecorrido(), nombreEvento(r.evento), r.estacion,
                nombreEstado(r.anterior), nombreEstado(r.nuevo), recorrido.paquetesPendientes(),
                recorrido.liberaciones(), recorrido.lluviaEnRecorrido() ? 1 : 0, origen);
  if (r.evento == TipoEvento::REINGRESO || r.evento == TipoEvento::RECORRIDO_CANCELADO)
    Serial.printf("   ronda #%u cerrada con %u de 2 entregas\n", recorrido.numeroRecorrido(),
                  recorrido.entregasUltimoReingreso());
}

void registrarOtro(const char* evento, const char* detalle) {
  encolar(evento, '-', nullptr, nullptr, detalle);
  Serial.printf("EV #%lu t=%lums rec=%u %-19s %s\n", secuencia, millis(), recorrido.numeroRecorrido(), evento,
                detalle);
}

// =====================================================================
//  Actuadores
// =====================================================================

// ---- Display 7 segmentos con 74HC595 (SH_CP y ST_CP unidos, como en la etapa 9) ----
const uint8_t DIGITOS[10] = {0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F};

void pulsoReloj() {
  digitalWrite(PIN_7SEG_RELOJ, HIGH);
  delayMicroseconds(1);
  digitalWrite(PIN_7SEG_RELOJ, LOW);
  delayMicroseconds(1);
}

void escribirSegmentos(uint8_t segmentos) {
  if (ANODO_COMUN) segmentos = ~segmentos;
  for (int bit = 7; bit >= 0; bit--) {
    digitalWrite(PIN_7SEG_DATOS, (segmentos >> bit) & 1);
    pulsoReloj();
  }
  pulsoReloj();  // pulso extra: la salida va un pulso atrasada por los relojes unidos
}

// ---- Servo de la barrera: se mueve de a 2° sin bloquear el loop ----
int anguloActual = ANGULO_PARE;
int anguloObjetivo = ANGULO_PARE;
unsigned long tServo = 0;

// 2026-11-30: con el WiFi encendido el servo temblaba quieto en su posición (en la etapa 8,
// sin WiFi, no). Al llegar se "suelta" (detach: sin pulsos no tiembla) y se vuelve a
// conectar solo para moverse. El brazo vertical se queda por equilibrio y el acostado
// apoyado. Al reconectar, la librería emite un instante 90° (su valor por defecto): no
// se nota porque 90° es el destino al subir o la posición actual al bajar.
bool servoConectado = true;

void moverServo() {
  if (anguloActual == anguloObjetivo) {
    if (servoConectado && millis() - tServo >= SERVO_SOLTAR_MS) {
      servo.detach();
      servoConectado = false;
    }
    return;
  }
  if (millis() - tServo < SERVO_PASO_MS) return;
  if (!servoConectado) {
    servo.setPeriodHertz(50);
    servo.attach(PIN_SERVO, 500, 2400);
    servo.write(anguloActual);
    servoConectado = true;
  }
  tServo = millis();
  int diferencia = anguloObjetivo - anguloActual;
  if (abs(diferencia) <= 2) anguloActual = anguloObjetivo;
  else anguloActual += (diferencia > 0) ? 2 : -2;
  servo.write(anguloActual);
}

// ---- LEDs ----
void ponerLed(uint8_t pinRojo, uint8_t pinVerde, Led led) {
  digitalWrite(pinRojo, led == Led::ROJO ? HIGH : LOW);
  digitalWrite(pinVerde, led == Led::VERDE ? HIGH : LOW);
}

// Todos los actuadores salen del estado del recorrido: una sola fuente de verdad.
void aplicarSalidas() {
  anguloObjetivo = recorrido.barreraArriba() ? ANGULO_LIBRE : ANGULO_PARE;
  ponerLed(PIN_LED_A_ROJO, PIN_LED_A_VERDE, recorrido.ledA());
  ponerLed(PIN_LED_B_ROJO, PIN_LED_B_VERDE, recorrido.ledB());
  escribirSegmentos(DIGITOS[recorrido.paquetesPendientes()]);
}

// ---- Buzzer ----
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

// =====================================================================
//  Entradas -> recorrido
// =====================================================================
uint8_t lecturasCerca = 0;  // ultrasónico: lecturas seguidas "cerca"
bool fotoContando = false;  // fotocelda: ya está tapada y se mide cuánto tiempo
unsigned long fotoDesde = 0;
// Ultrasónico de lado: llegada = carro cerca durante TIEMPO_EN_ESTACION_MS (lib/llegada)
DetectorPermanencia permanencia(TIEMPO_EN_ESTACION_MS, LECTURAS_FALLIDAS_TOLERADAS);

void aplicar(Entrada e, const char* origen) {
  Resultado r = recorrido.procesar(e);
  if (r.evento != TipoEvento::NINGUNO) registrar(r, origen);
  if (r.cambioEstado()) {
    lecturasCerca = 0;  // empezar limpio en la siguiente estación
    fotoContando = false;
    permanencia.reiniciar();
  }
  aplicarSalidas();
}

int leerPromedio(uint8_t pin, int muestras = 8) {
  long suma = 0;
  for (int i = 0; i < muestras; i++) suma += analogRead(pin);
  return suma / muestras;
}

// ---- Ultrasónicos: solo se mide el de la estación a la que va el carro ----
unsigned long tUltrasonico = 0;
float ultimaDistancia = -1;

float medirCm(uint8_t trig, uint8_t echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  unsigned long duracion = pulseIn(echo, HIGH, TIMEOUT_ECO_US);
  if (duracion == 0) return -1;
  float cm = duracion * 0.0343f / 2.0f;
  if (cm < 2.0f) return -1;  // el sensor no mide < 2 cm: es ruido (sensor suelto), no un carro
  return cm;
}

// En APROXIMANDO_x: ¿el carro lleva TIEMPO_EN_ESTACION_MS frente al sensor? -> llegada.
// La llegada entra a la ronda como FOTOCELDA_x (la entrada de "carro en posición"), con
// origen "ultrasonico": lib/recorrido y el contrato con el servidor no cambian.
void revisarLlegada(char est, bool cerca) {
  Permanencia p = permanencia.actualizar(cerca, millis());
  switch (p) {
    case Permanencia::EMPIEZA:
      Serial.printf("  [ultrasonico %c] %.1f cm -> carro frente al sensor: esperando %lu ms\n", est,
                    ultimaDistancia, TIEMPO_EN_ESTACION_MS);
      break;
    case Permanencia::FALLA_TOLERADA:
      Serial.printf("  [ultrasonico %c] %.1f cm -> lectura fallida %u/%u (tolerada, sigue esperando)\n", est,
                    ultimaDistancia, permanencia.fallidasSeguidas(), permanencia.fallidasToleradas());
      break;
    case Permanencia::SE_FUE:
      Serial.printf("  [ultrasonico %c] %.1f cm -> el carro ya no esta: la espera vuelve a 0\n", est, ultimaDistancia);
      break;
    case Permanencia::LLEGO:
      Serial.printf("  [ultrasonico %c] %.1f cm -> %lu ms frente al sensor: LLEGADA\n", est, ultimaDistancia,
                    (unsigned long)permanencia.msAcumulados(millis()));
      aplicar(est == 'A' ? Entrada::FOTOCELDA_A : Entrada::FOTOCELDA_B, "ultrasonico");
      break;
    default:  // NADA o SIGUE: no imprimir cada lectura (una cada 60 ms)
      break;
  }
}

void leerCercania() {
  Estado s = recorrido.estado();
  bool esperaAproximacion = (s == Estado::SALIDA_AUTORIZADA || s == Estado::ENTREGADO_A);
  bool esperaLlegada = LLEGADA_POR_ULTRASONICO && (s == Estado::APROXIMANDO_A || s == Estado::APROXIMANDO_B);
  if (!esperaAproximacion && !esperaLlegada) return;
  if (!USAR_ESTACION_B && (s == Estado::ENTREGADO_A || s == Estado::APROXIMANDO_B)) return;  // ajustes.h
  if (millis() - tUltrasonico < PERIODO_ULTRASONICO_MS) return;
  tUltrasonico = millis();

  bool esA = (s == Estado::SALIDA_AUTORIZADA || s == Estado::APROXIMANDO_A);
  ultimaDistancia = esA ? medirCm(PIN_US_A_TRIG, PIN_US_A_ECHO) : medirCm(PIN_US_B_TRIG, PIN_US_B_ECHO);
  char est = esA ? 'A' : 'B';
  if (esperaLlegada) {
    revisarLlegada(est, ultimaDistancia > 0 && ultimaDistancia < DIST_CERCA_CM);
    return;
  }
  if (ultimaDistancia > 0 && ultimaDistancia < DIST_CERCA_CM) {
    ++lecturasCerca;
    // Diagnóstico: se imprime solo lo que cuenta (cerca) o lo que reinicia el conteo.
    Serial.printf("  [ultrasonico %c] %.1f cm -> cerca %u/%u\n", est, ultimaDistancia, lecturasCerca, LECTURAS_CERCA);
    if (lecturasCerca >= LECTURAS_CERCA) aplicar(esA ? Entrada::CERCA_A : Entrada::CERCA_B, "ultrasonico");
  } else {
    if (lecturasCerca > 0)
      Serial.printf("  [ultrasonico %c] %.1f cm -> lectura lejana o sin eco: el conteo vuelve a 0\n", est,
                    ultimaDistancia);
    lecturasCerca = 0;
  }
}

// ---- Fotoceldas: tapada FOTO_ESTABLE_MS seguidos = carro en posición ----
unsigned long tFoto = 0;

bool fotoTapada(int valor, int umbral) {
  return SOMBRA_BAJA_EL_VALOR ? (valor < umbral) : (valor > umbral);
}

void leerFotocelda() {
  if (!USAR_FOTOCELDAS) return;  // montaje sin fotoceldas: la llegada se simula con A / B (ver ajustes.h)
  char est = recorrido.estacionEsperada();
  if (est == '-') return;
  if (millis() - tFoto < 50) return;
  tFoto = millis();

  bool esA = (est == 'A');
  int valor = leerPromedio(esA ? PIN_LDR_A : PIN_LDR_B);
  if (!fotoTapada(valor, esA ? UMBRAL_FOTO_A : UMBRAL_FOTO_B)) {
    fotoContando = false;
    return;
  }
  if (!fotoContando) {
    fotoContando = true;
    fotoDesde = millis();
  } else if (millis() - fotoDesde >= FOTO_ESTABLE_MS) {
    aplicar(esA ? Entrada::FOTOCELDA_A : Entrada::FOTOCELDA_B, "fotocelda");
  }
}

// ---- Pulsadores (INPUT_PULLUP: presionado = LOW) ----
struct Pulsador {
  uint8_t pin;
  Entrada entrada;
  const char* nombre;
  bool estable;
  bool ultimoCrudo;
  unsigned long tCambio;
};
Pulsador pulsadores[] = {
    {PIN_BTN_A, Entrada::BOTON_A, "pulsador A", true, true, 0},
    {PIN_BTN_B, Entrada::BOTON_B, "pulsador B", true, true, 0},
};

void leerPulsadores() {
  for (Pulsador& p : pulsadores) {
    bool crudo = digitalRead(p.pin);
    if (crudo != p.ultimoCrudo) {
      p.ultimoCrudo = crudo;
      p.tCambio = millis();
    }
    if (crudo != p.estable && millis() - p.tCambio >= ANTIRREBOTE_MS) {
      p.estable = crudo;
      if (p.estable == LOW) aplicar(p.entrada, p.nombre);  // solo al presionar
    }
  }
}

// ---- Lluvia (con histéresis y tiempo de estabilidad) ----
unsigned long tLluvia = 0, tLluviaEstable = 0;
bool mojadoFiltrado = false;
int valorLluvia = 0;

void leerLluvia() {
  if (millis() - tLluvia < 200) return;
  tLluvia = millis();
  valorLluvia = leerPromedio(PIN_LLUVIA);
  // "humedad" crece con el agua en ambos tipos de módulo; los umbrales se comparan con ella
  int humedadSensor = MOJADO_BAJA_EL_VALOR ? 4095 - valorLluvia : valorLluvia;
  bool mojado = mojadoFiltrado ? (humedadSensor > UMBRAL_LLUVIA_OFF) : (humedadSensor > UMBRAL_LLUVIA_ON);
  mojado = mojado || lluviaForzada;

  if (mojado == mojadoFiltrado) {
    tLluviaEstable = millis();
    return;
  }
  if (millis() - tLluviaEstable >= LLUVIA_ESTABLE_MS) {
    mojadoFiltrado = mojado;
    aplicar(mojado ? Entrada::LLUVIA_ON : Entrada::LLUVIA_OFF, lluviaForzada ? "simulada" : "sensor lluvia");
  }
}

// ---- RFID ----
unsigned long tRfid = 0, tUltimoUid = 0;
String ultimoUid;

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

// Vigilante del lector (2026-11-30). Con la etapa 7 (sin WiFi) la tarjeta se lee bien,
// pero en el integrado no: el WiFi arranca DESPUÉS del RC522 y sus picos de consumo
// pueden reiniciar el lector, que vuelve con la antena apagada (responde, pero no ve
// tarjetas). Cada 2 s se revisa la antena; si está apagada o el lector no responde,
// se vuelve a iniciar.
unsigned long tVigilarRfid = 0;
unsigned int reiniciosRfid = 0;

void vigilarRfid() {
  if (millis() - tVigilarRfid < 2000) return;
  tVigilarRfid = millis();
  byte version = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  byte tx = rfid.PCD_ReadRegister(MFRC522::TxControlReg);
  bool responde = (version != 0x00 && version != 0xFF);
  if (responde && (tx & 0x03) == 0x03) return;  // antena encendida: todo bien
  rfid.PCD_Init();
  reiniciosRfid++;
  Serial.printf("[rfid] lector reiniciado #%u (version=0x%02X, antena=0x%02X)\n", reiniciosRfid, version, tx);
}

void leerRfid() {
  vigilarRfid();
  if (millis() - tRfid < 100) return;
  tRfid = millis();
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  String uid = uidComoTexto(rfid.uid);
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();

  if (uid == ultimoUid && millis() - tUltimoUid < RFID_IGNORAR_REPETIDA_MS) {
    tUltimoUid = millis();
    return;
  }
  ultimoUid = uid;
  tUltimoUid = millis();
  bool autorizada = uid.equalsIgnoreCase(UID_AUTORIZADO);
  Serial.printf("RFID: UID %s %s\n", uid.c_str(), autorizada ? "autorizado" : "NO autorizado");
  aplicar(autorizada ? Entrada::TARJETA_AUTORIZADA : Entrada::TARJETA_RECHAZADA, "RFID");
}

// ---- DHT11 + buzzer (cadena de frío en la bodega; no depende del recorrido) ----
unsigned long tDht = 0, tPitido = 0;
float temperatura = NAN, humedadAire = NAN;
bool alarmaTemp = false;

void leerTemperatura() {
  if (millis() - tDht < 2000) return;  // el DHT11 no da lecturas más seguido
  tDht = millis();
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (!isnan(t) && !isnan(h)) {
    temperatura = t;
    humedadAire = h;
  }
  bool antes = alarmaTemp;
  if (!isnan(temperatura)) {
    if (!alarmaTemp && temperatura >= UMBRAL_TEMP_C) alarmaTemp = true;
    else if (alarmaTemp && temperatura < UMBRAL_TEMP_C - HISTERESIS_TEMP_C) alarmaTemp = false;
  }
  if (alarmaTemp != antes) {
    char detalle[24];
    snprintf(detalle, sizeof(detalle), "temp=%.1fC", temperatura);
    registrarOtro(alarmaTemp ? "TEMP_ALTA" : "TEMP_NORMAL", detalle);
  }
}

void manejarBuzzer() {
  bool alarma = alarmaTemp || calorForzado;
  if (alarma) {
    if (millis() - tPitido >= 250) {
      tPitido = millis();
      buzzer(!buzzerEncendido);
    }
  } else if (buzzerEncendido) {
    buzzer(false);
  }
}

// =====================================================================
//  Enlace WiFi con el servidor
// =====================================================================

// Copia el estado del recorrido a la foto que envía la tarea de red.
// Solo la llama el loop (el Recorrido no se toca desde otra tarea).
void actualizarFoto() {
  FotoEnlace f;
  f.estado = nombreEstado(recorrido.estado());
  f.recorrido = recorrido.numeroRecorrido();
  f.paquetes = recorrido.paquetesPendientes();
  f.liberaciones = recorrido.liberaciones();
  f.mojado = recorrido.mojadoAhora();
  f.lluviaRecorrido = recorrido.lluviaEnRecorrido();
  f.hayTemperatura = !isnan(temperatura);
  f.temperatura = temperatura;
  f.alarma = alarmaTemp || calorForzado;
  tomar();
  foto = f;
  soltar();
}

const char* textoWifi(wl_status_t s) {
  switch (s) {
    case WL_CONNECTED: return "conectado";
    case WL_NO_SSID_AVAIL: return "no encuentra la red (¿nombre? ¿5 GHz?)";
    case WL_CONNECT_FAILED: return "falló la conexión (¿clave?)";
    case WL_CONNECTION_LOST: return "conexión perdida";
    case WL_DISCONNECTED: return "desconectado";
    case WL_IDLE_STATUS: return "esperando";
    default: return "otro";
  }
}

// Un POST /api/esp32/sync. Devuelve true si el servidor confirmó.
bool enviarSync(char* cuerpo, size_t tam) {
  char url[sizeof(servidorUrl)];
  tomar();
  size_t n = armarSync(cuerpo, tam, boot, foto, cola, MAX_EVENTOS_POR_SYNC);
  strcpy(url, servidorUrl);
  soltar();
  if (n == 0) {
    Serial.println("[wifi] ERROR: el JSON del sync no cupo en el buffer");
    return false;
  }

  HTTPClient http;
  http.setConnectTimeout(TIMEOUT_HTTP_MS);
  http.setTimeout(TIMEOUT_HTTP_MS);
  if (!http.begin(url)) {
    ultimoCodigoHttp = -1;
    return false;
  }
  http.addHeader("Content-Type", "application/json");
  int codigo = http.POST((uint8_t*)cuerpo, n);
  int anterior = ultimoCodigoHttp;
  ultimoCodigoHttp = codigo;
  bool ok = false;

  if (codigo == 200) {
    uint32_t ack;
    if (leerAck(http.getString().c_str(), ack)) {
      tomar();
      cola.confirmar(ack);
      soltar();
      ok = true;
    }
  } else if (codigo != anterior) {
    // Avisar solo cuando cambia, para no llenar el monitor cada segundo.
    if (codigo > 0) Serial.printf("[wifi] el servidor respondió %d: %s\n", codigo, http.getString().c_str());
    else Serial.printf("[wifi] sin respuesta de %s (%s)\n", url, http.errorToString(codigo).c_str());
  }
  http.end();
  if (ok && anterior != 200) Serial.println("[wifi] servidor OK: enviando latidos y eventos");
  return ok;
}

// Tarea de red (núcleo 0): un sync cada PERIODO_SYNC_MS, o enseguida si
// el loop avisó que hay un evento nuevo.
void tareaEnlace(void*) {
  static char cuerpo[2048];  // static: no gastar 2 KB de la pila de la tarea
  wl_status_t estadoAntes = WL_IDLE_STATUS;
  unsigned long sinWifiDesde = millis();

  for (;;) {
    ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(PERIODO_SYNC_MS));

    wl_status_t estado = WiFi.status();
    if (estado != estadoAntes) {
      if (estado == WL_CONNECTED) {
        char ssid[sizeof(wifiSsid)];
        tomar();
        strcpy(ssid, wifiSsid);
        soltar();
        Serial.printf("[wifi] conectado a \"%s\", IP %s\n", ssid, WiFi.localIP().toString().c_str());
      } else
        Serial.printf("[wifi] %s\n", textoWifi(estado));
      estadoAntes = estado;
      sinWifiDesde = millis();
    }
    if (estado != WL_CONNECTED) {
      if (millis() - sinWifiDesde >= REINTENTO_WIFI_MS) {
        Serial.println("[wifi] reintentando la conexión...");
        WiFi.reconnect();
        sinWifiDesde = millis();
      }
      continue;
    }

    if (enviarSync(cuerpo, sizeof(cuerpo))) {
      syncsOk = syncsOk + 1;
      msUltimoSyncOk = millis();
      tomar();
      bool quedan = cola.pendientes() > 0;
      soltar();
      if (quedan) xTaskNotifyGive(tareaRed);  // había más de MAX_EVENTOS_POR_SYNC: seguir ya
    } else {
      syncsFallidos = syncsFallidos + 1;
    }
  }
}

// Copia con terminador, recortando si no cabe.
void copiarTexto(char* destino, size_t tam, const char* origen) {
  strncpy(destino, origen, tam - 1);
  destino[tam - 1] = '\0';
}

// Lee de la flash lo guardado con #wifi/#clave/#servidor; lo que no se haya
// guardado queda con los valores de credenciales.h y ajustes.h.
void cargarConfigRed() {
  copiarTexto(wifiSsid, sizeof(wifiSsid), WIFI_SSID);
  copiarTexto(wifiClave, sizeof(wifiClave), WIFI_CLAVE);
  copiarTexto(servidorUrl, sizeof(servidorUrl), SERVIDOR_SYNC_URL);
  preferencias.begin("red", false);  // false: crea el espacio la primera vez (en solo lectura daría error)
  if (preferencias.isKey("ssid")) preferencias.getString("ssid", wifiSsid, sizeof(wifiSsid));
  if (preferencias.isKey("clave")) preferencias.getString("clave", wifiClave, sizeof(wifiClave));
  if (preferencias.isKey("url")) preferencias.getString("url", servidorUrl, sizeof(servidorUrl));
  preferencias.end();
}

void conectarWifi() {
  WiFi.disconnect();
  WiFi.begin(wifiSsid, wifiClave);  // no espera: la tarea de red avisa cuando conecte
  Serial.printf("[wifi] conectando a \"%s\"...\n", wifiSsid);
}

void mostrarConfigRed() {
  bool guardada;
  preferencias.begin("red", false);
  guardada = preferencias.isKey("ssid") || preferencias.isKey("clave") || preferencias.isKey("url");
  preferencias.end();
  Serial.printf("[red] WiFi \"%s\" (clave de %u caracteres) | servidor %s | %s\n", wifiSsid,
                (unsigned)strlen(wifiClave), servidorUrl,
                guardada ? "guardada con comandos #" : "la de credenciales.h / ajustes.h");
  if (WiFi.status() == WL_CONNECTED) Serial.printf("[red] IP del ESP32: %s\n", WiFi.localIP().toString().c_str());
}

// Línea completa que empezó con '#': cambia la red sin reprogramar.
void procesarLineaRed(const char* linea) {
  char valor[96];
  switch (interpretarComandoRed(linea, valor, sizeof(valor))) {
    case ComandoRed::SERVIDOR: {
      char url[sizeof(servidorUrl)];
      if (!armarUrlServidor(valor, url, sizeof(url))) {
        Serial.printf("[red] \"%s\" no es una IP válida. Ejemplo: #servidor 192.168.43.25\n", valor);
        return;
      }
      tomar();
      copiarTexto(servidorUrl, sizeof(servidorUrl), url);
      soltar();
      preferencias.begin("red", false);
      preferencias.putString("url", servidorUrl);
      preferencias.end();
      Serial.printf("[red] servidor guardado: %s\n", servidorUrl);
      xTaskNotifyGive(tareaRed);  // probar ya, sin esperar el próximo latido
      return;
    }
    case ComandoRed::WIFI:
    case ComandoRed::CLAVE: {
      bool esWifi = linea[1] == 'w';  // "#wifi" o "#clave" (ya validado arriba)
      size_t limite = esWifi ? sizeof(wifiSsid) : sizeof(wifiClave);
      if (strlen(valor) >= limite) {
        Serial.printf("[red] demasiado largo (máximo %u caracteres)\n", (unsigned)(limite - 1));
        return;
      }
      tomar();
      copiarTexto(esWifi ? wifiSsid : wifiClave, limite, valor);
      soltar();
      preferencias.begin("red", false);
      preferencias.putString(esWifi ? "ssid" : "clave", valor);
      preferencias.end();
      // El largo permite notar si se coló algo (la clave no se vuelve a mostrar).
      Serial.printf("[red] %s guardado (%u caracteres)\n", esWifi ? "nombre del WiFi" : "clave del WiFi",
                    (unsigned)strlen(valor));
      conectarWifi();
      return;
    }
    case ComandoRed::VER:
      mostrarConfigRed();
      return;
    case ComandoRed::OLVIDAR:
      preferencias.begin("red", false);
      preferencias.clear();
      preferencias.end();
      tomar();
      cargarConfigRed();
      soltar();
      Serial.println("[red] configuración guardada borrada: vuelven los valores de credenciales.h / ajustes.h");
      mostrarConfigRed();
      conectarWifi();
      return;
    default:
      Serial.println("[red] comando no reconocido. Usen: #servidor IP | #wifi NOMBRE | #clave CLAVE | #red | #olvidar");
      return;
  }
}

void iniciarEnlace() {
  snprintf(boot, sizeof(boot), "%08lx", (unsigned long)esp_random());
  candado = xSemaphoreCreateMutex();
  cargarConfigRed();
  actualizarFoto();

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // sin ahorro de energía: respuestas más rápidas
  WiFi.setAutoReconnect(true);
  WiFi.begin(wifiSsid, wifiClave);  // no espera: el loop arranca ya
  Serial.printf("[wifi] conectando a \"%s\"... servidor %s (boot=%s)\n", wifiSsid, servidorUrl, boot);
  Serial.println("[wifi] para cambiar la red o la IP del servidor: #red (ver ayuda con ?)");

  // Núcleo 0 (donde ya corre la pila WiFi); el loop de Arduino va en el 1.
  xTaskCreatePinnedToCore(tareaEnlace, "enlace", 8192, nullptr, 1, &tareaRed, 0);
}

// =====================================================================
//  Consola
// =====================================================================
void imprimirEstado() {
  Serial.printf("ESTADO t=%lus %s rec=%u paquetes=%u lib=%u mojado=%d lluvia_rec=%d temp=%.1fC alarma=%d eventos=%lu\n",
                millis() / 1000, nombreEstado(recorrido.estado()), recorrido.numeroRecorrido(),
                recorrido.paquetesPendientes(), recorrido.liberaciones(), recorrido.mojadoAhora() ? 1 : 0,
                recorrido.lluviaEnRecorrido() ? 1 : 0, temperatura, (alarmaTemp || calorForzado) ? 1 : 0,
                secuencia);
  tomar();
  size_t pendientes = cola.pendientes();
  unsigned long perdidos = cola.perdidos();
  soltar();
  long hace = msUltimoSyncOk ? (long)((millis() - msUltimoSyncOk) / 1000) : -1;
  Serial.printf("  WIFI %s | http=%d ok=%lu fallos=%lu ultimo_ok=%lds | pendientes=%u perdidos=%lu\n",
                textoWifi(WiFi.status()), ultimoCodigoHttp, syncsOk, syncsFallidos, hace, (unsigned)pendientes,
                perdidos);
}

void imprimirSensores() {
  float dA = medirCm(PIN_US_A_TRIG, PIN_US_A_ECHO);
  delay(60);  // que el eco de uno no lo oiga el otro
  float dB = medirCm(PIN_US_B_TRIG, PIN_US_B_ECHO);
  Serial.println("---- Lecturas crudas ----");
  Serial.printf("Ultrasonico A: %.1f cm | B: %.1f cm   (-1 = sin eco a menos de ~85 cm)\n", dA, dB);
  Estado s = recorrido.estado();
  const char* uso = "los ultrasonicos NO cuentan en este estado (solo se miden)";
  if (s == Estado::SALIDA_AUTORIZADA) uso = "el ultrasonico A cuenta para la APROXIMACION (cerca 3 veces seguidas)";
  else if (s == Estado::ENTREGADO_A) uso = "el ultrasonico B cuenta para la APROXIMACION (cerca 3 veces seguidas)";
  else if (LLEGADA_POR_ULTRASONICO && s == Estado::APROXIMANDO_A)
    uso = "el ultrasonico A cuenta para la LLEGADA (cerca durante TIEMPO_EN_ESTACION_MS)";
  else if (LLEGADA_POR_ULTRASONICO && s == Estado::APROXIMANDO_B)
    uso = "el ultrasonico B cuenta para la LLEGADA (cerca durante TIEMPO_EN_ESTACION_MS)";
  Serial.printf("   estado %s: %s\n", nombreEstado(s), uso);
  Serial.printf("Fotocelda A: %d (umbral %d) | B: %d (umbral %d)%s\n", leerPromedio(PIN_LDR_A), UMBRAL_FOTO_A,
                leerPromedio(PIN_LDR_B), UMBRAL_FOTO_B,
                USAR_FOTOCELDAS ? "" : "  [DESACTIVADAS en ajustes.h: no cuentan; llegada con A / B]");
  Serial.printf("Lluvia: %d (on > %d, off < %d)%s\n", leerPromedio(PIN_LLUVIA), UMBRAL_LLUVIA_ON, UMBRAL_LLUVIA_OFF,
                lluviaForzada ? "  [lluvia simulada ACTIVA]" : "");
  Serial.printf("Pulsador A: %s | B: %s\n", digitalRead(PIN_BTN_A) == LOW ? "presionado" : "suelto",
                digitalRead(PIN_BTN_B) == LOW ? "presionado" : "suelto");
  Serial.printf("DHT22: %.1f C, %.0f %% humedad\n", temperatura, humedadAire);
  Serial.printf("Servo: %d grados (objetivo %d)\n", anguloActual, anguloObjetivo);
  Serial.printf("RFID: version=0x%02X antena=0x%02X (bien: 0x..3) reinicios=%u\n",
                rfid.PCD_ReadRegister(MFRC522::VersionReg), rfid.PCD_ReadRegister(MFRC522::TxControlReg),
                reiniciosRfid);
  Serial.println("-------------------------");
}

void imprimirAyuda() {
  Serial.println("Comandos: t tarjeta ok | n tarjeta mala | x cancelar ronda");
  Serial.println("          a/A/1 = cerca/fotocelda/pulsador A | b/B/2 = lo mismo en B");
  Serial.println("          l lluvia simulada | c calor simulado | v sensores | ? estado");
  Serial.println("Red (escribir la línea completa y Enter):");
  Serial.println("          #servidor IP_DE_LA_LAPTOP | #wifi NOMBRE | #clave CLAVE | #red ver | #olvidar");
}

// Una línea que empieza con '#' se junta completa (hasta Enter) y va a
// procesarLineaRed; así sus letras no disparan los comandos de una letra.
char lineaRed[128];
size_t largoLineaRed = 0;
bool leyendoLineaRed = false;

// Las flechas y teclas especiales llegan como "ESC [ letra" (p. ej. flecha
// arriba = ESC [ A). Sin este filtro, la 'A' o la 'B' finales dispararían
// "fotocelda A/B", y dentro de una línea # quedarían pegadas a la clave.
uint8_t escape = 0;  // 0 normal, 1 llegó ESC, 2 llegó ESC [

void leerSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == 27) {
      escape = 1;
      continue;
    }
    if (escape == 1) {
      escape = (c == '[' || c == 'O') ? 2 : 0;
      continue;
    }
    if (escape == 2) {
      // Termina con una letra o '~' (las teclas tipo Supr/RePág llevan números antes).
      if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c == '~') escape = 0;
      continue;
    }
    if (leyendoLineaRed) {
      if (c == '\r' || c == '\n') {
        lineaRed[largoLineaRed] = '\0';
        leyendoLineaRed = false;
        Serial.println();
        procesarLineaRed(lineaRed);
      } else if ((c == '\b' || c == 127) && largoLineaRed > 1) {
        largoLineaRed--;
        Serial.print("\b \b");
      } else if (c >= ' ' && largoLineaRed < sizeof(lineaRed) - 1) {
        lineaRed[largoLineaRed++] = c;
        Serial.write(c);  // eco: el monitor no muestra lo que se escribe
      }
      continue;
    }
    if (c == '#') {
      leyendoLineaRed = true;
      largoLineaRed = 0;
      lineaRed[largoLineaRed++] = c;
      Serial.write(c);
      continue;
    }
    switch (c) {
      case 't': aplicar(Entrada::TARJETA_AUTORIZADA, "simulada"); break;
      case 'n': aplicar(Entrada::TARJETA_RECHAZADA, "simulada"); break;
      case 'x': aplicar(Entrada::CANCELAR, "operario"); break;
      case 'a': aplicar(Entrada::CERCA_A, "simulada"); break;
      case 'A': aplicar(Entrada::FOTOCELDA_A, "simulada"); break;
      case '1': aplicar(Entrada::BOTON_A, "simulada"); break;
      case 'b': aplicar(Entrada::CERCA_B, "simulada"); break;
      case 'B': aplicar(Entrada::FOTOCELDA_B, "simulada"); break;
      case '2': aplicar(Entrada::BOTON_B, "simulada"); break;
      case 'l':
        lluviaForzada = !lluviaForzada;
        Serial.printf(">> lluvia simulada %s\n", lluviaForzada ? "ACTIVADA" : "desactivada");
        break;
      case 'c':
        calorForzado = !calorForzado;
        registrarOtro(calorForzado ? "TEMP_ALTA" : "TEMP_NORMAL", "calor simulado por el operario");
        break;
      case 'v': imprimirSensores(); break;
      case '?':
        imprimirAyuda();
        imprimirEstado();
        break;
      default: break;  // saltos de línea y otras teclas
    }
  }
}

// =====================================================================
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== Mini-entregas IoT: firmware integrado (con WiFi) ===");
  analogReadResolution(12);

  const uint8_t salidas[] = {PIN_LED_A_ROJO, PIN_LED_A_VERDE, PIN_LED_B_ROJO, PIN_LED_B_VERDE,
                             PIN_US_A_TRIG,  PIN_US_B_TRIG,   PIN_7SEG_DATOS, PIN_7SEG_RELOJ, PIN_BUZZER};
  for (uint8_t pin : salidas) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, LOW);
  }
  pinMode(PIN_US_A_ECHO, INPUT);
  pinMode(PIN_US_B_ECHO, INPUT);
  pinMode(PIN_BTN_A, INPUT_PULLUP);
  pinMode(PIN_BTN_B, INPUT_PULLUP);

  // Prueba rápida de arranque: display en 8 y pitido corto
  escribirSegmentos(0x7F);
  buzzer(true);
  delay(150);
  buzzer(false);
  delay(350);

  // La barrera arranca abajo (PARE). Sin barrido: el carro puede estar ya frente a ella.
  servo.setPeriodHertz(50);
  servo.attach(PIN_SERVO, 500, 2400);
  servo.write(ANGULO_PARE);

  SPI.begin();
  rfid.PCD_Init();
  delay(50);
  byte version = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  if (version == 0x00 || version == 0xFF) Serial.println("ERROR: no se detecta el RC522 (revisen la etapa 7).");
  else Serial.println("RFID listo.");

  dht.begin();
  aplicarSalidas();
  iniciarEnlace();
  imprimirAyuda();
  imprimirEstado();
}

unsigned long tLatido = 0, tFotoEnlace = 0;

void loop() {
  leerSerial();
  leerRfid();
  leerPulsadores();
  leerCercania();
  leerFotocelda();
  leerLluvia();
  leerTemperatura();
  moverServo();
  manejarBuzzer();

  // Foto para el servidor: al instante si hubo un evento (y se despierta a
  // la tarea de red para que lo envíe ya), si no cada 200 ms (temperatura).
  if (hayNovedad) {
    hayNovedad = false;
    actualizarFoto();
    tFotoEnlace = millis();
    xTaskNotifyGive(tareaRed);
  } else if (millis() - tFotoEnlace >= 200) {
    tFotoEnlace = millis();
    actualizarFoto();
  }

  if (millis() - tLatido >= PERIODO_LATIDO_MS) {
    tLatido = millis();
    imprimirEstado();
  }
}
