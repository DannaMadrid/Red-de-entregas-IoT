-- =====================================================================
--  Base de datos de la red de mini-entregas (SQLite, node:sqlite).
--  Se aplica sola al arrancar el servidor (database/db.js).
--  Solo se guardan EVENTOS y muestras de temperatura; las rondas y las
--  métricas se calculan al consultar (database/rondas.js).
-- =====================================================================

-- Todo lo que pasa en la maqueta (ver frontend/README.md: tipos y estados).
CREATE TABLE IF NOT EXISTS eventos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  boot        TEXT    NOT NULL,       -- arranque del ESP32 (cambia en cada reinicio)
  seq         INTEGER NOT NULL,       -- número del evento dentro del arranque (vuelve a 1)
  tipo        TEXT    NOT NULL,       -- SALIDA, APROXIMACION, LLEGADA, ENTREGA, REINGRESO...
  estacion    TEXT,                   -- 'A', 'B' o '-'
  anterior    TEXT,                   -- estado antes (NULL en TEMP_ALTA/TEMP_NORMAL)
  nuevo       TEXT,                   -- estado después
  detalle     TEXT,                   -- RFID, ultrasonico, pulsador A, temp=31.0C...
  t_ms        INTEGER,                -- ms desde que arrancó el ESP32
  recibido_ms INTEGER NOT NULL,       -- hora real en que llegó al servidor (ms desde 1970)
  UNIQUE (boot, seq)                  -- un evento nunca se guarda dos veces
);
CREATE INDEX IF NOT EXISTS eventos_por_hora ON eventos (recibido_ms);
CREATE INDEX IF NOT EXISTS eventos_por_tipo ON eventos (tipo, recibido_ms);

-- Temperatura de la bodega (DHT22), una muestra cada 30 s como máximo.
CREATE TABLE IF NOT EXISTS temperaturas (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  recibido_ms INTEGER NOT NULL,
  temperatura REAL    NOT NULL,
  alarma      INTEGER NOT NULL        -- 1 = alarma de temperatura activa (buzzer sonando)
);
CREATE INDEX IF NOT EXISTS temperaturas_por_hora ON temperaturas (recibido_ms);
