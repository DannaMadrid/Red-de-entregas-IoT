"""Prueba aislada de la conexión Bluetooth con el mBot.

No carga la cámara ni la CNN: solo abre el canal RFCOMM con la misma
clase Robot del docente (comunicacion/robot_mbot.py) y envía comandos.
Sirve para separar un problema de Bluetooth de uno del resto del robot.

Uso (desde visionRobot1):
    .venv\\Scripts\\python.exe -m pruebas.probar_conexion_mbot
    .venv\\Scripts\\python.exe -m pruebas.probar_conexion_mbot --mover
    .venv\\Scripts\\python.exe -m pruebas.probar_conexion_mbot --mac 00:1B:10:21:2C:34

Sin --mover solo envía "x" (parar): el robot no se mueve, pero si el
comando sale sin error la conexión funciona. Con --mover envía un pulso
corto de avance ("w") y luego "x". Levante el robot o déjelo en el piso
con espacio libre.
"""

import argparse
import socket
import time

import config
from comunicacion.robot_mbot import Robot


def intentar_conexion(mac: str, puerto: int, intentos: int) -> Robot | None:
    """Recibe: MAC, canal RFCOMM y número de intentos.
    Devuelve: el Robot conectado, o None si todos los intentos fallaron.
    """
    for intento in range(1, intentos + 1):
        robot = Robot(mac, puerto)
        print(f"[prueba] intento {intento}/{intentos} (canal {puerto})")
        inicio = time.perf_counter()
        try:
            robot.conectar()
            print(f"[prueba] conectado en {time.perf_counter() - inicio:.1f} s")
            return robot
        except OSError as error:
            print(f"[prueba] falló tras {time.perf_counter() - inicio:.1f} s: {error}")
            time.sleep(2)
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--mac", default=config.MAC_MBOT, help="MAC del mBot (por defecto MAC_MBOT del .env)")
    parser.add_argument("--puerto", type=int, default=1, help="canal RFCOMM (el docente usa 1)")
    parser.add_argument("--intentos", type=int, default=3)
    parser.add_argument("--mover", action="store_true", help="enviar un pulso corto de avance")
    argumentos = parser.parse_args()

    if not argumentos.mac:
        raise SystemExit("[prueba] no hay MAC: defina MAC_MBOT en .env o use --mac")
    if not hasattr(socket, "AF_BLUETOOTH"):
        raise SystemExit("[prueba] este Python no soporta sockets Bluetooth")

    print(f"[prueba] MAC del mBot: {argumentos.mac}")
    robot = intentar_conexion(argumentos.mac, argumentos.puerto, argumentos.intentos)
    if robot is None:
        print("\n[prueba] NO se pudo conectar. Revise, en orden:")
        print("  1. mBot encendido y con el módulo Bluetooth puesto (LED del módulo parpadeando).")
        print("  2. mBot emparejado en Windows: Configuración > Bluetooth y dispositivos > Agregar dispositivo.")
        print("  3. Que ningún otro programa o celular (mBlock, app Makeblock) esté conectado al mBot.")
        print("  4. Que la MAC del .env sea la del mBot (Panel de control > Dispositivos > Propiedades).")
        raise SystemExit(1)

    try:
        robot.parar()
        if argumentos.mover:
            print("[prueba] avance corto...")
            robot.adelante()
            time.sleep(0.3)
            robot.parar()
        print("\n[prueba] OK: la conexión y el envío de comandos funcionan.")
    finally:
        robot.cerrar()


if __name__ == "__main__":
    main()
