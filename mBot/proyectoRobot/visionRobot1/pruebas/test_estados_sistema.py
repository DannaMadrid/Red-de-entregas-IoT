"""Pruebas del robot obedeciendo al sistema IoT (control/sistema.py y
control/estados_sistema.py), sin cámara, sin Bluetooth y sin ESP32.

Correr desde visionRobot1:
    .venv\\Scripts\\python.exe -m unittest pruebas.test_estados_sistema -v
"""

import unittest
from unittest import mock

import config
from control.contratos import ResultadoLinea, ResultadoSenales
from control.estados import PARE, REANUDAR, SEGUIR_LINEA, MaquinaEstados
from control.estados_sistema import ESPERA_SISTEMA, MaquinaEstadosSistema
from control.sistema import DETENERSE, LENTO, NORMAL, EstadoSistema, FuenteSistema, FuenteTeclado, PermisoPare

LINEA_OK = ResultadoLinea(error=0.0, angulo=0.0, confianza=4, valida=True)
SIN_SENAL = ResultadoSenales(senal=None, en_disparo=False)
PARE_CERCA = ResultadoSenales(senal="PARE", en_disparo=True)
PASO = 0.1


class FuenteFija(FuenteSistema):
    """Fuente controlada por la prueba (imita lo que mandará el servidor)."""

    def __init__(self, estado="EN_BODEGA", liberaciones=0, orden=NORMAL, conectado=True):
        self.dato = EstadoSistema(conectado=conectado, orden=orden, liberaciones=liberaciones, estado=estado)

    def poner(self, **cambios):
        valores = {**self.dato.__dict__, **cambios}
        self.dato = EstadoSistema(**valores)

    def obtener(self):
        return self.dato


class Reloj:
    def __init__(self):
        self.t = 0.0

    def paso(self, maquina, senales=SIN_SENAL, veces=1):
        comando = None
        for _ in range(veces):
            comando = maquina.actualizar(LINEA_OK, senales, self.t)
            self.t += PASO
        return comando


def segundos(s):
    return int(round(s / PASO))


class PruebasPermisoPare(unittest.TestCase):
    def test_linea_base_no_libera_lo_anterior(self):
        p = PermisoPare()
        p.actualizar(5, "ENTREGADO_B")
        self.assertFalse(p.disponible())
        p.actualizar(6, "ENTREGADO_B")
        self.assertTrue(p.disponible())
        p.usar()
        self.assertFalse(p.disponible())

    def test_salida_ya_autorizada_al_arrancar_si_libera(self):
        p = PermisoPare()
        p.actualizar(1, "SALIDA_AUTORIZADA")
        self.assertTrue(p.disponible())

    def test_liberacion_sobrante_caduca_en_estado_de_espera(self):
        p = PermisoPare()
        p.actualizar(1, "EN_ESTACION_A")
        p.actualizar(2, "ENTREGADO_A")  # pulsador A, pero la cámara no vio la señal A
        self.assertTrue(p.disponible())
        p.actualizar(2, "APROXIMANDO_B")  # la sobrante NO debe abrir el PARE de B
        self.assertFalse(p.disponible())

    def test_reinicio_del_esp32(self):
        p = PermisoPare()
        p.actualizar(7, "ENTREGADO_A")
        p.actualizar(0, "EN_BODEGA")
        self.assertFalse(p.disponible())
        p.actualizar(1, "SALIDA_AUTORIZADA")
        self.assertTrue(p.disponible())


class PruebasMaquinaSistema(unittest.TestCase):
    def setUp(self):
        self.fuente = FuenteTeclado()
        self.maquina = MaquinaEstadosSistema(self.fuente, perfil="agil")
        self.reloj = Reloj()

    def test_pare_espera_liberacion_y_no_tiempo(self):
        comando = self.reloj.paso(self.maquina, PARE_CERCA)
        self.assertEqual(comando.estado, PARE)
        comando = self.reloj.paso(self.maquina, PARE_CERCA, veces=segundos(config.TIEMPO_PARE * 3))
        self.assertEqual(comando.estado, PARE)
        self.assertEqual(comando.accion, "DETENER")
        self.assertTrue(self.maquina.esperando_liberacion())

        self.fuente.procesar_tecla(ord("l"))
        comando = self.reloj.paso(self.maquina, PARE_CERCA)
        self.assertEqual(comando.estado, REANUDAR)
        self.assertNotEqual(comando.accion, "DETENER")

    def test_liberacion_antes_de_llegar_al_pare(self):
        self.reloj.paso(self.maquina)  # primer cuadro: fija la línea base
        self.fuente.procesar_tecla(ord("l"))  # pulsador presionado mientras el carro llega
        self.reloj.paso(self.maquina, veces=3)
        self.reloj.paso(self.maquina, PARE_CERCA)  # entra a PARE...
        comando = self.reloj.paso(self.maquina, PARE_CERCA)
        self.assertEqual(comando.estado, REANUDAR)  # ...y sale sin esperar

    def test_liberacion_previa_al_arranque_no_cuenta(self):
        self.fuente.procesar_tecla(ord("l"))  # antes de presionar 'i' en main.py
        self.reloj.paso(self.maquina, PARE_CERCA)
        self.assertEqual(self.reloj.paso(self.maquina, PARE_CERCA, veces=segundos(5)).estado, PARE)

    def test_una_liberacion_abre_un_solo_pare(self):
        self.reloj.paso(self.maquina)
        self.fuente.procesar_tecla(ord("l"))
        self.reloj.paso(self.maquina, PARE_CERCA, veces=2)
        self.reloj.paso(self.maquina, SIN_SENAL, veces=config.CNN_REARMAR_PARE + 2)  # se rearma el PARE
        comando = self.reloj.paso(self.maquina, PARE_CERCA, veces=segundos(5))
        self.assertEqual(comando.estado, PARE)

    def test_lento_y_vuelta_al_intervalo_de_la_senal(self):
        normal = self.reloj.paso(self.maquina).intervalo_avance
        self.assertEqual(normal, config.PERFILES_AVANCE["agil"]["SIGA"])
        self.fuente.procesar_tecla(ord("r"))
        lento = self.reloj.paso(self.maquina).intervalo_avance
        self.assertEqual(lento, config.PERFILES_AVANCE["agil"][config.SISTEMA_SENAL_LENTO])
        self.assertEqual(self.maquina.intervalo_avance, lento)  # el que usa main.py para los pulsos
        self.fuente.procesar_tecla(ord("r"))
        self.assertEqual(self.reloj.paso(self.maquina).intervalo_avance, normal)

    def test_detenerse(self):
        self.fuente.procesar_tecla(ord("d"))
        comando = self.reloj.paso(self.maquina, veces=10)
        self.assertEqual((comando.estado, comando.accion), (ESPERA_SISTEMA, "DETENER"))
        self.fuente.procesar_tecla(ord("d"))
        comando = self.reloj.paso(self.maquina)
        self.assertEqual(comando.estado, SEGUIR_LINEA)
        self.assertNotEqual(comando.accion, "DETENER")

    def test_sin_conexion_vuelve_al_pare_de_3_segundos(self):
        self.fuente.procesar_tecla(ord("c"))
        self.reloj.paso(self.maquina, PARE_CERCA)
        comando = self.reloj.paso(self.maquina, PARE_CERCA, veces=segundos(config.TIEMPO_PARE) + 1)
        self.assertEqual(comando.estado, REANUDAR)

    def test_conexion_perdida_esperando_da_3_segundos_desde_ese_momento(self):
        self.reloj.paso(self.maquina, PARE_CERCA, veces=segundos(10))  # 10 s esperando
        self.fuente.procesar_tecla(ord("c"))
        comando = self.reloj.paso(self.maquina, PARE_CERCA, veces=segundos(1))
        self.assertEqual(comando.estado, PARE)  # no sale de inmediato
        comando = self.reloj.paso(self.maquina, PARE_CERCA, veces=segundos(config.TIEMPO_PARE))
        self.assertEqual(comando.estado, REANUDAR)

    def test_sin_conexion_igual_a_la_maquina_original(self):
        self.fuente.procesar_tecla(ord("c"))
        original = MaquinaEstados(perfil="agil")
        reloj_original = Reloj()
        secuencia = [SIN_SENAL] * 5 + [PARE_CERCA] * 40 + [SIN_SENAL] * 10
        for senales in secuencia:
            a = self.reloj.paso(self.maquina, senales)
            b = reloj_original.paso(original, senales)
            self.assertEqual((a.estado, a.accion, a.intervalo_avance), (b.estado, b.accion, b.intervalo_avance))


class PruebaRondaCompleta(unittest.TestCase):
    """Ronda imitando al ESP32: barrera, estación A (la fotocelda detiene
    al carro antes de que la cámara vea la señal), estación B (la cámara
    se detiene primero) y regreso a la barrera bajada."""

    def setUp(self):
        # Esta ronda supone una señal PARE en cada estación.
        parche = mock.patch.object(config, "SISTEMA_PARE_EN_ESTACIONES", True)
        parche.start()
        self.addCleanup(parche.stop)

    def test_ronda(self):
        f = FuenteFija(estado="EN_BODEGA", liberaciones=0, orden=DETENERSE)
        m = MaquinaEstadosSistema(f, perfil="agil")
        r = Reloj()
        rearmar = config.CNN_REARMAR_PARE + 2

        # Bodega: barrera abajo, la cámara ve el PARE; además orden DETENERSE
        self.assertEqual(r.paso(m, PARE_CERCA, veces=20).accion, "DETENER")
        f.poner(estado="SALIDA_AUTORIZADA", liberaciones=1, orden=NORMAL)  # RFID
        r.paso(m, PARE_CERCA)  # sale de la espera y entra a PARE...
        self.assertEqual(r.paso(m, PARE_CERCA).estado, REANUDAR)  # ...y la salida lo libera
        r.paso(m, SIN_SENAL, veces=rearmar)  # la barrera subió: el PARE ya no se ve

        # Estación A: ultrasónico (LENTO) y fotocelda (DETENERSE) antes de ver la señal
        f.poner(estado="APROXIMANDO_A", orden=LENTO)
        self.assertEqual(r.paso(m).intervalo_avance, 0.5)
        f.poner(estado="EN_ESTACION_A", orden=DETENERSE)
        self.assertEqual(r.paso(m, veces=30).estado, ESPERA_SISTEMA)
        f.poner(estado="ENTREGADO_A", liberaciones=2, orden=NORMAL)  # pulsador A
        r.paso(m, SIN_SENAL, veces=2)  # avanza un poco...
        r.paso(m, PARE_CERCA)  # ...y ahora la cámara ve la señal A
        self.assertEqual(r.paso(m, PARE_CERCA).estado, REANUDAR)  # usa la liberación de A
        r.paso(m, SIN_SENAL, veces=rearmar)

        # Estación B: la cámara se detiene antes que la fotocelda
        f.poner(estado="APROXIMANDO_B", orden=LENTO)
        r.paso(m, PARE_CERCA)
        f.poner(estado="EN_ESTACION_B", orden=DETENERSE)
        self.assertEqual(r.paso(m, PARE_CERCA, veces=20).accion, "DETENER")
        f.poner(estado="ENTREGADO_B", liberaciones=3, orden=NORMAL)  # pulsador B
        r.paso(m, PARE_CERCA)
        self.assertEqual(r.paso(m, PARE_CERCA).estado, REANUDAR)
        r.paso(m, SIN_SENAL, veces=rearmar)

        # Regreso: la barrera está abajo. NO hay liberación nueva: debe quedarse.
        comando = r.paso(m, PARE_CERCA, veces=segundos(10))
        self.assertEqual((comando.estado, comando.accion), (PARE, "DETENER"))
        f.poner(estado="EN_BODEGA", orden=DETENERSE)  # RFID de reingreso
        self.assertEqual(r.paso(m, PARE_CERCA, veces=10).accion, "DETENER")

        # Ronda siguiente: nueva salida
        f.poner(estado="SALIDA_AUTORIZADA", liberaciones=4, orden=NORMAL)
        r.paso(m, PARE_CERCA)
        self.assertEqual(r.paso(m, PARE_CERCA).estado, REANUDAR)


if __name__ == "__main__":
    unittest.main()
