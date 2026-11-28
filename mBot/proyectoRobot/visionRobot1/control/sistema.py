"""Conexión entre el robot y el sistema IoT de la red de entregas.

El robot sigue tomando sus decisiones con la cámara (línea y señales),
pero ahora obedece además al sistema (ESP32 de la bodega y estaciones):

- orden: NORMAL, LENTO (lluvia o acercándose a una estación) o
  DETENERSE (en la bodega o detenido en una estación).
- liberaciones: contador que sube cada vez que el sistema autoriza
  seguir (RFID de salida, pulsador de la estación A y de la B). Un PARE
  visto por la cámara ya no dura 3 s: el robot espera hasta que haya una
  liberación nueva y la gasta. Así cada autorización libera UN solo PARE
  (con un booleano "puede seguir", el robot pasaría también la barrera
  bajada al volver a la bodega).

Este módulo es puro (sin OpenCV ni red) para poder probarlo con
unittest. De dónde sale el EstadoSistema lo decide una FuenteSistema:
- FuenteTeclado: teclas en la ventana de depuración, para ensayar el
  robot solo, sin ESP32 ni servidor.
- FuenteServidor (comunicacion/fuente_servidor.py): consulta al
  servidor puente de la laptop (backend/), que recibe al ESP32.
Sin fuente (--sistema ninguno) el robot se comporta exactamente igual
que antes.
"""

from dataclasses import dataclass

NORMAL = "NORMAL"
LENTO = "LENTO"
DETENERSE = "DETENERSE"

# Estados del ESP32 (lib/recorrido) en los que el carro debe estar
# esperando en algún lugar. Al entrar a uno de ellos, las liberaciones
# que no se usaron caducan: si la cámara no vio una señal y sobró una
# liberación, esta no puede abrir el PARE siguiente.
ESTADOS_DE_ESPERA = {"EN_BODEGA", "APROXIMANDO_A", "EN_ESTACION_A", "APROXIMANDO_B", "EN_ESTACION_B"}

# Estados a los que el ESP32 pasa cuando se presiona el pulsador de una
# estación. La liberación de esa entrega es para salir de la estación: si el
# robot no está en un PARE (la pista no tiene señal en la estación y lo detuvo
# DETENERSE), se da por usada al instante (ver MaquinaEstadosSistema).
ESTADOS_ENTREGA = {"ENTREGADO_A", "ENTREGADO_B"}


@dataclass(frozen=True)
class EstadoSistema:
    """Lo que el sistema le dice al robot en un instante.

    conectado: False si no hay sistema (o se perdió la conexión): el
        robot vuelve al comportamiento original (PARE de 3 s).
    orden: NORMAL, LENTO o DETENERSE.
    liberaciones: contador de autorizaciones desde que arrancó el ESP32.
    estado: estado del recorrido en el ESP32 ("MANUAL" con el teclado).
    """

    conectado: bool = False
    orden: str = NORMAL
    liberaciones: int = 0
    estado: str = "SIN_SISTEMA"


class PermisoPare:
    """Decide si el robot puede salir de un PARE.

    Guarda cuántas liberaciones ya usó. Hay permiso si el sistema
    reporta más liberaciones que las usadas.
    """

    def __init__(self):
        self.usadas = None  # se fija con el primer dato del sistema
        self.liberaciones = 0
        self._estado_anterior = None

    def actualizar(self, liberaciones: int, estado: str) -> None:
        """Recibe el último dato del sistema. Devuelve: nada."""
        if self.usadas is None:
            # Línea base al arrancar: lo que ya pasó no libera nada, salvo
            # una salida recién autorizada que el robot todavía no usó.
            self.usadas = liberaciones - 1 if estado == "SALIDA_AUTORIZADA" else liberaciones
        elif liberaciones < self.usadas:
            self.usadas = liberaciones  # el ESP32 se reinició y su contador volvió a 0
        if estado != self._estado_anterior and estado in ESTADOS_DE_ESPERA:
            self.usadas = liberaciones  # caducan las liberaciones sobrantes
        self._estado_anterior = estado
        self.liberaciones = liberaciones

    def disponible(self) -> bool:
        return self.usadas is not None and self.liberaciones > self.usadas

    def usar(self) -> None:
        """Gasta la liberación (todas las pendientes, por seguridad)."""
        self.usadas = self.liberaciones


class FuenteSistema:
    """Contrato: de dónde obtiene el robot el EstadoSistema."""

    nombre = "base"

    def obtener(self) -> EstadoSistema:
        raise NotImplementedError

    def procesar_tecla(self, tecla: int) -> None:
        """Las fuentes que no usan teclado ignoran las teclas."""

    def cerrar(self) -> None:
        """Libera recursos (hilos, conexiones)."""


class FuenteTeclado(FuenteSistema):
    """Simula el sistema con teclas en la ventana de depuración.

    l: liberar un PARE (como pasar la tarjeta o presionar el pulsador)
    r: alternar lluvia (orden LENTO)
    d: alternar DETENERSE
    c: alternar conexión (sin conexión = modo degradado, PARE de 3 s)
    """

    nombre = "teclado"
    AYUDA = "Teclas del sistema: l=liberar PARE  r=lluvia(LENTO)  d=DETENERSE  c=conexion"

    def __init__(self):
        self.liberaciones = 0
        self.lluvia = False
        self.detener = False
        self.conectado = True

    def obtener(self) -> EstadoSistema:
        if self.detener:
            orden = DETENERSE
        elif self.lluvia:
            orden = LENTO
        else:
            orden = NORMAL
        return EstadoSistema(conectado=self.conectado, orden=orden, liberaciones=self.liberaciones, estado="MANUAL")

    def procesar_tecla(self, tecla: int) -> None:
        if tecla == ord("l"):
            self.liberaciones += 1
            print(f"[sistema] liberación #{self.liberaciones}")
        elif tecla == ord("r"):
            self.lluvia = not self.lluvia
            print(f"[sistema] lluvia {'ACTIVA (LENTO)' if self.lluvia else 'desactivada'}")
        elif tecla == ord("d"):
            self.detener = not self.detener
            print(f"[sistema] DETENERSE {'ACTIVO' if self.detener else 'retirado'}")
        elif tecla == ord("c"):
            self.conectado = not self.conectado
            print(f"[sistema] {'conectado' if self.conectado else 'SIN CONEXIÓN (modo degradado: PARE de 3 s)'}")


def crear_fuente(nombre: str, url_servidor: str = None):
    """Recibe el valor de --sistema (y --servidor). Devuelve la fuente o
    None ("ninguno")."""
    if nombre == "ninguno":
        return None
    if nombre == "teclado":
        return FuenteTeclado()
    if nombre == "servidor":
        # Import aquí: este módulo sigue sin depender de la red.
        import config
        from comunicacion.fuente_servidor import FuenteServidor
        return FuenteServidor(url_servidor or config.SERVIDOR_URL)
    raise ValueError(f"--sistema debe ser ninguno, teclado o servidor, no {nombre!r}")
