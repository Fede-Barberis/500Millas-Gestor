## 🚨 PROBLEMAS POTENCIALES Y CÓMO DETECTARLOS

---

## ❌ PROBLEMA 1: Factor de Conversión no se aplica al agregar

### Síntoma
```
Compras 10 unidades de "Harina"
Esperas: +15 kg (10 * 1.5 factor)
Ves: +10 kg (no se multiplicó)
```

### Ubicación del bug
En `materiaPrimaController.js` - función `crearCompraMp()`:

```javascript
// ✅ CORRECTO
const cantidadBase = Number(cantidad) * Number(mp.factor_conversion);

// ❌ INCORRECTO (si solo suma cantidad)
const cantidadBase = Number(cantidad);  // Falta multiplicar por factor
```

### Cómo verificar
```sql
-- Compra 10 sacos harina (factor = 1.5)
SELECT 
    c.cantidad as compra_registrada,
    mp.factor_conversion,
    (c.cantidad * mp.factor_conversion) as debería_sumarse,
    mp.stock
FROM comprar_mp c
JOIN materia_prima mp ON c.id_materiaPrima = mp.id_materiaPrima
WHERE c.id_compra = 123;
```

---

## ❌ PROBLEMA 2: Receta descuenta cantidad fija en lugar de por lote

### Síntoma
```
Produces 100 lotes pero la receta tiene cantidad_necesaria = 2.5 kg
Esperas: 2.5 kg descuento × 1 sola vez
Ves: 2.5 kg descuento
```

⚠️ **AQUÍ ESTÁ EL PROBLEMA**: `procesarReceta()` descuenta una sola vez, 
sin considerar cuántos lotes produces.

### Ubicación del código
En `helpers/procesarReceta.js`:

```javascript
// Descuenta SIEMPRE la misma cantidad, sin importar cuántos lotes produces
const ingredientes = await RecetaMateriaPrima.findAll({
    where: { id_receta }
});

for (const ing of ingredientes) {
    await actualizarStockMateriaPrima(
        ing.id_materiaPrima,
        ing.cantidad_necesaria,  // ← SIEMPRE IGUAL
        "sub",
        transaction
    );
}
```

### ✅ Solución: Pasar cantidad de lotes

El problema es que **no recibe parámetro de cuántos lotes se producen**.

```javascript
// ❌ ACTUAL
await procesarReceta(id_receta, "sub", t);

// ✅ DEBERÍA SER
await procesarReceta(id_receta, "sub", t, cantidadLotes);
```

### Cómo detectarlo
```sql
-- Ver una producción que hizo 100 lotes
SELECT 
    prod.id_produccion,
    COUNT(dp.id_producto) as cantidad_productos,
    SUM(dp.cantidad) as total_lotes_producidos,
    r.cantidad as cantidad_receta
FROM produccion prod
LEFT JOIN detalle_produccion dp ON prod.id_produccion = dp.id_produccion
LEFT JOIN recetas r ON prod.id_receta = r.id_receta
WHERE prod.id_produccion = 1
GROUP BY prod.id_produccion;

-- Si dice:
-- cantidad_productos = 3
-- total_lotes_producidos = 300 (100 de cada producto)
-- cantidad_receta = solo descuenta 1 vez
-- ← PROBLEMA CRÍTICO
```

---

## ❌ PROBLEMA 3: Consumos Extra calcula mal la cantidad

### Síntoma
```
Produces 100 lotes de producto
Consumo Extra: cantidad_por_lote = 0.5 kg, lote_equivale = 10
Esperas: (100 * 0.5) / 10 = 5 kg
Ves: 50 kg (descifra 10x más)
```

### Fórmula correcta vs Incorrecta

```javascript
// ✅ CORRECTO
const total = (cantidadNumerica * cantidadPorLote) / loteEquivale;
// (100 * 0.5) / 10 = 5 kg

// ❌ INCORRECTO (algunos errores posibles)
const total = cantidadNumerica * cantidadPorLote;  // Olvida dividir
// 100 * 0.5 = 50 kg ← MAL

const total = (cantidadNumerica * cantidadPorLote) * loteEquivale;  // Multiplica en lugar de dividir
// (100 * 0.5) * 10 = 500 kg ← MAL
```

### Ubicación
En `helpers/procesarConsumoExtra.js`:

```javascript
if (ext.id_materiaPrima) {
    const cantidadPorLote = Number(ext.cantidad_por_lote || 0);
    const loteEquivale = Number(ext.lote_equivale || 1);
    const total = (cantidadNumerica * cantidadPorLote) / loteEquivale;  // ← Verificar
}
```

### Cómo verificar
```sql
-- Ver consumos extra y calcular manualmente
SELECT 
    ce.id_consumo,
    ce.cantidad_por_lote,
    ce.lote_equivale,
    '100 lotes producidos' as ejemplo,
    (100 * ce.cantidad_por_lote) / ce.lote_equivale as deberia_restar,
    mp.unidad_base
FROM consumos_extra ce
LEFT JOIN materia_prima mp ON ce.id_materiaPrima = mp.id_materiaPrima
WHERE ce.id_producto = 10;
```

---

## ❌ PROBLEMA 4: Stock se vuelve negativo (no hay validación)

### Síntoma
```
Stock harina: 5 kg
Tries producir receta que necesita 10 kg
Resultado: Stock = -5 kg ← GRAVE 🚨
```

### Ubicación
En `helpers/actualizarStockMateriaPrima.js`:

```javascript
const nuevoStock = 
    operacion === "add"
        ? Number(mp.stock) + cantidadReal
        : Number(mp.stock) - cantidadReal;

if (nuevoStock < 0) {  // ← Esta validación DEBE estar aquí
    throw new Error(`Stock insuficiente de ${mp.nombre}`);
}
```

### Verificación rápida
```sql
-- Ver si hay stock negativo (problema crítico)
SELECT * FROM materia_prima WHERE stock < 0;

-- Si devuelve filas = ERROR CRÍTICO EN EL SISTEMA
```

---

## ❌ PROBLEMA 5: Editar/Eliminar producción no revierte cambios

### Síntoma
```
1. Produces 100 lotes → Stock desciende 5 kg
2. Editas producción a 50 lotes → Stock sigue en -5 kg (no se revierte)
O
3. Eliminas producción → Stock sigue en -5 kg (se queda sin esos 5 kg)
```

### Ubicación
En `produccionController.js` - función `editarProduccion()`:

```javascript
async editarProduccion(req, res) {
    // ...
    
    // ❌ Si NO ESTÁ ESTO, los stocks no se revierten
    // 
    // Necesita:
    // 1. Obtener producción anterior
    // 2. REVERTIR todos los descuentos previos
    // 3. Aplicar nuevos descuentos
    
    const produccionAnterior = await Produccion.findByPk(id, {
        include: [{ model: DetalleProduccion }]
    });
    
    // Revertir descuentos previos
    await procesarReceta(produccionAnterior.id_receta, "add", transaction);  // Sumar devuelta
    
    for (const detalleAnterior of produccionAnterior.DetalleProduccion) {
        await actualizarStockProducto(detalleAnterior.id_producto, detalleAnterior.cantidad, "sub", transaction);
        await procesarConsumoExtra(detalleAnterior.id_producto, detalleAnterior.cantidad, "add", transaction);
    }
    
    // Aplicar nuevos descuentos
    // ...
}
```

### Cómo verificar
```sql
-- Ver historial de cambios en stock (si tienes logs)
-- Si una producción fue editada pero el stock no cambió = problema
```

---

## ❌ PROBLEMA 6: Transacción no hace rollback si algo falla

### Síntoma
```
Creas producción:
1. Descuenta receta ← OK
2. Actualiza stock producto ← OK  
3. Consumo extra falla ← ERROR
4. Resultado: Stock descuento pero no se creó DetalleProduccion
```

### Ubicación
En `produccionController.js`:

```javascript
const t = await db.transaction();

try {
    // ... operaciones ...
    
    await t.commit();  // ✅ Si llegamos aquí, todo se confirma
    
} catch (error) {
    await t.rollback();  // ✅ Si hay error, se deshacen TODOS los cambios
    // ...
}
```

### Cómo verificar
```javascript
// En navegador, abre DevTools → Network
// Crea una producción
// Si devuelve error y la estructura quedó a medias = problema
```

---

## 🔧 TEST DE INTEGRIDAD RECOMENDADO

Ejecuta estos pasos manualmente:

```
1. Estado inicial
   SELECT stock FROM materia_prima WHERE id_materiaPrima = 5;  -- Ej: 100 kg

2. Compra 20 sacos (factor 1.5)
   INSERT INTO comprar_mp (fecha, id_materiaPrima, cantidad, ...)
   VALUES ('2024-03-01', 5, 20, ...)
   
   Stock esperado: 100 + (20*1.5) = 130 kg

3. Verifica
   SELECT stock FROM materia_prima WHERE id_materiaPrima = 5;
   
   Si es 130 ✅ OK
   Si es 120 ❌ Factor no se aplica
   Si es 100 ❌ No se sumó

4. Produce 10 lotes receta que necesita 2.5 kg
   Crea producción...
   
   Stock esperado: 130 - 2.5 = 127.5 kg
   (porque descuenta receta 1 sola vez, no por lote)

5. Si alguno no coincide = hay bug
```

---

## 📋 VERIFICAR EN TU BASE DE DATOS

Copia estas queries una por una en tu cliente MySQL/PostgreSQL:

```sql
-- 1. ¿Hay stock negativo?
SELECT COUNT(*) FROM materia_prima WHERE stock < 0;
-- Si devuelve > 0: ❌ CRÍTICO

-- 2. ¿Las últimas compras aplicaron bien el factor?
SELECT 
    c.id_compra,
    mp.nombre,
    c.cantidad,
    mp.factor_conversion,
    (c.cantidad * mp.factor_conversion) as deberia_ser,
    mp.stock
FROM comprar_mp c
JOIN materia_prima mp ON c.id_materiaPrima = mp.id_materiaPrima
ORDER BY c.id_compra DESC
LIMIT 5;

-- 3. ¿Las producciones descuentan bien?
SELECT 
    prod.id_produccion,
    COUNT(dp.id_producto) as lineas_detalles,
    SUM(dp.cantidad) as total_lotes
FROM produccion prod
LEFT JOIN detalle_produccion dp ON prod.id_produccion = dp.id_produccion
GROUP BY prod.id_produccion
ORDER BY prod.id_produccion DESC
LIMIT 5;
```

---

## ✅ CHECKLIST FINAL

Marca cada uno según el resultado:

- [ ] Stock de todas las MPs es ≥ 0
- [ ] La última compra aumentó bien el stock (con factor)
- [ ] Stock teórico = stock real
- [ ] Consumos extra se calculan con la fórmula correcta
- [ ] Editar producción revierte los cambios previos
- [ ] Las transacciones hacen rollback en errores

Si TODOS están ✅ → El sistema está bien
Si alguno está ❌ → Hay que revisar ese punto específico

