import React, { useMemo } from 'react';
import { Package, TrendingUp, Calendar, Activity } from 'lucide-react';
import calcularTapasProduccion from '../utils/calcularTapasProduccion';
import { obtenerColorProducto } from '../utils/coloresProductos';

export default function EstadisticasProduccion({ producciones, productos = [] }) {
    
    // Calcular todas las estadísticas
    const stats = useMemo(() => {
        // Normalizar los datos de producción (igual que en la tabla)
        const detalles = [];
        producciones.forEach(p => {
            p.DetalleProduccions?.forEach(d => {
                detalles.push({
                    id_produccion: p.id_produccion,
                    fecha: p.fecha,
                    id_producto: d.id_producto,
                    producto: d.Producto?.nombre,
                    cantidad: d.cantidad,
                    tapas: calcularTapasProduccion(p, d),
                    lote: d.lote
                });
            });
        });

        // 1. TOTALES GENERALES
        const totalTapas = detalles.reduce((sum, d) => sum + (d.tapas || 0), 0);
        const totalProducciones = producciones.length;
        const totalDetalles = detalles.length;

        // 2. ESTADÍSTICAS DEL MES ACTUAL
        const fechaActual = new Date();
        const mesActual = fechaActual.getMonth();
        const añoActual = fechaActual.getFullYear();
        
        const produccionesMes = producciones.filter(p => {
            const fecha = new Date(p.fecha);
            return fecha.getMonth() === mesActual && fecha.getFullYear() === añoActual;
        });

        const detallesMes = [];
        produccionesMes.forEach(p => {
            p.DetalleProduccions?.forEach(d => {
                detallesMes.push({
                    tapas: calcularTapasProduccion(p, d),
                    producto: d.Producto?.nombre,
                    id_producto: d.id_producto
                });
            });
        });

        const tapasMes = detallesMes.reduce((sum, d) => sum + d.tapas, 0);
        const cantidadProduccionesMes = produccionesMes.length;

        // 3. ESTADÍSTICAS POR PRODUCTO (TOTAL)
        const porProducto = {};
        detalles.forEach(d => {
            if (d.id_producto == null || !d.producto) return;
            const id = Number(d.id_producto);
            if (!porProducto[id]) {
                porProducto[id] = {
                    nombre: d.producto,
                    cantidad: 0,
                    tapas: 0,
                    producciones: 0
                };
            }
            porProducto[id].cantidad += parseFloat(d.cantidad || 0);
            porProducto[id].tapas += d.tapas;
            porProducto[id].producciones += 1;
        });

        // 3.1 ESTADÍSTICAS POR PRODUCTO (SOLO MES ACTUAL)
        const porProductoMes = {};
        detallesMes.forEach(d => {
            if (d.id_producto == null || !d.producto) return;
            const id = Number(d.id_producto);
            if (!porProductoMes[id]) {
                porProductoMes[id] = {
                    tapas: 0
                };
            }
            porProductoMes[id].tapas += d.tapas;
        });

        const prioridadPresentacion = {
            ALF_PAQUETE_COMUN: 1,
            ALF_CAJA_PREMIUM: 2,
            ALF_MEDIA_DOCENA: 3,
            ALF_INDIVIDUAL: 4,
            GAL_COMUN_PAQUETE: 5,
            GAL_SEMILLAS_PAQUETE: 6
        };
        const productosConocidos = productos.map((producto) => ({
            id: Number(producto.id_producto),
            nombre: producto.nombre,
            codigo: producto.Presentacion?.codigo,
            data: porProducto[Number(producto.id_producto)] || { cantidad: 0, tapas: 0, producciones: 0 }
        }));
        const idsConocidos = new Set(productosConocidos.map((producto) => producto.id));
        const productosHistoricos = Object.entries(porProducto)
            .filter(([id]) => !idsConocidos.has(Number(id)))
            .map(([id, data]) => ({ id: Number(id), nombre: data.nombre, data }));
        const productosOrdenados = [...productosConocidos, ...productosHistoricos]
            .sort((a, b) => (prioridadPresentacion[a.codigo] || 99) - (prioridadPresentacion[b.codigo] || 99) || a.id - b.id)
            .map(({ id, nombre, codigo, data }) => [id, nombre, { ...data, codigoPresentacion: codigo, tapasMes: porProductoMes[id]?.tapas || 0 }]);

        // 4. COMPARACIÓN CON MES ANTERIOR
        const mesAnterior = mesActual === 0 ? 11 : mesActual - 1;
        const añoMesAnterior = mesActual === 0 ? añoActual - 1 : añoActual;

        const produccionesMesAnterior = producciones.filter(p => {
            const fecha = new Date(p.fecha);
            return fecha.getMonth() === mesAnterior && fecha.getFullYear() === añoMesAnterior;
        });

        const detallesMesAnterior = [];
        produccionesMesAnterior.forEach(p => {
            p.DetalleProduccions?.forEach(d => {
                detallesMesAnterior.push({ tapas: calcularTapasProduccion(p, d) });
            });
        });

        const tapasMesAnterior = detallesMesAnterior.reduce((sum, d) => sum + d.tapas, 0);
        const diferenciaVsMesAnterior = tapasMes - tapasMesAnterior;
        const porcentajeCambio = tapasMesAnterior > 0 
            ? ((diferenciaVsMesAnterior / tapasMesAnterior) * 100).toFixed(1)
            : 0;

        // 5. PROMEDIO DIARIO DEL MES
        const diasDelMes = new Date(añoActual, mesActual + 1, 0).getDate();
        const promedioDiario = (tapasMes / diasDelMes).toFixed(0);

        return {
            totalTapas,
            totalProducciones,
            totalDetalles,
            tapasMes,
            cantidadProduccionesMes,
            productosOrdenados,
            diferenciaVsMesAnterior,
            porcentajeCambio,
            promedioDiario
        };
    }, [producciones, productos]);

    // Función para obtener nombre del mes
    const getNombreMes = () => {
        const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
                      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        return meses[new Date().getMonth()];
    };

    return (
        <div className="space-y-6">
            {/* TARJETAS PRINCIPALES */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                
                {/* Total Tapas General */}
                <div className="rounded-xl border p-6 text-slate-800 shadow-sm transition-shadow hover:shadow-md" style={{ background: "linear-gradient(135deg, #eff6ff 0%, #ffffff 55%, #dbeafe 100%)", borderColor: "#bfdbfe" }}>
                    <div className="flex items-center justify-between mb-2">
                        <Package className="w-8 h-8 text-blue-600" />
                    </div>
                    <div className="text-3xl font-bold mb-1">
                        {stats.totalTapas.toLocaleString()}
                    </div>
                    <div className="text-slate-600 text-sm">Total Tapas Producidas</div>
                    <div className="text-xs text-slate-500 mt-2">
                        {stats.totalProducciones} producciones totales
                    </div>
                </div>

                {/* Tapas del Mes */}
                <div className="rounded-xl border p-6 text-slate-800 shadow-sm transition-shadow hover:shadow-md" style={{ background: "linear-gradient(135deg, #ecfdf5 0%, #ffffff 55%, #d1fae5 100%)", borderColor: "#a7f3d0" }}>
                    <div className="flex items-center justify-between mb-2">
                        <Calendar className="w-8 h-8 text-emerald-600" />
                    </div>
                    <div className="text-3xl font-bold mb-1">
                        {stats.tapasMes.toLocaleString()}
                    </div>
                    <div className="text-slate-600 text-sm">Tapas en {getNombreMes()}</div>
                    <div className="text-xs text-slate-500 mt-2">
                        {stats.cantidadProduccionesMes} producciones este mes
                    </div>
                </div>

                {/* Promedio Diario */}
                <div className="rounded-xl border p-6 text-slate-800 shadow-sm transition-shadow hover:shadow-md" style={{ background: "linear-gradient(135deg, #f5f3ff 0%, #ffffff 55%, #ede9fe 100%)", borderColor: "#ddd6fe" }}>
                    <div className="flex items-center justify-between mb-2">
                        <Activity className="w-8 h-8 text-violet-600" />
                    </div>
                    <div className="text-3xl font-bold mb-1">
                        {stats.promedioDiario}
                    </div>
                    <div className="text-slate-600 text-sm">Promedio Diario</div>
                    <div className="text-xs text-slate-500 mt-2">
                        Tapas por día en {getNombreMes()}
                    </div>
                </div>

                {/* Comparación vs Mes Anterior */}
                <div className="rounded-xl border p-6 text-slate-800 shadow-sm transition-shadow hover:shadow-md" style={stats.diferenciaVsMesAnterior >= 0
                    ? { background: "linear-gradient(135deg, #ecfdf5 0%, #ffffff 55%, #d1fae5 100%)", borderColor: "#a7f3d0" }
                    : { background: "linear-gradient(135deg, #fff7ed 0%, #ffffff 55%, #ffedd5 100%)", borderColor: "#fed7aa" }}>
                    <div className="flex items-center justify-between mb-2">
                        <TrendingUp className={`w-8 h-8 ${stats.diferenciaVsMesAnterior >= 0 ? "text-emerald-600" : "text-orange-600"}`} />
                    </div>
                    <div className="text-3xl font-bold mb-1">
                        {stats.diferenciaVsMesAnterior >= 0 ? '+' : ''}
                        {stats.porcentajeCambio}%
                    </div>
                    <div className="text-sm text-slate-600">vs Mes Anterior</div>
                    <div className="text-xs text-slate-500 mt-2">
                        {stats.diferenciaVsMesAnterior >= 0 ? '+' : ''}
                        {stats.diferenciaVsMesAnterior.toLocaleString()} tapas
                    </div>
                </div>
            </div>

            {/* TARJETAS POR SKU */}
            {stats.productosOrdenados.length > 0 && (
                <div>
                    <div className="flex items-center gap-2 mb-4">
                        <Package className="w-5 h-5 text-gray-600" />
                        <h3 className="text-lg font-bold text-gray-800">
                            Producción por Producto
                        </h3>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                        {stats.productosOrdenados.map(([idProducto, producto, data], idx) => {
                            const colorProducto = obtenerColorProducto({ codigoPresentacion: data.codigoPresentacion, nombre: producto });
                            return (
                                <div 
                                    key={idProducto}
                                    className="rounded-xl border p-4 text-slate-800 shadow-sm transition-shadow hover:shadow-md"
                                    style={{
                                        background: `linear-gradient(135deg, color-mix(in srgb, ${colorProducto} 8%, white) 0%, #ffffff 52%, color-mix(in srgb, ${colorProducto} 12%, white) 100%)`,
                                        borderColor: `color-mix(in srgb, ${colorProducto} 24%, white)`
                                    }}
                                >
                                    <div className="flex min-h-[78px] items-center justify-between gap-3">
                                        <div className="shrink-0">
                                            <div className="mb-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">Total general</div>
                                            <div className="text-3xl font-bold leading-none text-slate-900">{data.tapas.toLocaleString()}</div>
                                            <div className="mt-1 text-[11px] text-slate-500">tapas producidas</div>
                                        </div>
                                        <div className="min-w-0 flex-1 text-right">
                                            <div className="mb-1 flex items-center justify-end gap-2">
                                                <Package className="h-4 w-4 shrink-0" style={{ color: colorProducto }} />
                                                <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ color: colorProducto, backgroundColor: `color-mix(in srgb, ${colorProducto} 10%, white)` }}>#{idx + 1}</span>
                                            </div>
                                            <div className="ml-auto line-clamp-2 max-w-[220px] text-base font-semibold leading-tight text-slate-800" title={producto}>{producto}</div>
                                        </div>
                                    </div>

                                    <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-white/80 bg-white/75 px-3 py-2 text-xs shadow-sm">
                                        <div className="min-w-0">
                                            <div className="text-slate-500">{getNombreMes()}</div>
                                            <div className="font-bold text-slate-800">{data.tapasMes.toLocaleString()} <span className="font-normal text-slate-500">tapas</span></div>
                                        </div>
                                        <div className="h-8 w-px bg-slate-200" />
                                        <div className="text-center">
                                            <div className="text-slate-500">Cantidad</div>
                                            <div className="font-bold text-slate-800">{data.cantidad.toFixed(0)}</div>
                                        </div>
                                        <div className="h-8 w-px bg-slate-200" />
                                        <div className="text-right">
                                            <div className="text-slate-500">Producciones</div>
                                            <div className="font-bold text-slate-800">{data.producciones}</div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
