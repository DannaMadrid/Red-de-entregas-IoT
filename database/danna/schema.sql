-- =====================================================================
--  Base de datos de la red de mini-entregas (SQLite, módulo node:sqlite).
--  Basada en el diseño de Michel (Proyecto-IoT-Auto), adaptada al
--  formato REAL que envía el ESP32 (backend/README.md):
--    - boot es texto ("82120cf8") y un evento se identifica por (boot, seq)
--    - los tipos de evento van en MAYÚSCULAS (SALIDA, LLEGADA, ENTREGA...)
--    - t_ms = reloj del ESP32 (ms desde que arrancó); recibido_ms = hora real
--
--  Se aplica con CREATE ... IF NOT EXISTS: ejecutarlo varias veces no
--  hace daño. El archivo .db se crea solo y NO se sube a git.
-- =====================================================================

-- Un recorrido = una ronda del carro: SALIDA (tarjeta) ... REINGRESO (tarjeta).
CREATE TABLE IF NOT EXISTS recorridos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  boot         TEXT    NOT NULL,          -- arranque del ESP32 en que ocurrió
  numero       INTEGER,                   -- número de ronda que lleva el ESP32 (esp32.recorrido)
  inicio_ms    INTEGER NOT NULL,          -- hora real de la SALIDA (ms desde 1970)
  inicio_t_ms  INTEGER,                   -- reloj del ESP32 en la SALIDA
  fin_ms       INTEGER,                   -- hora real del cierre (NULL mientras está en curso)
  fin_t_ms     INTEGER,                   -- reloj del ESP32 en el cierre
  estado       TEXT    NOT NULL DEFAULT 'en_curso'
               CHECK (estado IN ('en_curso', 'completado', 'incompleto', 'cancelado', 'interrumpido')),
  entregas     INTEGER NOT NULL DEFAULT 0, -- pulsadores confirmados en esta ronda
  hubo_lluvia  INTEGER NOT NULL DEFAULT 0, -- 1 si llovió con el carro en ruta
  temp_max_c   REAL                        -- temperatura más alta de la bodega durante la ronda
);
-- estado: completado = volvió con todas las entregas; incompleto = volvió con menos;
--         cancelado = el operario la canceló; interrumpido = el ESP32 se reinició a mitad de ronda.

-- Una fila por estación visitada en la ronda (se crea cuando llega el primer evento de esa estación).
-- Los tiempos son del reloj del ESP32 (t_ms): restarlos da duraciones exactas aunque
-- los eventos lleguen tarde al servidor (por ejemplo, si el WiFi se cayó un momento).
CREATE TABLE IF NOT EXISTS entregas (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  recorrido_id     INTEGER NOT NULL REFERENCES recorridos(id),
  estacion         TEXT    NOT NULL CHECK (estacion IN ('A', 'B')),
  aproximacion_t_ms INTEGER,  -- ultrasónico (APROXIMACION)
  llegada_t_ms      INTEGER,  -- fotocelda (LLEGADA)
  entrega_t_ms      INTEGER,  -- pulsador (ENTREGA)
  entrega_ms        INTEGER,  -- hora real de la entrega
  UNIQUE (recorrido_id, estacion)
);

-- Bitácora: TODOS los eventos del ESP32, tal como llegan.
CREATE TABLE IF NOT EXISTS eventos (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  boot          TEXT    NOT NULL,
  seq           INTEGER NOT NULL,
  tipo          TEXT    NOT NULL,  -- SALIDA, APROXIMACION, LLEGADA, ENTREGA, REINGRESO, ...
  estacion      TEXT,              -- 'A', 'B' o NULL (el ESP32 manda '-')
  anterior      TEXT,              -- estado antes (NULL en TEMP_ALTA / TEMP_NORMAL)
  nuevo         TEXT,              -- estado después
  detalle       TEXT,              -- RFID, pulsador A, temp=31.0C...
  t_ms          INTEGER,           -- reloj del ESP32
  recibido_ms   INTEGER NOT NULL,  -- hora real en que lo recibió el servidor
  recorrido_id  INTEGER REFERENCES recorridos(id),
  UNIQUE (boot, seq)               -- un evento nunca se guarda dos veces
);
CREATE INDEX IF NOT EXISTS idx_eventos_recorrido ON eventos (recorrido_id);

-- Foto periódica del ESP32 (cada 5 s y en cada cambio de estado): para graficar
-- la temperatura y la lluvia. No se guarda cada segundo para no llenar la BD.
CREATE TABLE IF NOT EXISTS lecturas (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  recibido_ms       INTEGER NOT NULL,
  boot              TEXT,
  estado            TEXT,
  temperatura       REAL,     -- NULL si el DHT no ha leído
  mojado            INTEGER,  -- 0/1: el sensor de lluvia ahora
  lluvia_recorrido  INTEGER,  -- 0/1: llovió en la ronda actual
  alarma            INTEGER,  -- 0/1: alarma de cadena de frío
  liberaciones      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_lecturas_hora ON lecturas (recibido_ms);
