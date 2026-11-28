"""Máquina de estados del robot obedeciendo al sistema IoT.

Hereda de control.estados.MaquinaEstados sin modificarla: con el
sistema desconectado se comporta exactamente igual que la original. Con
el sistema conectado cambian tres cosas:

1. PARE condicionado: un PARE ya no dura TIEMPO_PARE; el robot espera
   una liberación nueva del sistema (ver control/sistema.py:PermisoPare).
2. LENTO: el intervalo de avance no baja de el de la señal
   config.SISTEMA_SENAL_LENTO (ZONA_ESCOLAR) mientras la orden sea LENTO.
3. DETENERSE: el robot se queda quieto (estado ESPERA_SISTEMA) hasta
   que la orden cambie. Esto no gasta liberaciones: es un respaldo por
   si la cámara no vio la señal de una estación.

Si la conexión se pierde estando en PARE, el temporizador de 3 s
empieza a contar desde ese momento (modo degradado), no desde que se
entró al PARE.
"""

import config
from control.contratos import ComandoRobot
from control.estados import LINEA_PERDIDA, PARE, REANUDAR, MaquinaEstados
from control.sistema import DETENERSE, ESTADOS_ENTREGA, LENTO, EstadoSistema, PermisoPare

ESPERA_SISTEMA = "ESPERA_SISTEMA"


class MaquinaEstadosSistema(MaquinaEstados):
    def __init__(self, fuente, perfil=None, sincronizar_envios=False):
        self._lento = False
        self._intervalo_base = config.INTERVALO_AVANCE_INICIAL
        super().__init__(perfil=perfil, sincronizar_envios=sincronizar_envios)
        self.fuente = fuente
        self.permiso = PermisoPare()
        self.sistema = EstadoSistema()
        self.en_espera_sistema = False
        self.intervalo_lento = self.intervalos.get(config.SISTEMA_SENAL_LENTO, self.intervalos["SIGA"])

    # La clase base escribe self.intervalo_avance cuando la cámara ve una
    # señal; aquí se guarda ese valor aparte y, si la orden es LENTO, se
    # entrega el más lento de los dos. Al terminar la lluvia vuelve solo
    # el intervalo de la última señal vista.
    @property
    def intervalo_avance(self):
        if self._lento:
            return max(self._intervalo_base, self.intervalo_lento)
        return self._intervalo_base

    @intervalo_avance.setter
    def intervalo_avance(self, valor):
        self._intervalo_base = valor

    def actualizar(self, resultado_linea, resultado_senales, tiempo_actual, avance_habilitado=True) -> ComandoRobot:
        anterior = self.sistema
        self.sistema = self.fuente.obtener()
        self._registrar_cambios(anterior, self.sistema, tiempo_actual)

        if self.sistema.conectado:
            self.permiso.actualizar(self.sistema.liberaciones, self.sistema.estado)
            self._gastar_liberacion_de_entrega(anterior, tiempo_actual)
        self._lento = self.sistema.conectado and self.sistema.orden == LENTO

        if self.sistema.conectado and self.sistema.orden == DETENERSE:
            if not self.en_espera_sistema:
                self.en_espera_sistema = True
                self.eventos.append((tiempo_actual, self.estado, ESPERA_SISTEMA, "orden DETENERSE del sistema"))
            return ComandoRobot(izquierda=0, derecha=0, estado=ESPERA_SISTEMA, accion="DETENER",
                intervalo_avance=self.intervalo_avance, senal=resultado_senales.senal,
                confianza_senal=resultado_senales.confianza)

        if self.en_espera_sistema:
            # Al retomar, el estado en curso empieza a contar de nuevo
            # (p. ej. LINEA_PERDIDA no debe "gastar" el tiempo de espera).
            self.en_espera_sistema = False
            self.tiempo_entrada_estado = tiempo_actual
            self.controlador.reiniciar()
            self.eventos.append((tiempo_actual, ESPERA_SISTEMA, self.estado, "el sistema retiró DETENERSE"))

        return super().actualizar(resultado_linea, resultado_senales, tiempo_actual, avance_habilitado)

    def _gastar_liberacion_de_entrega(self, anterior: EstadoSistema, tiempo_actual: float) -> None:
        """Al presionar el pulsador de una estación (el ESP32 pasa a
        ENTREGADO_x), su liberación es para salir de esa estación.
        Solo con config.SISTEMA_PARE_EN_ESTACIONES = False (pista con un
        único PARE, el de la barrera).

        - Si el robot está en PARE (la estación tiene señal PARE), no se
          toca: _en_pare la gasta para salir de ese PARE.
        - Si no (la pista solo tiene el PARE de la barrera y en la estación
          lo detuvo DETENERSE), se da por usada ya. Sin esto quedaría
          sobrando y abriría la barrera bajada al regresar (ensayo del
          2026-11-27).
        """
        if config.SISTEMA_PARE_EN_ESTACIONES:
            return  # la liberación es para el PARE de la estación
        entro_a_entrega = (self.sistema.estado in ESTADOS_ENTREGA
                           and (not anterior.conectado or anterior.estado != self.sistema.estado))
        if entro_a_entrega and self.estado != PARE and self.permiso.disponible():
            self.permiso.usar()
            self.eventos.append((tiempo_actual, self.estado, self.estado,
                                 f"liberación de {self.sistema.estado} usada al salir de la estación"))

    def _registrar_cambios(self, anterior: EstadoSistema, actual: EstadoSistema, tiempo_actual: float) -> None:
        if anterior.conectado != actual.conectado:
            motivo = "sistema conectado" if actual.conectado else "SIN CONEXIÓN con el sistema: modo degradado"
            print(f"[sistema] {motivo}")
            if not actual.conectado and self.estado == PARE:
                self.tiempo_entrada_estado = tiempo_actual  # los 3 s cuentan desde ahora
            self.eventos.append((tiempo_actual, self.estado, self.estado, motivo))
        if actual.conectado and anterior.orden != actual.orden:
            print(f"[sistema] orden {anterior.orden} -> {actual.orden}")
            self.eventos.append((tiempo_actual, self.estado, self.estado, f"orden {anterior.orden}->{actual.orden}"))
        if actual.conectado and anterior.estado != actual.estado and anterior.conectado:
            print(f"[sistema] recorrido {anterior.estado} -> {actual.estado}")

    def _en_pare(self, resultado_linea, resultado_senales, tiempo_actual):
        if not self.sistema.conectado:
            return super()._en_pare(resultado_linea, resultado_senales, tiempo_actual)
        if not self.permiso.disponible():
            return self.controlador.detener()
        self.permiso.usar()
        self.controlador.reiniciar()
        self._cambiar_estado(REANUDAR, tiempo_actual, "PARE liberado por el sistema")
        if not resultado_linea.valida:
            self._cambiar_estado(LINEA_PERDIDA, tiempo_actual, "línea inválida al salir de PARE")
            return self.controlador.girar_busqueda(self.signo_ultimo_error)
        return self.controlador.calcular(resultado_linea)

    def esperando_liberacion(self) -> bool:
        """Para la pantalla: True si está en PARE esperando al sistema."""
        return self.estado == PARE and self.sistema.conectado and not self.permiso.disponible()
