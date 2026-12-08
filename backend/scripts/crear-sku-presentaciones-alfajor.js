import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(SCRIPT_DIR, "..");
const FRONTEND_PUBLIC_DIR = path.resolve(BACKEND_DIR, "..", "frontend", "public");
const MIGRATION_KEY = "etapa1_catalogo_presentaciones_v2";

const PROFILES = {
    local: { envFile: ".env", expectedDatabase: "db500millas", host: "local" },
    production: { envFile: ".env.production", expectedDatabase: null, host: "remote" }
};

const PRODUCTS = [
    { presentation: "ALF_PAQUETE_COMUN", article: "ALFAJOR", name: null, image: "/assets/img/pa-1-BBn00qZt.webp", required: true },
    { presentation: "ALF_CAJA_PREMIUM", article: "ALFAJOR", name: "Caja premium", image: "/assets/img/ca-1-CcZbLTVE.webp", required: false },
    { presentation: "ALF_MEDIA_DOCENA", article: "ALFAJOR", name: "Media docena", image: "/assets/img/alfajores.jpg", required: false },
    { presentation: "ALF_INDIVIDUAL", article: "ALFAJOR", name: "Alfajor individual", image: "/assets/img/alfajor-1.webp", required: false },
    { presentation: "GAL_COMUN_PAQUETE", article: "GALLETA_COMUN", name: null, image: "/assets/img/gc-1-IRd1IuRs.jpg", required: true },
    { presentation: "GAL_SEMILLAS_PAQUETE", article: "GALLETA_SEMILLAS", name: null, image: "/assets/img/gcs-1-Boappfqz.webp", required: true }
];

function parseArgs(argv) {
    const profileArg = argv.find((arg) => arg.startsWith("--profile="));
    const profile = profileArg?.slice("--profile=".length);
    const actions = argv.filter((arg) => ["--preflight", "--apply"].includes(arg));
    const confirmArg = argv.find((arg) => arg.startsWith("--confirm-database="));
    if (!profile || !PROFILES[profile]) throw new Error("Indica --profile=local o --profile=production.");
    if (actions.length > 1) throw new Error("Usa una sola acción: --preflight o --apply.");
    return { profile, action: actions[0] || "--preflight", confirmDatabase: confirmArg?.slice("--confirm-database=".length) };
}

async function loadEnvironment(profileName) {
    const profile = PROFILES[profileName];
    const envPath = path.join(BACKEND_DIR, profile.envFile);
    let raw;
    try {
        raw = await fs.readFile(envPath, "utf8");
    } catch {
        throw new Error(`No se encontró el archivo de entorno del perfil ${profileName}.`);
    }
    const env = dotenv.parse(raw);
    const host = String(env.DB_HOST || "").toLowerCase();
    const isLocal = ["localhost", "127.0.0.1", "::1"].includes(host);
    if (!env.DB_HOST || !env.DB_NAME || !env.DB_USER) throw new Error("Falta DB_HOST, DB_NAME o DB_USER.");
    if (profile.expectedDatabase && env.DB_NAME.toLowerCase() !== profile.expectedDatabase) throw new Error("DB_NAME no coincide con el perfil local.");
    if (profile.host === "local" && !isLocal) throw new Error("El perfil local requiere MySQL en loopback.");
    if (profile.host === "remote" && isLocal) throw new Error("El perfil production requiere un host remoto.");
    return { env, hostClass: isLocal ? "local" : "remoto" };
}

async function tableExists(connection, tableName) {
    const [rows] = await connection.query(
        "SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?",
        [tableName]
    );
    return Number(rows[0].total) === 1;
}

async function validateCatalog(connection) {
    const [databaseRows] = await connection.query("SELECT DATABASE() AS database_name");
    if (!databaseRows[0]?.database_name) throw new Error("No se pudo confirmar la base conectada.");

    const [migrationRows] = await connection.query(
        "SELECT profile,status,checkpoint FROM _gestor_schema_migrations WHERE migration_key=?",
        [MIGRATION_KEY]
    );
    if (migrationRows.length !== 1 || migrationRows[0].status !== "applied" || migrationRows[0].checkpoint !== "verified") {
        throw new Error("La Etapa 1 no figura aplicada y verificada en esta base.");
    }
    if (!await tableExists(connection, "productos") || !await tableExists(connection, "presentaciones") || !await tableExists(connection, "articulos_base")) {
        throw new Error("Faltan tablas requeridas por la Etapa 1.");
    }

    const [productColumns] = await connection.query(
        "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='productos'"
    );
    const productColumnNames = new Set(productColumns.map((row) => row.COLUMN_NAME));
    for (const column of ["imagen", "tipo_producto", "stock", "activo", "id_articulo_base", "id_presentacion"]) {
        if (!productColumnNames.has(column)) throw new Error(`Falta productos.${column}.`);
    }

    const [rows] = await connection.query(
        `SELECT p.id_producto,p.nombre,p.tipo_producto,p.imagen,p.stock,p.activo,
                p.id_articulo_base,p.id_presentacion,a.codigo AS articulo_codigo,
                pr.codigo AS presentacion_codigo,pr.factor_equivalencia,pr.activo AS presentacion_activa
         FROM productos p
         JOIN presentaciones pr ON pr.id_presentacion=p.id_presentacion
         JOIN articulos_base a ON a.id_articulo_base=p.id_articulo_base
         WHERE pr.codigo IN (${PRODUCTS.map(() => "?").join(",")})
         ORDER BY p.id_producto`,
        PRODUCTS.map((item) => item.presentation)
    );

    const result = PRODUCTS.map((spec) => {
        const matches = rows.filter((row) => row.presentacion_codigo === spec.presentation);
        if (matches.length > 1) throw new Error(`Hay más de un producto asociado a ${spec.presentation}.`);
        const product = matches[0] || null;
        if (spec.required && !product) throw new Error(`Falta el producto existente para ${spec.presentation}.`);
        if (product && (product.articulo_codigo !== spec.article || product.tipo_producto !== (spec.article === "ALFAJOR" ? "ALFAJOR" : "GALLETAS") || Number(product.activo) !== 1 || Number(product.presentacion_activa) !== 1)) {
            throw new Error(`El producto asociado a ${spec.presentation} tiene una relación o tipo incompatible.`);
        }
        return { spec, product };
    });

    const missing = result.filter(({ spec, product }) => !product);
    if (missing.length) {
        const names = missing.map(({ spec }) => spec.name);
        const [conflicts] = await connection.query(
            `SELECT id_producto,nombre FROM productos WHERE LOWER(nombre) IN (${names.map(() => "LOWER(?)").join(",")})`,
            names
        );
        if (conflicts.length) throw new Error("Hay nombres de SKU que ya están ocupados por productos sin asociación; revisión manual requerida.");
    }

    for (const { spec } of result) {
        if (spec.image) await fs.access(path.join(FRONTEND_PUBLIC_DIR, spec.image.replace(/^\//, "")));
    }
    return { databaseName: databaseRows[0].database_name, migration: migrationRows[0], items: result };
}

async function apply(connection, state) {
    await connection.beginTransaction();
    try {
        const current = await validateCatalog(connection);
        for (const { spec, product } of current.items) {
            const [presentationRows] = await connection.query(
                `SELECT pr.id_presentacion,pr.id_articulo_base,a.tipo_producto
                 FROM presentaciones pr JOIN articulos_base a ON a.id_articulo_base=pr.id_articulo_base
                 WHERE pr.codigo=? FOR UPDATE`,
                [spec.presentation]
            );
            if (presentationRows.length !== 1 || presentationRows[0].tipo_producto !== (spec.article === "ALFAJOR" ? "ALFAJOR" : "GALLETAS")) {
                throw new Error(`La presentación ${spec.presentation} cambió durante la operación.`);
            }
            const presentation = presentationRows[0];
            if (product) {
                const [lockedRows] = await connection.query(
                    "SELECT id_producto,stock,imagen,id_articulo_base,id_presentacion,tipo_producto,activo FROM productos WHERE id_producto=? FOR UPDATE",
                    [product.id_producto]
                );
                const locked = lockedRows[0];
                if (!locked || Number(locked.id_articulo_base) !== Number(presentation.id_articulo_base) || Number(locked.id_presentacion) !== Number(presentation.id_presentacion) || locked.tipo_producto !== presentation.tipo_producto || Number(locked.activo) !== 1) {
                    throw new Error(`El producto de ${spec.presentation} cambió durante la operación.`);
                }
                if ((locked.imagen || null) !== (spec.image || null)) {
                    await connection.query("UPDATE productos SET imagen=? WHERE id_producto=?", [spec.image, locked.id_producto]);
                }
            } else {
                await connection.query(
                    `INSERT INTO productos (nombre,stock,imagen,tipo_producto,id_articulo_base,id_presentacion,activo)
                     VALUES (?,0,?,?,?, ?,1)`,
                    [spec.name, spec.image, presentation.tipo_producto, presentation.id_articulo_base, presentation.id_presentacion]
                );
            }
        }
        const verified = await validateCatalog(connection);
        if (verified.items.some(({ product }) => !product)) throw new Error("La verificación final encontró SKU faltantes.");
        await connection.commit();
        return verified;
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

async function main() {
    const { profile, action, confirmDatabase } = parseArgs(process.argv.slice(2));
    const { env, hostClass } = await loadEnvironment(profile);
    if (action === "--apply" && String(confirmDatabase || "").toLowerCase() !== env.DB_NAME.toLowerCase()) {
        throw new Error(`--apply requiere --confirm-database con el valor DB_NAME del perfil ${profile}. No se conectó.`);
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
        const state = await validateCatalog(connection);
        if (action === "--preflight") {
            console.log(JSON.stringify({
                result: "ready_for_review",
                profile,
                hostClass,
                migration: state.migration,
                products: state.items.map(({ spec, product }) => ({
                    presentation: spec.presentation,
                    productId: product?.id_producto ?? null,
                    name: product?.nombre ?? spec.name,
                    image: spec.image,
                    action: product ? ((product.imagen || null) === (spec.image || null) ? "already_correct" : "assign_image") : "create_with_zero_stock"
                })),
                writesPerformed: false
            }, null, 2));
            return;
        }
        const final = await apply(connection, state);
        console.log(JSON.stringify({
            result: "applied",
            profile,
            hostClass,
            products: final.items.map(({ spec, product }) => ({
                id: product.id_producto,
                name: product.nombre,
                presentation: spec.presentation,
                image: product.imagen || null
            })),
            newProductsStartAtZero: true,
            existingStocksChanged: false,
            stockMovementsCreated: false
        }, null, 2));
    } finally {
        await connection.end();
    }
}

main().catch((error) => {
    console.error(`SKU de presentaciones detenidos: ${error.message}`);
    process.exitCode = 1;
});
