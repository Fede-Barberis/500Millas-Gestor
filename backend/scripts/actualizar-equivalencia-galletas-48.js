import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(SCRIPT_DIR, "..");
const TARGETS = [
    { code: "GAL_COMUN_PAQUETE", articleCode: "GALLETA_COMUN" },
    { code: "GAL_SEMILLAS_PAQUETE", articleCode: "GALLETA_SEMILLAS" }
];

function parseArgs(argv) {
    const profileArg = argv.find((arg) => arg.startsWith("--profile="));
    const profile = profileArg?.split("=")[1];
    const actions = argv.filter((arg) => ["--preflight", "--apply"].includes(arg));
    if (!profile || !["local", "production"].includes(profile)) {
        throw new Error("Indica --profile=local o --profile=production.");
    }
    if (actions.length > 1) throw new Error("Usa --preflight o --apply.");
    const confirmationArg = argv.find((arg) => arg.startsWith("--confirm-database="));
    return {
        profile,
        action: actions[0] || "--preflight",
        confirmDatabase: confirmationArg?.slice("--confirm-database=".length)
    };
}

async function loadEnvironment(profile) {
    const envFile = profile === "local" ? ".env" : ".env.production";
    const raw = await fs.readFile(path.join(BACKEND_DIR, envFile), "utf8");
    const env = dotenv.parse(raw);
    const host = String(env.DB_HOST || "").toLowerCase();
    const loopback = ["localhost", "127.0.0.1", "::1"].includes(host);
    if (!env.DB_NAME || (profile === "local" && String(env.DB_NAME).toLowerCase() !== "db500millas")) {
        throw new Error(`La base configurada no coincide con db500millas para el perfil ${profile}.`);
    }
    if (profile === "local" && !loopback) throw new Error("El perfil local requiere MySQL en loopback.");
    if (profile === "production" && loopback) {
        throw new Error("El perfil production requiere un host MySQL remoto.");
    }
    if (!env.DB_USER || !env.DB_HOST) throw new Error("Falta configuración de conexión en el archivo del perfil.");
    return { env, hostClass: loopback ? "local" : "remoto" };
}

async function inspect(connection, configuredDatabase) {
    const [databaseRows] = await connection.query("SELECT DATABASE() AS database_name");
    if (String(databaseRows[0]?.database_name || "").toLowerCase() !== String(configuredDatabase).toLowerCase()) {
        throw new Error("La conexión terminó en una base distinta a la indicada en el archivo de configuración.");
    }
    const [rows] = await connection.query(
        `SELECT p.codigo AS presentacion, p.nombre AS nombre_presentacion,
                p.factor_equivalencia, p.activo,
                a.codigo AS articulo, a.tipo_producto, a.unidad_base
         FROM presentaciones p
         JOIN articulos_base a ON a.id_articulo_base = p.id_articulo_base
         WHERE p.codigo IN (?, ?)
         ORDER BY p.codigo`,
        TARGETS.map((target) => target.code)
    );
    if (rows.length !== TARGETS.length) {
        throw new Error(`Se esperaban ${TARGETS.length} presentaciones objetivo y se encontraron ${rows.length}.`);
    }
    for (const target of TARGETS) {
        const row = rows.find((item) => item.presentacion === target.code);
        if (!row || row.articulo !== target.articleCode || row.tipo_producto !== "GALLETAS" ||
            row.nombre_presentacion !== "Paquete" || Number(row.activo) !== 1 ||
            ![40, 42, 48].includes(Number(row.factor_equivalencia))) {
            throw new Error(`La presentación ${target.code} no coincide con la estructura y los valores esperados; no se modificó nada.`);
        }
    }
    return rows;
}

async function main() {
    const { profile, action, confirmDatabase } = parseArgs(process.argv.slice(2));
    const { env, hostClass } = await loadEnvironment(profile);
    if (action === "--apply" && String(confirmDatabase || "").toLowerCase() !== String(env.DB_NAME).toLowerCase()) {
        throw new Error(`--apply requiere --confirm-database con el valor DB_NAME del archivo configurado para ${profile}. No se conectó.`);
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
        const rows = await inspect(connection, env.DB_NAME);
        if (action === "--preflight") {
            console.log(JSON.stringify({
                result: rows.every((row) => Number(row.factor_equivalencia) === 48) ? "already_updated" : "ready_for_review",
                profile,
                database: env.DB_NAME,
                hostClass,
                presentations: rows.map(({ presentacion, articulo, factor_equivalencia }) => ({ presentacion, articulo, factor_equivalencia })),
                writesPerformed: false
            }, null, 2));
            return;
        }

        await connection.beginTransaction();
        try {
            for (const target of TARGETS) {
                await connection.query(
                    `UPDATE presentaciones p
                     JOIN articulos_base a ON a.id_articulo_base = p.id_articulo_base
                    SET p.factor_equivalencia = 48.0000
                     WHERE p.codigo = ? AND a.codigo = ? AND p.factor_equivalencia IN (40.0000, 42.0000, 48.0000)`,
                    [target.code, target.articleCode]
                );
            }
            const verified = await inspect(connection, env.DB_NAME);
            if (verified.some((row) => Number(row.factor_equivalencia) !== 48)) {
                throw new Error("La verificación final no confirmó los factores 48.");
            }
            await connection.commit();
            console.log(JSON.stringify({ result: "updated", profile, database: env.DB_NAME, hostClass, presentations: verified.map(({ presentacion, factor_equivalencia }) => ({ presentacion, factor_equivalencia })) }, null, 2));
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.end();
    }
}

main().catch((error) => {
    console.error(`Actualización detenida: ${error.message}`);
    process.exitCode = 1;
});
