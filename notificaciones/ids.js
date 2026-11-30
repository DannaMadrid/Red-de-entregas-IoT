// =====================================================================
//  Muestra el chat_id de cada persona que le escribió al bot (/start).
//  Uso (desde backend/):  npm run telegram:ids
//  Antes: poner el token en notificaciones/telegram.json (ver README.md).
//  Solo hace una consulta de SALIDA a Telegram (getUpdates).
// =====================================================================
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const archivo = fileURLToPath(new URL("./telegram.json", import.meta.url));

if (!existsSync(archivo)) {
  console.log("Falta notificaciones/telegram.json.");
  console.log("Copien telegram.ejemplo.json como telegram.json y pongan el token que les dio @BotFather.");
  process.exit(1);
}

const { token } = JSON.parse(readFileSync(archivo, "utf8"));
try {
  const r = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, { signal: AbortSignal.timeout(8000) });
  const json = await r.json();
  if (!json.ok) {
    console.log(`Telegram respondió: ${json.description} (¿el token está bien copiado?)`);
    process.exit(1);
  }
  const vistos = new Map();
  for (const u of json.result) {
    const chat = (u.message ?? u.edited_message ?? u.my_chat_member)?.chat;
    if (chat) vistos.set(chat.id, chat);
  }
  if (vistos.size === 0) {
    console.log("Nadie le ha escrito al bot todavía. Que cada uno (conductor, bodega, estación) le envíe /start");
    console.log("desde su Telegram y vuelvan a ejecutar npm run telegram:ids.");
  } else {
    console.log("Chats que le escribieron al bot (copien el número en telegram.json):");
    for (const c of vistos.values()) {
      const nombre = c.title ?? [c.first_name, c.last_name].filter(Boolean).join(" ");
      console.log(`  ${c.id}\t${nombre}${c.username ? ` (@${c.username})` : ""}`);
    }
  }
} catch (err) {
  console.log(`No se pudo consultar a Telegram: ${err.message}. ¿La laptop tiene internet (datos del hotspot)?`);
  process.exit(1);
}
