// =====================================================================
//  Envío de los avisos por Telegram (Bot API, solo conexiones de SALIDA:
//  no hace falta abrir nada en el firewall).
//
//  Configuración: notificaciones/telegram.json (FUERA de git, el token es
//  secreto). Plantilla: telegram.ejemplo.json. Cómo llenarla: README.md.
//
//  Si no hay configuración, o Telegram/internet fallan, el servidor sigue
//  igual: el ESP32, el robot y la página no se enteran. No se reintenta
//  (un aviso tarde confunde más de lo que ayuda).
// =====================================================================
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { crearAvisador } from "./avisos.js";

const ARCHIVO = fileURLToPath(new URL("./telegram.json", import.meta.url));
const TIMEOUT_MS = 5000;

/** Envío real: POST a la Bot API. Lanza un error si Telegram no responde ok. */
export async function enviarTelegram(token, chatId, texto) {
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: texto }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await r.json().catch(() => null);
  if (!r.ok || !json?.ok) throw new Error(json?.description ?? `HTTP ${r.status}`);
}

/** Lee la configuración. Devuelve null si falta el archivo, el token o los chats. */
export function leerConfiguracion(archivo = ARCHIVO) {
  if (!existsSync(archivo)) return null;
  const config = JSON.parse(readFileSync(archivo, "utf8"));
  if (typeof config.token !== "string" || !config.token.includes(":")) return null;
  if (!config.chats || typeof config.chats !== "object") return null;
  return config;
}

/**
 * Crea la función para alRecibirSync, o null si Telegram no está configurado.
 * La función devuelve una promesa (solo la usan las pruebas; el servidor no la espera).
 */
export function crearNotificador({ archivo = ARCHIVO, enviar = enviarTelegram, registrar = console.log } = {}) {
  let config;
  try {
    config = leerConfiguracion(archivo);
  } catch (err) {
    registrar(`[telegram] no se pudo leer ${archivo}: ${err.message}`);
    return null;
  }
  if (!config) return null;

  const avisar = crearAvisador();
  const colas = {}; // una cola por chat: los mensajes de un mismo chat llegan en orden
  const erroresVistos = new Set();

  return function notificar(sync) {
    const envios = [];
    for (const { para, texto } of avisar(sync)) {
      const chatId = config.chats[para];
      if (chatId === undefined || chatId === null || chatId === "") continue; // destinatario sin chat
      const anterior = colas[para] ?? Promise.resolve();
      colas[para] = anterior
        .then(() => enviar(config.token, chatId, texto))
        .catch((err) => {
          const clave = `${para}: ${err.message}`;
          if (!erroresVistos.has(clave)) {
            erroresVistos.add(clave);
            registrar(`[telegram] no se pudo avisar a ${para}: ${err.message} (el sistema sigue igual)`);
          }
        });
      envios.push(colas[para]);
    }
    return Promise.all(envios);
  };
}
