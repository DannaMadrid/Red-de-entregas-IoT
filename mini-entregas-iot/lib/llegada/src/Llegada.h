// =====================================================================
//  Detector de permanencia (C++ puro, sin Arduino: se prueba en el PC con
//  pruebas_pc/prueba_llegada.cpp).
//
//  Decide que el carro LLEGÓ a una estación cuando el ultrasónico lo ve
//  cerca de forma continua durante un tiempo mínimo. Sirve con el sensor
//  montado DE LADO: ahí la distancia casi no cambia mientras el carro pasa,
//  así que lo único que distingue "pasando" de "detenido" es el tiempo.
//
//  Una lectura fallida suelta (sin eco, ruido) no reinicia la espera: se
//  toleran hasta `fallidasToleradas` seguidas. Una más y se da por ido.
//  El tiempo se cuenta desde la primera lectura cerca, sin pausar en las
//  fallidas toleradas; la llegada solo se declara con una lectura cerca.
// =====================================================================
#pragma once
#include <cstdint>

enum class Permanencia : uint8_t {
  NADA,            // sin carro y sin conteo en curso (o la llegada ya se informó)
  EMPIEZA,         // primera lectura cerca: arranca el conteo
  SIGUE,           // sigue cerca, todavía no cumple el tiempo
  FALLA_TOLERADA,  // lectura lejana o sin eco, pero dentro de lo tolerado: sigue contando
  SE_FUE,          // demasiadas lecturas fallidas seguidas: el conteo vuelve a 0
  LLEGO,           // cerca durante el tiempo mínimo (se informa UNA sola vez)
};

class DetectorPermanencia {
 public:
  DetectorPermanencia(uint32_t tiempoMinimoMs, uint8_t fallidasToleradas);

  // Una lectura del sensor: cerca = el carro está frente a él. ahoraMs = millis().
  Permanencia actualizar(bool cerca, uint32_t ahoraMs);

  // Empezar limpio (al cambiar de estado la ronda). También vuelve a permitir LLEGO.
  void reiniciar();

  bool contando() const { return contando_; }
  uint32_t msAcumulados(uint32_t ahoraMs) const { return contando_ ? ahoraMs - desde_ : 0; }
  uint8_t fallidasSeguidas() const { return fallidas_; }
  uint8_t fallidasToleradas() const { return fallidasToleradas_; }

 private:
  uint32_t tiempoMinimoMs_;
  uint8_t fallidasToleradas_;
  bool contando_ = false;
  bool llego_ = false;
  uint32_t desde_ = 0;  // millis() de la primera lectura cerca (resta sin signo: soporta el desborde)
  uint8_t fallidas_ = 0;
};

const char* nombrePermanencia(Permanencia p);
