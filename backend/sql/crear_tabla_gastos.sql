CREATE TABLE `gastos` (
    `id_gasto` INT NOT NULL AUTO_INCREMENT,
    `fecha` DATE NOT NULL,
    `concepto` VARCHAR(120) NOT NULL,
    `precio` DECIMAL(12,2) NOT NULL,
    `observacion` VARCHAR(500) NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id_gasto`),
    KEY `idx_gastos_fecha` (`fecha`),
    KEY `idx_gastos_concepto` (`concepto`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
