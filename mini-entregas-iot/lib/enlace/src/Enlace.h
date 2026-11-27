// =====================================================================
//  Enlace — cola de eventos y mensajes del ESP32 hacia el servidor
//
//  C++ puro (sin Arduino ni WiFi): se prueba en el PC con g++
//  (pruebas_pc/prueba_enlace.cpp). main.cpp se encarga del WiFi y del
//  HTTP; aquí solo está lo que se puede equivocar en silencio:
//   - guardar los eventos hasta que el servidor confirme que los tiene,
//   - armar el JSON del sync (contrato en backend/README.md),
//   - leer el ack de la respuesta.
//
//  Protocolo: cada sync lleva la foto actual + los eventos pendientes
//  más viejos. El servidor responde {"ack": N} y se borran los eventos
//  con seq <= N. Si la respuesta se pierde se reenvían; el servidor
//  descarta los repetidos por (boot, seq).
// =====================================================================
#pragma once
#include <stddef.h>
#include <stdint.h>

struct EventoEnlace {
  uint32_t seq;          // 1, 2, 3... desde que arrancó el ESP32
  uint32_t tMs;          // millis() cuando ocurrió
  const char* tipo;      // texto FIJO del programa (nombreEvento, "TEMP_ALTA"...)
  char estacion;         // 'A', 'B' o '-'
  const char* anterior;  // nombreEstado(...) o nullptr si no aplica
  const char* nuevo;     // nombreEstado(...) o nullptr si no aplica
  char detalle[48];      // texto libre (se copia), puede quedar vacío
};

// Lo que el servidor necesita saber en cada latido.
struct FotoEnlace {
  const char* estado;      // nombreEstado(recorrido.estado())
  uint16_t recorrido;
  uint8_t paquetes;
  uint16_t liberaciones;
  bool mojado;
  bool lluviaRecorrido;
  bool hayTemperatura;     // false si el DHT11 todavía no dio una lectura válida
  float temperatura;
  bool alarma;
};

class ColaEventos {
 public:
  static const size_t CAPACIDAD = 32;  // ~30 s de eventos sin WiFi, de sobra para una ronda

  ColaEventos();

  // Guarda un evento. Si la cola está llena se descarta el MÁS VIEJO
  // (lo reciente es lo que el robot y la pantalla necesitan) y se cuenta.
  // detalle puede ser nullptr. Devuelve el seq asignado.
  uint32_t agregar(uint32_t tMs, const char* tipo, char estacion, const char* anterior, const char* nuevo,
                   const char* detalle);

  // Borra los eventos con seq <= ack (el servidor ya los tiene).
  void confirmar(uint32_t ack);

  size_t pendientes() const { return cantidad_; }
  uint32_t perdidos() const { return perdidos_; }  // descartados por cola llena
  uint32_t ultimoSeq() const { return siguienteSeq_ - 1; }
  const EventoEnlace& pendiente(size_t i) const;  // 0 = el más viejo

 private:
  EventoEnlace eventos_[CAPACIDAD];
  size_t inicio_;
  size_t cantidad_;
  uint32_t siguienteSeq_;
  uint32_t perdidos_;
};

// Arma el cuerpo JSON del POST /api/esp32/sync con la foto y hasta
// maxEventos de la cola. Devuelve la longitud escrita, o 0 si no cupo
// en el buffer (en ese caso no se debe enviar nada).
size_t armarSync(char* buffer, size_t tam, const char* boot, const FotoEnlace& foto, const ColaEventos& cola,
                 size_t maxEventos);

// Lee {"ack": N} de la respuesta. Devuelve true y deja N en ack si lo
// encontró; false si la respuesta no trae un ack válido.
bool leerAck(const char* respuesta, uint32_t& ack);

// ---------------------------------------------------------------------
//  Configuración de red por el monitor Serial (sin reprogramar el ESP32)
// ---------------------------------------------------------------------
// Convierte lo que escribe el operario en la URL completa del sync:
//   "192.168.43.25"       -> "http://192.168.43.25:3000/api/esp32/sync"
//   "192.168.43.25:3001"  -> "http://192.168.43.25:3001/api/esp32/sync"
//   "http://..."          -> se copia tal cual (URL completa)
// Devuelve false (y no toca salida) si no es una IPv4 válida, el puerto
// no está entre 1 y 65535, o no cabe en el buffer.
bool armarUrlServidor(const char* entrada, char* salida, size_t tam);

enum class ComandoRed : uint8_t {
  NINGUNO,   // la línea no es un comando de red
  SERVIDOR,  // #servidor <ip | ip:puerto | url>
  WIFI,      // #wifi <nombre de la red, puede tener espacios>
  CLAVE,     // #clave <clave>
  VER,       // #red      (mostrar la configuración)
  OLVIDAR,   // #olvidar  (volver a los valores de credenciales.h / ajustes.h)
  INVALIDO,  // empieza con # pero no se reconoce o le falta el valor
};

// Interpreta una línea completa (sin el salto de línea). Copia en valor el
// texto después del comando, sin espacios al inicio ni al final.
ComandoRed interpretarComandoRed(const char* linea, char* valor, size_t tam);
