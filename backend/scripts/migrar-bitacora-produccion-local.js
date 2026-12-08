import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = dotenv.parse(await fs.readFile(path.join(dir, ".env"), "utf8"));
if (!["localhost", "127.0.0.1", "::1"].includes(String(env.DB_HOST).toLowerCase()) || String(env.DB_NAME).toLowerCase() !== "db500millas" || env.NODE_ENV === "production") throw new Error("Solo se permite aplicar esta migración en db500millas local.");
const c = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT || 3306), user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME });
try {
  const [prod] = await c.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='produccion'");
  const prodNames = new Set(prod.map(x => x.COLUMN_NAME));
  for (const [name, type] of [["ruta_stock", "ENUM('legacy','presentaciones_v1') NOT NULL DEFAULT 'legacy'"], ["estado", "ENUM('activa','anulada') NOT NULL DEFAULT 'activa'"]]) {
    if (!prodNames.has(name)) await c.query(`ALTER TABLE produccion ADD COLUMN ${name} ${type}`);
  }
  const [mov] = await c.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='movimientos_stock'");
  const movNames = new Set(mov.map(x => x.COLUMN_NAME));
  if (!movNames.has("id_operacion")) await c.query("ALTER TABLE movimientos_stock ADD COLUMN id_operacion INT NULL");
  if (!movNames.has("es_reversion")) await c.query("ALTER TABLE movimientos_stock ADD COLUMN es_reversion TINYINT(1) NOT NULL DEFAULT 0");
  await c.query("ALTER TABLE materia_prima MODIFY COLUMN stock DECIMAL(14,6) NOT NULL DEFAULT 0, MODIFY COLUMN stock_minimo DECIMAL(14,6) NOT NULL DEFAULT 10, MODIFY COLUMN factor_conversion DECIMAL(14,6) NOT NULL DEFAULT 1");
  await c.query("ALTER TABLE movimientos_stock MODIFY COLUMN cantidad DECIMAL(16,6) NOT NULL, MODIFY COLUMN stock_anterior DECIMAL(16,6) NOT NULL, MODIFY COLUMN stock_nuevo DECIMAL(16,6) NOT NULL");
  const [operationIndexes] = await c.query("SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='movimientos_stock' AND INDEX_NAME='idx_movimientos_operacion'");
  if (!operationIndexes.length) await c.query("CREATE INDEX idx_movimientos_operacion ON movimientos_stock (id_operacion, es_reversion)");
  await c.query(`CREATE TABLE IF NOT EXISTS produccion_operaciones (
    id_operacion INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    id_produccion INT NOT NULL,
    revision INT NOT NULL,
    estado ENUM('aplicada','revertida') NOT NULL DEFAULT 'aplicada',
    creada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_produccion_revision (id_produccion,revision),
    CONSTRAINT fk_operacion_produccion FOREIGN KEY (id_produccion) REFERENCES produccion(id_produccion) ON DELETE RESTRICT ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log("Bitácora de operaciones preparada en db500millas local. No se crearon operaciones ni movimientos históricos.");
} finally { await c.end(); }
