import { FileText, Play, CalendarDays, Sparkles } from "lucide-react";
import ReporteTabla from "../components/ReporteTabla";
import EstadisticasReporte from "../components/EstadisticasReporte";
import { Loading, ErrorMessage } from "../components/Loading";
import { useReportes } from "../hooks/useReporteData";
import { cerrarMes } from "../api/reporteApi";
import { useState } from "react";
import { toast } from "sonner";

const Reportes = () => {
    const { reportes, loading, error, refetch } = useReportes();
    const [closingMonth, setClosingMonth] = useState(null);
    const [showManualClose, setShowManualClose] = useState(false);
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

    const meses = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];

    const handleCerrarMesManual = async () => {
        setClosingMonth(true);
        try {
            const resultado = await cerrarMes(parseInt(selectedMonth) + 1, parseInt(selectedYear));
            
            if (resultado.ok) {
                toast.success(`Reporte de ${meses[selectedMonth]} ${selectedYear} generado correctamente`);
                setShowManualClose(false);
                setTimeout(() => refetch(), 1000);
            } else {
                toast.error(resultado.error || 'Error al generar el reporte');
            }
        } catch (err) {
            toast.error('Error al generar el reporte');
            console.error(err);
        } finally {
            setClosingMonth(false);
        }
    };

    if (loading) return <Loading />;
    if (error) return <ErrorMessage error={error} />;

    return (
        <div className="min-h-full space-y-6 bg-slate-50/70 p-4 md:p-6">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-700 via-blue-700 to-sky-600 px-6 py-6 text-white shadow-lg shadow-indigo-200/60 md:px-8">
            <div className="pointer-events-none absolute -right-8 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                    <div className="rounded-xl bg-white/15 p-3 ring-1 ring-white/20">
                        <FileText className="h-7 w-7" />
                    </div>
                    <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-blue-100">Gestión y seguimiento</p>
                        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Reportes mensuales</h1>
                        <p className="mt-1 text-sm text-blue-100">Resumen de producción y cierres por período</p>
                    </div>
                </div>

            <button
                onClick={() => setShowManualClose(!showManualClose)}
                className="flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-md transition hover:-translate-y-0.5 hover:bg-blue-50 hover:shadow-lg"
                title="Generar reporte de un mes específico"
            >
                <Play className="w-4 h-4" />
                Generar Reporte
            </button>
            </div>
        </div>

        {showManualClose && (
            <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm">
                <div className="flex items-center gap-3 border-b border-indigo-100 bg-indigo-50/70 px-6 py-4">
                    <div className="rounded-lg bg-white p-2 text-indigo-600 shadow-sm"><CalendarDays className="h-5 w-5" /></div>
                    <div>
                        <h3 className="font-semibold text-slate-800">Generar reporte manual</h3>
                        <p className="text-sm text-slate-500">Elegí el período que querés cerrar</p>
                    </div>
                </div>
                
                <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-3">
                    <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">Mes</label>
                        <select
                            value={selectedMonth}
                            onChange={(e) => setSelectedMonth(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-slate-800 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
                        >
                            {meses.map((mes, idx) => (
                                <option key={idx} value={idx}>
                                    {mes}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">Año</label>
                        <input
                            type="number"
                            value={selectedYear}
                            onChange={(e) => setSelectedYear(e.target.value)}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-slate-800 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
                            min="2020"
                            max={new Date().getFullYear()}
                        />
                    </div>

                    <div className="flex items-end">
                        <button
                            onClick={handleCerrarMesManual}
                            disabled={closingMonth}
                            className={`w-full rounded-xl px-4 py-3 font-semibold text-white shadow-sm transition-all ${
                                closingMonth
                                    ? 'bg-gray-400 cursor-not-allowed'
                                    : 'bg-gradient-to-r from-emerald-600 to-green-600 hover:-translate-y-0.5 hover:from-emerald-700 hover:to-green-700 hover:shadow-md'
                            }`}
                        >
                            {closingMonth ? 'Generando...' : 'Generar'}
                        </button>
                    </div>
                </div>

                <div className="mx-6 mb-6 flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-100 md:mx-6">
                    <Sparkles className="h-4 w-4 text-indigo-500" />
                    Período seleccionado: <span className="font-semibold text-slate-800">{meses[selectedMonth]} {selectedYear}</span>
                </div>
            </div>
        )}

        <EstadisticasReporte reportes={reportes} />

        <ReporteTabla 
            data={reportes}
            loading={loading}
        />

        </div>
    );
};

export default Reportes;
