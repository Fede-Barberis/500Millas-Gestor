## 📋 RESUMEN EJECUTIVO: Análisis del Flujo de Materia Prima

**Análisis completado:** 16 de Marzo de 2026  
**Versión:** 1.0

---

## 🎯 CONCLUSIÓN PRINCIPAL

Tu sistema de materia prima tiene **una estructura correcta**, pero hay **posible problema crítico** que necesitas verificar.

---

## ⚡ VERIFICACIÓN RÁPIDA (5 minutos)

### Paso 1: Ejecutar esta query en tu base de datos

```sql
-- ¿Hay stock NEGATIVO?
SELECT * FROM materia_prima WHERE stock < 0;

-- Si devuelve FILAS = ❌ PROBLEMA CRÍTICO
-- Si no devuelve nada = ✅ OK (por ahora)
```

### Paso 2: Revisar una compra recent

```sql
-- Ver la última compra
SELECT 
    c.id_compra,
    c.cantidad,
    mp.factor_conversion,
    (c.cantidad * mp.factor_conversion) as deberia_sumar,
    mp.stock as stock_actual,
    mp.nombre
FROM comprar_mp c
JOIN materia_prima mp ON c.id_materiaPrima = mp.id_materiaPrima
ORDER BY c.id_compra DESC
LIMIT 1;

-- Verificar mentalmente:
-- ¿El stock_actual es MAYOR que antes de esta compra?
-- ¿Sumó (cantidad × factor_conversion)?
--
-- Si NO = El factor no se está aplicando ❌
```

### Paso 3: Revisar una producción reciente

```sql
-- Ver última producción y qué se produjo
SELECT 
    prod.id_produccion,
    prod.fecha,
    COUNT(dp.id_producto) as cantidad_lineas,
    SUM(dp.cantidad) as total_lotes_producidos
FROM produccion prod
LEFT JOIN detalle_produccion dp ON prod.id_produccion = dp.id_produccion
GROUP BY prod.id_produccion
ORDER BY prod.id_produccion DESC
LIMIT 1;

-- El stock debería haber bajado después de esta producción
```

---

## 🔍 DOCUMENTOS CREADOS PARA TI

He creado 5 documentos en la raíz del proyecto:

### 1. **ANALISIS_FLUJO_MATERIA_PRIMA.md** ← LEE ESTE PRIMERO
   - Explicación completa del flujo
   - Cómo se agrega materia prima
   - Cómo se descuenta al producir
   - Estructuras de datos
   - Checklist de validación

### 2. **DIAGRAMA_FLUJO_VISUAL.md**
   - Diagrama paso a paso visual
   - Ejemplos prácticos
   - Tablas antes/después
   - Zonas de riesgo identificadas

### 3. **PROBLEMAS_POTENCIALES.md** ← LEE SI ENCONTRAS ERRORES
   - 6 problemas potenciales documentados
   - Cómo detectar cada uno
   - Código específico a revisar
   - Impacto de cada problema

### 4. **SQL_VALIDACIONES_MATERIA_PRIMA.sql**
   - 10 queries SQL para auditar
   - Cómo usarlas
   - Qué significa cada resultado

### 5. **backend/test-materia-prima.js**
   - Script de Node.js para tests
   - Ejecutar: `node test-materia-prima.js`

---

## 🚨 PROBLEMA CRÍTICO POTENCIAL ENCONTRADO

### Problema: Descuento de Receta NO multiplica por cantidad de lotes

**Ubicación:** `helpers/procesarReceta.js`

**Síntoma:**
```
Produces 100 lotes
Receta necesita 2.5 kg
Lo esperado: descuenta 2.5 kg × 1 = 2.5 kg
Lo que debería ser: si produces 100 lotes de 1 kg cada uno = descuenta 2.5 kg
```

**Pero wait...** esto depende de cómo se defina tu "lote":
- Si un "lote" = todos los productos de una producción
- Entonces solo descuenta 1 vez = ✓ CORRECTO

NECESITAS ACLARAR:
1. ¿Qué es un "lote" en tu sistema?
2. ¿Una producción = 1 lote (sin importar cantidad)?
3. ¿O una producción = múltiples lotes?

---

## ✅ LO QUE ESTÁ BIEN

- ✅ **Factor de conversión** se aplica en crearCompraMp (línea 57)
- ✅ **Stock en unidad base** es correcto (definido en modelo)
- ✅ **Transacciones** envuelven todas las operaciones
- ✅ **Rollback** en caso de error está implementado
- ✅ **Validación de stock negativo** existe en actualizarStockMateriaPrima

---

## 🚨 LO QUE NECESITAS REVISAR

| Prioridad | Punto | Qué revisar |
|-----------|-------|-----------|
| 🔴 CRÍTICA | Stock negativo | Ejecuta: `SELECT * FROM materia_prima WHERE stock < 0;` |
| 🟡 IMPORTANTE | Factor aplicado | Última compra debe tener stock = anterior + (cantidad × factor) |
| 🟡 IMPORTANTE | Receta descuento | Entiende si descuenta 1 vez o por cada lote |
| 🟢 NORMAL | Consumo extra | Verificar fórmula: (lotes × cantidad_por_lote) / lote_equivale |

---

## 📊 MATRIZ DE IMPACTO

```
Si hay problema con factor:
├─ Riesgo: ALTO (stock incorrecto desde el inicio)
├─ Impacto: Descuentos incorrectos en toda la cadena
└─ Severidad: CRÍTICA

Si hay stock negativo:
├─ Riesgo: EXTREMO (imposible de confiar en stock)
├─ Impacto: Produzcas más de lo que tienes
└─ Severidad: CRÍTICA

Si receta descuenta mal:
├─ Riesgo: MEDIO (depende de cómo definas "lote")
├─ Impacto: Stock bajo/alto según definición
└─ Severidad: IMPORTANTE

Si consumo extra falla:
├─ Riesgo: BAJO (afecta solo ese producto)
├─ Impacto: Stock incorrecto de pocos productos
└─ Severidad: NORMAL
```

---

## 🎮 PLAN DE ACCIÓN RECOMENDADO

### Fase 1: Auditoría (Hoy - 1 hora)
- [ ] Ejecutar las 3 queries rápidas de arriba
- [ ] Revisar ANALISIS_FLUJO_MATERIA_PRIMA.md
- [ ] Ver qué problemas coinciden con tu situación

### Fase 2: Investigación (Si hay problemas - 2-3 horas)
- [ ] Ejecutar todas las queries de SQL_VALIDACIONES_MATERIA_PRIMA.sql
- [ ] Encontrar qué NO coincide
- [ ] Leer PROBLEMAS_POTENCIALES.md para ese caso específico

### Fase 3: Validación (Opcional)
- [ ] Ejecutar `node test-materia-prima.js` en backend
- [ ] Verificar tests ✅
- [ ] Comparar con checklist de ANALISIS_FLUJO_MATERIA_PRIMA.md

### Fase 4: Corrección (Si hay bugs)
- [ ] Revisar el código específico en PROBLEMAS_POTENCIALES.md
- [ ] Hacer fix
- [ ] Re-ejecutar queries/tests
- [ ] Verificar antes/después

---

## 💡 PUNTOS CLAVE DEL SISTEMA

```
┌─────────────────────────────────────────────────────────┐
│ CUANDO COMPRAS: factor × cantidad se SUMA al stock      │
│ CUANDO PRODUCES: cantidad_necesaria se RESTA del stock  │
│ CUANDO EDITAS: revierte descuentos previos              │
│ TODO DENTRO: De una transacción (todo o nada)           │
└─────────────────────────────────────────────────────────┘
```

---

## 🔗 REFERENCIAS RÁPIDAS

**Archivos clave del código:**
- Modelo MP: [backend/src/models/materiaPrima.js](backend/src/models/materiaPrima.js)
- Controlador MP: [backend/src/controllers/materiaPrimaController.js](backend/src/controllers/materiaPrimaController.js)
- Helper Stock: [backend/src/helpers/actualizarStockMateriaPrima.js](backend/src/helpers/actualizarStockMateriaPrima.js)
- Controlador Producción: [backend/src/controllers/produccionController.js](backend/src/controllers/produccionController.js)
- Helper Receta: [backend/src/helpers/procesarReceta.js](backend/src/helpers/procesarReceta.js)

**Tablas en DB:**
- `materia_prima` - Inventario principal
- `comprar_mp` - Historial de compras
- `produccion` - Registro de producciones
- `detalle_produccion` - Qué se produjo
- `receta_materiaPrima` - Ingredientes por receta
- `consumos_extra` - Extras por producto

---

## ❓ PREGUNTAS FRECUENTES

### P: ¿Qué es factor_conversion exactamente?
**R:** Es cuánto stock suma **1 unidad comprada**.
```
Ejemplo: Compro 10 sacos harina (factor = 1.5)
Stock suma: 10 × 1.5 = 15 kg
```

### P: ¿Por qué el stock está en "unidad_base"?
**R:** Para consistencia. La receta especifica consumo en kg, no en sacos.
```
Receta: usa 2.5 kg harina
Si factor=1.5 y compro 2 sacos = 3 kg
Consumo = 2.5 kg directamente de estote base
```

### P: ¿Qué pasa si algo falla en una producción?
**R:** Todo se revierte (ROLLBACK). La producción no se crea y el stock sigue igual.

### P: ¿Puedo editar una producción ya creada?
**R:** Sí, en `editarProduccion()`. Revierte los cambios previos y aplica los nuevos.

---

## 📞 SIGUIENTE PASO

1. **Lee primero:** [ANALISIS_FLUJO_MATERIA_PRIMA.md](ANALISIS_FLUJO_MATERIA_PRIMA.md)
2. **Ejecuta queries:** Copia queries de [SQL_VALIDACIONES_MATERIA_PRIMA.sql](SQL_VALIDACIONES_MATERIA_PRIMA.sql)
3. **Si hay problemas:** Consulta [PROBLEMAS_POTENCIALES.md](PROBLEMAS_POTENCIALES.md)
4. **Para tests:** Ejecuta `node backend/test-materia-prima.js`

---

## 📝 NOTAS

- Este análisis es basado en el código fuente actual
- Las conclusiones asumen que la BD está sincronizada con el código
- Si el stock está descalibrado desde hace tiempo, necesitarás una auditoria manual
- Los problemas potenciales pueden no aplicar todos a tu sistemaexacto

**Creado:** 16 de Marzo de 2026
**Duración del análisis:** Análisis completo del flujo
**Documentos:** 5 archivos + 1 script
**Estado:** Listo para revisión

