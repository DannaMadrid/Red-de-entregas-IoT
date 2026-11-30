#include "Llegada.h"

DetectorPermanencia::DetectorPermanencia(uint32_t tiempoMinimoMs, uint8_t fallidasToleradas)
    : tiempoMinimoMs_(tiempoMinimoMs), fallidasToleradas_(fallidasToleradas) {}

void DetectorPermanencia::reiniciar() {
  contando_ = false;
  llego_ = false;
  desde_ = 0;
  fallidas_ = 0;
}

Permanencia DetectorPermanencia::actualizar(bool cerca, uint32_t ahoraMs) {
  if (llego_) return Permanencia::NADA;  // ya se informó; hasta reiniciar() no vuelve a llegar

  if (cerca) {
    fallidas_ = 0;
    bool recienEmpieza = !contando_;
    if (recienEmpieza) {
      contando_ = true;
      desde_ = ahoraMs;
    }
    if (ahoraMs - desde_ >= tiempoMinimoMs_) {
      llego_ = true;
      return Permanencia::LLEGO;
    }
    return recienEmpieza ? Permanencia::EMPIEZA : Permanencia::SIGUE;
  }

  if (!contando_) return Permanencia::NADA;
  fallidas_++;
  if (fallidas_ > fallidasToleradas_) {
    contando_ = false;
    fallidas_ = 0;
    return Permanencia::SE_FUE;
  }
  return Permanencia::FALLA_TOLERADA;
}

const char* nombrePermanencia(Permanencia p) {
  switch (p) {
    case Permanencia::NADA: return "NADA";
    case Permanencia::EMPIEZA: return "EMPIEZA";
    case Permanencia::SIGUE: return "SIGUE";
    case Permanencia::FALLA_TOLERADA: return "FALLA_TOLERADA";
    case Permanencia::SE_FUE: return "SE_FUE";
    case Permanencia::LLEGO: return "LLEGO";
  }
  return "?";
}
