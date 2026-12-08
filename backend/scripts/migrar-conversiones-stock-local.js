import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = dotenv.parse(await fs.readFile(path.join(dir, ".env"), "utf8"));
if (!["localhost", "127.0.0.1", "::1"].includes(String(env.DB_HOST).toLowerCase()) || String(env.DB_NAME).toLowerCase() !== "db500millas" || env.NODE_ENV === "production") throw new Error("Solo se permite esta migración en db500millas local.");
const c = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT || 3306), user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME });
try {
  await c.query(`CREATE TABLE IF NOT EXISTS conversiones_stock (
    id_conversion INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    clave_solicitud VARCHAR(36) NOT NULL UNIQUE,
    id_articulo_base INT NOT NULL,
    id_producto_origen INT NOT NULL,
    id_producto_destino INT NOT NULL,
    cantidad_origen INT NOT NULL,
    cantidad_destino INT NOT NULL,
    factor_origen DECIMAL(12,4) NOT NULL,
    factor_destino DECIMAL(12,4) NOT NULL,
    observacion VARCHAR(255) NULL,
    usuario_id INT NULL,
    fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_conversion_articulo FOREIGN KEY (id_articulo_base) REFERENCES articulos_base(id_articulo_base) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_conversion_origen FOREIGN KEY (id_producto_origen) REFERENCES productos(id_producto) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_conversion_destino FOREIGN KEY (id_producto_destino) REFERENCES productos(id_producto) ON DELETE RESTRICT ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const [columns] = await c.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='movimientos_stock' AND COLUMN_NAME='id_conversion'");
  if (!columns.length) await c.query("ALTER TABLE movimientos_stock ADD COLUMN id_conversion INT NULL");
  const [indexes] = await c.query("SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='movimientos_stock' AND INDEX_NAME='idx_movimientos_conversion'");
  if (!indexes.length) await c.query("CREATE INDEX idx_movimientos_conversion ON movimientos_stock(id_conversion)");
  console.log("Estructura de conversiones preparada en db500millas local; no se crearon conversiones históricas.");
} finally { await c.end(); }
