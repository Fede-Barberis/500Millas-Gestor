import { Op } from "sequelize";
import { Gasto } from "../models/index.js";

const fechaValida = (valor) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(valor || ""))) return false;
    const fecha = new Date(`${valor}T00:00:00Z`);
    return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
};

function validarGasto(datos) {
    const fecha = String(datos.fecha || "").trim();
    const concepto = String(datos.concepto || "").trim();
    const observacion = String(datos.observacion || "").trim();
    const precio = Number(datos.precio);

    if (!fechaValida(fecha)) throw new Error("Ingresá una fecha válida.");
    if (!concepto || concepto.length > 120) throw new Error("El concepto es obligatorio y admite hasta 120 caracteres.");
    if (!Number.isFinite(precio) || precio <= 0 || Math.abs(precio * 100 - Math.round(precio * 100)) > 1e-8) {
        throw new Error("El importe debe ser mayor que cero y tener como máximo dos decimales.");
    }
    if (observacion.length > 500) throw new Error("La observación admite hasta 500 caracteres.");

    return { fecha, concepto, precio: precio.toFixed(2), observacion: observacion || null };
}

const gastosController = {
    async listar(req, res) {
        try {
            const { buscar = "", desde, hasta } = req.query;
            if (desde && !fechaValida(desde)) return res.status(400).json({ error: "La fecha desde no es válida." });
            if (hasta && !fechaValida(hasta)) return res.status(400).json({ error: "La fecha hasta no es válida." });
            if (desde && hasta && desde > hasta) return res.status(400).json({ error: "La fecha desde no puede ser posterior a la fecha hasta." });

            const where = {};
            if (desde || hasta) {
                where.fecha = {};
                if (desde) where.fecha[Op.gte] = desde;
                if (hasta) where.fecha[Op.lte] = hasta;
            }
            const termino = String(buscar).trim();
            if (termino) {
                where[Op.or] = [
                    { concepto: { [Op.like]: `%${termino}%` } },
                    { observacion: { [Op.like]: `%${termino}%` } }
                ];
            }

            const [gastos, totalMes, totalHistorico] = await Promise.all([
                Gasto.findAll({ where, order: [["fecha", "DESC"], ["id_gasto", "DESC"]] }),
                Gasto.sum("precio", { where: { fecha: { [Op.between]: [primerDiaMes(), ultimoDiaMes()] } } }),
                Gasto.sum("precio")
            ]);
            const totalFiltrado = gastos.reduce((total, gasto) => total + Number(gasto.precio || 0), 0);

            return res.json({
                ok: true,
                gastos,
                resumen: {
                    cantidad: gastos.length,
                    total_filtrado: Number(totalFiltrado.toFixed(2)),
                    total_mes: Number(totalMes || 0),
                    total_historico: Number(totalHistorico || 0)
                }
            });
        } catch (error) {
            console.error("Error al listar gastos:", error);
            return res.status(500).json({ error: "No se pudieron obtener los gastos." });
        }
    },

    async crear(req, res) {
        try {
            const datos = validarGasto(req.body);
            const gasto = await Gasto.create(datos);
            return res.status(201).json({ ok: true, gasto, message: "Gasto registrado correctamente." });
        } catch (error) {
            const estado = error.name === "SequelizeValidationError" || error.message?.includes("obligatorio") || error.message?.includes("importe") || error.message?.includes("fecha") || error.message?.includes("observación") ? 400 : 500;
            return res.status(estado).json({ ok: false, error: error.message });
        }
    },

    async actualizar(req, res) {
        try {
            const datos = validarGasto(req.body);
            const gasto = await Gasto.findByPk(req.params.id);
            if (!gasto) return res.status(404).json({ ok: false, error: "No se encontró el gasto." });
            await gasto.update(datos);
            return res.json({ ok: true, gasto, message: "Gasto actualizado correctamente." });
        } catch (error) {
            const estado = error.name === "SequelizeValidationError" || error.message?.includes("obligatorio") || error.message?.includes("importe") || error.message?.includes("fecha") || error.message?.includes("observación") ? 400 : 500;
            return res.status(estado).json({ ok: false, error: error.message });
        }
    },

    async eliminar(req, res) {
        try {
            const gasto = await Gasto.findByPk(req.params.id);
            if (!gasto) return res.status(404).json({ ok: false, error: "No se encontró el gasto." });
            await gasto.destroy();
            return res.json({ ok: true, message: "Gasto eliminado correctamente." });
        } catch (error) {
            console.error("Error al eliminar gasto:", error);
            return res.status(500).json({ ok: false, error: "No se pudo eliminar el gasto." });
        }
    }
};

function primerDiaMes() {
    const hoy = new Date();
    return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-01`;
}

function ultimoDiaMes() {
    const hoy = new Date();
    return new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).toISOString().slice(0, 10);
}

export default gastosController;
