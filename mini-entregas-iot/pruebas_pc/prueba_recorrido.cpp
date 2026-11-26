// Pruebas de la máquina del recorrido en el PC (sin ESP32).
// Compilar y correr desde la carpeta mini-entregas-iot:
//   g++ -std=c++17 -I lib/recorrido/src pruebas_pc/prueba_recorrido.cpp lib/recorrido/src/Recorrido.cpp -o prueba && ./prueba
#include <cstdio>
#include "Recorrido.h"

static int fallas = 0, total = 0;

#define VERIFICAR(cond)                                                \
  do {                                                                 \
    total++;                                                           \
    if (!(cond)) {                                                     \
      fallas++;                                                        \
      std::printf("  FALLA linea %d: %s\n", __LINE__, #cond);          \
    }                                                                  \
  } while (0)

static void rondaCompleta() {
  std::printf("Ronda completa en orden\n");
  Recorrido r;
  VERIFICAR(r.estado() == Estado::EN_BODEGA);
  VERIFICAR(r.paquetesPendientes() == 2);
  VERIFICAR(r.ledA() == Led::APAGADO && r.ledB() == Led::APAGADO);
  VERIFICAR(!r.barreraArriba());

  Resultado x = r.procesar(Entrada::TARJETA_AUTORIZADA);
  VERIFICAR(x.evento == TipoEvento::SALIDA && x.cambioEstado());
  VERIFICAR(r.barreraArriba());
  VERIFICAR(r.liberaciones() == 1);
  VERIFICAR(r.numeroRecorrido() == 1);
  VERIFICAR(r.ledA() == Led::ROJO && r.ledB() == Led::ROJO);
  VERIFICAR(r.estacionEsperada() == 'A');

  VERIFICAR(r.procesar(Entrada::CERCA_A).evento == TipoEvento::APROXIMACION);
  VERIFICAR(!r.barreraArriba());  // la barrera baja cuando el carro ya va hacia A
  VERIFICAR(r.procesar(Entrada::FOTOCELDA_A).evento == TipoEvento::LLEGADA);
  VERIFICAR(r.liberaciones() == 1);  // llegar no libera: hay que confirmar
  VERIFICAR(r.procesar(Entrada::BOTON_A).evento == TipoEvento::ENTREGA);
  VERIFICAR(r.liberaciones() == 2);
  VERIFICAR(r.paquetesPendientes() == 1);
  VERIFICAR(r.ledA() == Led::VERDE && r.ledB() == Led::ROJO);
  VERIFICAR(r.estacionEsperada() == 'B');

  VERIFICAR(r.procesar(Entrada::CERCA_B).evento == TipoEvento::APROXIMACION);
  VERIFICAR(r.procesar(Entrada::FOTOCELDA_B).evento == TipoEvento::LLEGADA);
  VERIFICAR(r.procesar(Entrada::BOTON_B).evento == TipoEvento::ENTREGA);
  VERIFICAR(r.liberaciones() == 3);
  VERIFICAR(r.paquetesPendientes() == 0);
  VERIFICAR(r.ledB() == Led::VERDE);
  VERIFICAR(!r.barreraArriba());  // al volver, la barrera está abajo

  x = r.procesar(Entrada::TARJETA_AUTORIZADA);
  VERIFICAR(x.evento == TipoEvento::REINGRESO);
  VERIFICAR(r.estado() == Estado::EN_BODEGA);
  VERIFICAR(r.entregasUltimoReingreso() == 2);
  VERIFICAR(r.liberaciones() == 3);  // el reingreso NO libera: el carro se queda quieto
  VERIFICAR(r.paquetesPendientes() == 2);

  r.procesar(Entrada::TARJETA_AUTORIZADA);
  VERIFICAR(r.numeroRecorrido() == 2 && r.liberaciones() == 4);
}

static void entradasFueraDeOrden() {
  std::printf("Entradas fuera de orden se ignoran\n");
  Recorrido r;
  VERIFICAR(r.procesar(Entrada::BOTON_A).evento == TipoEvento::IGNORADA);
  VERIFICAR(r.procesar(Entrada::CERCA_A).evento == TipoEvento::IGNORADA);
  VERIFICAR(r.procesar(Entrada::CANCELAR).evento == TipoEvento::IGNORADA);
  VERIFICAR(r.estado() == Estado::EN_BODEGA);

  r.procesar(Entrada::TARJETA_AUTORIZADA);
  VERIFICAR(r.procesar(Entrada::TARJETA_AUTORIZADA).evento == TipoEvento::IGNORADA);  // doble lectura al salir
  VERIFICAR(r.procesar(Entrada::CERCA_B).evento == TipoEvento::IGNORADA);
  VERIFICAR(r.procesar(Entrada::BOTON_A).evento == TipoEvento::IGNORADA);  // aún no llega a A
  r.procesar(Entrada::CERCA_A);
  VERIFICAR(r.procesar(Entrada::CERCA_A).evento == TipoEvento::IGNORADA);  // repetido
  VERIFICAR(r.procesar(Entrada::BOTON_A).evento == TipoEvento::IGNORADA);  // sin fotocelda
  VERIFICAR(r.liberaciones() == 1);
  VERIFICAR(r.procesar(Entrada::TARJETA_RECHAZADA).evento == TipoEvento::ACCESO_DENEGADO);
  VERIFICAR(r.estado() == Estado::APROXIMANDO_A);
}

static void fotoceldaSinUltrasonico() {
  std::printf("Fotocelda sin ultrasonico previo\n");
  Recorrido r;
  r.procesar(Entrada::TARJETA_AUTORIZADA);
  VERIFICAR(r.procesar(Entrada::FOTOCELDA_A).evento == TipoEvento::LLEGADA);
  VERIFICAR(r.estado() == Estado::EN_ESTACION_A);
  r.procesar(Entrada::BOTON_A);
  VERIFICAR(r.procesar(Entrada::FOTOCELDA_B).evento == TipoEvento::LLEGADA);
  VERIFICAR(r.estado() == Estado::EN_ESTACION_B);
}

static void reingresoIncompletoYCancelar() {
  std::printf("Reingreso incompleto y cancelacion\n");
  Recorrido r;
  r.procesar(Entrada::TARJETA_AUTORIZADA);
  r.procesar(Entrada::CERCA_A);
  r.procesar(Entrada::FOTOCELDA_A);
  r.procesar(Entrada::BOTON_A);
  VERIFICAR(r.procesar(Entrada::TARJETA_AUTORIZADA).evento == TipoEvento::REINGRESO);
  VERIFICAR(r.entregasUltimoReingreso() == 1);

  r.procesar(Entrada::TARJETA_AUTORIZADA);
  r.procesar(Entrada::CERCA_A);
  VERIFICAR(r.procesar(Entrada::CANCELAR).evento == TipoEvento::RECORRIDO_CANCELADO);
  VERIFICAR(r.estado() == Estado::EN_BODEGA);
  VERIFICAR(r.ledA() == Led::APAGADO);
}

static void lluvia() {
  std::printf("Lluvia\n");
  Recorrido r;
  VERIFICAR(r.procesar(Entrada::LLUVIA_OFF).evento == TipoEvento::NINGUNO);  // ya estaba seco
  VERIFICAR(r.procesar(Entrada::LLUVIA_ON).evento == TipoEvento::LLUVIA_DETECTADA);
  VERIFICAR(r.procesar(Entrada::LLUVIA_ON).evento == TipoEvento::NINGUNO);  // sin repetidos
  VERIFICAR(r.mojadoAhora() && !r.lluviaEnRecorrido());  // en bodega no hay ronda
  r.procesar(Entrada::TARJETA_AUTORIZADA);
  VERIFICAR(r.lluviaEnRecorrido());  // sale con la pista mojada
  r.procesar(Entrada::LLUVIA_OFF);
  VERIFICAR(!r.mojadoAhora() && r.lluviaEnRecorrido());  // sigue lento hasta volver
  r.procesar(Entrada::CERCA_A);
  r.procesar(Entrada::TARJETA_AUTORIZADA);  // reingreso
  VERIFICAR(!r.lluviaEnRecorrido());

  r.procesar(Entrada::TARJETA_AUTORIZADA);
  VERIFICAR(!r.lluviaEnRecorrido());
  r.procesar(Entrada::LLUVIA_ON);  // empieza a llover en ruta
  VERIFICAR(r.lluviaEnRecorrido());
  VERIFICAR(r.estado() == Estado::SALIDA_AUTORIZADA);  // la lluvia no cambia el estado
}

int main() {
  rondaCompleta();
  entradasFueraDeOrden();
  fotoceldaSinUltrasonico();
  reingresoIncompletoYCancelar();
  lluvia();
  std::printf("\n%d de %d verificaciones correctas%s\n", total - fallas, total,
              fallas ? "  <-- HAY FALLAS" : "  OK");
  return fallas ? 1 : 0;
}
