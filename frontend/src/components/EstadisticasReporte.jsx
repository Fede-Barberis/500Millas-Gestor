
import {
    Calendar,
    TrendingUp,
    CheckCircle,
    Package,
    Activity
} from "lucide-react";

const EstadisticasReporte = ({ reportes }) => {
    const meses = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
    ];

    const totalReportes = reportes.length;
    
    const reportesGenerados = reportes.filter(r => r.estado === 'GENERADO').length;
    const reportesError = reportes.filter(r => r.estado === 'ERROR').length;
    
    const totalTapas = reportes
        .filter(r => r.estado === 'GENERADO')
        .reduce((acc, r) => acc + Number(r.total_tapas || 0), 0);
    
    const totalProducciones = reportes
        .filter(r => r.estado === 'GENERADO')
        .reduce((acc, r) => acc + Number(r.total_producciones || 0), 0);

    // Promedios
    const promedioTapasPorMes = reportesGenerados > 0 
        ? Math.round(totalTapas / reportesGenerados) 
        : 0;
    
    const promedioProduccionesPorMes = reportesGenerados > 0 
        ? Math.round(totalProducciones / reportesGenerados) 
        : 0;

    // Ultimo periodo cerrado (mes/anio del reporte), no la fecha de generacion
    const ultimoReporte = reportes.length > 0
        ? reportes.reduce((ultimo, actual) => {
            if (!ultimo) return actual;

            const periodoUltimo = Number(ultimo.año) * 100 + Number(ultimo.mes);
            const periodoActual = Number(actual.año) * 100 + Number(actual.mes);

            if (periodoActual > periodoUltimo) return actual;
            if (periodoActual < periodoUltimo) return ultimo;

            // Si ambos son del mismo periodo, prioriza el de mayor fecha_generacion
            return new Date(actual.fecha_generacion) > new Date(ultimo.fecha_generacion)
                ? actual
                : ultimo;
        }, null)
        : null;

    // Tasa de éxito
    const tasaExito = totalReportes > 0 
        ? Math.round((reportesGenerados / totalReportes) * 100) 
        : 0;

    const estadisticas = [
        {
            titulo: "Reportes Generados",
            valor: reportesGenerados,
            subtitulo: `de ${totalReportes} totales`,
            icono: CheckCircle,
            color: "emerald",
            bgColor: "bg-emerald-50",
            iconColor: "text-emerald-600",
            borderColor: "border-emerald-200"
        },
        {
            titulo: "Total de Tapas",
            valor: totalTapas.toLocaleString(),
            subtitulo: `${promedioTapasPorMes.toLocaleString()} promedio/mes`,
            icono: Package,
            color: "blue",
            bgColor: "bg-blue-50",
            iconColor: "text-blue-600",
            borderColor: "border-blue-200"
        },
        {
            titulo: "Total Producciones",
            valor: totalProducciones,
            subtitulo: `${promedioProduccionesPorMes} promedio/mes`,
            icono: Activity,
            color: "purple",
            bgColor: "bg-purple-50",
            iconColor: "text-purple-600",
            borderColor: "border-purple-200"
        },
        {
            titulo: "Tasa de Éxito",
            valor: `${tasaExito}%`,
            subtitulo: reportesError > 0 ? `${reportesError} con errores` : 'Sin errores',
            icono: TrendingUp,
            color: tasaExito === 100 ? "green" : "amber",
            bgColor: tasaExito === 100 ? "bg-green-50" : "bg-amber-50",
            iconColor: tasaExito === 100 ? "text-green-600" : "text-amber-600",
            borderColor: tasaExito === 100 ? "border-green-200" : "border-amber-200"
        }
    ];

    return (
        <div className="space-y-5">
        {/* Estadísticas principales */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {estadisticas.map((stat, index) => {
            const Icon = stat.icono;
            return (
                <div 
                key={index}
                className={`group relative overflow-hidden rounded-2xl border ${stat.borderColor} bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg`}
                >
                <div className="absolute right-0 top-0 h-24 w-24 translate-x-8 -translate-y-8 rounded-full bg-slate-50 transition group-hover:scale-125" />
                <div className="relative flex items-start justify-between">
                    <div>
                    <p className="mb-2 text-sm font-medium text-slate-500">{stat.titulo}</p>
                    <p className="text-3xl font-bold tracking-tight text-slate-900">{stat.valor}</p>
                    <p className="mt-2 text-xs font-medium text-slate-500">{stat.subtitulo}</p>
                    </div>
                    <div className={`${stat.bgColor} rounded-xl p-3 ring-1 ring-black/5`}>
                    <Icon className={`h-5 w-5 ${stat.iconColor}`} />
                    </div>
                </div>
                </div>
            );
            })}
        </div>

        {/* Ultimo periodo cerrado */}
        {ultimoReporte && (
            <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-5 shadow-sm md:p-6">
            <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-4">
                <div className="rounded-xl bg-white p-3 text-indigo-600 shadow-sm ring-1 ring-indigo-100">
                    <Calendar className="h-6 w-6" />
                </div>
                <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                        Último período cerrado
                    </p>
                    <p className="text-xl font-bold text-slate-900">
                        {meses[Number(ultimoReporte.mes) - 1]} {ultimoReporte.año}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                        Generado: {new Date(ultimoReporte.fecha_generacion).toLocaleDateString('es-ES', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric'
                        })}
                    </p>
                </div>
                </div>
                
                <div className="grid grid-cols-2 gap-3 md:min-w-72">
                    <div className="rounded-xl bg-white/80 px-4 py-3 ring-1 ring-indigo-100">
                    <p className="text-xs font-medium text-slate-500">Tapas</p>
                    <p className="mt-1 text-2xl font-bold text-indigo-700">
                        {ultimoReporte.total_tapas.toLocaleString()}
                    </p>
                    </div>
                    <div className="rounded-xl bg-white/80 px-4 py-3 ring-1 ring-indigo-100">
                    <p className="text-xs font-medium text-slate-500">Producciones</p>
                    <p className="mt-1 text-2xl font-bold text-indigo-700">
                        {ultimoReporte.total_producciones}
                    </p>
                    </div>
                </div>
            </div>
            </div>
        )}
        </div>
    );
};

export default EstadisticasReporte;
