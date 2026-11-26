# database/ — base de datos (por hacer)

- **Motor:** SQLite con el módulo `node:sqlite` de Node.js (≥ 22.13). No requiere instalar nada aparte.
- **Archivo previsto:** `schema.sql` (tablas de rondas, eventos, entregas y lecturas de sensores).
- Los estados deben usar los mismos nombres de la máquina de la ronda
  (`mini-entregas-iot/lib/recorrido`): EN_BODEGA, SALIDA_AUTORIZADA, APROXIMANDO_A, EN_ESTACION_A,
  ENTREGADO_A, APROXIMANDO_B, EN_ESTACION_B, ENTREGADO_B.
