# backend/ — servidor local (por hacer)

Servidor que corre en la laptop (hotspot de Windows, `192.168.137.1`), sin internet.

- **Tecnología:** Node.js (≥ 22.13) + Express + Socket.IO.
- **Recibe del ESP32:** latido cada 1 s y eventos (`boot` + `seq`, con reenvío hasta recibir el ack).
- **Calcula y reparte al robot (Python):** `conectado`, `orden`, `liberaciones`, `estado`.
  El robot consulta cada ~200 ms.
- **Guarda** todo en la base de datos (ver `../database/`).

Primer paso (plan de ensayo, punto 2): un servidor puente mínimo, con los datos en memoria y los
endpoints de sincronización del ESP32 y del robot.
