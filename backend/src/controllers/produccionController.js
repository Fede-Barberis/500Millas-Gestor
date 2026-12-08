import { 
    Producto, 
    Produccion, 
    DetalleProduccion, 
    Receta,
    ArticuloBase,
    Presentacion,
    ProduccionOperacion
} from "../models/index.js";

import db from "../config/database.js";

import actualizarStockProducto from "../helpers/actualizarStockProducto.js";
import { procesarReceta } from "../helpers/procesarReceta.js";
import procesarConsumoExtra from "../helpers/procesarConsumoExtra.js";
import { Op } from "sequelize";
import { aplicarProduccionPresentacion, revertirOperacionProduccion, validarDetallesPresentacion } from "../helpers/produccionPresentaciones.js";

async function produccionIncluyeAlfajores(detalles, transaction) {
    const idsProducto = [...new Set(detalles.map((detalle) => Number(detalle.id_producto)).filter(Number.isInteger))];
    if (idsProducto.length === 0) return false;

    const productos = await Producto.findAll({
        where: { id_producto: { [Op.in]: idsProducto } },
        attributes: ["id_producto", "id_articulo_base"],
        include: [{ model: ArticuloBase, attributes: ["tipo_producto"] }],
        transaction
    });
    return productos.some((producto) => producto.ArticuloBase?.tipo_producto === "ALFAJOR");
}

const produccionController = {

    async getProduccion(req, res) {
        try {
            const producciones = await Produccion.findAll({
                where: { estado: "activa" },
                include: [
                    { model: Receta },
                    {
                        model: DetalleProduccion,
                        include: [{ model: Producto, include: [Presentacion, ArticuloBase] }]
                    }
                ],
                order: [["fecha", "DESC"]]
            });

            res.json(producciones);
        } catch (error) {
            console.error("Error en getProduccion:", error);
            res.status(500).json({
                error: "Error al obtener los datos de producción",
                message: error.message
            });
        }
    },

    async getRecetas(req, res) {
        try {
            const recetas = await Receta.findAll();
            res.json(recetas);
        } catch (error) {
            console.error("Error en getRecetas:", error);
            res.status(500).json({
                error: "Error al obtener las recetas",
                message: error.message
            });
        }
    },

    async getProductos(req, res) {
        try {
            const productos = await Producto.findAll({ where: { activo: true }, include: [{ model: ArticuloBase }, { model: Presentacion }] });
            res.json(productos);
        } catch (error) {
            console.error("Error en getProductos:", error);
            res.status(500).json({
                error: "Error al obtener los productos",
                message: error.message
            });
        }
    },

    
    async crearProduccion(req, res) {
        const t = await db.transaction();

        try {
            const { fecha, id_receta, detalles } = req.body;

            if (!Array.isArray(detalles) || detalles.length === 0) {
                throw new Error("Debes agregar al menos un producto");
            }

            await validarDetallesPresentacion(detalles, t);
            const incluyeDulceDeLeche = await produccionIncluyeAlfajores(detalles, t);
            const produccion = await Produccion.create({ fecha, id_receta, desperdicio_ddl: incluyeDulceDeLeche, ruta_stock: "presentaciones_v1", estado: "activa" }, { transaction: t });
            await aplicarProduccionPresentacion({ produccion, detalles, idReceta: id_receta, usuarioId: req.user?.userId, transaction: t });

            await t.commit();

            res.json({
                ok: true,
                message: "Producción creada correctamente"
            });

        } catch (error) {
            await t.rollback();
            console.error("Error en crearProduccion:", error);
            res.status(500).json({ ok: false, error: error.message });
        }
    },


    async editarProduccion(req, res) {
        const { id } = req.params;
        const { fecha, id_receta, detalles } = req.body;
        const t = await db.transaction();

        try {
            if (!Array.isArray(detalles) || detalles.length === 0) {
                throw new Error("Debes agregar al menos un producto");
            }

            const incluyeDulceDeLeche = await produccionIncluyeAlfajores(detalles, t);

            const produccion = await Produccion.findByPk(id, {
                include: [{ model: DetalleProduccion }],
                transaction: t,
                lock: t.LOCK.UPDATE
            });

            if (!produccion) {
                throw new Error("Producción no encontrada");
            }

            if (produccion.ruta_stock === "presentaciones_v1") {
                await validarDetallesPresentacion(detalles, t);
                await revertirOperacionProduccion(produccion, req.user?.userId, t);
                await DetalleProduccion.destroy({ where: { id_produccion: id }, transaction: t });
                const incluyeDdlNueva = await produccionIncluyeAlfajores(detalles, t);
                await produccion.update({ fecha, id_receta, desperdicio_ddl: incluyeDdlNueva }, { transaction: t });
                await aplicarProduccionPresentacion({ produccion, detalles, idReceta: id_receta, usuarioId: req.user?.userId, transaction: t });
                await t.commit();
                return res.json({ ok: true, message: "Producción actualizada correctamente" });
            }

            const idsHistoricos = new Set(produccion.DetalleProduccions.map((detalle) => Number(detalle.id_producto)));
            if (detalles.some((detalle) => !idsHistoricos.has(Number(detalle.id_producto)))) {
                throw new Error("No se pueden agregar nuevos SKU a una producción histórica; crea una producción nueva.");
            }

            // Revertir stock
            await procesarReceta(produccion.id_receta, "add", t, { tipo: "reversion_edicion_produccion", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId, incluyeDulceDeLeche: produccion.desperdicio_ddl !== false });

            for (const det of produccion.DetalleProduccions) {
                await actualizarStockProducto(det.id_producto, det.cantidad, "sub", t, { tipo: "reversion_edicion_produccion", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId });
                await procesarConsumoExtra(det.id_producto, det.cantidad, "add", t, { tipo: "reversion_edicion_produccion", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId });
            }

            // Limpiar y actualizar
            await DetalleProduccion.destroy({
                where: { id_produccion: id },
                transaction: t
            });

            await produccion.update({ fecha, id_receta, desperdicio_ddl: incluyeDulceDeLeche }, { transaction: t });

            // Aplicar nuevo stock
            await procesarReceta(id_receta, "sub", t, { tipo: "consumo_receta", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId, incluyeDulceDeLeche });

            for (const det of detalles) {
                const producto = det.Producto || await Producto.findByPk(det.id_producto);

                const esAlfajor = producto.tipo_producto === "ALFAJOR"
                    || String(producto.nombre || "").toLowerCase().includes("alfajor");
                const tapas = esAlfajor
                    ? det.cantidad * 12 * 3
                    : det.cantidad * 48;

                await DetalleProduccion.create({
                    id_produccion: id,
                    id_producto: det.id_producto,
                    cantidad: det.cantidad,
                    lote: det.lote,
                    fch_vencimiento: det.fch_vencimiento,
                    tapas
                }, { transaction: t });

                await actualizarStockProducto(det.id_producto, det.cantidad, "add", t, { tipo: "produccion", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId });
                await procesarConsumoExtra(det.id_producto, det.cantidad, "sub", t, { tipo: "consumo_extra", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId });
            }

            await t.commit();

            res.json({
                ok: true,
                message: "Producción actualizada correctamente"
            });

        } catch (error) {
            await t.rollback();
            console.error("Error en editarProduccion:", error);
            res.status(400).json({ ok: false, error: error.message });
        }
    },

    
    // Eliminar produccion
    async eliminarProduccion(req, res) {
        const { id } = req.params;
        const t = await db.transaction();

        try {
            const produccion = await Produccion.findByPk(id, {
                include: [{ model: DetalleProduccion }],
                transaction: t,
                lock: t.LOCK.UPDATE
            });

            if (!produccion) {
                throw new Error("Producción no encontrada");
            }

            if (produccion.ruta_stock === "presentaciones_v1") {
                await revertirOperacionProduccion(produccion, req.user?.userId, t);
                await produccion.update({ estado: "anulada" }, { transaction: t });
                await t.commit();
                return res.json({ ok: true, message: "Producción anulada y stock revertido" });
            }

            // Revertir stocks
            await procesarReceta(produccion.id_receta, "add", t, { tipo: "anulacion_produccion", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId, incluyeDulceDeLeche: produccion.desperdicio_ddl !== false });

            for (const det of produccion.DetalleProduccions) {
                await actualizarStockProducto(det.id_producto, det.cantidad, "sub", t, { tipo: "anulacion_produccion", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId });
                await procesarConsumoExtra(det.id_producto, det.cantidad, "add", t, { tipo: "anulacion_produccion", origenTipo: "produccion", origenId: produccion.id_produccion, usuarioId: req.user?.userId });
            }

            // Eliminar registros
            await DetalleProduccion.destroy({
                where: { id_produccion: id },
                transaction: t
            });

            await produccion.destroy({ transaction: t });

            await t.commit();

            res.json({
                ok: true,
                message: "Producción eliminada correctamente"
            });

        } catch (error) {
            await t.rollback();
            console.error("Error en eliminarProduccion:", error);
            res.status(500).json({ ok: false, error: error.message });
        }
    },

    
    async obtenerProduccionCompleta(id, transaction) {
        return await Produccion.findByPk(id, {
            include: [
                { model: Receta },
                {
                    model: DetalleProduccion,
                    include: [Producto]
                }
            ],
            transaction
        });
    }
};

export default produccionController;
