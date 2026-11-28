"""Pruebas de FuenteServidor (comunicacion/fuente_servidor.py), sin
robot, sin cámara y sin el servidor de Node: la red se reemplaza por una
función o por un servidor HTTP mínimo de Python en un puerto libre.

Correr desde visionRobot1:
    .venv\\Scripts\\python.exe -m unittest pruebas.test_fuente_servidor -v
"""

import json
import threading
import time
import unittest
from unittest import mock

import config
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from comunicacion.fuente_servidor import FuenteServidor, interpretar_respuesta
from control.contratos import ResultadoLinea, ResultadoSenales
from control.estados import PARE, REANUDAR
from control.estados_sistema import ESPERA_SISTEMA, MaquinaEstadosSistema
from control.sistema import DETENERSE, LENTO, NORMAL, EstadoSistema, crear_fuente

VALIDA = {"conectado": True, "orden": "LENTO", "liberaciones": 2, "estado": "APROXIMANDO_A"}


class RelojFalso:
    def __init__(self):
        self.t = 100.0

    def __call__(self):
        return self.t


class PruebasInterpretar(unittest.TestCase):
    def test_respuesta_valida(self):
        self.assertEqual(interpretar_respuesta(VALIDA),
            EstadoSistema(conectado=True, orden=LENTO, liberaciones=2, estado="APROXIMANDO_A"))

    def test_respuestas_invalidas(self):
        malas = [
            None, [], "texto",
            {**VALIDA, "conectado": "si"},
            {**VALIDA, "orden": "CORRER"},
            {**VALIDA, "liberaciones": -1},
            {**VALIDA, "liberaciones": 1.5},
            {**VALIDA, "liberaciones": True},
            {**VALIDA, "estado": ""},
            {k: v for k, v in VALIDA.items() if k != "orden"},
        ]
        for mala in malas:
            with self.subTest(mala=mala), self.assertRaises(ValueError):
                interpretar_respuesta(mala)


class PruebasFuenteSinRed(unittest.TestCase):
    """La red es una función de la prueba y el tiempo un reloj falso."""

    def setUp(self):
        self.reloj = RelojFalso()
        self.respuesta = dict(VALIDA)
        self.falla = None
        self.fuente = FuenteServidor("http://x:3000/", consultar=self._consultar, reloj=self.reloj,
            sin_respuesta=1.0, iniciar=False)

    def _consultar(self):
        if self.falla:
            raise self.falla
        return self.respuesta

    def test_url_del_contrato(self):
        self.assertEqual(self.fuente.url, "http://x:3000/api/robot/estado")

    def test_antes_de_la_primera_respuesta_no_hay_conexion(self):
        self.assertEqual(self.fuente.obtener(), EstadoSistema(conectado=False, estado="SIN_SERVIDOR"))

    def test_respuesta_buena_se_entrega_tal_cual(self):
        self.assertTrue(self.fuente.consultar_una_vez())
        self.assertEqual(self.fuente.obtener(), interpretar_respuesta(VALIDA))

    def test_fallos_cortos_mantienen_la_ultima_respuesta(self):
        self.fuente.consultar_una_vez()
        self.falla = OSError("timeout")
        self.reloj.t += 0.9
        self.assertFalse(self.fuente.consultar_una_vez())
        self.assertTrue(self.fuente.obtener().conectado)

    def test_sin_respuesta_mas_de_un_segundo_pasa_a_modo_degradado(self):
        self.respuesta = {**VALIDA, "orden": DETENERSE, "estado": "EN_ESTACION_A", "liberaciones": 1}
        self.fuente.consultar_una_vez()
        self.falla = OSError("servidor caído")
        self.reloj.t += 1.01
        self.fuente.consultar_una_vez()
        self.assertEqual(self.fuente.obtener(),
            EstadoSistema(conectado=False, orden=NORMAL, liberaciones=1, estado="EN_ESTACION_A"))
        # Vuelve el servidor: vuelve la conexión.
        self.falla = None
        self.fuente.consultar_una_vez()
        self.assertTrue(self.fuente.obtener().conectado)

    def test_respuesta_rara_cuenta_como_fallo(self):
        self.fuente.consultar_una_vez()
        self.respuesta = {"hola": 1}
        self.reloj.t += 1.01
        self.assertFalse(self.fuente.consultar_una_vez())
        self.assertFalse(self.fuente.obtener().conectado)

    def test_el_servidor_puede_informar_que_el_esp32_no_esta(self):
        self.respuesta = {"conectado": False, "orden": "NORMAL", "liberaciones": 0, "estado": "SIN_ESP32"}
        self.fuente.consultar_una_vez()
        self.assertFalse(self.fuente.obtener().conectado)

    def test_crear_fuente_servidor(self):
        fuente = crear_fuente("servidor", "http://127.0.0.1:9")
        try:
            self.assertIsInstance(fuente, FuenteServidor)
            self.assertEqual(fuente.url, "http://127.0.0.1:9/api/robot/estado")
        finally:
            fuente.cerrar()


class PruebasMaquinaConServidor(unittest.TestCase):
    """La máquina del robot obedece a lo que dice el servidor."""

    LINEA = ResultadoLinea(error=0.0, angulo=0.0, confianza=4, valida=True)
    PARE_CERCA = ResultadoSenales(senal="PARE", en_disparo=True)
    NADA = ResultadoSenales(senal=None, en_disparo=False)

    def test_ronda_completa_cada_autorizacion_libera_un_solo_pare(self):
        reloj = RelojFalso()
        respuesta = {}
        fuente = FuenteServidor("http://x", consultar=lambda: dict(respuesta), reloj=reloj, iniciar=False)
        maquina = MaquinaEstadosSistema(fuente)
        t = 0.0

        def servidor(estado, orden, liberaciones):
            respuesta.update(conectado=True, estado=estado, orden=orden, liberaciones=liberaciones)

        def paso(senales, veces=1):
            nonlocal t
            comando = None
            for _ in range(veces):
                fuente.consultar_una_vez()
                reloj.t += 0.1
                comando = maquina.actualizar(self.LINEA, senales, t)
                t += 0.1
            return comando

        def llegar_a_un_pare():
            paso(self.NADA, veces=8)  # deja de ver el PARE anterior (rearme)
            paso(self.PARE_CERCA, veces=2)
            self.assertEqual(maquina.estado, PARE)

        # En la bodega: DETENERSE.
        servidor("EN_BODEGA", DETENERSE, 0)
        self.assertEqual(paso(self.NADA).estado, ESPERA_SISTEMA)
        # Tarjeta: la liberación abre el PARE de la barrera.
        servidor("SALIDA_AUTORIZADA", NORMAL, 1)
        paso(self.NADA, veces=8)
        paso(self.PARE_CERCA, veces=2)
        self.assertNotEqual(maquina.estado, PARE)

        for estacion, liberaciones in (("A", 1), ("B", 2)):
            with self.subTest(estacion=estacion):
                servidor(f"APROXIMANDO_{estacion}", LENTO, liberaciones)
                llegar_a_un_pare()
                paso(self.NADA, veces=30)  # 3 s: no sale solo
                self.assertTrue(maquina.esperando_liberacion())
                servidor(f"EN_ESTACION_{estacion}", DETENERSE, liberaciones)
                self.assertEqual(paso(self.NADA, veces=5).estado, ESPERA_SISTEMA)
                servidor(f"ENTREGADO_{estacion}", NORMAL, liberaciones + 1)  # pulsador
                paso(self.NADA, veces=2)
                self.assertNotEqual(maquina.estado, PARE, "el pulsador debía liberar el PARE")

        # Regreso con la barrera bajada: no queda ninguna liberación sin usar.
        llegar_a_un_pare()
        paso(self.NADA, veces=100)  # 10 s
        self.assertEqual(maquina.estado, PARE)
        self.assertTrue(maquina.esperando_liberacion())

    def test_si_el_servidor_se_cae_en_un_pare_sale_a_los_3_s(self):
        reloj = RelojFalso()
        respuesta = {"conectado": True, "orden": "LENTO", "liberaciones": 1, "estado": "APROXIMANDO_A"}
        estado = {"caido": False}

        def consultar():
            if estado["caido"]:
                raise OSError("servidor caído")
            return respuesta

        fuente = FuenteServidor("http://x", consultar=consultar, reloj=reloj, sin_respuesta=1.0, iniciar=False)
        maquina = MaquinaEstadosSistema(fuente)
        t = 0.0

        def paso(senales, veces=1):
            nonlocal t
            for _ in range(veces):
                fuente.consultar_una_vez()
                reloj.t += 0.1
                maquina.actualizar(self.LINEA, senales, t)
                t += 0.1

        paso(self.NADA, veces=8)
        paso(self.PARE_CERCA, veces=2)
        paso(self.NADA, veces=20)
        self.assertEqual(maquina.estado, PARE)
        estado["caido"] = True
        paso(self.NADA, veces=11)  # > 1 s sin respuesta: modo degradado
        self.assertFalse(maquina.sistema.conectado)
        self.assertEqual(maquina.estado, PARE)  # los 3 s cuentan desde la caída
        paso(self.NADA, veces=31)
        self.assertNotEqual(maquina.estado, PARE)


class PruebasPistaConUnSoloPare(unittest.TestCase):
    """Pista real del 2026-11-27: el único PARE es el de la barrera.

    En las estaciones el robot se detiene por la orden DETENERSE (fotocelda),
    no por una señal. La liberación del pulsador no debe sobrar para abrir
    la barrera al regresar.
    """

    LINEA = ResultadoLinea(error=0.0, angulo=0.0, confianza=4, valida=True)
    PARE_CERCA = ResultadoSenales(senal="PARE", en_disparo=True)
    NADA = ResultadoSenales(senal=None, en_disparo=False)

    def setUp(self):
        parche = mock.patch.object(config, "SISTEMA_PARE_EN_ESTACIONES", False)
        parche.start()
        self.addCleanup(parche.stop)
        self.reloj = RelojFalso()
        self.respuesta = {}
        fuente = FuenteServidor("http://x", consultar=lambda: dict(self.respuesta), reloj=self.reloj, iniciar=False)
        self.fuente = fuente
        self.maquina = MaquinaEstadosSistema(fuente)
        self.t = 0.0

    def servidor(self, estado, orden, liberaciones):
        self.respuesta.update(conectado=True, estado=estado, orden=orden, liberaciones=liberaciones)

    def paso(self, senales, veces=1):
        for _ in range(veces):
            self.fuente.consultar_una_vez()
            self.reloj.t += 0.1
            self.maquina.actualizar(self.LINEA, senales, self.t)
            self.t += 0.1

    def llegar_a_la_barrera(self):
        self.paso(self.NADA, veces=8)  # rearme del PARE
        self.paso(self.PARE_CERCA, veces=2)

    def parar_en_estacion(self, estacion, liberaciones):
        self.servidor(f"EN_ESTACION_{estacion}", DETENERSE, liberaciones)  # fotocelda
        self.paso(self.NADA, veces=5)
        self.assertTrue(self.maquina.en_espera_sistema)
        self.servidor(f"ENTREGADO_{estacion}", NORMAL, liberaciones + 1)  # pulsador
        self.paso(self.NADA, veces=3)
        self.assertNotEqual(self.maquina.estado, PARE, "debe salir de la estación")

    def comprobar_barrera_cerrada_y_salida(self, liberaciones):
        self.llegar_a_la_barrera()
        self.paso(self.NADA, veces=100)  # 10 s
        self.assertEqual(self.maquina.estado, PARE, "la barrera bajada debe detener al robot al regresar")
        self.assertTrue(self.maquina.esperando_liberacion())
        self.servidor("EN_BODEGA", DETENERSE, liberaciones)  # tarjeta: reingreso (no libera)
        self.paso(self.NADA, veces=10)
        self.assertEqual(self.maquina.estado, PARE)
        self.servidor("SALIDA_AUTORIZADA", NORMAL, liberaciones + 1)  # tarjeta: nueva salida
        self.paso(self.NADA, veces=2)
        self.assertNotEqual(self.maquina.estado, PARE, "la tarjeta de salida debe abrir la barrera")

    def test_ronda_solo_hasta_a_como_en_el_ensayo(self):
        # Lo que pasó en la pista: el robot arrancó después de la señal (no la
        # vio al salir), entregó en A y al volver pasó la barrera de largo.
        self.servidor("EN_BODEGA", DETENERSE, 0)
        self.paso(self.NADA, veces=3)
        self.servidor("SALIDA_AUTORIZADA", NORMAL, 1)
        self.paso(self.NADA, veces=20)
        self.parar_en_estacion("A", 1)
        self.comprobar_barrera_cerrada_y_salida(2)

    def test_ronda_completa_a_y_b(self):
        self.servidor("EN_BODEGA", DETENERSE, 0)
        self.paso(self.NADA, veces=3)
        self.servidor("SALIDA_AUTORIZADA", NORMAL, 1)
        self.llegar_a_la_barrera()
        self.paso(self.NADA, veces=2)
        self.assertNotEqual(self.maquina.estado, PARE, "al salir, la tarjeta abre la barrera")
        for estacion, liberaciones in (("A", 1), ("B", 2)):
            with self.subTest(estacion=estacion):
                self.servidor(f"APROXIMANDO_{estacion}", LENTO, liberaciones)
                self.paso(self.NADA, veces=10)
                self.parar_en_estacion(estacion, liberaciones)
        self.comprobar_barrera_cerrada_y_salida(3)


class _Manejador(BaseHTTPRequestHandler):
    respuesta = VALIDA

    def do_GET(self):
        if self.path != "/api/robot/estado":
            self.send_error(404)
            return
        cuerpo = json.dumps(self.respuesta).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def log_message(self, *args):
        pass


class PruebasConHttpReal(unittest.TestCase):
    """Red de verdad (localhost) e hilo de verdad: el servidor se cae."""

    def esperar(self, condicion, limite=3.0):
        fin = time.monotonic() + limite
        while time.monotonic() < fin:
            if condicion():
                return True
            time.sleep(0.02)
        return False

    def test_conecta_y_detecta_la_caida(self):
        servidor = ThreadingHTTPServer(("127.0.0.1", 0), _Manejador)
        hilo = threading.Thread(target=servidor.serve_forever, daemon=True)
        hilo.start()
        url = f"http://127.0.0.1:{servidor.server_address[1]}"
        fuente = FuenteServidor(url, periodo=0.05, sin_respuesta=0.3, timeout=0.2)
        try:
            self.assertTrue(self.esperar(lambda: fuente.obtener().conectado), "nunca conectó")
            self.assertEqual(fuente.obtener().orden, LENTO)
            servidor.shutdown()
            servidor.server_close()
            self.assertTrue(self.esperar(lambda: not fuente.obtener().conectado), "no detectó la caída")
        finally:
            fuente.cerrar()
            self.assertFalse(fuente._hilo.is_alive(), "el hilo no se detuvo")


if __name__ == "__main__":
    unittest.main()
