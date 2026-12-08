-- Ejecutar una sola vez en la base correspondiente al entorno.
-- Este script crea el historial y registra el stock existente como saldo inicial.

CREATE TABLE IF NOT EXISTS movimientos_stock (
    id_movimiento INT NOT NULL AUTO_INCREMENT,
    id_producto INT NULL,
    id_materiaPrima INT NULL,
    articulo_nombre VARCHAR(120) NOT NULL,
    clase_articulo VARCHAR(20) NOT NULL,
    tipo VARCHAR(40) NOT NULL,
    cantidad DECIMAL(12,2) NOT NULL,
    stock_anterior DECIMAL(12,2) NOT NULL,
    stock_nuevo DECIMAL(12,2) NOT NULL,
    unidad VARCHAR(20) NOT NULL,
    origen_tipo VARCHAR(40) NULL,
    origen_id INT NULL,
    usuario_id INT NULL,
    observacion VARCHAR(255) NULL,
    fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_movimiento),
    INDEX idx_movimientos_stock_fecha (fecha),
    INDEX idx_movimientos_stock_producto (id_producto),
    INDEX idx_movimientos_stock_materia_prima (id_materiaPrima),
    INDEX idx_movimientos_stock_clase_tipo (clase_articulo, tipo),
    INDEX idx_movimientos_stock_origen (origen_tipo, origen_id),
    CONSTRAINT fk_movimientos_stock_producto FOREIGN KEY (id_producto)
        REFERENCES productos (id_producto) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_movimientos_stock_materia_prima FOREIGN KEY (id_materiaPrima)
        REFERENCES materia_prima (id_materiaPrima) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_movimientos_stock_usuario FOREIGN KEY (usuario_id)
        REFERENCES usuarios (id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Alta de saldos previos para que la pantalla refleje el inventario ya existente.
-- Si el script se vuelve a ejecutar, NOT EXISTS evita repetir estas filas.
INSERT INTO movimientos_stock
    (id_producto, articulo_nombre, clase_articulo, tipo, cantidad,
     stock_anterior, stock_nuevo, unidad, origen_tipo, observacion, fecha)
SELECT p.id_producto, p.nombre, 'producto', 'saldo_inicial', p.stock,
       0, p.stock, 'unidad', 'carga_inicial', 'Stock existente al activar el historial', CURRENT_TIMESTAMP
FROM productos p
WHERE p.stock <> 0
  AND NOT EXISTS (
      SELECT 1 FROM movimientos_stock m
      WHERE m.id_producto = p.id_producto
  );

INSERT INTO movimientos_stock
    (id_materiaPrima, articulo_nombre, clase_articulo, tipo, cantidad,
     stock_anterior, stock_nuevo, unidad, origen_tipo, observacion, fecha)
SELECT mp.id_materiaPrima, mp.nombre, 'materia_prima', 'saldo_inicial', mp.stock,
       0, mp.stock, mp.unidad_base, 'carga_inicial', 'Stock existente al activar el historial', CURRENT_TIMESTAMP
FROM materia_prima mp
WHERE mp.stock <> 0
  AND NOT EXISTS (
      SELECT 1 FROM movimientos_stock m
      WHERE m.id_materiaPrima = mp.id_materiaPrima
  );
