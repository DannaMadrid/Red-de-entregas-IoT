// Pruebas de la cola de eventos y del JSON del enlace en el PC (sin ESP32).
// Compilar y correr desde la carpeta mini-entregas-iot:
//   g++ -std=c++17 -I lib/enlace/src -I lib/recorrido/src pruebas_pc/prueba_enlace.cpp lib/enlace/src/Enlace.cpp lib/recorrido/src/Recorrido.cpp -o prueba_enlace && ./prueba_enlace
// Con un argumento (ruta) además guarda un JSON de ejemplo para que el
// servidor de backend/ lo valide (ver backend/README.md).
#include <cmath>
#include <cstdio>
#include <cstring>

#include "Enlace.h"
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

static bool contiene(const char* texto, const char* parte) { return std::strstr(texto, parte) != nullptr; }

static FotoEnlace fotoEjemplo() {
  FotoEnlace f{};
  f.estado = nombreEstado(Estado::APROXIMANDO_A);
  f.recorrido = 3;
  f.paquetes = 2;
  f.liberaciones = 4;
  f.mojado = false;
  f.lluviaRecorrido = true;
  f.hayTemperatura = true;
  f.temperatura = 24.25f;
  f.alarma = false;
  return f;
}

static void colaBasica() {
  std::printf("Cola: seq, orden y confirmación\n");
  ColaEventos c;
  VERIFICAR(c.pendientes() == 0 && c.ultimoSeq() == 0);
  VERIFICAR(c.agregar(10, "SALIDA", '-', "EN_BODEGA", "SALIDA_AUTORIZADA", nullptr) == 1);
  VERIFICAR(c.agregar(20, "APROXIMACION", 'A', "SALIDA_AUTORIZADA", "APROXIMANDO_A", "") == 2);
  VERIFICAR(c.agregar(30, "LLEGADA", 'A', "APROXIMANDO_A", "EN_ESTACION_A", nullptr) == 3);
  VERIFICAR(c.pendientes() == 3 && c.ultimoSeq() == 3);
  VERIFICAR(c.pendiente(0).seq == 1 && c.pendiente(2).seq == 3);

  c.confirmar(0);  // ack viejo: no borra nada
  VERIFICAR(c.pendientes() == 3);
  c.confirmar(2);
  VERIFICAR(c.pendientes() == 1 && c.pendiente(0).seq == 3);
  c.confirmar(2);  // mismo ack repetido (respuesta duplicada): nada cambia
  VERIFICAR(c.pendientes() == 1);
  c.confirmar(99);  // ack mayor que todo: vacía
  VERIFICAR(c.pendientes() == 0);
  VERIFICAR(c.agregar(40, "ENTREGA", 'A', "EN_ESTACION_A", "ENTREGADO_A", nullptr) == 4);  // el seq sigue
}

static void colaLlena() {
  std::printf("Cola llena: se pierde el más viejo y se cuenta\n");
  ColaEventos c;
  for (size_t i = 0; i < ColaEventos::CAPACIDAD + 5; i++) c.agregar(i, "X", '-', nullptr, nullptr, nullptr);
  VERIFICAR(c.pendientes() == ColaEventos::CAPACIDAD);
  VERIFICAR(c.perdidos() == 5);
  VERIFICAR(c.pendiente(0).seq == 6);
  VERIFICAR(c.pendiente(ColaEventos::CAPACIDAD - 1).seq == ColaEventos::CAPACIDAD + 5);
  // Después de vaciar, la cola circular sigue funcionando bien.
  c.confirmar(c.ultimoSeq());
  VERIFICAR(c.pendientes() == 0);
  c.agregar(1, "Y", '-', nullptr, nullptr, nullptr);
  VERIFICAR(c.pendientes() == 1 && c.pendiente(0).seq == ColaEventos::CAPACIDAD + 6);
}

static void detalleLargoSeCorta() {
  std::printf("Detalle largo: se corta sin desbordar\n");
  ColaEventos c;
  char largo[200];
  std::memset(largo, 'z', sizeof(largo) - 1);
  largo[sizeof(largo) - 1] = '\0';
  c.agregar(1, "TEMP_ALTA", '-', nullptr, nullptr, largo);
  VERIFICAR(std::strlen(c.pendiente(0).detalle) == sizeof(c.pendiente(0).detalle) - 1);
}

static void jsonSync() {
  std::printf("JSON del sync\n");
  ColaEventos c;
  c.agregar(527749, nombreEvento(TipoEvento::SALIDA), '-', nombreEstado(Estado::EN_BODEGA),
            nombreEstado(Estado::SALIDA_AUTORIZADA), nullptr);
  c.agregar(530000, "TEMP_ALTA", '-', nullptr, nullptr, "temp=31.0C \"calor\"\n");
  char buf[1024];
  size_t n = armarSync(buf, sizeof(buf), "a1b2c3d4", fotoEjemplo(), c, 8);
  VERIFICAR(n > 0 && n == std::strlen(buf));
  VERIFICAR(contiene(buf, "{\"boot\":\"a1b2c3d4\",\"estado\":\"APROXIMANDO_A\","));
  VERIFICAR(contiene(buf, "\"liberaciones\":4,"));
  VERIFICAR(contiene(buf, "\"lluvia_recorrido\":true,"));
  VERIFICAR(contiene(buf, "\"temperatura\":24.2,") || contiene(buf, "\"temperatura\":24.3,"));
  VERIFICAR(contiene(buf, "{\"seq\":1,\"t_ms\":527749,\"tipo\":\"SALIDA\",\"estacion\":\"-\","
                          "\"anterior\":\"EN_BODEGA\",\"nuevo\":\"SALIDA_AUTORIZADA\"}"));
  // Sin anterior/nuevo no se escriben; comillas y salto de línea escapados.
  VERIFICAR(contiene(buf, "{\"seq\":2,\"t_ms\":530000,\"tipo\":\"TEMP_ALTA\",\"estacion\":\"-\","
                          "\"detalle\":\"temp=31.0C \\\"calor\\\" \"}"));
  VERIFICAR(buf[n - 1] == '}');
}

static void jsonSinTemperaturaNiEventos() {
  std::printf("JSON sin temperatura (NAN -> null) y sin eventos\n");
  ColaEventos c;
  FotoEnlace f = fotoEjemplo();
  f.temperatura = NAN;
  char buf[512];
  VERIFICAR(armarSync(buf, sizeof(buf), "b", f, c, 8) > 0);
  VERIFICAR(contiene(buf, "\"temperatura\":null,"));
  VERIFICAR(contiene(buf, "\"eventos\":[]}"));
  f.hayTemperatura = false;
  f.temperatura = 20.0f;
  armarSync(buf, sizeof(buf), "b", f, c, 8);
  VERIFICAR(contiene(buf, "\"temperatura\":null,"));
}

static void jsonLimitaEventos() {
  std::printf("JSON: como máximo maxEventos por envío, los más viejos primero\n");
  ColaEventos c;
  for (int i = 0; i < 12; i++) c.agregar(i, "X", '-', nullptr, nullptr, nullptr);
  char buf[2048];
  armarSync(buf, sizeof(buf), "b", fotoEjemplo(), c, 8);
  VERIFICAR(contiene(buf, "\"seq\":1,") && contiene(buf, "\"seq\":8,"));
  VERIFICAR(!contiene(buf, "\"seq\":9,"));
}

static void jsonNoCabe() {
  std::printf("JSON que no cabe: devuelve 0 y no deja basura\n");
  ColaEventos c;
  c.agregar(1, "SALIDA", '-', "EN_BODEGA", "SALIDA_AUTORIZADA", nullptr);
  char buf[60];
  VERIFICAR(armarSync(buf, sizeof(buf), "a1b2c3d4", fotoEjemplo(), c, 8) == 0);
  VERIFICAR(buf[0] == '\0');
  VERIFICAR(armarSync(nullptr, 100, "b", fotoEjemplo(), c, 8) == 0);
}

static void ack() {
  std::printf("Lectura del ack\n");
  uint32_t a = 999;
  VERIFICAR(leerAck("{\"ack\":17}", a) && a == 17);
  VERIFICAR(leerAck("{ \"ack\" : 0 }", a) && a == 0);
  VERIFICAR(leerAck("{\"otro\":1,\"ack\":4294967295}", a) && a == 4294967295u);
  a = 5;
  VERIFICAR(!leerAck("{\"error\":\"estado desconocido\"}", a) && a == 5);
  VERIFICAR(!leerAck("{\"ack\":\"x\"}", a));
  VERIFICAR(!leerAck("{\"ack\":-1}", a));
  VERIFICAR(!leerAck("{\"ack\":99999999999}", a));
  VERIFICAR(!leerAck("", a));
  VERIFICAR(!leerAck(nullptr, a));
}

static void urlServidor() {
  std::printf("URL del servidor desde lo que escribe el operario\n");
  char u[96] = "SIN_TOCAR";
  VERIFICAR(armarUrlServidor("192.168.43.25", u, sizeof(u)) &&
            std::strcmp(u, "http://192.168.43.25:3000/api/esp32/sync") == 0);
  VERIFICAR(armarUrlServidor("  10.0.0.7:3001  ", u, sizeof(u)) &&
            std::strcmp(u, "http://10.0.0.7:3001/api/esp32/sync") == 0);
  VERIFICAR(armarUrlServidor("http://192.168.137.1:3000/api/esp32/sync", u, sizeof(u)) &&
            std::strcmp(u, "http://192.168.137.1:3000/api/esp32/sync") == 0);
  std::strcpy(u, "SIN_TOCAR");
  const char* malas[] = {"", "192.168.1", "192.168.1.256", "192.168.1.5.6", "192.168.1.x", "192.168.1.5:0",
                         "192.168.1.5:70000", "192.168.1.5:", "1922.168.1.5", "laptop.local", "https://x",
                         "http://", "http://con espacio", "192.168.1.5 basura"};
  for (const char* m : malas) VERIFICAR(!armarUrlServidor(m, u, sizeof(u)));
  VERIFICAR(std::strcmp(u, "SIN_TOCAR") == 0);  // si falla, no deja una URL a medias
  char chico[10];
  VERIFICAR(!armarUrlServidor("192.168.43.25", chico, sizeof(chico)));
}

static void comandosRed() {
  std::printf("Comandos de red por Serial\n");
  char v[70];
  VERIFICAR(interpretarComandoRed("#servidor 192.168.43.25", v, sizeof(v)) == ComandoRed::SERVIDOR &&
            std::strcmp(v, "192.168.43.25") == 0);
  VERIFICAR(interpretarComandoRed("#wifi Galaxy A36 de Danna  ", v, sizeof(v)) == ComandoRed::WIFI &&
            std::strcmp(v, "Galaxy A36 de Danna") == 0);  // nombres con espacios
  VERIFICAR(interpretarComandoRed("#clave a b[c", v, sizeof(v)) == ComandoRed::CLAVE && std::strcmp(v, "a b[c") == 0);
  VERIFICAR(interpretarComandoRed("#red", v, sizeof(v)) == ComandoRed::VER);
  VERIFICAR(interpretarComandoRed("#olvidar", v, sizeof(v)) == ComandoRed::OLVIDAR);
  VERIFICAR(interpretarComandoRed("t", v, sizeof(v)) == ComandoRed::NINGUNO);
  VERIFICAR(interpretarComandoRed("#servidor", v, sizeof(v)) == ComandoRed::INVALIDO);   // falta el valor
  VERIFICAR(interpretarComandoRed("#servidor   ", v, sizeof(v)) == ComandoRed::INVALIDO);
  VERIFICAR(interpretarComandoRed("#redes", v, sizeof(v)) == ComandoRed::INVALIDO);      // no es #red
  VERIFICAR(interpretarComandoRed("#red algo", v, sizeof(v)) == ComandoRed::INVALIDO);
  VERIFICAR(interpretarComandoRed("#nada", v, sizeof(v)) == ComandoRed::INVALIDO);
  char chico[4];
  VERIFICAR(interpretarComandoRed("#wifi nombre largo", chico, sizeof(chico)) == ComandoRed::INVALIDO);
}

static void guardarEjemplo(const char* ruta) {
  ColaEventos c;
  c.agregar(1000, nombreEvento(TipoEvento::SALIDA), '-', nombreEstado(Estado::EN_BODEGA),
            nombreEstado(Estado::SALIDA_AUTORIZADA), nullptr);
  c.agregar(2000, nombreEvento(TipoEvento::APROXIMACION), 'A', nombreEstado(Estado::SALIDA_AUTORIZADA),
            nombreEstado(Estado::APROXIMANDO_A), nullptr);
  c.agregar(3000, "TEMP_ALTA", '-', nullptr, nullptr, "temp=31.0C");
  char buf[2048];
  armarSync(buf, sizeof(buf), "a1b2c3d4", fotoEjemplo(), c, 8);
  FILE* f = std::fopen(ruta, "w");
  if (f) {
    std::fputs(buf, f);
    std::fclose(f);
    std::printf("JSON de ejemplo guardado en %s\n", ruta);
  }
}

int main(int argc, char** argv) {
  colaBasica();
  colaLlena();
  detalleLargoSeCorta();
  jsonSync();
  jsonSinTemperaturaNiEventos();
  jsonLimitaEventos();
  jsonNoCabe();
  ack();
  urlServidor();
  comandosRed();
  if (argc > 1) guardarEjemplo(argv[1]);
  std::printf("\n%d/%d verificaciones OK\n", total - fallas, total);
  return fallas == 0 ? 0 : 1;
}
