import { Op } from "sequelize";
import db from "../config/database.js";
import path from "path";

import {
    Produccion,
    DetalleProduccion,
    Producto,
    ReporteMensual,
    Venta,
    Pedido,
    VentaDetalle,
    CompraMP,
    Gasto,
    MateriaPrima,
    Presentacion,
    ArticuloBase
} from "../models/index.js";

import generarPdfReporte from "./generarPdfReporte.js";

const UNIDADES_POR_DOCENA = 12;
const UNIDADES_POR_BOLSA_GALLETA = 48;

function normalizarNombre(nombre = "") {
    return String(nombre).toLowerCase();
}

function esAlfajor(producto) {
    const n = normalizarNombre(producto?.producto || producto?.nombre);
    // Si el nombre indica galleta, no debe contarse como alfajor
    // aunque el tipo de producto venga mal cargado en DB.
    if (n.includes("galleta")) return false;
    return producto?.tipo_producto === "ALFAJOR" || n.includes("alfajor");
}

function esGalletaConSemilla(producto) {
    const n = normalizarNombre(producto?.producto || producto?.nombre);
    return n.includes("c/s") || n.includes("con semilla");
}

function esGalletaSinSemilla(producto) {
    const n = normalizarNombre(producto?.producto || producto?.nombre);
    return n.includes("s/s") || n.includes("sin semilla");
}

async function obtenerMetricasMes(mes, anio, transaction, strictProduccion = false) {
    const fechaInicio = new Date(anio, mes - 1, 1, 0, 0, 0);
    const fechaFin = new Date(anio, mes, 0, 23, 59, 59);

    const producciones = await Produccion.findAll({
        where: { fecha: { [Op.between]: [fechaInicio, fechaFin] }, estado: "activa" },
        include: [{
            model: DetalleProduccion,
            include: [{ model: Producto, include: [Presentacion, ArticuloBase] }]
        }],
        transaction
    });

    if (strictProduccion && producciones.length === 0) {
        throw new Error(`No hay producciones para ${mes}/${anio}`);
    }

    const porProducto = new Map();
    const porPresentacion = new Map();
    let totalTapasMes = 0;
    let alfajoresLegacyDocenas = 0;
    let galletasConSemillaLegacyPaquetes = 0;
    let galletasSinSemillaLegacyPaquetes = 0;

    producciones.forEach((produccion) => {
        produccion.DetalleProduccions?.forEach((detalle) => {
            if (!detalle.Producto) return;

            const key = String(detalle.Producto.id_producto);
            const actual = porProducto.get(key) ?? {
                id_producto: detalle.Producto.id_producto,
                producto: detalle.Producto.nombre,
                tipo_producto: detalle.Producto.tipo_producto,
                cantidadProducida: 0,
                cantidadVendida: 0,
                cantidadTapas: 0,
                equivalenciaBase: 0,
                unidadBase: detalle.Producto.ArticuloBase?.unidad_base || (esAlfajor(detalle.Producto) ? "alfajores" : "galletas"),
                codigoPresentacion: detalle.Producto.Presentacion?.codigo || null,
                ingresos: 0
            };

            const cantidad = Number(detalle.cantidad || 0);
            const esAlfajorDetalle = esAlfajor(detalle.Producto);
            const factorEquivalencia = esAlfajorDetalle
                ? produccion.ruta_stock === "presentaciones_v1"
                    ? Number(detalle.Producto.Presentacion?.factor_equivalencia || 0)
                    : UNIDADES_POR_DOCENA
                : UNIDADES_POR_BOLSA_GALLETA;
            // El reporte calcula la métrica con la regla vigente: alfajor = 3 tapas
            // por unidad base; galleta = 48 galletas por paquete, sin multiplicar por 3.
            const tapas = esAlfajorDetalle
                ? Math.round(cantidad * factorEquivalencia * 3)
                : cantidad * UNIDADES_POR_BOLSA_GALLETA;

            if (produccion.ruta_stock !== "presentaciones_v1") {
                if (esAlfajor(detalle.Producto)) alfajoresLegacyDocenas += cantidad;
                if (esGalletaConSemilla(detalle.Producto)) galletasConSemillaLegacyPaquetes += cantidad;
                if (esGalletaSinSemilla(detalle.Producto)) galletasSinSemillaLegacyPaquetes += cantidad;
            }

            actual.cantidadProducida += cantidad;
            actual.cantidadTapas += tapas;
            actual.equivalenciaBase += cantidad * factorEquivalencia;
            totalTapasMes += tapas;
            porProducto.set(key, actual);

            // El nuevo desglose usa factores únicamente para producciones creadas
            // con la ruta de presentaciones; los registros legacy conservan su significado.
            if (produccion.ruta_stock === "presentaciones_v1" && detalle.Producto.Presentacion) {
                const producto = detalle.Producto;
                const presentacion = producto.Presentacion;
                const base = producto.ArticuloBase;
                const factor = base?.tipo_producto === "GALLETAS"
                    ? UNIDADES_POR_BOLSA_GALLETA
                    : Number(presentacion.factor_equivalencia);
                const articuloId = Number(producto.id_articulo_base ?? presentacion.id_articulo_base);
                const itemKey = `${articuloId}:${presentacion.id_presentacion}`;
                const item = porPresentacion.get(itemKey) ?? {
                    id_articulo_base: articuloId,
                    articulo: base?.nombre || producto.nombre,
                    tipo_producto: base?.tipo_producto || producto.tipo_producto,
                    unidad_base: base?.unidad_base || "unidades",
                    id_presentacion: presentacion.id_presentacion,
                    presentacion: presentacion.nombre,
                    factor_equivalencia: factor,
                    cantidadProducida: 0,
                    unidadesBase: 0
                };
                item.cantidadProducida += cantidad;
                item.unidadesBase += cantidad * factor;
                porPresentacion.set(itemKey, item);
            }
        });
    });

    const totalVentas = await Venta.count({
        where: { fecha: { [Op.between]: [fechaInicio, fechaFin] } },
        transaction
    });

    const totalPedidos = await Pedido.count({
        where: { fecha_entrega: { [Op.between]: [fechaInicio, fechaFin] } },
        transaction
    });

    const ventasDetalleMes = await VentaDetalle.findAll({
        include: [
            {
                model: Venta,
                attributes: ["id_venta", "fecha"],
                where: { fecha: { [Op.between]: [fechaInicio, fechaFin] } },
                required: true
            },
            {
                model: Producto,
                attributes: ["id_producto", "nombre", "tipo_producto", "id_articulo_base", "id_presentacion"],
                include: [Presentacion, ArticuloBase],
                required: true
            }
        ],
        transaction
    });

    ventasDetalleMes.forEach((detalle) => {
        const producto = detalle.Producto;
        if (!producto) return;

        const key = String(producto.id_producto);
        const actual = porProducto.get(key) ?? {
            id_producto: producto.id_producto,
            producto: producto.nombre,
            tipo_producto: producto.tipo_producto,
            cantidadProducida: 0,
            cantidadVendida: 0,
            cantidadTapas: 0,
                equivalenciaBase: 0,
                unidadBase: producto.ArticuloBase?.unidad_base || (esAlfajor(producto) ? "alfajores" : "galletas"),
                codigoPresentacion: producto.Presentacion?.codigo || null,
            ingresos: 0
        };

        const cantidadVendida = Number(detalle.cantidad || 0);
        const precioUnitario = Number(detalle.precio || 0);

        actual.cantidadVendida += cantidadVendida;
        actual.ingresos += cantidadVendida * precioUnitario;
        porProducto.set(key, actual);
    });

    const ordenPresentacionesAlfajor = new Map([
        ["ALF_PAQUETE_COMUN", 0],
        ["ALF_CAJA_PREMIUM", 1],
        ["ALF_MEDIA_DOCENA", 2],
        ["ALF_INDIVIDUAL", 3]
    ]);
    const resumenPorProducto = Array.from(porProducto.values()).sort((a, b) => {
        const ordenTipo = (producto) => producto.tipo_producto === "ALFAJOR" ? 0 : 1;
        const diferenciaTipo = ordenTipo(a) - ordenTipo(b);
        if (diferenciaTipo !== 0) return diferenciaTipo;
        if (a.tipo_producto === "ALFAJOR" && b.tipo_producto === "ALFAJOR") {
            const ordenA = ordenPresentacionesAlfajor.get(a.codigoPresentacion) ?? 4;
            const ordenB = ordenPresentacionesAlfajor.get(b.codigoPresentacion) ?? 4;
            if (ordenA !== ordenB) return ordenA - ordenB;
        }
        return a.producto.localeCompare(b.producto);
    });

    const totalIngresos = resumenPorProducto.reduce((sum, item) => sum + item.ingresos, 0);
    const [comprasMes, gastosMes] = await Promise.all([
        CompraMP.findAll({
            attributes: ["id_materiaPrima", "precio"],
            include: [{ model: MateriaPrima, attributes: ["nombre"] }],
            where: { fecha: { [Op.between]: [fechaInicio, fechaFin] } },
            transaction
        }),
        Gasto.findAll({
            attributes: ["concepto", "precio"],
            where: { fecha: { [Op.between]: [fechaInicio, fechaFin] } },
            transaction
        })
    ]);

    // Sumar importes en centavos evita errores de precisión al agrupar decimales en JS.
    const egresosAgrupados = new Map();
    const registrarEgreso = (tipo, concepto, precio) => {
        const key = `${tipo}:${concepto}`;
        const actual = egresosAgrupados.get(key) ?? { tipo, concepto, centavos: 0 };
        actual.centavos += Math.round(Number(precio || 0) * 100);
        egresosAgrupados.set(key, actual);
    };

    comprasMes.forEach((compra) => {
        registrarEgreso("Compra de materia prima", compra.MateriaPrima?.nombre || "Materia prima", compra.precio);
    });
    gastosMes.forEach((gasto) => {
        registrarEgreso("Gasto general", gasto.concepto, gasto.precio);
    });

    const desgloseEgresos = Array.from(egresosAgrupados.values())
        .map(({ centavos, ...item }) => ({ ...item, total: centavos / 100 }))
        .sort((a, b) => b.total - a.total || a.concepto.localeCompare(b.concepto));
    const totalComprasInsumos = comprasMes.reduce(
        (sum, compra) => sum + Math.round(Number(compra.precio || 0) * 100), 0
    ) / 100;
    const totalGastosGenerales = gastosMes.reduce(
        (sum, gasto) => sum + Math.round(Number(gasto.precio || 0) * 100), 0
    ) / 100;
    // El egreso mensual agrupa tanto compras de materias primas como gastos generales.
    const totalEgresosInsumos = Number(totalComprasInsumos || 0) + Number(totalGastosGenerales || 0);
    const diferenciaMes = totalIngresos - totalEgresosInsumos;

    const presentacionesAlfajores = Array.from(porPresentacion.values())
        .filter((item) => item.tipo_producto === "ALFAJOR");
    const presentacionesGalletasConSemilla = Array.from(porPresentacion.values())
        .filter((item) => /c\/s|con semilla/i.test(item.articulo));
    const presentacionesGalletasSinSemilla = Array.from(porPresentacion.values())
        .filter((item) => /s\/s|sin semilla|com[uú]n/i.test(item.articulo));
    const unidadesAlfajoresNuevas = presentacionesAlfajores
        .reduce((sum, item) => sum + item.unidadesBase, 0);
    const unidadesGalletasConSemillaNuevas = presentacionesGalletasConSemilla
        .reduce((sum, item) => sum + item.unidadesBase, 0);
    const unidadesGalletasSinSemillaNuevas = presentacionesGalletasSinSemilla
        .reduce((sum, item) => sum + item.unidadesBase, 0);

    const docenasAlfajoresMes = alfajoresLegacyDocenas + unidadesAlfajoresNuevas / UNIDADES_POR_DOCENA;
    const docenasGalletasConSemillaMes = galletasConSemillaLegacyPaquetes + presentacionesGalletasConSemilla
        .reduce((sum, item) => sum + item.cantidadProducida, 0);
    const docenasGalletasSinSemillaMes = galletasSinSemillaLegacyPaquetes + presentacionesGalletasSinSemilla
        .reduce((sum, item) => sum + item.cantidadProducida, 0);

    return {
        mes,
        anio,
        totalProducciones: producciones.length,
        totalTapasMes,
        totalVentas,
        totalPedidos,
        resumenPorProducto,
        totalIngresos,
        totalComprasInsumos,
        totalGastosGenerales,
        totalEgresosInsumos,
        desgloseEgresos,
        diferenciaMes,
        docenasAlfajoresMes,
        docenasGalletasConSemillaMes,
        docenasGalletasSinSemillaMes,
        galletasConSemillaUnidadesMes: galletasConSemillaLegacyPaquetes * UNIDADES_POR_BOLSA_GALLETA + unidadesGalletasConSemillaNuevas,
        galletasSinSemillaUnidadesMes: galletasSinSemillaLegacyPaquetes * UNIDADES_POR_BOLSA_GALLETA + unidadesGalletasSinSemillaNuevas
    };
}

async function construirDatosReporteMensual(mes, anio, transaction) {
    const metricasMesActual = await obtenerMetricasMes(mes, anio, transaction, true);

    let acumuladoAlfajoresUnidades = 0;
    let acumuladoGalletasConSemillaUnidades = 0;
    let acumuladoGalletasSinSemillaUnidades = 0;
    let acumuladoTapas = 0;

    const resumenMensualAcumulado = [];
    for (let mesIdx = 1; mesIdx <= mes; mesIdx += 1) {
        const m = await obtenerMetricasMes(mesIdx, anio, transaction, false);

        acumuladoAlfajoresUnidades += m.docenasAlfajoresMes * UNIDADES_POR_DOCENA;
        acumuladoGalletasConSemillaUnidades += m.galletasConSemillaUnidadesMes;
        acumuladoGalletasSinSemillaUnidades += m.galletasSinSemillaUnidadesMes;
        acumuladoTapas += m.totalTapasMes;

        resumenMensualAcumulado.push({
            mes: mesIdx,
            docenasAlfajoresMes: m.docenasAlfajoresMes,
            alfajoresUnidadesMes: m.docenasAlfajoresMes * UNIDADES_POR_DOCENA,
            docenasGalletasConSemillaMes: m.docenasGalletasConSemillaMes,
            galletasConSemillaUnidadesMes: m.galletasConSemillaUnidadesMes,
            docenasGalletasSinSemillaMes: m.docenasGalletasSinSemillaMes,
            galletasSinSemillaUnidadesMes: m.galletasSinSemillaUnidadesMes,
            tapasMes: m.totalTapasMes,
            alfajoresUnidadesAcumulado: acumuladoAlfajoresUnidades,
            galletasConSemillaUnidadesAcumulado: acumuladoGalletasConSemillaUnidades,
            galletasSinSemillaUnidadesAcumulado: acumuladoGalletasSinSemillaUnidades,
            tapasAcumulado: acumuladoTapas
        });
    }

    return { metricasMesActual, resumenMensualAcumulado };
}

export async function regenerarPdfReporteMensual(mes, anio) {
    const t = await db.transaction();

    try {
        const { metricasMesActual, resumenMensualAcumulado } =
            await construirDatosReporteMensual(mes, anio, t);

        const archivoPdf = await generarPdfReporte({
            mes,
            anio,
            resumenPorProducto: metricasMesActual.resumenPorProducto,
            totalIngresos: metricasMesActual.totalIngresos,
            totalComprasInsumos: metricasMesActual.totalComprasInsumos,
            totalGastosGenerales: metricasMesActual.totalGastosGenerales,
            totalEgresosInsumos: metricasMesActual.totalEgresosInsumos,
            desgloseEgresos: metricasMesActual.desgloseEgresos,
            diferenciaMes: metricasMesActual.diferenciaMes,
            resumenMensualAcumulado
        });

        await t.commit();
        return archivoPdf;
    } catch (error) {
        await t.rollback();
        throw error;
    }
}

export async function cerrarMesProduccion(mes, anio, permitirMesesPasados = false) {
    const t = await db.transaction();

    try {
        const yaCerrado = await ReporteMensual.findOne({
            where: { mes, año: anio },
            transaction: t
        });

        if (yaCerrado) throw new Error(`El mes ${mes}/${anio} ya fue cerrado`);

        // Solo validar la fecha final si no se permite cerrar meses pasados
        if (!permitirMesesPasados) {
            const ahora = new Date();
            const ultimoDiaMes = new Date(anio, mes, 0, 23, 59, 59);
            if (ahora < ultimoDiaMes) {
                throw new Error(`No se puede cerrar el mes ${mes}/${anio} antes de su finalización`);
            }
        }

        const { metricasMesActual, resumenMensualAcumulado } =
            await construirDatosReporteMensual(mes, anio, t);

        const archivoPdf = await generarPdfReporte({
            mes,
            anio,
            resumenPorProducto: metricasMesActual.resumenPorProducto,
            totalIngresos: metricasMesActual.totalIngresos,
            totalComprasInsumos: metricasMesActual.totalComprasInsumos,
            totalGastosGenerales: metricasMesActual.totalGastosGenerales,
            totalEgresosInsumos: metricasMesActual.totalEgresosInsumos,
            desgloseEgresos: metricasMesActual.desgloseEgresos,
            diferenciaMes: metricasMesActual.diferenciaMes,
            resumenMensualAcumulado
        });

        const reporte = await ReporteMensual.create({
            mes,
            año: anio,
            total_tapas: metricasMesActual.totalTapasMes,
            total_producciones: metricasMesActual.totalProducciones,
            archivo_pdf: path.basename(archivoPdf)
        }, { transaction: t });

        await t.commit();

        return {
            ok: true,
            cierre: {
                mes,
                anio,
                totalProducciones: metricasMesActual.totalProducciones,
                totalTapasMes: metricasMesActual.totalTapasMes,
                totalVentas: metricasMesActual.totalVentas,
                totalPedidos: metricasMesActual.totalPedidos,
                totalIngresos: metricasMesActual.totalIngresos,
                totalComprasInsumos: metricasMesActual.totalComprasInsumos,
                totalGastosGenerales: metricasMesActual.totalGastosGenerales,
                totalEgresosInsumos: metricasMesActual.totalEgresosInsumos,
                diferenciaMes: metricasMesActual.diferenciaMes,
                archivoPdf
            },
            reporteId: reporte.id_reporte
        };
    } catch (error) {
        await t.rollback();
        console.error("Error en cerrarMesProduccion:", error);
        throw error;
    }
}
