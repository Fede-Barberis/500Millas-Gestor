-- 🔍 QUERIES PARA VALIDAR FLUJO DE MATERIA PRIMA

-- ════════════════════════════════════════════════════════
-- 1. ESTADO ACTUAL DE STOCK
-- ════════════════════════════════════════════════════════

-- Ver TODAS las materias primas con su estado
SELECT 
    id_materiaPrima,
    nombre,
    unidad_base,
    factor_conversion,
    stock,
    stock_minimo,
    CASE 
        WHEN stock < stock_minimo THEN 'BAJO ⚠️'
        ELSE 'OK ✓'
    END as estado
FROM materia_prima
ORDER BY nombre;

-- ════════════════════════════════════════════════════════
-- 2. AUDITORÍA DE COMPRAS (últimas 10)
-- ════════════════════════════════════════════════════════

SELECT 
    c.id_compra,
    c.fecha,
    mp.nombre as materia_prima,
    c.cantidad as cantidad_comprada,
    mp.factor_conversion,
    (c.cantidad * mp.factor_conversion) as cantidad_en_unidad_base,
    mp.unidad_base,
    c.lote,
    c.fch_vencimiento,
    c.precio
FROM comprar_mp c
JOIN materia_prima mp ON c.id_materiaPrima = mp.id_materiaPrima
ORDER BY c.fecha DESC
LIMIT 10;

-- ════════════════════════════════════════════════════════
-- 3. VERIFICAR RECETAS Y SUS INGREDIENTES
-- ════════════════════════════════════════════════════════

-- Ver una receta específica (cambiar id_receta según necesites)
SELECT 
    r.id_receta,
    r.cantidad as cantidad_lotes,
    mp.nombre as ingrediente,
    mp.unidad_base,
    rmp.cantidad_necesaria,
    CONCAT(rmp.cantidad_necesaria, ' ', mp.unidad_base) as consumo_por_lote
FROM recetas r
JOIN receta_materiaPrima rmp ON r.id_receta = rmp.id_receta
JOIN materia_prima mp ON rmp.id_materiaPrima = mp.id_materiaPrima
WHERE r.id_receta = 1  -- CAMBIAR NÚMERO DE RECETA
ORDER BY mp.nombre;

-- ════════════════════════════════════════════════════════
-- 4. CONSUMOS EXTRA POR PRODUCTO
-- ════════════════════════════════════════════════════════

SELECT 
    ce.id_consumo,
    p.nombre as producto,
    COALESCE(mp.nombre, 'Receta completa') as tipo_consumo,
    ce.cantidad_por_lote,
    ce.lote_equivale,
    mp.unidad_base,
    CONCAT(
        'Por cada ',
        ce.lote_equivale, 
        ' lotes: ',
        ce.cantidad_por_lote,
        ' ',
        COALESCE(mp.unidad_base, '')
    ) as formula
FROM consumos_extra ce
JOIN producto p ON ce.id_producto = p.id_producto
LEFT JOIN materia_prima mp ON ce.id_materiaPrima = mp.id_materiaPrima
WHERE ce.id_producto = 10  -- CAMBIAR ID PRODUCTO
ORDER BY ce.id_consumo;

-- ════════════════════════════════════════════════════════
-- 5. HISTÓRICO DE PRODUCCIONES (últimas 10)
-- ════════════════════════════════════════════════════════

SELECT 
    prod.id_produccion,
    prod.fecha,
    r.id_receta,
    GROUP_CONCAT(
        CONCAT(p.nombre, ' x', dp.cantidad)
        SEPARATOR ', '
    ) as productos_producidos,
    COUNT(dp.id_detalleProduccion) as cantidad_líneas
FROM produccion prod
LEFT JOIN recetas r ON prod.id_receta = r.id_receta
LEFT JOIN detalle_produccion dp ON prod.id_produccion = dp.id_produccion
LEFT JOIN producto p ON dp.id_producto = p.id_producto
GROUP BY prod.id_produccion
ORDER BY prod.fecha DESC
LIMIT 10;

-- ════════════════════════════════════════════════════════
-- 6. DETALLES DE UNA PRODUCCIÓN (para auditar)
-- ════════════════════════════════════════════════════════

SELECT 
    dp.id_detalleProduccion,
    p.nombre,
    dp.cantidad as lotes_producidos,
    dp.tapas,
    dp.lote,
    dp.fch_vencimiento
FROM detalle_produccion dp
JOIN producto p ON dp.id_producto = p.id_producto
WHERE dp.id_produccion = 1  -- CAMBIAR ID PRODUCCIÓN
ORDER BY p.nombre;

-- ════════════════════════════════════════════════════════
-- 7. CÁLCULO DE CONSUMO TEÓRICO vs REAL
-- ════════════════════════════════════════════════════════

-- Esto calcula cuánta materia prima DEBERÍA haberse gastado
-- en una producción específica

SELECT 
    prod.id_produccion,
    prod.fecha,
    mp.nombre as materia_prima,
    mp.unidad_base,
    
    -- Consumo por receta base
    COALESCE(rmp.cantidad_necesaria, 0) as consumo_receta,
    
    -- Consumo extra total (si aplica)
    COALESCE(
        SUM((dp.cantidad * ce.cantidad_por_lote) / ce.lote_equivale),
        0
    ) as consumo_extra,
    
    (COALESCE(rmp.cantidad_necesaria, 0) + 
     COALESCE(
        SUM((dp.cantidad * ce.cantidad_por_lote) / ce.lote_equivale),
        0
    )) as consumo_total_esperado

FROM produccion prod
LEFT JOIN recetas r ON prod.id_receta = r.id_receta
LEFT JOIN receta_materiaPrima rmp ON r.id_receta = rmp.id_receta
LEFT JOIN materia_prima mp ON rmp.id_materiaPrima = mp.id_materiaPrima
LEFT JOIN detalle_produccion dp ON prod.id_produccion = dp.id_produccion
LEFT JOIN producto p ON dp.id_producto = p.id_producto
LEFT JOIN consumos_extra ce ON p.id_producto = ce.id_producto 
                           AND mp.id_materiaPrima = ce.id_materiaPrima
WHERE prod.id_produccion = 1  -- CAMBIAR ID PRODUCCIÓN
GROUP BY mp.id_materiaPrima
ORDER BY mp.nombre;

-- ════════════════════════════════════════════════════════
-- 8. BUSCAR INCONSISTENCIAS: Stock negativo
-- ════════════════════════════════════════════════════════

SELECT 
    id_materiaPrima,
    nombre,
    stock,
    '❌ STOCK NEGATIVO' as PROBLEMA
FROM materia_prima
WHERE stock < 0;

-- Si esta query devuelve filas = GRAVE ERROR EN LOS DESCUENTOS

-- ════════════════════════════════════════════════════════
-- 9. COMPARAR STOCK TEÓRICO vs REAL
-- ════════════════════════════════════════════════════════

-- Para una MP específica: calcular cuál debería ser el stock
-- actual basado en compras - descuentos

WITH compras_totales AS (
    SELECT 
        mp.id_materiaPrima,
        COALESCE(SUM(c.cantidad * mp.factor_conversion), 0) as total_comprado
    FROM materia_prima mp
    LEFT JOIN comprar_mp c ON mp.id_materiaPrima = c.id_materiaPrima
    GROUP BY mp.id_materiaPrima
),
descuentos_totales AS (
    -- Descuentos de recetas
    SELECT 
        rmp.id_materiaPrima,
        SUM(rmp.cantidad_necesaria * prod.id_produccion) as descuento_recetas
    FROM receta_materiaPrima rmp
    JOIN produccion prod ON prod.id_receta = rmp.id_receta
    GROUP BY rmp.id_materiaPrima
    
    UNION ALL
    
    -- Descuentos de consumos extra
    SELECT 
        ce.id_materiaPrima,
        SUM((dp.cantidad * ce.cantidad_por_lote) / ce.lote_equivale) as descuento_extra
    FROM consumos_extra ce
    JOIN detalle_produccion dp ON ce.id_producto = dp.id_producto
    WHERE ce.id_materiaPrima IS NOT NULL
    GROUP BY ce.id_materiaPrima
)
SELECT 
    mp.id_materiaPrima,
    mp.nombre,
    mp.unidad_base,
    ct.total_comprado,
    COALESCE(SUM(dt.descuento_recetas + dt.descuento_extra), 0) as total_descuentos,
    (ct.total_comprado - COALESCE(SUM(dt.descuento_recetas + dt.descuento_extra), 0)) as stock_teórico,
    mp.stock as stock_real,
    CASE 
        WHEN (ct.total_comprado - COALESCE(SUM(dt.descuento_recetas + dt.descuento_extra), 0)) = mp.stock 
        THEN '✅ COINCIDE'
        ELSE '⚠️ DISCREPANCIA'
    END as estado
FROM materia_prima mp
LEFT JOIN compras_totales ct ON mp.id_materiaPrima = ct.id_materiaPrima
LEFT JOIN descuentos_totales dt ON mp.id_materiaPrima = dt.id_materiaPrima
GROUP BY mp.id_materiaPrima
ORDER BY mp.nombre;

-- ════════════════════════════════════════════════════════
-- 10. TRANSACCIONES FALLIDAS (si tienes tabla de logs)
-- ════════════════════════════════════════════════════════

-- Si registras errores, aquí verificarías intentos fallidos
-- SELECT * FROM logs WHERE tipo_error LIKE '%Stock insuficiente%';

