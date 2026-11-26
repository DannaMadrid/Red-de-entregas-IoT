"""Franja con el estado del sistema IoT en la parte inferior del mosaico."""

import cv2

from control.estados_sistema import ESPERA_SISTEMA
from control.sistema import DETENERSE, LENTO

# Colores BGR
GRIS = (150, 150, 150)
VERDE = (80, 200, 80)
AMARILLO = (0, 210, 240)
ROJO = (60, 60, 230)


def dibujar_estado_sistema(imagen, maquina) -> None:
    """Escribe sobre la imagen (en su lugar) la orden, las liberaciones y
    si el robot está esperando al sistema.

    Recibe: imagen (mosaico BGR) y maquina (MaquinaEstadosSistema).
    """
    sistema = maquina.sistema
    if not sistema.conectado:
        texto, color = "SISTEMA: sin conexion -> PARE de 3 s (modo degradado)", GRIS
    else:
        color = {DETENERSE: ROJO, LENTO: AMARILLO}.get(sistema.orden, VERDE)
        usadas = maquina.permiso.usadas if maquina.permiso.usadas is not None else "-"
        texto = f"SISTEMA {sistema.estado} | orden {sistema.orden} | lib {sistema.liberaciones} (usadas {usadas})"
        if maquina.estado == ESPERA_SISTEMA or maquina.en_espera_sistema:
            texto += " | DETENIDO POR EL SISTEMA"
        elif maquina.esperando_liberacion():
            texto += " | PARE: ESPERANDO LIBERACION"
            color = ROJO

    alto, ancho = imagen.shape[:2]
    cv2.rectangle(imagen, (0, alto - 26), (ancho, alto), (30, 30, 30), -1)
    cv2.putText(imagen, texto, (8, alto - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 1, cv2.LINE_AA)
