import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = dotenv.parse(await fs.readFile(path.join(dir, ".env"), "utf8"));
if (!["localhost", "127.0.0.1", "::1"].includes(String(env.DB_HOST).toLowerCase()) || String(env.DB_NAME).toLowerCase() !== "db500millas" || env.NODE_ENV === "production") throw new Error("Solo se permite esta operación en la base local.");
const c = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT || 3306), user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME });
try {
  await c.beginTransaction();
  const entries = [
    ["ALF_CAJA_PREMIUM", "Caja premium de alfajores"],
    ["ALF_MEDIA_DOCENA", "Media docena de alfajores"],
    ["ALF_INDIVIDUAL", "Alfajor individual"]
  ];
  for (const [code, name] of entries) {
    const [[presentation]] = await c.query("SELECT id_presentacion,id_articulo_base FROM presentaciones WHERE codigo=? AND activo=1", [code]);
    if (!presentation) throw new Error(`No existe la presentación ${code}.`);
    const [existing] = await c.query("SELECT id_producto,id_articulo_base,id_presentacion,stock FROM productos WHERE id_presentacion=? OR nombre=?", [presentation.id_presentacion, name]);
    if (existing.length) {
      if (existing.length !== 1 || Number(existing[0].id_articulo_base) !== Number(presentation.id_articulo_base) || Number(existing[0].id_presentacion) !== Number(presentation.id_presentacion)) throw new Error(`Conflicto de SKU: ${name}.`);
      continue;
    }
    await c.query("INSERT INTO productos (nombre,stock,tipo_producto,id_articulo_base,id_presentacion,activo) VALUES (?,0,'ALFAJOR',?,?,1)", [name,presentation.id_articulo_base,presentation.id_presentacion]);
  }
  await c.commit();
  console.log("SKU premium, media docena e individual disponibles con stock inicial 0.");
} catch (error) { await c.rollback(); throw error; } finally { await c.end(); }
