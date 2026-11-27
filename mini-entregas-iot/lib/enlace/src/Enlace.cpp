#include "Enlace.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

// ---------------------------------------------------------------------
//  Cola circular
// ---------------------------------------------------------------------
ColaEventos::ColaEventos() : inicio_(0), cantidad_(0), siguienteSeq_(1), perdidos_(0) {}

uint32_t ColaEventos::agregar(uint32_t tMs, const char* tipo, char estacion, const char* anterior,
                              const char* nuevo, const char* detalle) {
  if (cantidad_ == CAPACIDAD) {  // llena: se pierde el más viejo
    inicio_ = (inicio_ + 1) % CAPACIDAD;
    cantidad_--;
    perdidos_++;
  }
  EventoEnlace& e = eventos_[(inicio_ + cantidad_) % CAPACIDAD];
  e.seq = siguienteSeq_++;
  e.tMs = tMs;
  e.tipo = tipo;
  e.estacion = estacion;
  e.anterior = anterior;
  e.nuevo = nuevo;
  e.detalle[0] = '\0';
  if (detalle != nullptr) {
    strncpy(e.detalle, detalle, sizeof(e.detalle) - 1);
    e.detalle[sizeof(e.detalle) - 1] = '\0';
  }
  cantidad_++;
  return e.seq;
}

void ColaEventos::confirmar(uint32_t ack) {
  // Los seq están en orden dentro de la cola: se borra desde el inicio.
  while (cantidad_ > 0 && eventos_[inicio_].seq <= ack) {
    inicio_ = (inicio_ + 1) % CAPACIDAD;
    cantidad_--;
  }
}

const EventoEnlace& ColaEventos::pendiente(size_t i) const { return eventos_[(inicio_ + i) % CAPACIDAD]; }

// ---------------------------------------------------------------------
//  JSON
// ---------------------------------------------------------------------
namespace {

// Escritor que nunca se sale del buffer; si algo no cabe, queda en error.
struct Escritor {
  char* buf;
  size_t tam;
  size_t pos;
  bool error;

  void texto(const char* s) {
    while (*s) caracter(*s++);
  }
  void caracter(char c) {
    if (error || pos + 1 >= tam) {
      error = true;
      return;
    }
    buf[pos++] = c;
    buf[pos] = '\0';
  }
  void formato(const char* fmt, double valor) {
    char tmp[32];
    snprintf(tmp, sizeof(tmp), fmt, valor);
    texto(tmp);
  }
  void entero(unsigned long v) {
    char tmp[16];
    snprintf(tmp, sizeof(tmp), "%lu", v);
    texto(tmp);
  }
  // Cadena JSON entre comillas, escapando lo que rompería el JSON.
  void cadena(const char* s) {
    caracter('"');
    for (; s && *s; s++) {
      unsigned char c = (unsigned char)*s;
      if (c == '"' || c == '\\') {
        caracter('\\');
        caracter((char)c);
      } else if (c < 0x20) {
        caracter(' ');  // saltos de línea u otros controles: se reemplazan
      } else {
        caracter((char)c);
      }
    }
    caracter('"');
  }
  void campo(const char* nombre) {
    cadena(nombre);
    caracter(':');
  }
  void booleano(bool v) { texto(v ? "true" : "false"); }
};

}  // namespace

size_t armarSync(char* buffer, size_t tam, const char* boot, const FotoEnlace& foto, const ColaEventos& cola,
                 size_t maxEventos) {
  if (buffer == nullptr || tam == 0) return 0;
  Escritor w{buffer, tam, 0, false};
  buffer[0] = '\0';

  w.caracter('{');
  w.campo("boot"); w.cadena(boot); w.caracter(',');
  w.campo("estado"); w.cadena(foto.estado); w.caracter(',');
  w.campo("recorrido"); w.entero(foto.recorrido); w.caracter(',');
  w.campo("paquetes"); w.entero(foto.paquetes); w.caracter(',');
  w.campo("liberaciones"); w.entero(foto.liberaciones); w.caracter(',');
  w.campo("mojado"); w.booleano(foto.mojado); w.caracter(',');
  w.campo("lluvia_recorrido"); w.booleano(foto.lluviaRecorrido); w.caracter(',');
  w.campo("temperatura");
  // NAN no existe en JSON: sin lectura válida se manda null.
  if (foto.hayTemperatura && !isnan(foto.temperatura)) w.formato("%.1f", foto.temperatura);
  else w.texto("null");
  w.caracter(',');
  w.campo("alarma"); w.booleano(foto.alarma); w.caracter(',');

  w.campo("eventos");
  w.caracter('[');
  size_t n = cola.pendientes() < maxEventos ? cola.pendientes() : maxEventos;
  for (size_t i = 0; i < n; i++) {
    const EventoEnlace& e = cola.pendiente(i);
    if (i > 0) w.caracter(',');
    w.caracter('{');
    w.campo("seq"); w.entero(e.seq); w.caracter(',');
    w.campo("t_ms"); w.entero(e.tMs); w.caracter(',');
    w.campo("tipo"); w.cadena(e.tipo);
    w.caracter(','); w.campo("estacion");
    char est[2] = {e.estacion ? e.estacion : '-', '\0'};
    w.cadena(est);
    if (e.anterior) { w.caracter(','); w.campo("anterior"); w.cadena(e.anterior); }
    if (e.nuevo) { w.caracter(','); w.campo("nuevo"); w.cadena(e.nuevo); }
    if (e.detalle[0]) { w.caracter(','); w.campo("detalle"); w.cadena(e.detalle); }
    w.caracter('}');
  }
  w.caracter(']');
  w.caracter('}');

  if (w.error) {
    buffer[0] = '\0';
    return 0;
  }
  return w.pos;
}

bool leerAck(const char* respuesta, uint32_t& ack) {
  if (respuesta == nullptr) return false;
  const char* p = strstr(respuesta, "\"ack\"");
  if (p == nullptr) return false;
  p += 5;
  while (*p == ' ' || *p == '\t' || *p == '\n' || *p == '\r') p++;
  if (*p != ':') return false;
  p++;
  while (*p == ' ' || *p == '\t' || *p == '\n' || *p == '\r') p++;
  if (*p < '0' || *p > '9') return false;
  // 64 bits para detectar el desborde: en el ESP32 (y en Windows)
  // unsigned long es de 32 bits y "daría la vuelta" sin avisar.
  uint64_t valor = 0;
  while (*p >= '0' && *p <= '9') {
    valor = valor * 10 + (uint64_t)(*p - '0');
    if (valor > 0xFFFFFFFFull) return false;
    p++;
  }
  ack = (uint32_t)valor;
  return true;
}

// ---------------------------------------------------------------------
//  Configuración de red por Serial
// ---------------------------------------------------------------------
namespace {

// Lee un número decimal sin signo de 1 a maxDigitos cifras.
// Devuelve el puntero después del número, o nullptr si no hay número.
const char* leerNumero(const char* p, unsigned long& valor, int maxDigitos) {
  int digitos = 0;
  valor = 0;
  while (*p >= '0' && *p <= '9') {
    if (++digitos > maxDigitos) return nullptr;
    valor = valor * 10 + (unsigned long)(*p - '0');
    p++;
  }
  return digitos == 0 ? nullptr : p;
}

}  // namespace

bool armarUrlServidor(const char* entrada, char* salida, size_t tam) {
  if (entrada == nullptr || salida == nullptr || tam == 0) return false;
  while (*entrada == ' ') entrada++;

  // URL completa: se respeta tal cual (sin espacios).
  if (strncmp(entrada, "http://", 7) == 0) {
    size_t largo = strlen(entrada);
    while (largo > 0 && entrada[largo - 1] == ' ') largo--;
    if (largo <= 7 || largo + 1 > tam) return false;
    for (size_t i = 0; i < largo; i++)
      if (entrada[i] == ' ') return false;
    memcpy(salida, entrada, largo);
    salida[largo] = '\0';
    return true;
  }

  // IPv4: cuatro números 0-255 separados por puntos, y puerto opcional.
  const char* p = entrada;
  unsigned long octetos[4];
  for (int i = 0; i < 4; i++) {
    p = leerNumero(p, octetos[i], 3);
    if (p == nullptr || octetos[i] > 255) return false;
    if (i < 3) {
      if (*p != '.') return false;
      p++;
    }
  }
  unsigned long puerto = 3000;  // el de backend/ (npm start)
  if (*p == ':') {
    p = leerNumero(p + 1, puerto, 5);
    if (p == nullptr || puerto < 1 || puerto > 65535) return false;
  }
  while (*p == ' ') p++;
  if (*p != '\0') return false;

  char url[64];
  int n = snprintf(url, sizeof(url), "http://%lu.%lu.%lu.%lu:%lu/api/esp32/sync", octetos[0], octetos[1], octetos[2],
                   octetos[3], puerto);
  if (n < 0 || (size_t)n + 1 > tam) return false;
  memcpy(salida, url, (size_t)n + 1);
  return true;
}

ComandoRed interpretarComandoRed(const char* linea, char* valor, size_t tam) {
  if (valor && tam) valor[0] = '\0';
  if (linea == nullptr || linea[0] != '#') return ComandoRed::NINGUNO;

  struct Nombre {
    const char* texto;
    ComandoRed comando;
    bool necesitaValor;
  };
  static const Nombre nombres[] = {
      {"servidor", ComandoRed::SERVIDOR, true}, {"wifi", ComandoRed::WIFI, true},
      {"clave", ComandoRed::CLAVE, true},       {"red", ComandoRed::VER, false},
      {"olvidar", ComandoRed::OLVIDAR, false},
  };

  const char* p = linea + 1;
  for (const Nombre& n : nombres) {
    size_t largo = strlen(n.texto);
    if (strncmp(p, n.texto, largo) != 0) continue;
    const char* resto = p + largo;
    if (*resto != '\0' && *resto != ' ') continue;  // "#redes" no es "#red"
    while (*resto == ' ') resto++;
    size_t largoValor = strlen(resto);
    while (largoValor > 0 && resto[largoValor - 1] == ' ') largoValor--;

    if (n.necesitaValor) {
      if (largoValor == 0 || valor == nullptr || largoValor + 1 > tam) return ComandoRed::INVALIDO;
      memcpy(valor, resto, largoValor);
      valor[largoValor] = '\0';
    } else if (largoValor != 0) {
      return ComandoRed::INVALIDO;  // "#red algo": no lleva valor
    }
    return n.comando;
  }
  return ComandoRed::INVALIDO;
}
