// =====================================================================
//  PLANTILLA de credenciales del WiFi (esta sí va en git).
//
//  1. Copien este archivo como  include/credenciales.h
//  2. Pongan el nombre y la clave del hotspot de Windows de la laptop
//     (Configuración > Red e Internet > Zona con cobertura inalámbrica
//     móvil). La banda debe ser 2,4 GHz: el ESP32 no ve redes de 5 GHz.
//
//  credenciales.h está en .gitignore: la clave nunca se sube al repo.
// =====================================================================
#pragma once

constexpr const char* WIFI_SSID = "NOMBRE_DEL_HOTSPOT";
constexpr const char* WIFI_CLAVE = "CLAVE_DEL_HOTSPOT";
