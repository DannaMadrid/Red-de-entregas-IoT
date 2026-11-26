"""Fuente del sistema IoT que consulta al servidor puente de la laptop.

Reemplaza a FuenteTeclado (control/sistema.py) con datos reales:
GET <servidor>/api/robot/estado -> {conectado, orden, liberaciones, estado}
(contrato en backend/README.md del repo del proyecto).

La consulta corre en un hilo aparte cada SISTEMA_PERIODO_CONSULTA
segundos: el bucle de la cámara nunca espera a la red, solo lee la
última respuesta buena con obtener().

Si el servidor no contesta durante más de SISTEMA_SIN_RESPUESTA
segundos (caído, WiFi perdido, IP equivocada), obtener() devuelve
conectado=False y el robot pasa al modo degradado (PARE de 3 s), igual
que cuando el servidor informa que el ESP32 dejó de enviar latidos.
"""

import json
import threading
import time
import urllib.request

import config
from control.sistema import DETENERSE, LENTO, NORMAL, EstadoSistema, FuenteSistema

ORDENES = (NORMAL, LENTO, DETENERSE)
RUTA_ESTADO = "/api/robot/estado"


def interpretar_respuesta(datos) -> EstadoSistema:
    """Convierte el JSON del servidor en un EstadoSistema.

    Recibe: datos (lo que devolvió json.loads).
    Devuelve: EstadoSistema. Lanza ValueError si falta o sobra algo raro:
    una respuesta dudosa se trata igual que no tener respuesta.
    """
    if not isinstance(datos, dict):
        raise ValueError("la respuesta no es un objeto JSON")
    conectado = datos.get("conectado")
    orden = datos.get("orden")
    liberaciones = datos.get("liberaciones")
    estado = datos.get("estado")
    if not isinstance(conectado, bool):
        raise ValueError("conectado debe ser true/false")
    if orden not in ORDENES:
        raise ValueError(f"orden desconocida: {orden!r}")
    # bool es subclase de int en Python: se excluye a propósito.
    if not isinstance(liberaciones, int) or isinstance(liberaciones, bool) or liberaciones < 0:
        raise ValueError("liberaciones debe ser un entero >= 0")
    if not isinstance(estado, str) or not estado:
        raise ValueError("estado debe ser un texto")
    return EstadoSistema(conectado=conectado, orden=orden, liberaciones=liberaciones, estado=estado)


# Sin proxy: en Windows urllib toma el proxy del sistema y podría desviar
# las peticiones a la laptop (192.168.137.1) hacia afuera.
_ABRIDOR_SIN_PROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def consultar_http(url: str, timeout: float):
    """Hace el GET y devuelve el JSON ya decodificado (lanza OSError/ValueError)."""
    with _ABRIDOR_SIN_PROXY.open(url, timeout=timeout) as respuesta:
        return json.loads(respuesta.read().decode("utf-8"))


class FuenteServidor(FuenteSistema):
    """Obtiene el EstadoSistema del servidor puente.

    consultar, reloj e iniciar existen para las pruebas: permiten
    reemplazar la red y el tiempo, y no arrancar el hilo.
    """

    nombre = "servidor"

    def __init__(self, url_servidor, periodo=None, sin_respuesta=None, timeout=None,
                 consultar=None, reloj=time.monotonic, iniciar=True):
        self.url = url_servidor.rstrip("/") + RUTA_ESTADO
        self.periodo = config.SISTEMA_PERIODO_CONSULTA if periodo is None else periodo
        self.sin_respuesta = config.SISTEMA_SIN_RESPUESTA if sin_respuesta is None else sin_respuesta
        espera = config.SISTEMA_TIMEOUT_CONSULTA if timeout is None else timeout
        self._consultar = consultar or (lambda: consultar_http(self.url, espera))
        self._reloj = reloj
        self.AYUDA = f"Consultando {self.url} cada {self.periodo:g} s (sin respuesta por {self.sin_respuesta:g} s = modo degradado)"

        self._candado = threading.Lock()
        self._ultimo = None        # último EstadoSistema válido
        self._hora_ultimo = None   # cuándo llegó (reloj monotónico)
        self._alcanzable = None    # para avisar en consola solo cuando cambia
        self._parar = threading.Event()
        self._hilo = None
        if iniciar:
            self._hilo = threading.Thread(target=self._bucle, name="fuente_servidor", daemon=True)
            self._hilo.start()

    def consultar_una_vez(self) -> bool:
        """Una consulta al servidor. Devuelve: True si la respuesta sirvió."""
        try:
            estado = interpretar_respuesta(self._consultar())
        except (OSError, ValueError) as error:  # red caída, timeout, HTTP 4xx/5xx, JSON raro
            self._avisar(False, f"sin respuesta válida de {self.url}: {error}")
            return False
        with self._candado:
            self._ultimo = estado
            self._hora_ultimo = self._reloj()
        self._avisar(True, f"servidor respondiendo en {self.url}")
        return True

    def obtener(self) -> EstadoSistema:
        with self._candado:
            ultimo, hora = self._ultimo, self._hora_ultimo
        if ultimo is None:
            return EstadoSistema(conectado=False, estado="SIN_SERVIDOR")
        if self._reloj() - hora > self.sin_respuesta:
            # Respuesta vieja: no se confía en la orden, pero se conservan
            # liberaciones y estado para mostrarlos en pantalla.
            return EstadoSistema(conectado=False, orden=NORMAL, liberaciones=ultimo.liberaciones, estado=ultimo.estado)
        return ultimo

    def cerrar(self) -> None:
        self._parar.set()
        if self._hilo is not None:
            self._hilo.join(timeout=2)

    def _bucle(self):
        while not self._parar.is_set():
            inicio = self._reloj()
            self.consultar_una_vez()
            self._parar.wait(max(0.0, self.periodo - (self._reloj() - inicio)))

    def _avisar(self, alcanzable, mensaje):
        if alcanzable != self._alcanzable:
            self._alcanzable = alcanzable
            print(f"[servidor] {mensaje}")
