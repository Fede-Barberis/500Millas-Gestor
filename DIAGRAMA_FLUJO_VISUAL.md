# 🎯 DIAGRAMA VISUAL DEL FLUJO DE MATERIA PRIMA

## FLUJO COMPLETO: De Compra a Producción

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          AGREGAR MATERIA PRIMA                              │
└─────────────────────────────────────────────────────────────────────────────┘

Frontend envía:
├─ fecha: 2024-03-01
├─ id_materiaPrima: 5 (Harina)
├─ cantidad: 10 (sacos)
├─ lote: L001
├─ fch_vencimiento: 2024-04-01
└─ precio: $50

             ↓

Backend en materiaPrimaController.crearCompraMp:

1️⃣ Validar campos
   └─ ✓ Todos presentes

2️⃣ Obtener MP
   SELECT * FROM materia_prima WHERE id_materiaPrima = 5
   │
   └─→ nombre: "Harina"
       unidad_base: "kg"
       factor_conversion: 1.5  ← IMPORTANTE
       stock: 100 kg

3️⃣ CALCULAR CANTIDAD EN UNIDAD BASE
   ┌─────────────────────────────────┐
   │ cantidadBase = 10 × 1.5 = 15 kg │  ← El factor se aplica AQUÍ
   └─────────────────────────────────┘

4️⃣ Crear registro CompraMP
   INSERT INTO comprar_mp (
       id_compra: AUTO,
       fecha: "2024-03-01",
       id_materiaPrima: 5,
       cantidad: 10,          ← Guardamos lo comprado
       lote: "L001",
       fch_vencimiento: "2024-04-01",
       precio: 50
   )

5️⃣ SUMAR STOCK (función actualizarStockMateriaPrima)
   ┌─────────────────────────────────────────────┐
   │ ANTES:  stock = 100 kg                      │
   │ SUMA:   +15 kg (cantidadBase)               │
   │ DESPUÉS: stock = 115 kg                     │
   │                                             │
   │ UPDATE materia_prima                        │
   │ SET stock = 115                             │
   │ WHERE id_materiaPrima = 5                   │
   └─────────────────────────────────────────────┘

6️⃣ COMMIT transacción
   └─ ✓ Cambios guardados


═══════════════════════════════════════════════════════════════════════════════

┌─────────────────────────────────────────────────────────────────────────────┐
│                           CREAR PRODUCCIÓN                                  │
└─────────────────────────────────────────────────────────────────────────────┘

Frontend envía:
├─ fecha: 2024-03-03
├─ id_receta: 1
└─ detalles[]: [
    {id_producto: 10, cantidad: 100, fch_vencimiento: "2024-04-15", lote: "P001"},
    {id_producto: 12, cantidad: 50,  fch_vencimiento: "2024-04-15", lote: "P002"}
  ]

             ↓

Backend en produccionController.crearProduccion:

1️⃣ CREAR PRODUCCIÓN (registro principal)
   INSERT INTO produccion (id_produccion: AUTO, fecha: "2024-03-03", id_receta: 1)
   └─ id_produccion = 25 (generado)

             ↓

2️⃣ PRIMER DESCUENTO: procesarReceta(id_receta=1, "sub", transaction)
   
   SELECT * FROM receta_materiaPrima WHERE id_receta = 1
   
   │
   ├─ Ingrediente 1: id_materiaPrima=5 (Harina), cantidad_necesaria=2.5 kg
   │  └─ actualizarStockMateriaPrima(5, 2.5, "sub")
   │     Harina: 115 kg → 112.5 kg
   │
   ├─ Ingrediente 2: id_materiaPrima=7 (Azúcar), cantidad_necesaria=1 kg
   │  └─ actualizarStockMateriaPrima(7, 1, "sub")
   │     Azúcar: 50 kg → 49 kg
   │
   └─ Ingrediente 3: id_materiaPrima=9 (Mantequilla), cantidad_necesaria=0.5 kg
      └─ actualizarStockMateriaPrima(9, 0.5, "sub")
         Mantequilla: 30 kg → 29.5 kg

   ⚠️ NOTA: Descuenta UNA SOLA VEZ, sin importar cuántos lotes produces
            (ver PROBLEMA 2 en PROBLEMAS_POTENCIALES.md)

             ↓

3️⃣ POR CADA PRODUCTO A PRODUCIR (detalles):
   
   ╔═════════════════════════════════════════════════════════════════╗
   ║ DETALLE 1: Producto Alfajor (id_producto=10, cantidad=100)     ║
   ╚═════════════════════════════════════════════════════════════════╝
   
   a) Calcular TAPAS (según tipo de producto)
      │
      └─ tipo_producto = "ALFAJOR"
         tapas = 100 × 12 × 3 = 3600 tapas
   
   b) CREATE DetalleProduccion
      INSERT INTO detalle_produccion (
          id_detalleProduccion: AUTO,
          id_produccion: 25,
          id_producto: 10,
          cantidad: 100,
          tapas: 3600,
          fch_vencimiento: "2024-04-15",
          lote: "P001"
      )
   
   c) SUMAR STOCK PRODUCTO TERMINADO
      actualizarStockProducto(10, 100, "add", transaction)
      │
      Alfajor: 500 → 600 unidades
      │
      UPDATE producto SET stock = 600 WHERE id_producto = 10
   
   d) SEGUNDO DESCUENTO: procesarConsumoExtra(10, 100, "sub", transaction)
      
      SELECT * FROM consumos_extra WHERE id_producto = 10
      │
      Supongamos:
      ├─ ConsumoExtra 1: id_materiaPrima=8 (Glasé)
      │  cantidad_por_lote: 0.5 kg
      │  lote_equivale: 10
      │  
      │  Total = (100 × 0.5) / 10 = 5 kg
      │  └─ actualizarStockMateriaPrima(8, 5, "sub")
      │     Glasé: 20 kg → 15 kg
      │
      └─ ConsumoExtra 2: id_receta=2 (Mini-receta de relleno)
         lote_equivale: 25
         
         Lotes = 100 / 25 = 4 lotes
         └─ procesarReceta(2, "sub", transaction) × 4
            Descuenta cada ingrediente de receta 2, multiplicado por 4


   ╔═════════════════════════════════════════════════════════════════╗
   ║ DETALLE 2: Producto Galleta (id_producto=12, cantidad=50)      ║
   ╚═════════════════════════════════════════════════════════════════╝
   
   (El mismo proceso se repite...)
   
             ↓

4️⃣ COMMIT transacción
   └─ ✓ Todos los cambios se guardan atómicamente


═══════════════════════════════════════════════════════════════════════════════

ESTADO FINAL DESPUÉS DE PRODUCCIÓN:

┌──────────────────────────────────────────────────────────────────┐
│                    TABLA: materia_prima                          │
├─────────────────────────────────────────┬──────────┬──────────────┤
│ nombre                                  │ ANTES    │ DESPUÉS      │
├─────────────────────────────────────────┼──────────┼──────────────┤
│ Harina       (factor 1.5, unidad: kg)  │ 115 kg   │ 112.5 kg     │
│ Azúcar       (factor 1.0, unidad: kg)  │ 50 kg    │ 49 kg        │
│ Mantequilla  (factor 1.0, unidad: kg)  │ 30 kg    │ 29.5 kg      │
│ Glasé        (factor 1.0, unidad: kg)  │ 20 kg    │ 15 kg        │
└─────────────────────────────────────────┴──────────┴──────────────┘

┌──────────────────────────────────────────────────────────────────┐
│                    TABLA: producto                               │
├─────────────────────────────────────────┬──────────┬──────────────┤
│ nombre                                  │ ANTES    │ DESPUÉS      │
├─────────────────────────────────────────┼──────────┼──────────────┤
│ Alfajor                                 │ 500 u    │ 600 u        │
│ Galleta                                 │ 200 u    │ 250 u        │
└─────────────────────────────────────────┴──────────┴──────────────┘

┌──────────────────────────────────────────────────────────────────┐
│                    TABLA: produccion                             │
├────────────────────────────────────────────────────────────────────┤
│ id: 25, fecha: 2024-03-03, id_receta: 1, timestamp: ...         │
└────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│                    TABLA: detalle_produccion                     │
├──────┬──────────┬──────────┬────────┬─────────────────────────────┤
│ id   │ prod_id  │ prod_id  │ cant   │ tapas   │ lote  │ vence     │
├──────┼──────────┼──────────┼────────┼─────────┼───────┼───────────┤
│ 501  │   25     │    10    │  100   │ 3600    │ P001  │ 2024-04-15│
│ 502  │   25     │    12    │   50   │ 2400    │ P002  │ 2024-04-15│
└──────┴──────────┴──────────┴────────┴─────────┴───────┴───────────┘


═══════════════════════════════════════════════════════════════════════════════

VALIDACIONES AUTOMÁTICAS:

✅ EN CADA OPERACIÓN SE VALIDA:

1. Cantidad > 0
2. Stock será ≥ 0 después de operación
3. Las transacciones están activas
4. Los IDs existen (FK constraints)

❌ SI ALGO FALLA:

```
BEFORE: Harina = 50 kg
TRY:    Descuenta 60 kg (no hay stock suficiente)
        ├─ actualizarStockMateriaPrima valida
        └─ throw Error("Stock insuficiente de Harina")
                ↓
CATCH: await transaction.rollback()
       └─ Harina sigue siendo 50 kg (se deshizo TODO)
RESULT: Error devuelto al frontend, producción NO se creó
```


═══════════════════════════════════════════════════════════════════════════════

FÓRMULAS CLAVE:

1️⃣ AL COMPRAR:
   stock_final = stock_actual + (cantidad_comprada × factor_conversion)

2️⃣ AL PRODUCIR (Receta Base):
   stock_mp = stock_mp - cantidad_necesaria_en_receta
   (Una sola vez, sin multiplicar por lotes)

3️⃣ AL PRODUCIR (Consumo Extra):
   stock_mp = stock_mp - (cantidad_lotes × cantidad_por_lote) / lote_equivale

4️⃣ STOCK TEÓRICO:
   stock_teórico = SUM(compras × factor) - SUM(descuentos)
   
   Si stock_teórico ≠ stock_real → INCONSISTENCIA


═══════════════════════════════════════════════════════════════════════════════

ZONAS DE RIESGO:

🔴 CRÍTICA: Stock negativo
   └─ Indica que se produce sin validar disponibilidad

🟡 IMPORTANTE: Factor no aplicado
   └─ Compras se registran mal, stock no es confiable

🟡 IMPORTANTE: Receta descuenta múltiples veces
   └─ Descuento incorrecto, stock termina bajo

🟢 MENOR: Consumo Extra calcula mal
   └─ Descuento incorrecto, pero menos impacto

