// =====================================================================
//  Recorrido — máquina de estados de una ronda de entregas
//
//  C++ puro: NO usa Arduino. Así se puede probar en el PC con g++
//  (ver pruebas_pc/) y el ESP32 usa exactamente la misma lógica.
//
//  Quien la usa (main.cpp) convierte las lecturas de los sensores en
//  Entradas ya filtradas (sin rebotes) y, después de cada procesar(),
//  pone los actuadores según barreraArriba(), ledA(), ledB() y
//  paquetesPendientes().
//
//  Flujo normal (sentido horario de la pista):
//   EN_BODEGA --RFID--> SALIDA_AUTORIZADA --ultrasónico A--> APROXIMANDO_A
//   --fotocelda A--> EN_ESTACION_A --pulsador A--> ENTREGADO_A
//   --ultrasónico B--> APROXIMANDO_B --fotocelda B--> EN_ESTACION_B
//   --pulsador B--> ENTREGADO_B --RFID--> EN_BODEGA (reingreso)
// =====================================================================
#pragma once
#include <stdint.h>

enum class Estado : uint8_t {
  EN_BODEGA,
  SALIDA_AUTORIZADA,
  APROXIMANDO_A,
  EN_ESTACION_A,
  ENTREGADO_A,
  APROXIMANDO_B,
  EN_ESTACION_B,
  ENTREGADO_B,
};

// Entradas ya filtradas que llegan desde los sensores (o simuladas por Serial)
enum class Entrada : uint8_t {
  TARJETA_AUTORIZADA,
  TARJETA_RECHAZADA,
  CERCA_A,      // ultrasónico A detecta el carro
  FOTOCELDA_A,  // fotocelda A tapada de forma estable
  BOTON_A,      // pulsador A presionado
  CERCA_B,
  FOTOCELDA_B,
  BOTON_B,
  LLUVIA_ON,    // el sensor pasó a mojado
  LLUVIA_OFF,   // el sensor pasó a seco
  CANCELAR,     // el operario aborta la ronda (comando por Serial)
};

enum class TipoEvento : uint8_t {
  NINGUNO,           // la entrada no produjo nada que registrar
  SALIDA,            // RFID autorizó la salida
  REINGRESO,         // RFID registró el regreso (completo o no)
  ACCESO_DENEGADO,   // tarjeta no autorizada
  APROXIMACION,      // ultrasónico de una estación
  LLEGADA,           // fotocelda de una estación
  ENTREGA,           // pulsador de una estación
  LLUVIA_DETECTADA,
  LLUVIA_CESO,
  RECORRIDO_CANCELADO,
  IGNORADA,          // entrada válida pero fuera de orden (se registra para depurar)
};

enum class Led : uint8_t { APAGADO, ROJO, VERDE };

struct Resultado {
  TipoEvento evento;
  char estacion;     // 'A', 'B' o '-'
  Estado anterior;
  Estado nuevo;
  bool cambioEstado() const { return anterior != nuevo; }
};

class Recorrido {
 public:
  Recorrido();

  // Aplica una entrada y devuelve qué pasó.
  Resultado procesar(Entrada e);

  Estado estado() const { return estado_; }
  uint16_t numeroRecorrido() const { return numero_; }  // 0 = todavía ninguna ronda
  uint8_t paquetesPendientes() const;                   // lo que muestra el display
  uint8_t entregasHechas() const;                       // 0, 1 o 2 en la ronda actual
  uint8_t entregasUltimoReingreso() const { return entregasAlCerrar_; }

  // Cuántos PARE se han liberado desde que arrancó el ESP32. Sube en
  // SALIDA, ENTREGA A y ENTREGA B. El robot guarda cuántos ha usado: si
  // está detenido en un PARE y este número es mayor, puede seguir y
  // gasta uno. Así cada autorización libera exactamente UN PARE (un
  // booleano "puede seguir" dejaría pasar también la barrera de regreso).
  uint16_t liberaciones() const { return liberaciones_; }

  bool mojadoAhora() const { return mojado_; }
  bool lluviaEnRecorrido() const { return lluviaRecorrido_; }  // se mantiene hasta el reingreso

  // Salidas para los actuadores
  bool barreraArriba() const { return estado_ == Estado::SALIDA_AUTORIZADA; }
  Led ledA() const;
  Led ledB() const;

  // Estación cuyo ultrasónico/fotocelda conviene leer ahora ('A', 'B' o '-')
  char estacionEsperada() const;

 private:
  Resultado resultado(TipoEvento ev, char est, Estado anterior) const;

  Estado estado_;
  uint16_t numero_;
  uint16_t liberaciones_;
  uint8_t entregasAlCerrar_;
  bool mojado_;
  bool lluviaRecorrido_;
};

const char* nombreEstado(Estado e);
const char* nombreEvento(TipoEvento e);
