import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(SCRIPT_DIR, "..");
const MIGRATION_KEY = "etapa1_catalogo_presentaciones_v2";
const TRACKING_TABLE = "_gestor_schema_migrations";

const CATALOG = {
    articles: [
        { code: "ALFAJOR", name: "Alfajor", type: "ALFAJOR", unit: "alfajores" },
        { code: "GALLETA_COMUN", name: "Galletita común", type: "GALLETAS", unit: "galletitas" },
        { code: "GALLETA_SEMILLAS", name: "Galletita con semillas", type: "GALLETAS", unit: "galletitas" }
    ],
    presentations: [
        { code: "ALF_PAQUETE_COMUN", articleCode: "ALFAJOR", name: "Paquete común", factor: "12.0000" },
        { code: "ALF_CAJA_PREMIUM", articleCode: "ALFAJOR", name: "Caja premium", factor: "12.0000" },
        { code: "ALF_MEDIA_DOCENA", articleCode: "ALFAJOR", name: "Media docena", factor: "6.0000" },
        { code: "ALF_INDIVIDUAL", articleCode: "ALFAJOR", name: "Individual", factor: "1.0000" },
        { code: "GAL_COMUN_PAQUETE", articleCode: "GALLETA_COMUN", name: "Paquete", factor: "48.0000" },
        { code: "GAL_SEMILLAS_PAQUETE", articleCode: "GALLETA_SEMILLAS", name: "Paquete", factor: "48.0000" }
    ]
};

// IDs deliberadamente distintos por entorno. Los nombres actúan como control
// adicional; no se deducen ni se sincronizan IDs entre local y producción.
const PROFILES = {
    local: {
        envFile: ".env",
        expectedDatabase: "db500millas",
        requireLoopback: true,
        products: [
            { id: 1, expectedName: "Paquete comun", expectedType: "ALFAJOR", presentationCode: "ALF_PAQUETE_COMUN" },
            { id: 2, expectedName: "Galleta M. S/S", expectedType: "GALLETAS", presentationCode: "GAL_COMUN_PAQUETE" },
            { id: 3, expectedName: "Galleta M. C/S", expectedType: "GALLETAS", presentationCode: "GAL_SEMILLAS_PAQUETE" }
        ]
    },
    production: {
        envFile: ".env.production",
        // Production DB names vary by provider. The explicit env file, remote
        // host check, and write confirmation below identify the target.
        expectedDatabase: null,
        requireProduction: true,
        products: [
            { id: 4, expectedName: "Alfajor", expectedType: "ALFAJOR", presentationCode: "ALF_PAQUETE_COMUN", renameTo: "Paquete común de alfajores" },
            { id: 5, expectedName: "Galletas Marinas s/s", expectedType: "GALLETAS", presentationCode: "GAL_COMUN_PAQUETE" },
            { id: 6, expectedName: "Galletas Marinas c/s", expectedType: "GALLETAS", presentationCode: "GAL_SEMILLAS_PAQUETE" }
        ]
    }
};

const normalize = (value) => String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("es");

const quoteIdentifier = (value) => `\`${String(value).replace(/`/g, "``")}\``;

function parseArgs(argv) {
    const args = new Set(argv);
    const profileArg = argv.find((arg) => arg.startsWith("--profile="));
    const profile = profileArg?.split("=")[1] || argv[argv.indexOf("--profile") + 1];
    const actions = ["--preflight", "--apply", "--resume", "--recover-untracked", "--rollback", "--status"].filter((arg) => args.has(arg));
    if (!profile || !PROFILES[profile]) {
        throw new Error("Indica --profile local o --profile production.");
    }
    if (actions.length > 1) throw new Error("Usa una sola acción: --preflight, --apply, --resume, --recover-untracked, --rollback o --status.");
    const confirmationArg = argv.find((arg) => arg.startsWith("--confirm-database="));
    const confirmDatabase = confirmationArg?.slice("--confirm-database=".length);
    return { profile, action: actions[0] || "--preflight", confirmDatabase };
}

function requireWriteConfirmation(profileName, action, env, confirmDatabase) {
    const writeActions = ["--apply", "--resume", "--recover-untracked", "--rollback"];
    if (!writeActions.includes(action)) return;
    if (!confirmDatabase || normalize(confirmDatabase) !== normalize(env.DB_NAME)) {
        throw new Error(`La acción ${action} requiere --confirm-database con el valor DB_NAME del archivo configurado para ${profileName}. No se conectó.`);
    }
}

async function loadEnvironment(profileName) {
    const profile = PROFILES[profileName];
    const envPath = path.join(BACKEND_DIR, profile.envFile);
    let raw;
    try {
        raw = await fs.readFile(envPath, "utf8");
    } catch {
        throw new Error(`No se encontró el archivo de configuración esperado para el perfil ${profileName}.`);
    }
    const env = dotenv.parse(raw);
    const host = String(env.DB_HOST || "").toLowerCase();
    const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(host);
    if (!env.DB_NAME || (profile.expectedDatabase && normalize(env.DB_NAME) !== profile.expectedDatabase)) {
        throw new Error(`La base configurada no coincide con el perfil ${profileName}; no se conectó.`);
    }
    if (profile.requireLoopback && !isLoopback) {
        throw new Error("El perfil local solo acepta un servidor MySQL en loopback.");
    }
    if (profile.requireProduction && isLoopback) {
        throw new Error("El perfil production requiere un host MySQL no local.");
    }
    if (!env.DB_HOST || !env.DB_NAME || !env.DB_USER) {
        throw new Error("Falta DB_HOST, DB_NAME o DB_USER en la configuración del perfil seleccionado.");
    }
    return { env, hostClass: isLoopback ? "local" : "remoto" };
}

async function tableExists(connection, tableName) {
    const [rows] = await connection.query(
        "SELECT COUNT(*) AS count FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
        [tableName]
    );
    return Number(rows[0].count) > 0;
}

async function getColumns(connection, tableName) {
    const [rows] = await connection.query(
        "SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION",
        [tableName]
    );
    return rows;
}

async function getIndexes(connection, tableName) {
    const [rows] = await connection.query(
        "SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY INDEX_NAME, SEQ_IN_INDEX",
        [tableName]
    );
    return rows;
}

async function getForeignKeys(connection, tableName) {
    const [rows] = await connection.query(
        `SELECT k.CONSTRAINT_NAME, k.COLUMN_NAME, k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME, k.ORDINAL_POSITION, r.DELETE_RULE, r.UPDATE_RULE
         FROM information_schema.KEY_COLUMN_USAGE k
         JOIN information_schema.REFERENTIAL_CONSTRAINTS r
           ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
          AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
          AND r.TABLE_NAME = k.TABLE_NAME
         WHERE k.CONSTRAINT_SCHEMA = DATABASE() AND k.TABLE_NAME = ?
           AND k.REFERENCED_TABLE_NAME IS NOT NULL
         ORDER BY k.CONSTRAINT_NAME, k.ORDINAL_POSITION`,
        [tableName]
    );
    return rows;
}

async function getMigrationRow(connection) {
    if (!await tableExists(connection, TRACKING_TABLE)) return null;
    const [rows] = await connection.query(
        `SELECT migration_key, profile, status, checkpoint, before_state FROM ${quoteIdentifier(TRACKING_TABLE)} WHERE migration_key = ?`,
        [MIGRATION_KEY]
    );
    return rows[0] || null;
}

async function ensureTrackingTable(connection) {
    await connection.query(`CREATE TABLE IF NOT EXISTS ${quoteIdentifier(TRACKING_TABLE)} (
        migration_key VARCHAR(120) NOT NULL PRIMARY KEY,
        profile VARCHAR(20) NOT NULL,
        status VARCHAR(20) NOT NULL,
        checkpoint VARCHAR(80) NOT NULL,
        before_state JSON NOT NULL,
        started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        finished_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

async function checkpoint(connection, value) {
    const [result] = await connection.query(
        `UPDATE ${quoteIdentifier(TRACKING_TABLE)} SET checkpoint = ? WHERE migration_key = ?`,
        [value, MIGRATION_KEY]
    );
    if (result.affectedRows !== 1) {
        throw new Error(`No se pudo registrar el checkpoint '${value}'; la migración se detuvo.`);
    }
}

async function inspect(connection, profileName, configuredDatabase) {
    const profile = PROFILES[profileName];
    const [dbRows] = await connection.query("SELECT DATABASE() AS database_name");
    const databaseName = dbRows[0]?.database_name;
    if (!databaseName || normalize(databaseName) !== normalize(configuredDatabase) ||
        (profile.expectedDatabase && normalize(databaseName) !== profile.expectedDatabase)) {
        throw new Error("La conexión terminó en una base distinta a la esperada.");
    }

    if (!await tableExists(connection, "productos")) throw new Error("No existe la tabla productos.");
    const productColumns = await getColumns(connection, "productos");
    const productColumnNames = new Set(productColumns.map((column) => column.COLUMN_NAME));
    const stageProductColumns = ["id_articulo_base", "id_presentacion", "activo"];
    const presentProductColumns = stageProductColumns.filter((column) => productColumnNames.has(column));
    if (presentProductColumns.length) {
        throw new Error(`productos ya tiene columnas de etapa 1 (${presentProductColumns.join(", ")}); verificar marcador y recuperar manualmente. No se aplicó ningún cambio.`);
    }

    const productRows = [];
    for (const expected of profile.products) {
        const [rows] = await connection.query(
            "SELECT id_producto, nombre, tipo_producto, stock, imagen FROM productos WHERE id_producto = ?",
            [expected.id]
        );
        const row = rows[0];
        if (!row || normalize(row.nombre) !== normalize(expected.expectedName) || row.tipo_producto !== expected.expectedType) {
            throw new Error(`El producto esperado para el perfil ${profileName} no coincide (ID ${expected.id}); se detuvo sin cambios.`);
        }
        productRows.push({ ...row, expected });
    }
    const productFksBefore = await getForeignKeys(connection, "productos");
    if (productFksBefore.some((key) => ["id_articulo_base", "id_presentacion"].includes(key.COLUMN_NAME))) {
        throw new Error("Hay claves foráneas preexistentes para columnas de etapa 1; revisión manual requerida.");
    }

    const renameTarget = profile.products.find((item) => item.renameTo)?.renameTo;
    if (renameTarget) {
        const [conflicts] = await connection.query(
            "SELECT id_producto FROM productos WHERE nombre = ? AND id_producto <> ?",
            [renameTarget, profile.products.find((item) => item.renameTo).id]
        );
        if (conflicts.length) throw new Error(`El nombre destino de ID 4 ya está ocupado por otro producto; se detuvo sin cambios.`);
    }

    const hasArticles = await tableExists(connection, "articulos_base");
    const hasPresentations = await tableExists(connection, "presentaciones");
    if (hasArticles !== hasPresentations) throw new Error("Solo existe una de las tablas nuevas; requiere recuperación manual.");

    let articleState = null;
    let presentationState = null;
    if (hasArticles) {
        const [articleCount] = await connection.query("SELECT COUNT(*) AS count FROM articulos_base");
        const [presentationCount] = await connection.query("SELECT COUNT(*) AS count FROM presentaciones");
        articleState = {
            columns: await getColumns(connection, "articulos_base"),
            indexes: await getIndexes(connection, "articulos_base"),
            count: Number(articleCount[0].count)
        };
        presentationState = {
            columns: await getColumns(connection, "presentaciones"),
            indexes: await getIndexes(connection, "presentaciones"),
            foreignKeys: await getForeignKeys(connection, "presentaciones"),
            count: Number(presentationCount[0].count)
        };
        if (articleState.count !== 0 || presentationState.count !== 0) {
            throw new Error("Las tablas de catálogo ya contienen datos sin una migración registrada; se detuvo sin cambios.");
        }
        const articleNames = new Set(articleState.columns.map((column) => column.COLUMN_NAME));
        const presentationNames = new Set(presentationState.columns.map((column) => column.COLUMN_NAME));
        const knownArticleShape = ["id_articulo_base", "nombre", "tipo_producto", "unidad_base", "activo"]
            .every((column) => articleNames.has(column)) && !articleNames.has("codigo");
        const knownPresentationShape = ["id_presentacion", "id_articulo_base", "nombre", "factor_equivalencia", "activo"]
            .every((column) => presentationNames.has(column)) && !presentationNames.has("codigo");
        if (!knownArticleShape || !knownPresentationShape) {
            throw new Error("Las tablas vacías existentes no tienen la estructura conocida de Sequelize; se detuvo sin cambios.");
        }
        if (presentationState.foreignKeys.length !== 1 ||
            presentationState.foreignKeys[0].REFERENCED_TABLE_NAME !== "articulos_base" ||
            presentationState.foreignKeys[0].DELETE_RULE !== "CASCADE") {
            throw new Error("La FK existente de presentaciones no coincide con la estructura vacía conocida; se detuvo sin cambios.");
        }
    }

    const migration = await getMigrationRow(connection);
    if (migration && migration.profile !== profileName) {
        throw new Error("La migración ya tiene estado para otro perfil en esta base; no se mezclan perfiles.");
    }
    if (migration?.status === "applying") {
        throw new Error(`Hay una ejecución parcial en checkpoint '${migration.checkpoint}'. Usa --resume después de revisar el estado.`);
    }

    return {
        profile: profileName,
        databaseName,
        productRows,
        productColumns: productColumns.map((column) => column.COLUMN_NAME),
        productIndexes: await getIndexes(connection, "productos"),
        productForeignKeys: await getForeignKeys(connection, "productos"),
        tablesExisted: { articles: hasArticles, presentations: hasPresentations },
        articleState,
        presentationState,
        migration
    };
}

function assertExistingStageColumn(column, expectedType, expectedNullable) {
    if (!column || !String(column.COLUMN_TYPE).startsWith(expectedType) || column.IS_NULLABLE !== expectedNullable) {
        throw new Error("Una columna de etapa 1 preexistente tiene definición incompatible.");
    }
}

async function ensureColumn(connection, table, column, definition, expectedType, nullable) {
    const columns = await getColumns(connection, table);
    const found = columns.find((item) => item.COLUMN_NAME === column);
    if (found) {
        if (column === "codigo" && expectedType === "varchar(60)") {
            if (!String(found.COLUMN_TYPE).startsWith(expectedType)) throw new Error(`La columna ${table}.${column} tiene definición incompatible.`);
        } else {
            assertExistingStageColumn(found, expectedType, nullable);
        }
        return;
    }
    await connection.query(`ALTER TABLE ${quoteIdentifier(table)} ADD COLUMN ${quoteIdentifier(column)} ${definition}`);
}

async function ensureIndex(connection, table, indexName, columns, unique = false) {
    const indexes = await getIndexes(connection, table);
    const found = indexes.filter((index) => index.INDEX_NAME === indexName);
    if (found.length) {
        const foundColumns = found.sort((a, b) => a.SEQ_IN_INDEX - b.SEQ_IN_INDEX).map((index) => index.COLUMN_NAME);
        const isUnique = Number(found[0].NON_UNIQUE) === 0;
        if (JSON.stringify(foundColumns) !== JSON.stringify(columns) || isUnique !== unique) {
            throw new Error(`El índice ${indexName} existe con definición incompatible.`);
        }
        return;
    }
    const uniqueSql = unique ? "UNIQUE " : "";
    await connection.query(`CREATE ${uniqueSql}INDEX ${quoteIdentifier(indexName)} ON ${quoteIdentifier(table)} (${columns.map(quoteIdentifier).join(", ")})`);
}

async function addOrReplacePresentationBaseForeignKey(connection, tablesExisted) {
    const keys = await getForeignKeys(connection, "presentaciones");
    const expected = keys.find((key) => key.CONSTRAINT_NAME === "fk_presentaciones_articulo_base");
    if (expected) {
        if (expected.DELETE_RULE !== "RESTRICT") throw new Error("La FK nombrada de presentaciones tiene una regla incompatible.");
        return;
    }
    if (tablesExisted.presentations) {
        for (const key of keys) {
            if (key.REFERENCED_TABLE_NAME === "articulos_base") {
                await connection.query(`ALTER TABLE presentaciones DROP FOREIGN KEY ${quoteIdentifier(key.CONSTRAINT_NAME)}`);
            }
        }
    }
    await connection.query(`ALTER TABLE presentaciones ADD CONSTRAINT fk_presentaciones_articulo_base
        FOREIGN KEY (id_articulo_base) REFERENCES articulos_base (id_articulo_base)
        ON DELETE RESTRICT ON UPDATE CASCADE`);
}

async function ensureProductForeignKey(connection, name, columns, referencedTable, referencedColumns) {
    const keys = await getForeignKeys(connection, "productos");
    const existing = keys.find((key) => key.CONSTRAINT_NAME === name);
    if (existing) {
        const group = keys.filter((key) => key.CONSTRAINT_NAME === name).sort((a, b) => a.ORDINAL_POSITION - b.ORDINAL_POSITION);
        const same = group.length === columns.length && group.every((key, index) =>
            key.REFERENCED_TABLE_NAME === referencedTable && key.COLUMN_NAME === columns[index] &&
            key.REFERENCED_COLUMN_NAME === referencedColumns[index] && key.DELETE_RULE === "RESTRICT" && key.UPDATE_RULE === "CASCADE");
        if (!same) throw new Error(`La restricción ${name} existe con definición incompatible.`);
        return;
    }
    await connection.query(`ALTER TABLE productos ADD CONSTRAINT ${quoteIdentifier(name)} FOREIGN KEY (${columns.map(quoteIdentifier).join(", ")}) REFERENCES ${quoteIdentifier(referencedTable)} (${referencedColumns.map(quoteIdentifier).join(", ")}) ON DELETE RESTRICT ON UPDATE CASCADE`);
}

async function upsertCatalogRows(connection) {
    for (const article of CATALOG.articles) {
        const [existing] = await connection.query("SELECT codigo,nombre,tipo_producto,unidad_base,activo FROM articulos_base WHERE codigo = ?", [article.code]);
        if (existing.length) {
            const row = existing[0];
            if (row.nombre !== article.name || row.tipo_producto !== article.type || row.unidad_base !== article.unit || Number(row.activo) !== 1) {
                throw new Error(`El código de artículo ${article.code} ya existe con datos distintos.`);
            }
        } else {
            await connection.query("INSERT INTO articulos_base (codigo,nombre,tipo_producto,unidad_base,activo) VALUES (?,?,?,?,1)",
                [article.code, article.name, article.type, article.unit]);
        }
    }
    for (const presentation of CATALOG.presentations) {
        const [articleRows] = await connection.query("SELECT id_articulo_base FROM articulos_base WHERE codigo = ?", [presentation.articleCode]);
        if (articleRows.length !== 1) throw new Error(`No se resolvió el artículo ${presentation.articleCode}.`);
        const articleId = articleRows[0].id_articulo_base;
        const [existing] = await connection.query("SELECT codigo,id_articulo_base,nombre,factor_equivalencia,activo FROM presentaciones WHERE codigo = ?", [presentation.code]);
        if (existing.length) {
            const row = existing[0];
            if (Number(row.id_articulo_base) !== Number(articleId) || row.nombre !== presentation.name ||
                Number(row.factor_equivalencia) !== Number(presentation.factor) || Number(row.activo) !== 1) {
                throw new Error(`El código de presentación ${presentation.code} ya existe con datos distintos.`);
            }
        } else {
            await connection.query("INSERT INTO presentaciones (codigo,id_articulo_base,nombre,factor_equivalencia,activo) VALUES (?,?,?,?,1)",
                [presentation.code, articleId, presentation.name, presentation.factor]);
        }
    }
}

async function runUp(connection, profileName, initialState, { resuming = false } = {}) {
    const previous = await getMigrationRow(connection);
    if (previous?.status === "applied") {
        console.log("Etapa 1 ya figura aplicada para este perfil; no se hicieron cambios.");
        return;
    }
    if (resuming && !previous) {
        throw new Error("No existe marcador de migración para reanudar; recuperación manual requerida.");
    }
    if (previous?.status === "applying" && !resuming) throw new Error("La migración quedó parcial; usa --resume después de inspeccionar el checkpoint.");

    if (!previous) await ensureTrackingTable(connection);
    const snapshot = {
        profile: profileName,
        tablesExisted: initialState.tablesExisted,
        products: initialState.productRows.map(({ id_producto, nombre, tipo_producto, stock, imagen, expected }) => ({
            id: id_producto, name: nombre, type: tipo_producto, stock: String(stock), image: imagen,
            presentationCode: expected.presentationCode, renameTo: expected.renameTo || null
        })),
        previousProductColumns: initialState.productColumns,
        previousPresentationForeignKeys: initialState.presentationState?.foreignKeys || []
    };
    if (resuming) {
        // Conserva el checkpoint y snapshot original de la ejecución interrumpida.
    } else if (previous?.status === "rolled_back") {
        await connection.query(`UPDATE ${quoteIdentifier(TRACKING_TABLE)} SET profile=?,status='applying',checkpoint='started',before_state=?,started_at=CURRENT_TIMESTAMP,finished_at=NULL WHERE migration_key=?`,
            [profileName, JSON.stringify(snapshot), MIGRATION_KEY]);
    } else {
        await connection.query(`INSERT INTO ${quoteIdentifier(TRACKING_TABLE)} (migration_key,profile,status,checkpoint,before_state) VALUES (?,?, 'applying','started',?)`,
            [MIGRATION_KEY, profileName, JSON.stringify(snapshot)]);
    }

    try {
        if (!initialState.tablesExisted.articles) {
            await connection.query(`CREATE TABLE articulos_base (
                id_articulo_base INT NOT NULL AUTO_INCREMENT,
                codigo VARCHAR(60) NOT NULL,
                nombre VARCHAR(100) NOT NULL,
                tipo_producto ENUM('ALFAJOR','GALLETAS') NOT NULL,
                unidad_base VARCHAR(30) NOT NULL,
                activo TINYINT(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (id_articulo_base),
                UNIQUE KEY uq_articulos_base_codigo (codigo),
                UNIQUE KEY uq_articulos_base_nombre (nombre)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
        } else {
            await ensureColumn(connection, "articulos_base", "codigo", "VARCHAR(60) NULL", "varchar(60)", "YES");
            await ensureIndex(connection, "articulos_base", "uq_articulos_base_codigo", ["codigo"], true);
        }
        await checkpoint(connection, "articulos_base");

        if (!initialState.tablesExisted.presentations) {
            await connection.query(`CREATE TABLE presentaciones (
                id_presentacion INT NOT NULL AUTO_INCREMENT,
                codigo VARCHAR(60) NOT NULL,
                id_articulo_base INT NOT NULL,
                nombre VARCHAR(100) NOT NULL,
                factor_equivalencia DECIMAL(12,4) NOT NULL,
                activo TINYINT(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (id_presentacion),
                UNIQUE KEY uq_presentaciones_codigo (codigo),
                UNIQUE KEY uq_presentaciones_articulo_nombre (id_articulo_base,nombre),
                UNIQUE KEY uq_presentaciones_id_articulo (id_presentacion,id_articulo_base),
                CONSTRAINT fk_presentaciones_articulo_base FOREIGN KEY (id_articulo_base)
                    REFERENCES articulos_base (id_articulo_base) ON DELETE RESTRICT ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
        } else {
            await ensureColumn(connection, "presentaciones", "codigo", "VARCHAR(60) NULL", "varchar(60)", "YES");
            await ensureIndex(connection, "presentaciones", "uq_presentaciones_codigo", ["codigo"], true);
            await ensureIndex(connection, "presentaciones", "uq_presentaciones_id_articulo", ["id_presentacion", "id_articulo_base"], true);
            await addOrReplacePresentationBaseForeignKey(connection, initialState.tablesExisted);
        }
        await checkpoint(connection, "presentaciones");

        await upsertCatalogRows(connection);
        await connection.query("ALTER TABLE articulos_base MODIFY COLUMN codigo VARCHAR(60) NOT NULL");
        await connection.query("ALTER TABLE presentaciones MODIFY COLUMN codigo VARCHAR(60) NOT NULL");
        await checkpoint(connection, "catalogo_sembrado");

        await ensureColumn(connection, "productos", "id_articulo_base", "INT NULL", "int", "YES");
        await ensureColumn(connection, "productos", "id_presentacion", "INT NULL", "int", "YES");
        await ensureColumn(connection, "productos", "activo", "TINYINT(1) NOT NULL DEFAULT 1", "tinyint(1)", "NO");
        await ensureIndex(connection, "productos", "idx_productos_articulo_base", ["id_articulo_base"]);
        await ensureIndex(connection, "productos", "idx_productos_presentacion_articulo", ["id_presentacion", "id_articulo_base"]);
        await ensureProductForeignKey(connection, "fk_productos_articulo_base", ["id_articulo_base"], "articulos_base", ["id_articulo_base"]);
        await ensureProductForeignKey(connection, "fk_productos_presentacion_articulo", ["id_presentacion", "id_articulo_base"], "presentaciones", ["id_presentacion", "id_articulo_base"]);
        await checkpoint(connection, "columnas_y_claves_producto");

        for (const product of PROFILES[profileName].products) {
            const [rows] = await connection.query("SELECT id_presentacion,id_articulo_base,nombre FROM productos WHERE id_producto=?", [product.id]);
            const row = rows[0];
            const [presentationRows] = await connection.query("SELECT p.id_presentacion,p.id_articulo_base FROM presentaciones p WHERE p.codigo=?", [product.presentationCode]);
            if (presentationRows.length !== 1) throw new Error(`No se resolvió la presentación ${product.presentationCode}.`);
            const presentation = presentationRows[0];
            if (row.id_presentacion != null || row.id_articulo_base != null) {
                if (Number(row.id_presentacion) !== Number(presentation.id_presentacion) || Number(row.id_articulo_base) !== Number(presentation.id_articulo_base)) {
                    throw new Error(`El producto ${product.id} ya tiene una asociación diferente.`);
                }
            } else {
                await connection.query("UPDATE productos SET id_articulo_base=?,id_presentacion=? WHERE id_producto=? AND id_articulo_base IS NULL AND id_presentacion IS NULL",
                    [presentation.id_articulo_base, presentation.id_presentacion, product.id]);
            }
            if (product.renameTo && normalize(row.nombre) !== normalize(product.renameTo)) {
                const allowedNames = [product.expectedName, product.renameTo];
                if (!allowedNames.some((name) => normalize(name) === normalize(row.nombre))) {
                    throw new Error(`El producto ${product.id} tiene un nombre inesperado durante la reanudación.`);
                }
                await connection.query("UPDATE productos SET nombre=? WHERE id_producto=? AND nombre=?", [product.renameTo, product.id, row.nombre]);
            }
        }
        await checkpoint(connection, "productos_asociados");

        const finalState = await verifyFinal(connection, profileName, initialState.productRows);
        if (!finalState.ok) throw new Error(finalState.message);
        const [finalized] = await connection.query(`UPDATE ${quoteIdentifier(TRACKING_TABLE)} SET status='applied',checkpoint='verified',finished_at=CURRENT_TIMESTAMP WHERE migration_key=? AND status='applying'`, [MIGRATION_KEY]);
        if (finalized.affectedRows !== 1) throw new Error("La migración no pudo marcarse como aplicada; revisar el estado antes de continuar.");
        console.log("Migración aplicada y verificada. Los stocks no se modificaron.");
    } catch (error) {
        // DDL de MySQL confirma implícitamente. El marcador applying impide
        // confundir un fallo parcial con una migración completa.
        console.error(`Migración interrumpida en '${(await getMigrationRow(connection))?.checkpoint}'. Revisa el estado; no repitas --apply a ciegas.`);
        throw error;
    }
}

async function verifyFinal(connection, profileName, originalRows = null) {
    for (const expected of PROFILES[profileName].products) {
        const [rows] = await connection.query(`SELECT p.id_producto,p.nombre,p.stock,p.id_articulo_base,p.id_presentacion,p.activo,
            a.codigo AS articulo_codigo, pr.codigo AS presentacion_codigo
            FROM productos p LEFT JOIN articulos_base a ON a.id_articulo_base=p.id_articulo_base
            LEFT JOIN presentaciones pr ON pr.id_presentacion=p.id_presentacion
            WHERE p.id_producto=?`, [expected.id]);
        const row = rows[0];
        const expectedName = expected.renameTo || expected.expectedName;
        if (!row || row.nombre !== expectedName || row.presentacion_codigo !== expected.presentationCode || Number(row.activo) !== 1) {
            return { ok: false, message: `Verificación fallida para producto ID ${expected.id}.` };
        }
        const presentation = CATALOG.presentations.find((item) => item.code === expected.presentationCode);
        if (row.articulo_codigo !== presentation.articleCode) {
            return { ok: false, message: `El artículo base del producto ID ${expected.id} no coincide.` };
        }
        const original = originalRows?.find((item) => Number(item.id_producto) === expected.id);
        if (original && String(row.stock) !== String(original.stock)) {
            return { ok: false, message: `El stock del producto ID ${expected.id} cambió durante la migración.` };
        }
    }
    return { ok: true };
}

async function apply(connection, profileName, state) {
    const current = state.migration;
    if (current?.status === "applied") {
        console.log("Migración ya aplicada para este perfil; no se hicieron cambios.");
        return;
    }
    if (current?.status === "applying") throw new Error(`La migración está parcial en '${current.checkpoint}'. Usa --resume.`);
    await runUp(connection, profileName, state);
}

async function resume(connection, profileName) {
    const row = await getMigrationRow(connection);
    if (!row || row.profile !== profileName || row.status !== "applying") {
        throw new Error("No hay una ejecución parcial de esta migración para el perfil seleccionado.");
    }
    // Las fases son idempotentes y cada una valida cualquier estructura existente.
    // Se reconstruye el preflight lógico desde la instantánea inicial.
    const before = typeof row.before_state === "string" ? JSON.parse(row.before_state) : row.before_state;
    const tablesExisted = before.tablesExisted;
    const productRows = before.products.map((product) => ({
        id_producto: product.id, nombre: product.name, tipo_producto: product.type, stock: product.stock,
        imagen: product.image, expected: PROFILES[profileName].products.find((item) => item.id === product.id)
    }));
    const currentTables = {
        articles: await tableExists(connection, "articulos_base"),
        presentations: await tableExists(connection, "presentaciones")
    };
    if (currentTables.articles !== currentTables.presentations) {
        throw new Error("La ejecución parcial dejó solo una tabla de catálogo; detener y realizar recuperación manual.");
    }
    const state = { ...before, profile: profileName, tablesExisted: currentTables, productRows, migration: row };
    await runUp(connection, profileName, state, { resuming: true });
}

async function recoverUntracked(connection) {
    const profileName = "local";
    if (await getMigrationRow(connection)) throw new Error("Existe un marcador de migración; no usar recuperación sin marcador.");
    const [ledger] = await connection.query(`SELECT migration_key FROM ${quoteIdentifier(TRACKING_TABLE)}`);
    if (ledger.length) throw new Error("La tabla de control contiene otras migraciones.");
    const baseline = { 1: ["Paquete comun", 1944], 2: ["Galleta M. S/S", 178], 3: ["Galleta M. C/S", 309] };
    const productRows = [];
    for (const expected of PROFILES.local.products) {
        const [rows] = await connection.query("SELECT id_producto,nombre,tipo_producto,stock,imagen,id_articulo_base,id_presentacion,activo FROM productos WHERE id_producto=?", [expected.id]);
        const row = rows[0], known = baseline[expected.id];
        if (!row || row.nombre !== known[0] || Number(row.stock) !== known[1] || row.tipo_producto !== "ALFAJOR" || row.id_articulo_base != null || row.id_presentacion != null || Number(row.activo) !== 1) {
            throw new Error(`Producto ${expected.id} no coincide con el saldo y estado conocidos antes del fallo.`);
        }
        productRows.push({ ...row, expected });
    }
    const [articles] = await connection.query("SELECT id_articulo_base,codigo,nombre,tipo_producto,unidad_base,activo FROM articulos_base ORDER BY codigo");
    const [presentations] = await connection.query("SELECT codigo,id_articulo_base,nombre,factor_equivalencia,activo FROM presentaciones ORDER BY codigo");
    if (articles.length !== CATALOG.articles.length || presentations.length !== CATALOG.presentations.length) throw new Error("Conteo de catálogo parcial inesperado.");
    for (const expected of CATALOG.articles) {
        const row = articles.find((item) => item.codigo === expected.code);
        if (!row || row.nombre !== expected.name || row.tipo_producto !== expected.type || row.unidad_base !== expected.unit || Number(row.activo) !== 1) throw new Error(`Artículo parcial no coincide: ${expected.code}.`);
    }
    for (const expected of CATALOG.presentations) {
        const row = presentations.find((item) => item.codigo === expected.code);
        const article = CATALOG.articles.find((item) => item.code === expected.articleCode);
        const articleId = articles.find((item) => item.codigo === article.code);
        if (!row || Number(row.id_articulo_base) !== Number(articleId?.id_articulo_base) || row.nombre !== expected.name || Number(row.factor_equivalencia) !== Number(expected.factor) || Number(row.activo) !== 1) throw new Error(`Presentación parcial no coincide: ${expected.code}.`);
    }
    const [fks] = await connection.query("SELECT CONSTRAINT_NAME,DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='presentaciones'");
    if (fks.length !== 1 || fks[0].CONSTRAINT_NAME !== "fk_presentaciones_articulo_base" || fks[0].DELETE_RULE !== "RESTRICT") throw new Error("FK parcial de presentaciones inesperada.");
    const [productFks] = await connection.query("SELECT CONSTRAINT_NAME,COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='productos' AND REFERENCED_TABLE_NAME IS NOT NULL");
    if (productFks.length !== 1 || productFks[0].CONSTRAINT_NAME !== "fk_productos_articulo_base" || productFks[0].COLUMN_NAME !== "id_articulo_base") throw new Error("FK parciales de productos inesperadas.");
    const before = {
        profile: profileName, tablesExisted: { articles: true, presentations: true },
        products: productRows.map((row) => ({ id: row.id_producto, name: row.nombre, type: row.tipo_producto, stock: String(row.stock), image: row.imagen, presentationCode: row.expected.presentationCode, renameTo: null })),
        previousProductColumns: ["id_producto", "nombre", "stock", "imagen", "tipo_producto"],
        previousPresentationForeignKeys: [{ CONSTRAINT_NAME: "presentaciones_ibfk_1", COLUMN_NAME: "id_articulo_base", REFERENCED_TABLE_NAME: "articulos_base", REFERENCED_COLUMN_NAME: "id_articulo_base", DELETE_RULE: "CASCADE", UPDATE_RULE: "CASCADE" }]
    };
    await connection.query(`INSERT INTO ${quoteIdentifier(TRACKING_TABLE)} (migration_key,profile,status,checkpoint,before_state) VALUES (?,?, 'applying','recovery_verified',?)`, [MIGRATION_KEY, profileName, JSON.stringify(before)]);
    console.log("Estado parcial validado contra el preflight previo; continúo la migración sin cambiar stocks.");
    await runUp(connection, profileName, { ...before, productRows, migration: { profile: profileName, status: "applying" } }, { resuming: true });
}

async function rollback(connection, profileName) {
    const row = await getMigrationRow(connection);
    if (!row || row.profile !== profileName || row.status !== "applied") {
        throw new Error("Solo se revierte una migración aplicada y verificada. Las ejecuciones parciales requieren recuperación manual.");
    }
    const before = typeof row.before_state === "string" ? JSON.parse(row.before_state) : row.before_state;
    const products = PROFILES[profileName].products;
    const productIds = products.map((product) => product.id);
    const placeholders = productIds.map(() => "?").join(",");
    const [mapped] = await connection.query(`SELECT id_producto,nombre,stock,id_articulo_base,id_presentacion,activo FROM productos WHERE id_articulo_base IS NOT NULL OR id_presentacion IS NOT NULL`);
    if (mapped.some((product) => !productIds.includes(Number(product.id_producto)))) {
        throw new Error("Hay productos adicionales vinculados al catálogo; rollback detenido para proteger datos posteriores.");
    }
    const [articles] = await connection.query("SELECT codigo FROM articulos_base ORDER BY codigo");
    const [presentations] = await connection.query("SELECT codigo FROM presentaciones ORDER BY codigo");
    if (articles.length !== CATALOG.articles.length || articles.some((row, i) => row.codigo !== [...CATALOG.articles].map((a) => a.code).sort()[i]) ||
        presentations.length !== CATALOG.presentations.length || presentations.some((row, i) => row.codigo !== [...CATALOG.presentations].map((p) => p.code).sort()[i])) {
        throw new Error("El catálogo cambió después de la migración; rollback detenido para no borrar datos posteriores.");
    }
    if (mapped.some((product) => Number(product.activo) !== 1)) {
        throw new Error("Hay productos archivados; rollback detenido para no perder estados posteriores.");
    }

    for (const product of products) {
        const [rows] = await connection.query("SELECT id_producto,nombre,id_articulo_base,id_presentacion FROM productos WHERE id_producto=?", [product.id]);
        const current = rows[0];
        const previous = before.products.find((item) => item.id === product.id);
        if (!current || current.nombre !== (product.renameTo || previous.name)) {
            throw new Error(`El producto ID ${product.id} fue renombrado después de migrar; rollback detenido.`);
        }
        await connection.query("UPDATE productos SET id_articulo_base=NULL,id_presentacion=NULL WHERE id_producto=?", [product.id]);
        if (product.renameTo) await connection.query("UPDATE productos SET nombre=? WHERE id_producto=?", [previous.name, product.id]);
    }

    const productFks = await getForeignKeys(connection, "productos");
    for (const name of ["fk_productos_presentacion_articulo", "fk_productos_articulo_base"]) {
        if (productFks.some((key) => key.CONSTRAINT_NAME === name)) {
            await connection.query(`ALTER TABLE productos DROP FOREIGN KEY ${quoteIdentifier(name)}`);
        }
    }
    const productIndexes = await getIndexes(connection, "productos");
    for (const name of ["idx_productos_presentacion_articulo", "idx_productos_articulo_base"]) {
        if (productIndexes.some((index) => index.INDEX_NAME === name)) await connection.query(`ALTER TABLE productos DROP INDEX ${quoteIdentifier(name)}`);
    }
    const columns = new Set((await getColumns(connection, "productos")).map((column) => column.COLUMN_NAME));
    for (const column of ["id_presentacion", "id_articulo_base", "activo"]) {
        if (columns.has(column)) await connection.query(`ALTER TABLE productos DROP COLUMN ${quoteIdentifier(column)}`);
    }

    if (before.tablesExisted.presentations) {
        for (const code of CATALOG.presentations.map((item) => item.code)) {
            await connection.query("DELETE FROM presentaciones WHERE codigo=?", [code]);
        }
        for (const code of CATALOG.articles.map((item) => item.code)) {
            await connection.query("DELETE FROM articulos_base WHERE codigo=?", [code]);
        }
        const keys = await getForeignKeys(connection, "presentaciones");
        for (const key of keys) {
            if (key.REFERENCED_TABLE_NAME === "articulos_base") await connection.query(`ALTER TABLE presentaciones DROP FOREIGN KEY ${quoteIdentifier(key.CONSTRAINT_NAME)}`);
        }
        const previousFk = before.previousPresentationForeignKeys?.[0];
        if (!previousFk) throw new Error("No se encontró la FK previa en el snapshot; rollback detenido antes de restaurarla.");
        await connection.query(`ALTER TABLE presentaciones ADD CONSTRAINT ${quoteIdentifier(previousFk.CONSTRAINT_NAME)} FOREIGN KEY (${quoteIdentifier(previousFk.COLUMN_NAME)}) REFERENCES ${quoteIdentifier(previousFk.REFERENCED_TABLE_NAME)} (${quoteIdentifier(previousFk.REFERENCED_COLUMN_NAME)}) ON DELETE ${previousFk.DELETE_RULE} ON UPDATE ${previousFk.UPDATE_RULE}`);
        for (const name of ["uq_presentaciones_id_articulo", "uq_presentaciones_codigo"]) {
            const indexes = await getIndexes(connection, "presentaciones");
            if (indexes.some((index) => index.INDEX_NAME === name)) await connection.query(`ALTER TABLE presentaciones DROP INDEX ${quoteIdentifier(name)}`);
        }
        await connection.query("ALTER TABLE presentaciones DROP COLUMN codigo");
        const articleIndexes = await getIndexes(connection, "articulos_base");
        if (articleIndexes.some((index) => index.INDEX_NAME === "uq_articulos_base_codigo")) await connection.query("ALTER TABLE articulos_base DROP INDEX uq_articulos_base_codigo");
        await connection.query("ALTER TABLE articulos_base DROP COLUMN codigo");
    } else {
        await connection.query("DROP TABLE presentaciones");
        await connection.query("DROP TABLE articulos_base");
    }

    await connection.query(`UPDATE ${quoteIdentifier(TRACKING_TABLE)} SET status='rolled_back',checkpoint='rolled_back',finished_at=CURRENT_TIMESTAMP WHERE migration_key=?`, [MIGRATION_KEY]);
    console.log("Rollback completado sin tocar stocks ni movimientos.");
}

async function main() {
    const { profile, action, confirmDatabase } = parseArgs(process.argv.slice(2));
    const { env, hostClass } = await loadEnvironment(profile);
    requireWriteConfirmation(profile, action, env, confirmDatabase);
    const connection = await mysql.createConnection({
        host: env.DB_HOST,
        port: Number(env.DB_PORT || 3306),
        user: env.DB_USER,
        password: env.DB_PASSWORD,
        database: env.DB_NAME,
        connectTimeout: 10000
    });
    try {
        if (action === "--status") {
            const row = await getMigrationRow(connection);
            const productColumns = await getColumns(connection, "productos");
            const catalog = {
                articlesTable: await tableExists(connection, "articulos_base"),
                presentationsTable: await tableExists(connection, "presentaciones"),
                trackingTable: await tableExists(connection, TRACKING_TABLE),
                productStageColumns: productColumns.map((column) => column.COLUMN_NAME).filter((name) => ["id_articulo_base", "id_presentacion", "activo"].includes(name))
            };
            if (catalog.trackingTable) {
                const [migrationRows] = await connection.query(`SELECT migration_key, profile, status, checkpoint FROM ${quoteIdentifier(TRACKING_TABLE)} ORDER BY updated_at DESC LIMIT 10`);
                catalog.recentMigrationRows = migrationRows;
            }
            if (catalog.articlesTable) {
                const [counts] = await connection.query("SELECT (SELECT COUNT(*) FROM articulos_base) AS articles, (SELECT COUNT(*) FROM presentaciones) AS presentations");
                catalog.rowCounts = counts[0];
                const [articles] = await connection.query("SELECT codigo,nombre,tipo_producto,unidad_base,activo FROM articulos_base ORDER BY codigo");
                const [presentations] = await connection.query("SELECT codigo,id_articulo_base,nombre,factor_equivalencia,activo FROM presentaciones ORDER BY codigo");
                catalog.articles = articles;
                catalog.presentations = presentations;
            }
            const [productRows] = await connection.query("SELECT id_producto,nombre,tipo_producto,stock,id_articulo_base,id_presentacion,activo FROM productos ORDER BY id_producto");
            catalog.products = productRows.filter((item) => PROFILES[profile].products.some((expected) => expected.id === Number(item.id_producto)));
            catalog.productForeignKeys = await getForeignKeys(connection, "productos");
            catalog.presentationForeignKeys = catalog.presentationsTable ? await getForeignKeys(connection, "presentaciones") : [];
            console.log(JSON.stringify({ profile, database: env.DB_NAME, hostClass, migration: row ? { status: row.status, checkpoint: row.checkpoint } : null, catalog }, null, 2));
            return;
        }
        if (action === "--rollback") {
            await rollback(connection, profile);
            return;
        }
        if (action === "--resume") {
            await resume(connection, profile);
            return;
        }
        if (action === "--recover-untracked") {
            if (profile !== "local") throw new Error("--recover-untracked solo acepta --profile=local.");
            await recoverUntracked(connection);
            return;
        }
        const existingMigration = await getMigrationRow(connection);
        if (existingMigration?.status === "applied" && ["--preflight", "--apply"].includes(action)) {
            if (existingMigration.profile !== profile) throw new Error("La migración ya fue aplicada para otro perfil en esta base.");
            const verification = await verifyFinal(connection, profile);
            if (!verification.ok) throw new Error(`El marcador dice applied pero ${verification.message}`);
            console.log(JSON.stringify({
                result: "already_applied",
                profile,
                database: env.DB_NAME,
                hostClass,
                migrationState: { status: existingMigration.status, checkpoint: existingMigration.checkpoint },
                writesPerformed: false
            }, null, 2));
            return;
        }
        const state = await inspect(connection, profile, env.DB_NAME);
        if (action === "--preflight") {
            console.log(JSON.stringify({
                result: state.migration?.status === "applied" ? "already_applied" : "ready_for_review",
                profile,
                database: state.databaseName,
                hostClass,
                productMapping: state.productRows.map((row) => ({ id: row.id_producto, name: row.nombre, type: row.tipo_producto, stock: row.stock, presentationCode: row.expected.presentationCode })),
                existingCatalogTables: state.tablesExisted,
                productsAlreadyHaveStageColumns: state.productColumns.includes("id_articulo_base"),
                migrationState: state.migration ? { status: state.migration.status, checkpoint: state.migration.checkpoint } : null,
                writesPerformed: false
            }, null, 2));
            return;
        }
        await apply(connection, profile, state);
    } finally {
        await connection.end();
    }
}

main().catch((error) => {
    console.error(`Etapa 1 detenida: ${error.message}`);
    process.exitCode = 1;
});
