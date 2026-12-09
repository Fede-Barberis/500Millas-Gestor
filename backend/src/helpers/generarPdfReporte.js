import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";

const MESES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];

function money(value) {
    return Number(value || 0).toLocaleString("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function qty(value) {
    return Number(value || 0).toLocaleString("es-AR", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    });
}

function textoTabla(value, limite = 56) {
    const texto = String(value || "");
    return texto.length > limite ? `${texto.slice(0, limite - 3)}...` : texto;
}

function nombrePdf(value = "") {
    return String(value)
        .replace(/\bgalletitas\b/gi, (word) => word[0] === word[0].toUpperCase() ? "Galletas" : "galletas")
        .replace(/\bgalletita\b/gi, (word) => word[0] === word[0].toUpperCase() ? "Galleta" : "galleta");
}

function equivalenciaBasePdf(item) {
    const unidad = nombrePdf(item.unidadBase || "unidades");
    return `${qty(item.equivalenciaBase)} ${unidad}`;
}

function ensureSpace(doc, y, needed) {
    if (y + needed > doc.page.height - 40) {
        doc.addPage();
        return 40;
    }
    return y;
}

function drawHeader(doc, mes, anio) {
    const x = 35;
    const width = doc.page.width - 70;
    doc.roundedRect(x, 25, width, 78, 12).fill("#172554");
    doc.roundedRect(x, 25, 7, 78, 3).fill("#38BDF8");
    doc.fillColor("#BAE6FD").font("Helvetica-Bold").fontSize(8)
        .text("500 MILLAS  /  GESTIÓN", 52, 40);
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(17)
        .text("Resultados mensuales", 52, 54);
    doc.fillColor("#DBEAFE").font("Helvetica").fontSize(9)
        .text(`Período: ${MESES[mes - 1]} ${anio}`, 52, 80);
    doc.fillColor("#DBEAFE").font("Helvetica").fontSize(8)
        .text(`Generado ${new Date().toLocaleString("es-AR")}`, x + width - 180, 83, {
            width: 165,
            align: "right"
        });
}

function drawTableHeader(doc, y, columns, color) {
    const x = 40;
    const totalWidth = columns.reduce((sum, c) => sum + c.width, 0);
    let cursorX = x;

    doc.roundedRect(x, y, totalWidth, 25, 5).fill(color);
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(8);

    columns.forEach((col) => {
        doc.text(col.label, cursorX + 6, y + 9, {
            width: col.width - 10,
            align: col.align || "left"
        });
        cursorX += col.width;
    });

    return y + 25;
}

function drawTableRow(doc, y, columns, row, striped) {
    const x = 40;
    const totalWidth = columns.reduce((sum, c) => sum + c.width, 0);
    let cursorX = x;

    doc.rect(x, y, totalWidth, 24).fill(striped ? "#F1F5F9" : "#FFFFFF");
    doc.fillColor("#334155").font("Helvetica").fontSize(8);

    columns.forEach((col) => {
        doc.text(String(row[col.key] ?? ""), cursorX + 6, y + 8, {
            width: col.width - 10,
            align: col.align || "left"
        });
        cursorX += col.width;
    });

    return y + 24;
}

function drawSectionTitle(doc, title, y) {
    doc.roundedRect(40, y, 4, 16, 2).fill("#0EA5E9");
    doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(10)
        .text(title, 52, y + 2);
    return y + 23;
}

function generarPdfReporte({
    mes,
    anio,
    resumenPorProducto,
    totalIngresos,
    totalComprasInsumos = 0,
    totalGastosGenerales = 0,
    totalEgresosInsumos,
    diferenciaMes,
    desgloseEgresos = [],
    resumenMensualAcumulado = []
}) {
    return new Promise((resolve, reject) => {
        const carpeta = path.join(process.cwd(), "reportes");
        const nombreArchivo = `reporte_${mes}_${anio}.pdf`;
        const ruta = path.join(carpeta, nombreArchivo);

        if (!fs.existsSync(carpeta)) fs.mkdirSync(carpeta, { recursive: true });

        const doc = new PDFDocument({ margin: 35, size: "A4" });
        const stream = fs.createWriteStream(ruta);
        doc.pipe(stream);
        doc.on("pageAdded", () => {
            doc.fillColor("#64748B").font("Helvetica-Bold").fontSize(7)
                .text(`RESULTADOS MENSUALES  ·  ${MESES[mes - 1]} ${anio}`, 40, 20);
            doc.moveTo(40, 34).lineTo(doc.page.width - 40, 34)
                .lineWidth(0.6).strokeColor("#CBD5E1").stroke();
        });

        drawHeader(doc, mes, anio);
        let y = 119;

        y = drawSectionTitle(doc, "01  Producción, ventas e ingresos por producto", y);

        const colsFinanzas = [
            { key: "producto", label: "Producto", width: 115, align: "left" },
            { key: "cantidadProducida", label: "Producción", width: 75, align: "right" },
            { key: "cantidadVendida", label: "Ventas", width: 65, align: "right" },
            { key: "equivalenciaBase", label: "Equiv. base", width: 90, align: "right" },
            { key: "cantidadTapas", label: "Tapas", width: 65, align: "right" },
            { key: "ingresos", label: "Ingresos ($)", width: 105, align: "right" }
        ];

        y = drawTableHeader(doc, y, colsFinanzas, "#1D4ED8");
        resumenPorProducto.forEach((item, idx) => {
            y = ensureSpace(doc, y, 26);
            y = drawTableRow(doc, y, colsFinanzas, {
                producto: nombrePdf(item.producto),
                cantidadProducida: qty(item.cantidadProducida),
                cantidadVendida: qty(item.cantidadVendida),
                equivalenciaBase: equivalenciaBasePdf(item),
                cantidadTapas: qty(item.cantidadTapas),
                ingresos: money(item.ingresos)
            }, idx % 2 === 0);
        });

        y = ensureSpace(doc, y, 112);
        y += 10;
        const summaryW = doc.page.width - 80;
        doc.roundedRect(40, y, summaryW, 62, 8).fill("#EFF6FF");
        doc.roundedRect(40, y, summaryW, 62, 8).lineWidth(0.7).stroke("#BFDBFE");
        const summaryGap = 6;
        const summaryColW = (summaryW - 24 - summaryGap * 4) / 5;
        const summaryItems = [
            ["Ingresos ventas", `$${money(totalIngresos)}`],
            ["Compras MP", `$${money(totalComprasInsumos)}`],
            ["Gastos generales", `$${money(totalGastosGenerales)}`],
            ["Egresos totales", `$${money(totalEgresosInsumos)}`],
            ["Resultado parcial", `$${money(diferenciaMes)}`]
        ];
        summaryItems.forEach(([label, value], index) => {
            const sx = 52 + index * (summaryColW + summaryGap);
            doc.fillColor("#64748B").font("Helvetica-Bold").fontSize(6.5)
                .text(label.toUpperCase(), sx, y + 12, { width: summaryColW, height: 17 });
            doc.fillColor(index === 4 ? "#047857" : "#1E3A8A")
                .font("Helvetica-Bold").fontSize(8)
                .text(value, sx, y + 37, { width: summaryColW, lineBreak: false, ellipsis: true });
        });
        y += 68;
        doc.fillColor("#64748B").font("Helvetica").fontSize(7)
            .text("Resultado parcial = ingresos registrados por ventas menos egresos registrados; no equivale a ganancia neta ni a cobros recibidos.", 42, y, {
                width: summaryW,
                align: "left"
            });
        y += 18;

        y = ensureSpace(doc, y, 75);
        y = drawSectionTitle(doc, "02  Egresos por concepto", y);
        const colsEgresos = [
            { key: "tipo", label: "Tipo", width: 145, align: "left" },
            { key: "concepto", label: "Concepto", width: 245, align: "left" },
            { key: "total", label: "Importe ($)", width: 95, align: "right" }
        ];
        y = drawTableHeader(doc, y, colsEgresos, "#475569");
        const filasEgresos = desgloseEgresos.length
            ? desgloseEgresos.map((item) => ({
                ...item,
                tipo: textoTabla(item.tipo, 30),
                concepto: textoTabla(item.concepto),
                total: money(item.total)
            }))
            : [{ tipo: "Sin movimientos", concepto: "No se registraron egresos en el período", total: money(0) }];
        filasEgresos.forEach((item, idx) => {
            const yAntes = y;
            y = ensureSpace(doc, y, 25);
            if (y !== yAntes) y = drawTableHeader(doc, y, colsEgresos, "#475569");
            y = drawTableRow(doc, y, colsEgresos, item, idx % 2 === 0);
        });
        y += 10;

        y = ensureSpace(doc, y, 180);
        y = drawSectionTitle(doc, "03  Acumulado mensual por artículo", y);
        doc.fillColor("#64748B").font("Helvetica").fontSize(7)
            .text("Alfajores: 3 tapas por unidad base  ·  Galletas: 48 por paquete", 40, y - 3, { align: "right", width: summaryW });

        const colsAcumulado = [
            { key: "mes", label: "Mes", width: 45, align: "left" },
            { key: "docenasAlfajoresMes", label: "Alf doc eq.", width: 58, align: "right" },
            { key: "alfajoresUnidadesMes", label: "Alf unid.", width: 58, align: "right" },
            { key: "docenasGalletasConSemillaMes", label: "GCS paq.", width: 58, align: "right" },
            { key: "galletasConSemillaUnidadesMes", label: "GCS unid.", width: 58, align: "right" },
            { key: "docenasGalletasSinSemillaMes", label: "GSS paq.", width: 58, align: "right" },
            { key: "galletasSinSemillaUnidadesMes", label: "GSS unid.", width: 58, align: "right" },
            { key: "tapasMes", label: "Tapas Mes", width: 70, align: "right" }
        ];

        y = drawTableHeader(doc, y, colsAcumulado, "#0F766E");
        resumenMensualAcumulado.forEach((item, idx) => {
            y = ensureSpace(doc, y, 26);
            y = drawTableRow(doc, y, colsAcumulado, {
                mes: (MESES[item.mes - 1] || item.mes).slice(0, 3).toLowerCase(),
                docenasAlfajoresMes: qty(item.docenasAlfajoresMes),
                alfajoresUnidadesMes: qty(item.alfajoresUnidadesMes),
                docenasGalletasConSemillaMes: qty(item.docenasGalletasConSemillaMes),
                galletasConSemillaUnidadesMes: qty(item.galletasConSemillaUnidadesMes),
                docenasGalletasSinSemillaMes: qty(item.docenasGalletasSinSemillaMes),
                galletasSinSemillaUnidadesMes: qty(item.galletasSinSemillaUnidadesMes),
                tapasMes: qty(item.tapasMes)
            }, idx % 2 === 0);
        });

        const totalDocenasAlf = resumenMensualAcumulado.reduce(
            (sum, item) => sum + Number(item.docenasAlfajoresMes || 0),
            0
        );
        const totalUnidadesAlf = resumenMensualAcumulado.reduce(
            (sum, item) => sum + Number(item.alfajoresUnidadesMes || 0),
            0
        );
        const totalDocenasGcs = resumenMensualAcumulado.reduce(
            (sum, item) => sum + Number(item.docenasGalletasConSemillaMes || 0),
            0
        );
        const totalUnidadesGcs = resumenMensualAcumulado.reduce(
            (sum, item) => sum + Number(item.galletasConSemillaUnidadesMes || 0),
            0
        );
        const totalDocenasGss = resumenMensualAcumulado.reduce(
            (sum, item) => sum + Number(item.docenasGalletasSinSemillaMes || 0),
            0
        );
        const totalUnidadesGss = resumenMensualAcumulado.reduce(
            (sum, item) => sum + Number(item.galletasSinSemillaUnidadesMes || 0),
            0
        );
        const ultimo = resumenMensualAcumulado[resumenMensualAcumulado.length - 1] || {};

        y = ensureSpace(doc, y, 90);
        y += 10;
        const acumuladoW = doc.page.width - 80;
        doc.roundedRect(40, y, acumuladoW, 76, 8).fill("#F0FDFA");
        doc.roundedRect(40, y, acumuladoW, 76, 8).lineWidth(0.7).stroke("#99F6E4");
        doc.fillColor("#0F766E").font("Helvetica-Bold").fontSize(8)
            .text("ACUMULADO AL ÚLTIMO MES", 52, y + 10);
        doc.fillColor("#334155").font("Helvetica").fontSize(8)
            .text(`Alfajores: ${qty(totalDocenasAlf)} doc / ${qty(totalUnidadesAlf)} un`, 52, y + 28)
            .text(`Galletas con semillas: ${qty(totalDocenasGcs)} paquetes / ${qty(totalUnidadesGcs)} un`, 52, y + 43)
            .text(`Galletas comunes: ${qty(totalDocenasGss)} paquetes / ${qty(totalUnidadesGss)} un`, 52, y + 58);
        doc.roundedRect(390, y + 42, 145, 24, 6).fill("#CCFBF1");
        doc.fillColor("#115E59").font("Helvetica-Bold").fontSize(8)
            .text(`Tapas acumuladas: ${qty(ultimo.tapasAcumulado || 0)}`, 398, y + 50, {
                width: 129,
                align: "center"
            });

        doc.end();
        stream.on("finish", () => resolve(nombreArchivo));
        stream.on("error", reject);
    });
}

export default generarPdfReporte;
