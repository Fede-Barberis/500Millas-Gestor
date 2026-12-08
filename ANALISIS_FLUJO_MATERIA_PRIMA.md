# 📊 ANÁLISIS DEL FLUJO DE MATERIA PRIMA

## 🔄 FLUJO COMPLETO

```
AGREGAR MATERIA PRIMA → CREAR COMPRA (CompraMP) → ACTUALIZAR STOCK → CREAR PRODUCCIÓN → DESCONTAR STOCK
```

---

## ✅ PASO 1: ENTENDER LA ESTRUCTURA DE DATOS

### Modelo MateriaPrima
```
- id_materiaPrima (PK)
- nombre (único)
- unidad_base: "kg" o "unidad" (define la unidad de medida)
- factor_conversion: cuánto stock suma UNA unidad comprada
- stock: SIEMPRE en unidad_base (es el valor real de inventario)
- stock_minimo: nivel mínimo de alerta
```

**Ejemplo:**
```
Nombre: "Harina"
unidad_base: "kg"
factor_conversion: 1.5 (1 compra = 1.5 kg)
stock: 50 kg

Nombre: "Tarrinas"
unidad_base: "unidad"
factor_conversion: 1 (1 compra = 1 unidad)
stock: 1000 unidades
```

### Modelo CompraMP (Registro de compra)
```
- id_compra (PK)
- fecha: cuándo se compró
- id_materiaPrima (FK)
- cantidad: CANTIDAD COMPRADA (sin factor)
- lote, fch_vencimiento, precio, isPagado
```

---

## 📥 PASO 2: CUANDO AGREGAS UNA MATERIA PRIMA (crearCompraMp)

### Flujo en `materiaPrimaController.js`:

```javascript
// 1. Se validan datos obligatorios
const { fecha, id_materiaPrima, cantidad, lote, fch_vencimiento, precio } = req.body;

// 2. Se obtiene el factor_conversion de la MP
const mp = await MateriaPrima.findByPk(id_materiaPrima);
// Ejemplo: factor_conversion = 1.5

// 3. SO CÁLCULO CRÍTICO: Convertir a unidad base
const cantidadBase = Number(cantidad) * Number(mp.factor_conversion);
// Ejemplo: 10 (cantidad) * 1.5 (factor) = 15 kg

// 4. Se crea el registro de compra
const compraMp = await CompraMP.create({
    fecha, id_materiaPrima, cantidad: 10, lote, fch_vencimiento, precio
});

// 5. SE SUMA EL STOCK EN UNIDAD BASE
await actualizarStockMateriaPrima(id_materiaPrima, cantidadBase, "add", transaction);
// Stock anterior: 50 kg
// Stock nuevo: 50 + 15 = 65 kg
```

### ✅ VERIFICACIÓN: Agregar correcta
| Operación | Cantidad Comprada | Factor Conversión | Stock Sumado | Resultado |
|-----------|------------------|------------------|--------------|-----------|
| Compra 10 sacos de harina | 10 | 1.5 | 15 kg | ✓ Correcto |
| Compra 100 tarrinas | 100 | 1 | 100 unidades | ✓ Correcto |
| Compra 20 latas de dulce | 20 | 2.5 | 50 kg | ✓ Correcto |

---

## 🏭 PASO 3: CUANDO CREAS UNA PRODUCCIÓN (crearProduccion)

### Flujo en `produccionController.js`:

```javascript
async crearProduccion(req, res) {
    const t = await db.transaction();
    
    // 1. Se recibe:
    const { fecha, id_receta, detalles } = req.body;
    // detalles = array de productos a producir
    
    // 2. Se crea el registro de Producción
    const produccion = await Produccion.create({ fecha, id_receta }, { transaction: t });
    
    // 3. PRIMER DESCUENTO: Procesar Receta Base
    await procesarReceta(id_receta, "sub", t);
    
    // 4. Por cada producto a producir:
    for (const det of detalles) {
        const { id_producto, cantidad, fch_vencimiento, lote } = det;
        
        // 4a. Crear DetalleProduccion (registro del producto producido)
        await DetalleProduccion.create({
            id_produccion,
            id_producto,
            cantidad,
            tapas,  // Se calcula según tipo de producto
            fch_vencimiento,
            lote
        }, { transaction: t });
        
        // 4b. SUMAR stock del producto terminado
        await actualizarStockProducto(id_producto, cantidad, "add", t);
        
        // 4c. SEGUNDO DESCUENTO: Procesar Consumos Extra
        await procesarConsumoExtra(id_producto, cantidad, "sub", t);
    }
}
```

---

## 🔍 PASO 4: DESCUENTOS DE MATERIA PRIMA (Los 2 Mecanismos)

### MECANISMO 1: `procesarReceta()` - Receta Base

```javascript
// En helpers/procesarReceta.js
export async function procesarReceta(id_receta, operacion, transaction) {
    // Obtiene todos los ingredientes de la receta
    const ingredientes = await RecetaMateriaPrima.findAll({
        where: { id_receta }
    });
    
    // Descuenta CADA ingrediente
    for (const ing of ingredientes) {
        await actualizarStockMateriaPrima(
            ing.id_materiaPrima,
            ing.cantidad_necesaria,  // ← Cantidad en unidad_base
            "sub",  // ← Resta
            transaction
        );
    }
}
```

**Tabla RecetaMateriaPrima:**
```
id_receta | id_materiaPrima | cantidad_necesaria
----------|-----------------|-------------------
    1     |       5         |      2.5 kg        (Harina)
    1     |       7         |      1 kg          (Azúcar)
    1     |       9         |      0.5 kg        (Mantequilla)
```

**Cuando creates una producción con receta 1:**
- Harina: 50 kg → 47.5 kg (resta 2.5 kg)
- Azúcar: 20 kg → 19 kg (resta 1 kg)
- Mantequilla: 10 kg → 9.5 kg (resta 0.5 kg)

---

### MECANISMO 2: `procesarConsumoExtra()` - Consumos Adicionales

```javascript
// En helpers/procesarConsumoExtra.js
export default async function procesarConsumoExtra(
    id_producto, 
    cantidad,  // Ej: 100 lotes producidos
    operacion,
    transaction
) {
    // Obtiene consumos extra para este producto
    const extras = await ConsumoExtra.findAll({
        where: { id_producto }
    });
    
    for (const ext of extras) {
        // OPCIÓN A: MP directa (ej: glasé, dulce adicional)
        if (ext.id_materiaPrima) {
            const cantidadPorLote = Number(ext.cantidad_por_lote);  // 0.5 kg
            const loteEquivale = Number(ext.lote_equivale);          // 10
            const total = (cantidad * cantidadPorLote) / loteEquivale;
            // Total = (100 * 0.5) / 10 = 5 kg
            
            await actualizarStockMateriaPrima(
                ext.id_materiaPrima,
                total,
                "sub",
                transaction
            );
        }
        
        // OPCIÓN B: Receta completa (ej: Lamington usa mini-receta de chocolate)
        if (ext.id_receta) {
            const loteEquivale = Number(ext.lote_equivale);
            const lotes = cantidad / loteEquivale;
            
            // Procesa cada ingrediente de esa receta
            const ingredientes = await RecetaMateriaPrima.findAll({
                where: { id_receta: ext.id_receta }
            });
            
            for (const ing of ingredientes) {
                await actualizarStockMateriaPrima(
                    ing.id_materiaPrima,
                    lotes * ing.cantidad_necesaria,
                    "sub",
                    transaction
                );
            }
        }
    }
}
```

**Tabla ConsumoExtra:**
```
id_consumo | id_producto | id_materiaPrima | cantidad_por_lote | lote_equivale
-----------|-------------|-----------------|------------------|---------------
     1     |      10     |        8        |      0.5 kg       |      10
     2     |      10     |       NULL      |      NULL         |      5
```

**Cuando produces 100 lotes del producto 10:**
- Consumo 1 (MP 8): (100 * 0.5) / 10 = **5 kg**
- Consumo 2 (Receta): 100 / 5 = **20 lotes de receta**

---

## 🚀 RESUMEN DEL DESCUENTO

Cuando creates **1 producción** con **100 lotes del producto X**:

```
┌─────────────────────────────────────────┐
│  PRIMERO: Descuento Receta Base         │
│  ✓ Se resta cantidad_necesaria de C/MP  │
└─────────────────────────────────────────┘
            ↓
┌─────────────────────────────────────────┐
│  LUEGO: Actualiza stock de producto     │
│  ✓ Se suma cantidad al producto acabado │
└─────────────────────────────────────────┘
            ↓
┌─────────────────────────────────────────┐
│  FINALMENTE: Descuento de Consumos Extra│
│  ✓ Se restan consumos adicionales por   │
│    cada lote producido                  │
└─────────────────────────────────────────┘
```

---

## ⚠️ PUNTOS CRÍTICOS A VERIFICAR

### 1. **Factor de Conversión**
- ¿Todas las MP tienen factor_conversion correcto?
- ¿Se usa correctamente en crearCompraMp?

```sql
SELECT nombre, unidad_base, factor_conversion, stock 
FROM materia_prima;
```

### 2. **RecetaMateriaPrima**
- ¿Las cantidades están en la unidad_base correcta?
- ¿Están todas las recetas con sus ingredientes?

```sql
SELECT mp.nombre, r.cantidad_necesaria, mp.unidad_base
FROM receta_materiaPrima r
JOIN materia_prima mp ON r.id_materiaPrima = mp.id_materiaPrima
WHERE r.id_receta = 1;
```

### 3. **ConsumoExtra**
- ¿Está bien configurado cantidad_por_lote y lote_equivale?
- ¿Los cálculos coinciden con la realidad?

```sql
SELECT ce.*, mp.nombre as materia_prima_nombre, r.cantidad as receta_cantidad
FROM consumos_extra ce
LEFT JOIN materia_prima mp ON ce.id_materiaPrima = mp.id_materiaPrima
LEFT JOIN recetas r ON ce.id_receta = r.id_receta
WHERE ce.id_producto = 10;
```

### 4. **Transacciones**
- ✓ Todos los cambios están en TRANSACCIÓN
- ✓ Si algo falla, se hace ROLLBACK
- ✓ Si todo ok, se hace COMMIT

---

## 🧪 PRUEBA DE INTEGRIDAD

**Scenario de prueba:**

1. **Compra inicial:**
   - Compra 10 sacos harina (factor 1.5) = +15 kg
   - Stock harina: 15 kg

2. **Crea receta:**
   - Receta ID 1 necesita 2.5 kg harina

3. **Produce 5 lotes:**
   - `procesarReceta()`: 15 - 2.5 = 12.5 kg
   - `procesarConsumoExtra()`: Si no hay extras = 12.5 kg final

**Verificación:**
```sql
-- Debe ser 12.5 kg
SELECT stock FROM materia_prima WHERE id_materiaPrima = 5;
```

---

## 📋 CHECKLIST DE VALIDACIÓN

- [ ] Factor de conversión se aplica en `crearCompraMp()`
- [ ] Stock se calcula en unidad_base correctamente
- [ ] `procesarReceta()` descuenta de todas las MPs
- [ ] `procesarConsumoExtra()` calcula bien cantidad_por_lote
- [ ] Las transacciones no fallan silenciosamente
- [ ] Se validaba que no haya stock insuficiente antes
- [ ] Editar/eliminar producción revierte los descuentos

