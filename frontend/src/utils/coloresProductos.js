const COLORES_POR_PRESENTACION = {
    ALF_PAQUETE_COMUN: "#2563eb",
    ALF_CAJA_PREMIUM: "#f97316",
    ALF_MEDIA_DOCENA: "#7c3aed",
    ALF_INDIVIDUAL: "#dc2626",
    GAL_COMUN_PAQUETE: "#0891b2",
    GAL_SEMILLAS_PAQUETE: "#db2777"
};

export function obtenerColorProducto({ codigoPresentacion, nombre } = {}) {
    if (codigoPresentacion && COLORES_POR_PRESENTACION[codigoPresentacion]) {
        return COLORES_POR_PRESENTACION[codigoPresentacion];
    }

    const clave = String(nombre || "producto").trim().toLocaleLowerCase("es");
    let hash = 2166136261;
    for (const caracter of clave) {
        hash ^= caracter.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    const tono = (Math.abs(hash) * 137.508) % 360;
    return `hsl(${tono} 66% 44%)`;
}
