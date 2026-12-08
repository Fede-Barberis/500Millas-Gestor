import { 
    DetalleProduccion,
    Produccion,
    Producto,
    Venta, 
    VentaDetalle,
    ArticuloBase,
    Presentacion,
    ConversionStock,
    StockMovimiento
} from "../models/index.js";

import { Op } from "sequelize";
import db from "../config/database.js";
import actualizarStockProducto from "../helpers/actualizarStockProducto.js";

const productoController =  {

    async convertirStock(req, res) {
        const transaction = await db.transaction();
        try {
            const { clave_solicitud, id_producto_origen, id_producto_destino, cantidad_origen, observacion } = req.body;
            const origenId = Number(id_producto_origen), destinoId = Number(id_producto_destino), cantidad = Number(cantidad_origen);
            if (!clave_solicitud || !Number.isInteger(origenId) || !Number.isInteger(destinoId) || origenId === destinoId || !Number.isInteger(cantidad) || cantidad <= 0) throw new Error("Selecciona presentaciones distintas e indica una cantidad entera mayor que cero.");
            const previa = await ConversionStock.findOne({ where: { clave_solicitud }, transaction, lock: transaction.LOCK.UPDATE });
            if (previa) {
                const misma = Number(previa.id_producto_origen) === origenId && Number(previa.id_producto_destino) === destinoId && Number(previa.cantidad_origen) === cantidad;
                if (!misma) throw new Error("La clave de solicitud ya fue utilizada para otra conversión.");
                await transaction.commit();
                return res.json({ ok: true, duplicada: true, conversion: previa });
            }
            const ids = [origenId, destinoId].sort((a, b) => a - b);
            const productos = await Producto.findAll({ where: { id_producto: ids }, include: [{ model: Presentacion }, { model: ArticuloBase }], order: [["id_producto", "ASC"]], transaction, lock: transaction.LOCK.UPDATE });
            const porId = new Map(productos.map((producto) => [Number(producto.id_producto), producto]));
            const origen = porId.get(origenId), destino = porId.get(destinoId);
            if (!origen || !destino || !origen.activo || !destino.activo || !origen.Presentacion || !destino.Presentacion) throw new Error("Las presentaciones seleccionadas no están activas o no existen.");
            const baseId = Number(origen.id_articulo_base);
            if (baseId !== Number(destino.id_articulo_base) || origen.ArticuloBase?.tipo_producto !== "ALFAJOR" || destino.ArticuloBase?.tipo_producto !== "ALFAJOR") throw new Error("Solo se permiten conversiones entre presentaciones del artículo Alfajor.");
            const factorOrigen = Number(origen.Presentacion.factor_equivalencia), factorDestino = Number(destino.Presentacion.factor_equivalencia);
            const cantidadDestino = cantidad * factorOrigen / factorDestino;
            if (!Number.isInteger(cantidadDestino) || cantidadDestino <= 0) throw new Error("La conversión no produce una cantidad entera de la presentación destino.");
            const stockOrigenAnterior = Number(origen.stock), stockDestinoAnterior = Number(destino.stock);
            if (stockOrigenAnterior < cantidad) throw new Error(`Stock insuficiente de ${origen.nombre}. Disponible: ${stockOrigenAnterior}.`);
            const conversion = await ConversionStock.create({ clave_solicitud, id_articulo_base: baseId, id_producto_origen: origenId, id_producto_destino: destinoId, cantidad_origen: cantidad, cantidad_destino: cantidadDestino, factor_origen: factorOrigen, factor_destino: factorDestino, observacion: observacion?.trim() || null, usuario_id: req.user?.userId || null }, { transaction });
            const stockOrigenNuevo = stockOrigenAnterior - cantidad, stockDestinoNuevo = stockDestinoAnterior + cantidadDestino;
            await origen.update({ stock: stockOrigenNuevo }, { transaction });
            await destino.update({ stock: stockDestinoNuevo }, { transaction });
            for (const movimiento of [
                { producto: origen, delta: -cantidad, antes: stockOrigenAnterior, despues: stockOrigenNuevo, tipo: "conversion_salida" },
                { producto: destino, delta: cantidadDestino, antes: stockDestinoAnterior, despues: stockDestinoNuevo, tipo: "conversion_entrada" }
            ]) {
                await StockMovimiento.create({ id_producto: movimiento.producto.id_producto, articulo_nombre: movimiento.producto.nombre, clase_articulo: "producto", tipo: movimiento.tipo, cantidad: movimiento.delta, stock_anterior: movimiento.antes, stock_nuevo: movimiento.despues, unidad: "unidad", origen_tipo: "conversion", origen_id: conversion.id_conversion, id_conversion: conversion.id_conversion, usuario_id: req.user?.userId || null, observacion: observacion?.trim() || null }, { transaction });
            }
            await transaction.commit();
            return res.status(201).json({ ok: true, conversion: { ...conversion.toJSON(), producto_origen: origen.nombre, producto_destino: destino.nombre } });
        } catch (error) {
            if (!transaction.finished) await transaction.rollback();
            if (error.code === "ER_DUP_ENTRY" && req.body?.clave_solicitud) {
                const previa = await ConversionStock.findOne({ where: { clave_solicitud: req.body.clave_solicitud } });
                if (previa && Number(previa.id_producto_origen) === Number(req.body.id_producto_origen) && Number(previa.id_producto_destino) === Number(req.body.id_producto_destino) && Number(previa.cantidad_origen) === Number(req.body.cantidad_origen)) {
                    return res.json({ ok: true, duplicada: true, conversion: previa });
                }
            }
            return res.status(400).json({ ok: false, error: error.message });
        }
    },
    
    async crearProducto(req, res) {
        const transaction = await db.transaction();
        try {
            const { nombre, stock, tipoProducto } = req.body;
            const tipo_producto = String(tipoProducto || "").trim().toUpperCase();

            if (!["ALFAJOR", "GALLETAS"].includes(tipo_producto)) {
                await transaction.rollback();
                return res.status(400).json({ ok: false, error: "El tipo de producto debe ser ALFAJOR o GALLETAS" });
            }

            const stockInicial = Number(stock || 0);
            if (!Number.isInteger(stockInicial) || stockInicial < 0) throw new Error("El stock inicial debe ser un entero igual o mayor que cero");
            const producto = await Producto.create({ nombre, stock: 0, tipo_producto }, { transaction });
            if (stockInicial > 0) {
                await actualizarStockProducto(producto.id_producto, stockInicial, "add", transaction, {
                    tipo: "saldo_inicial", origenTipo: "producto", usuarioId: req.user?.userId,
                    observacion: "Stock inicial al crear el producto"
                });
            }
            await transaction.commit();
            producto.stock = stockInicial;

            res.json({
                ok: true,
                producto,
                message: "Producto creado correctamente"
            });

        } catch (error) {
            if (!transaction.finished) await transaction.rollback();
            console.error('Error en crearProducto:', error);
            res.status(500).json({ 
                ok: false, 
                error: error.message 
            });
        }
    },

    async eliminarProducto (req, res) {
        const transaction = await db.transaction();
        try {
            const { id_producto } = req.params;
            const producto = await Producto.findByPk(id_producto, { transaction, lock: transaction.LOCK.UPDATE })

            if (!producto) {
                await transaction.rollback();
                return res.status(404).json({ 
                    ok: false,
                    error: "Producto no encontrado" 
                });
            }

            if (Number(producto.stock) > 0) {
                await actualizarStockProducto(producto.id_producto, Number(producto.stock), "sub", transaction, {
                    tipo: "baja_producto", origenTipo: "producto", origenId: producto.id_producto,
                    usuarioId: req.user?.userId, observacion: "Stock retirado al dar de baja el producto"
                });
            }
            await producto.destroy({ transaction });
            await transaction.commit();
            
            return res.json({ 
                ok: true,
                message: "Producto eliminado",
                producto
            });
        } catch(error) {
            if (!transaction.finished) await transaction.rollback();
            console.log("Error en eliminarProducto:", error);
            res.status(500).json({
                ok: false,
                error: error.message
            })
        }
    },

    async editarProducto (req, res) {
        const transaction = await db.transaction();
        try {
            const { id_producto } = req.params;
            const producto = await Producto.findByPk(id_producto, { transaction, lock: transaction.LOCK.UPDATE });

            if (!producto) {
                await transaction.rollback();
                return res.status(404).json({
                ok: false, 
                error: "Producto no encontrado" 
                });
            }

            const tipo_producto = String(req.body.tipoProducto || "").trim().toUpperCase();
            if (!["ALFAJOR", "GALLETAS"].includes(tipo_producto)) {
                await transaction.rollback();
                return res.status(400).json({ ok: false, error: "El tipo de producto debe ser ALFAJOR o GALLETAS" });
            }

            const nuevoStock = Number(req.body.stock);
            if (!Number.isInteger(nuevoStock) || nuevoStock < 0) throw new Error("El stock debe ser un entero igual o mayor que cero");
            const diferenciaStock = nuevoStock - Number(producto.stock);
            if (diferenciaStock !== 0) {
                await actualizarStockProducto(producto.id_producto, Math.abs(diferenciaStock), diferenciaStock > 0 ? "add" : "sub", transaction, {
                    tipo: "ajuste_manual", origenTipo: "producto", origenId: producto.id_producto,
                    usuarioId: req.user?.userId, observacion: "Ajuste de stock desde la edición del producto"
                });
            }
            await producto.update({
                nombre: req.body.nombre,
                tipo_producto
            }, { transaction });
            await transaction.commit();
            
            res.json({ 
                ok: true,
                message: "Producto actualizado correctamente",
                producto
            });

        } catch(error) {
            if (!transaction.finished) await transaction.rollback();
            console.log("Errorn en editarProducto:", error);
            res.status(500).json({
                ok: false,
                error: error.message
            })
        }
    },


    async obtenerMovimientosProducto (req,res) {
        console.log("PARAMS RECIBIDOS:", req.params);

        try {
            const { id_producto } = req.params;

            const hoy = new Date();
            const haceUnaSemana = new Date();
            haceUnaSemana.setDate(hoy.getDate() - 7);

            const aumentos = await DetalleProduccion.count({
                where: {
                    id_producto,
                    
                },
                include: [
                    { 
                        model: Produccion ,
                        where: {
                            fecha: {
                                [Op.between]: [haceUnaSemana, hoy]
                            }
                        }
                    }
                ],
            });

            const disminuciones = await VentaDetalle.count({
                where: { id_producto },
                include: [
                    {
                        model: Venta,
                        required: true,
                        where: {
                            fecha: {
                                [Op.between]: [haceUnaSemana, hoy]
                            }
                        }
                    }
                ]
            });

            return res.json({
                periodo: "semanal",
                desde: haceUnaSemana,
                hasta: hoy,
                aumentos,
                disminuciones,
                movimientosTotales: aumentos + disminuciones
            });

        } catch (error) {
            console.log("Error en obtenerMoviminetosProductos:", error);
            res.status(500).json({
                ok: false,
                error: error.message
            })
        }
    }
}


export default productoController;
