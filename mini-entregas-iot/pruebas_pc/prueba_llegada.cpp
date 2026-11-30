// Pruebas del detector de permanencia (llegada con el ultrasónico) en el PC, sin ESP32.
// Compilar y correr desde la carpeta mini-entregas-iot:
//   g++ -std=c++17 -I lib/llegada/src pruebas_pc/prueba_llegada.cpp lib/llegada/src/Llegada.cpp -o prueba_llegada && ./prueba_llegada
// Los tiempos imitan al firmware: una lectura del ultrasónico cada 60 ms, T = 500 ms, 2 fallidas toleradas.
#include <cstdio>

#include "Llegada.h"

static int fallas = 0, total = 0;

#define VERIFICAR(cond)                                                \
  do {                                                                 \
    total++;                                                           \
    if (!(cond)) {                                                     \
      fallas++;                                                        \
      std::printf("  FALLA linea %d: %s\n", __LINE__, #cond);          \
    }                                                                  \
  } while (0)

static const uint32_t T = 500, PASO = 60;

static void carroDetenido() {
  std::printf("Carro detenido frente al sensor: llega una sola vez al cumplir T\n");
  DetectorPermanencia d(T, 2);
  VERIFICAR(d.actualizar(true, 1000) == Permanencia::EMPIEZA);
  int llegadas = 0;
  uint32_t tLlegada = 0;
  for (uint32_t t = 1000 + PASO; t <= 3000; t += PASO) {
    Permanencia p = d.actualizar(true, t);
    if (p == Permanencia::LLEGO) {
      llegadas++;
      tLlegada = t;
    } else if (llegadas == 0) {
      VERIFICAR(p == Permanencia::SIGUE);
    } else {
      VERIFICAR(p == Permanencia::NADA);  // después de llegar no repite
    }
  }
  VERIFICAR(llegadas == 1);
  VERIFICAR(tLlegada >= 1000 + T && tLlegada < 1000 + T + PASO);  // a la primera lectura que cumple T
}

static void carroPasando() {
  std::printf("Carro que pasa sin detenerse (300 ms frente al sensor): no llega\n");
  DetectorPermanencia d(T, 2);
  uint32_t t = 0;
  for (; t <= 300; t += PASO) VERIFICAR(d.actualizar(true, t) != Permanencia::LLEGO);
  VERIFICAR(d.actualizar(false, t) == Permanencia::FALLA_TOLERADA);
  VERIFICAR(d.actualizar(false, t += PASO) == Permanencia::FALLA_TOLERADA);
  VERIFICAR(d.actualizar(false, t += PASO) == Permanencia::SE_FUE);
  VERIFICAR(!d.contando());
  for (int i = 0; i < 20; i++) VERIFICAR(d.actualizar(false, t += PASO) == Permanencia::NADA);
}

static void fallidaSueltaNoReinicia() {
  std::printf("Una lectura fallida suelta no reinicia la espera\n");
  DetectorPermanencia d(T, 2);
  VERIFICAR(d.actualizar(true, 0) == Permanencia::EMPIEZA);
  VERIFICAR(d.actualizar(true, 60) == Permanencia::SIGUE);
  VERIFICAR(d.actualizar(false, 120) == Permanencia::FALLA_TOLERADA);
  VERIFICAR(d.fallidasSeguidas() == 1);
  VERIFICAR(d.actualizar(true, 180) == Permanencia::SIGUE);
  VERIFICAR(d.fallidasSeguidas() == 0);  // una lectura buena borra las fallidas
  VERIFICAR(d.actualizar(false, 240) == Permanencia::FALLA_TOLERADA);
  VERIFICAR(d.actualizar(false, 300) == Permanencia::FALLA_TOLERADA);  // 2 seguidas: todavía se tolera
  VERIFICAR(d.actualizar(true, 360) == Permanencia::SIGUE);
  VERIFICAR(d.msAcumulados(360) == 360);  // el tiempo cuenta desde la primera lectura, sin pausas
  VERIFICAR(d.actualizar(true, 420) == Permanencia::SIGUE);
  VERIFICAR(d.actualizar(true, 480) == Permanencia::SIGUE);
  VERIFICAR(d.actualizar(true, 540) == Permanencia::LLEGO);
}

static void noLlegaEnUnaFallida() {
  std::printf("Si T se cumple durante una lectura fallida, se espera a la siguiente cerca\n");
  DetectorPermanencia d(T, 2);
  VERIFICAR(d.actualizar(true, 0) == Permanencia::EMPIEZA);
  VERIFICAR(d.actualizar(false, 600) == Permanencia::FALLA_TOLERADA);  // T cumplido, pero sin carro a la vista
  VERIFICAR(d.actualizar(true, 660) == Permanencia::LLEGO);
}

static void seVaYVuelve() {
  std::printf("Si se va (3 fallidas) y vuelve, el tiempo empieza de nuevo\n");
  DetectorPermanencia d(T, 2);
  VERIFICAR(d.actualizar(true, 0) == Permanencia::EMPIEZA);
  VERIFICAR(d.actualizar(true, 400) == Permanencia::SIGUE);
  VERIFICAR(d.actualizar(false, 460) == Permanencia::FALLA_TOLERADA);
  VERIFICAR(d.actualizar(false, 520) == Permanencia::FALLA_TOLERADA);
  VERIFICAR(d.actualizar(false, 580) == Permanencia::SE_FUE);
  VERIFICAR(d.actualizar(true, 640) == Permanencia::EMPIEZA);  // cuenta otra vez desde 640
  VERIFICAR(d.actualizar(true, 1100) == Permanencia::SIGUE);   // 460 ms: todavía no
  VERIFICAR(d.actualizar(true, 1140) == Permanencia::LLEGO);   // 500 ms
}

static void sinTolerancia() {
  std::printf("Con 0 fallidas toleradas, una sola lectura mala reinicia\n");
  DetectorPermanencia d(T, 0);
  VERIFICAR(d.actualizar(true, 0) == Permanencia::EMPIEZA);
  VERIFICAR(d.actualizar(false, 60) == Permanencia::SE_FUE);
  VERIFICAR(d.actualizar(true, 120) == Permanencia::EMPIEZA);
}

static void reiniciarPermiteOtraLlegada() {
  std::printf("reiniciar() (cambio de estado) permite una nueva llegada\n");
  DetectorPermanencia d(T, 2);
  d.actualizar(true, 0);
  VERIFICAR(d.actualizar(true, 500) == Permanencia::LLEGO);
  VERIFICAR(d.actualizar(true, 560) == Permanencia::NADA);
  d.reiniciar();
  VERIFICAR(!d.contando() && d.fallidasSeguidas() == 0 && d.msAcumulados(600) == 0);
  VERIFICAR(d.actualizar(true, 600) == Permanencia::EMPIEZA);
  VERIFICAR(d.actualizar(true, 1100) == Permanencia::LLEGO);
}

static void tiempoCero() {
  std::printf("T = 0: llega con la primera lectura cerca\n");
  DetectorPermanencia d(0, 2);
  VERIFICAR(d.actualizar(false, 0) == Permanencia::NADA);
  VERIFICAR(d.actualizar(true, 60) == Permanencia::LLEGO);
}

static void desbordeDeMillis() {
  std::printf("millis() se desborda (~49 días) en medio del conteo\n");
  DetectorPermanencia d(T, 2);
  uint32_t inicio = 0xFFFFFF00u;  // 256 ms antes del desborde
  VERIFICAR(d.actualizar(true, inicio) == Permanencia::EMPIEZA);
  VERIFICAR(d.actualizar(true, inicio + 200) == Permanencia::SIGUE);
  VERIFICAR(d.actualizar(true, inicio + 499) == Permanencia::SIGUE);  // ya desbordó
  VERIFICAR(d.actualizar(true, inicio + 500) == Permanencia::LLEGO);
}

int main() {
  carroDetenido();
  carroPasando();
  fallidaSueltaNoReinicia();
  noLlegaEnUnaFallida();
  seVaYVuelve();
  sinTolerancia();
  reiniciarPermiteOtraLlegada();
  tiempoCero();
  desbordeDeMillis();
  std::printf("\n%d/%d pruebas OK\n", total - fallas, total);
  return fallas == 0 ? 0 : 1;
}
