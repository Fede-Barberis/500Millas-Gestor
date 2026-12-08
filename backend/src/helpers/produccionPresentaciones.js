import { Op } from "sequelize";
import { ArticuloBase, ConsumoExtra, DetalleProduccion, MateriaPrima, Producto, ProduccionOperacion, Presentacion, StockMovimiento } from "../models/index.js";
import actualizarStockProducto from "./actualizarStockProducto.js";
import { procesarReceta } from "./procesarReceta.js";
import procesarConsumoExtra from "./procesarConsumoExtra.js";

export async function validarDetallesPresentacion(detalles, transaction) {
    const ids = [...new Set(detalles.map((d) => Number(d.id_producto)))];
    const productos = await Producto.findAll({ where: { id_producto: { [Op.in]: ids }, activo: true }, include: [{ model: Presentacion }, { model: ArticuloBase }], transaction, lock: transaction.LOCK.UPDATE });
    const byId = new Map(productos.map((p) => [Number(p.id_producto), p]));
    for (const d of detalles) {
        const q = Number(d.cantidad), p = byId.get(Number(d.id_producto));
        if (!p || !p.Presentacion) throw new Error(`El producto ${d.id_producto} no tiene una presentación activa.`);
        if (!Number.isInteger(q) || q <= 0) throw new Error("Las cantidades producidas deben ser enteros mayores que cero.");
        if (!d.lote || !d.fch_vencimiento) throw new Error("Cada producto requiere lote y fecha de vencimiento.");
    }
    return byId;
}

export async function aplicarProduccionPresentacion({ produccion, detalles, idReceta, usuarioId, transaction }) {
    const operacion = await ProduccionOperacion.create({ id_produccion: produccion.id_produccion, revision: (await ProduccionOperacion.max("revision", { where: { id_produccion: produccion.id_produccion }, transaction }) || 0) + 1 }, { transaction });
    const contexto = { tipo: "consumo_receta", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId, idOperacion: operacion.id_operacion };
    await procesarReceta(idReceta, "sub", transaction, { ...contexto, incluyeDulceDeLeche: produccion.desperdicio_ddl });
    const productos = await validarDetallesPresentacion(detalles, transaction);
    let docenasAlfajor = 0;
    const articulosAlfajor = new Set();
    for (const det of detalles) {
        const producto = productos.get(Number(det.id_producto));
        const presentacion = producto.Presentacion;
        const cantidad = Number(det.cantidad);
        const factor = Number(presentacion.factor_equivalencia);
        const esAlfajor = Number(producto.id_articulo_base) === Number(presentacion.id_articulo_base) && producto.ArticuloBase?.tipo_producto === "ALFAJOR";
        if (esAlfajor) {
            docenasAlfajor += cantidad * factor / 12;
            articulosAlfajor.add(Number(producto.id_articulo_base));
        }
        const tapas = esAlfajor
            ? Math.round(cantidad * factor * 3)
            : cantidad * 48;
        await DetalleProduccion.create({ id_produccion: produccion.id_produccion, id_producto: producto.id_producto, cantidad, tapas, fch_vencimiento: det.fch_vencimiento, lote: det.lote }, { transaction });
        await actualizarStockProducto(producto.id_producto, cantidad, "add", transaction, { ...contexto, tipo: "produccion" });
    }
    if (docenasAlfajor > 0 && articulosAlfajor.size) {
        const allAlfajorSkus = await Producto.findAll({ where: { id_articulo_base: { [Op.in]: [...articulosAlfajor] } }, attributes: ["id_producto"], transaction });
        const configured = await ConsumoExtra.findAll({ where: { id_producto: { [Op.in]: allAlfajorSkus.map((product) => product.id_producto) } }, transaction });
        const configuredSkuIds = [...new Set(configured.map((extra) => Number(extra.id_producto)))];
        if (configuredSkuIds.length > 1) throw new Error("Hay consumos extra duplicados en varios SKU de Alfajor; se requiere un único SKU de configuración.");
        if (configuredSkuIds.length === 1) {
            await procesarConsumoExtra(configuredSkuIds[0], docenasAlfajor, "sub", transaction, { ...contexto, tipo: "consumo_extra" });
        }
    }
    return operacion;
}

export async function revertirOperacionProduccion(produccion, usuarioId, transaction) {
    const operacion = await ProduccionOperacion.findOne({ where: { id_produccion: produccion.id_produccion, estado: "aplicada" }, order: [["revision", "DESC"]], transaction, lock: transaction.LOCK.UPDATE });
    if (!operacion) throw new Error("No existe una operación aplicada para revertir.");
    const movements = await StockMovimiento.findAll({ where: { id_operacion: operacion.id_operacion, es_reversion: false }, order: [["id_movimiento", "DESC"]], transaction, lock: transaction.LOCK.UPDATE });
    for (const m of movements) {
        const stockModel = m.clase_articulo === "producto" ? Producto : MateriaPrima;
        const idField = m.clase_articulo === "producto" ? "id_producto" : "id_materiaPrima";
        const item = await stockModel.findByPk(m[idField], { transaction, lock: transaction.LOCK.UPDATE });
        if (!item) throw new Error(`No se encontró el artículo del movimiento ${m.id_movimiento}.`);
        const before = Number(item.stock), after = before - Number(m.cantidad);
        if (after < 0) throw new Error(`No hay stock suficiente de ${item.nombre} para revertir la producción.`);
        await item.update({ stock: after }, { transaction });
        await StockMovimiento.create({ id_producto: m.id_producto, id_materiaPrima: m.id_materiaPrima, articulo_nombre: m.articulo_nombre, clase_articulo: m.clase_articulo, tipo: "reversion_produccion", cantidad: -Number(m.cantidad), stock_anterior: before, stock_nuevo: after, unidad: m.unidad, origen_tipo: "produccion", origen_id: produccion.id_produccion, usuario_id: usuarioId || null, observacion: `Reversión del movimiento ${m.id_movimiento}`, id_operacion: operacion.id_operacion, es_reversion: true }, { transaction });
    }
    await operacion.update({ estado: "revertida" }, { transaction });
    return operacion;
}
