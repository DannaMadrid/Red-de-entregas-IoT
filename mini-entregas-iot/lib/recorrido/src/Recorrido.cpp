#include "Recorrido.h"

Recorrido::Recorrido()
    : estado_(Estado::EN_BODEGA),
      numero_(0),
      liberaciones_(0),
      entregasAlCerrar_(0),
      mojado_(false),
      lluviaRecorrido_(false) {}

Resultado Recorrido::resultado(TipoEvento ev, char est, Estado anterior) const {
  return Resultado{ev, est, anterior, estado_};
}

Resultado Recorrido::procesar(Entrada e) {
  const Estado antes = estado_;

  switch (e) {
    // ---------------- Lluvia: no cambia el estado, solo la bandera ----------------
    case Entrada::LLUVIA_ON:
      if (mojado_) return resultado(TipoEvento::NINGUNO, '-', antes);
      mojado_ = true;
      if (estado_ != Estado::EN_BODEGA) lluviaRecorrido_ = true;
      return resultado(TipoEvento::LLUVIA_DETECTADA, '-', antes);

    case Entrada::LLUVIA_OFF:
      if (!mojado_) return resultado(TipoEvento::NINGUNO, '-', antes);
      mojado_ = false;  // lluviaRecorrido_ NO se borra: el carro sigue lento hasta el reingreso
      return resultado(TipoEvento::LLUVIA_CESO, '-', antes);

    // ---------------- Bodega (RFID) ----------------
    case Entrada::TARJETA_RECHAZADA:
      return resultado(TipoEvento::ACCESO_DENEGADO, '-', antes);

    case Entrada::TARJETA_AUTORIZADA:
      if (estado_ == Estado::EN_BODEGA) {
        numero_++;
        liberaciones_++;
        lluviaRecorrido_ = mojado_;  // si ya está mojado al salir, sale lento
        estado_ = Estado::SALIDA_AUTORIZADA;
        return resultado(TipoEvento::SALIDA, '-', antes);
      }
      if (estado_ == Estado::SALIDA_AUTORIZADA) {
        // El carro todavía está saliendo: una segunda lectura no cierra la ronda.
        return resultado(TipoEvento::IGNORADA, '-', antes);
      }
      // En cualquier otro punto de la ruta: reingreso (completo si ya entregó en B).
      entregasAlCerrar_ = entregasHechas();
      estado_ = Estado::EN_BODEGA;
      lluviaRecorrido_ = false;
      return resultado(TipoEvento::REINGRESO, '-', antes);

    case Entrada::CANCELAR:
      if (estado_ == Estado::EN_BODEGA) return resultado(TipoEvento::IGNORADA, '-', antes);
      entregasAlCerrar_ = entregasHechas();
      estado_ = Estado::EN_BODEGA;
      lluviaRecorrido_ = false;
      return resultado(TipoEvento::RECORRIDO_CANCELADO, '-', antes);

    // ---------------- Estación A ----------------
    case Entrada::CERCA_A:
      if (estado_ != Estado::SALIDA_AUTORIZADA) return resultado(TipoEvento::IGNORADA, 'A', antes);
      estado_ = Estado::APROXIMANDO_A;  // aquí también baja la barrera: el carro ya pasó
      return resultado(TipoEvento::APROXIMACION, 'A', antes);

    case Entrada::FOTOCELDA_A:
      // Se acepta también sin ultrasónico previo, por si este no alcanzó a ver el carro.
      if (estado_ != Estado::APROXIMANDO_A && estado_ != Estado::SALIDA_AUTORIZADA)
        return resultado(TipoEvento::IGNORADA, 'A', antes);
      estado_ = Estado::EN_ESTACION_A;
      return resultado(TipoEvento::LLEGADA, 'A', antes);

    case Entrada::BOTON_A:
      if (estado_ != Estado::EN_ESTACION_A) return resultado(TipoEvento::IGNORADA, 'A', antes);
      liberaciones_++;
      estado_ = Estado::ENTREGADO_A;
      return resultado(TipoEvento::ENTREGA, 'A', antes);

    // ---------------- Estación B ----------------
    case Entrada::CERCA_B:
      if (estado_ != Estado::ENTREGADO_A) return resultado(TipoEvento::IGNORADA, 'B', antes);
      estado_ = Estado::APROXIMANDO_B;
      return resultado(TipoEvento::APROXIMACION, 'B', antes);

    case Entrada::FOTOCELDA_B:
      if (estado_ != Estado::APROXIMANDO_B && estado_ != Estado::ENTREGADO_A)
        return resultado(TipoEvento::IGNORADA, 'B', antes);
      estado_ = Estado::EN_ESTACION_B;
      return resultado(TipoEvento::LLEGADA, 'B', antes);

    case Entrada::BOTON_B:
      if (estado_ != Estado::EN_ESTACION_B) return resultado(TipoEvento::IGNORADA, 'B', antes);
      liberaciones_++;
      estado_ = Estado::ENTREGADO_B;
      return resultado(TipoEvento::ENTREGA, 'B', antes);
  }
  return resultado(TipoEvento::NINGUNO, '-', antes);
}

uint8_t Recorrido::entregasHechas() const {
  switch (estado_) {
    case Estado::ENTREGADO_A:
    case Estado::APROXIMANDO_B:
    case Estado::EN_ESTACION_B:
      return 1;
    case Estado::ENTREGADO_B:
      return 2;
    default:
      return 0;
  }
}

uint8_t Recorrido::paquetesPendientes() const {
  // En la bodega el carro queda "cargado" con 2 paquetes para la siguiente ronda.
  if (estado_ == Estado::EN_BODEGA) return 2;
  return 2 - entregasHechas();
}

Led Recorrido::ledA() const {
  if (estado_ == Estado::EN_BODEGA) return Led::APAGADO;  // ninguna entrega en curso
  return entregasHechas() >= 1 ? Led::VERDE : Led::ROJO;
}

Led Recorrido::ledB() const {
  if (estado_ == Estado::EN_BODEGA) return Led::APAGADO;
  return entregasHechas() >= 2 ? Led::VERDE : Led::ROJO;
}

char Recorrido::estacionEsperada() const {
  switch (estado_) {
    case Estado::SALIDA_AUTORIZADA:
    case Estado::APROXIMANDO_A:
      return 'A';
    case Estado::ENTREGADO_A:
    case Estado::APROXIMANDO_B:
      return 'B';
    default:
      return '-';
  }
}

const char* nombreEstado(Estado e) {
  switch (e) {
    case Estado::EN_BODEGA: return "EN_BODEGA";
    case Estado::SALIDA_AUTORIZADA: return "SALIDA_AUTORIZADA";
    case Estado::APROXIMANDO_A: return "APROXIMANDO_A";
    case Estado::EN_ESTACION_A: return "EN_ESTACION_A";
    case Estado::ENTREGADO_A: return "ENTREGADO_A";
    case Estado::APROXIMANDO_B: return "APROXIMANDO_B";
    case Estado::EN_ESTACION_B: return "EN_ESTACION_B";
    case Estado::ENTREGADO_B: return "ENTREGADO_B";
  }
  return "?";
}

const char* nombreEvento(TipoEvento e) {
  switch (e) {
    case TipoEvento::NINGUNO: return "NINGUNO";
    case TipoEvento::SALIDA: return "SALIDA";
    case TipoEvento::REINGRESO: return "REINGRESO";
    case TipoEvento::ACCESO_DENEGADO: return "ACCESO_DENEGADO";
    case TipoEvento::APROXIMACION: return "APROXIMACION";
    case TipoEvento::LLEGADA: return "LLEGADA";
    case TipoEvento::ENTREGA: return "ENTREGA";
    case TipoEvento::LLUVIA_DETECTADA: return "LLUVIA_DETECTADA";
    case TipoEvento::LLUVIA_CESO: return "LLUVIA_CESO";
    case TipoEvento::RECORRIDO_CANCELADO: return "RECORRIDO_CANCELADO";
    case TipoEvento::IGNORADA: return "IGNORADA";
  }
  return "?";
}
