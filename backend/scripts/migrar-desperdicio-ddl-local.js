import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = dotenv.parse(await fs.readFile(path.join(backendDir, ".env"), "utf8"));
const host = String(env.DB_HOST || "").toLowerCase();
if (!["localhost", "127.0.0.1", "::1"].includes(host) || String(env.DB_NAME).toLowerCase() !== "db500millas" || env.NODE_ENV === "production") {
    throw new Error("Se rechazó la operación: este ejecutor solo permite la base local db500millas.");
}

const connection = await mysql.createConnection({
    host: env.DB_HOST,
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    connectTimeout: 10000
});

try {
    const [dbRows] = await connection.query("SELECT DATABASE() AS db");
    if (String(dbRows[0]?.db).toLowerCase() !== "db500millas") throw new Error("La conexión no quedó en db500millas.");
    const [columns] = await connection.query(
        "SELECT COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='produccion' AND COLUMN_NAME='desperdicio_ddl'"
    );
    if (!columns.length) {
        await connection.query("ALTER TABLE produccion ADD COLUMN desperdicio_ddl TINYINT(1) NOT NULL DEFAULT 1");
        console.log("Columna desperdicio_ddl agregada a la base local; producciones existentes reciben el valor predeterminado 1.");
    } else {
        const column = columns[0];
        if (!String(column.COLUMN_TYPE).startsWith("tinyint(1)") || column.IS_NULLABLE !== "NO" || Number(column.COLUMN_DEFAULT) !== 1) {
            throw new Error("La columna ya existe con una definición distinta; no se modificó.");
        }
        console.log("La columna ya existe con la definición esperada; no se hicieron cambios.");
    }
    const [verify] = await connection.query(
        "SELECT COUNT(*) AS total, SUM(desperdicio_ddl IS NULL) AS nulos, SUM(desperdicio_ddl NOT IN (0,1)) AS invalidos FROM produccion"
    );
    if (Number(verify[0].nulos || 0) || Number(verify[0].invalidos || 0)) throw new Error("La verificación de valores falló.");
    console.log(JSON.stringify({ database: dbRows[0].db, productions: Number(verify[0].total), nullValues: Number(verify[0].nulos || 0), invalidValues: Number(verify[0].invalidos || 0) }));
} finally {
    await connection.end();
}
