export default function calcularTapasProduccion(produccion, detalle) {
    const producto = detalle?.Producto || {};
    const nombre = String(producto.nombre || "").toLowerCase();
    const tipoBase = producto.ArticuloBase?.tipo_producto;
    const esGalleta = nombre.includes("gallet") || tipoBase === "GALLETAS";
    const esAlfajor = !esGalleta && (
        tipoBase === "ALFAJOR" ||
        producto.tipo_producto === "ALFAJOR" ||
        nombre.includes("alfajor")
    );
    const cantidad = Number(detalle?.cantidad || 0);

    if (esGalleta) return cantidad * 48;
    if (!esAlfajor) return Number(detalle?.tapas || 0);

    const factor = produccion?.ruta_stock === "presentaciones_v1"
        ? Number(producto.Presentacion?.factor_equivalencia || 12)
        : 12;
    return Math.round(cantidad * factor * 3);
}
