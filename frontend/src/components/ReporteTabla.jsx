
import {
    useReactTable,
    getCoreRowModel,
    flexRender
} from "@tanstack/react-table";
import { descargarReporte } from "../api/reporteApi";
import { createColumnHelper } from "@tanstack/react-table";
import { Calendar, CheckCircle, AlertCircle, FileText, Loader } from 'lucide-react';
import { useState } from "react";

async function abrirPdf(id, setLoadingId) {
    if (!id) {
        alert("ID de reporte inválido");
        return;
    }

    setLoadingId(id);
    try {
        const blob = await descargarReporte(id);
        const url = window.URL.createObjectURL(blob);

        // abrir en nueva pestaña
        window.open(url, "_blank");

        // descargar
        const a = document.createElement("a");
        a.href = url;
        a.download = `reporte_${id}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();

        // liberar URL luego de dar tiempo a la pestaña nueva para cargar
        setTimeout(() => {
            window.URL.revokeObjectURL(url);
        }, 60000);
    } catch (err) {
        console.error("Error al abrir PDF:", err);
        alert(err?.message || "Error al abrir el PDF");
    } finally {
        setLoadingId(null);
    }
}

const columnHelper = createColumnHelper();

const ReporteTabla = ({ data, loading  }) => {
    const [loadingId, setLoadingId] = useState(null);
    const meses = [
        'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
        'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];

    const columns = [
        columnHelper.accessor("id_reporte", {
        header: "ID",
        cell: info => (
            <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 ring-1 ring-slate-200">
            #{info.getValue()}
            </span>
        )
        }),

        columnHelper.accessor(row => ({ mes: row.mes, año: row.año }), {
        id: "periodo",
        header: "Período",
        cell: info => {
            const { mes, año } = info.getValue();
            return (
            <div className="flex items-center gap-2">
                <span className="rounded-lg bg-indigo-50 p-1.5 text-indigo-600"><Calendar className="h-4 w-4" /></span>
                <span className="text-sm font-semibold text-slate-800">
                {meses[mes - 1]} {año}
                </span>
            </div>
            );
        }
        }),

        columnHelper.accessor("total_tapas", {
        header: "Total Tapas",
        cell: info => (
            <span className="inline-flex min-w-20 justify-center rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700 ring-1 ring-blue-100">
            {info.getValue().toLocaleString()}
            </span>
        )
        }),

        columnHelper.accessor("total_producciones", {
        header: "Producciones",
        cell: info => (
            <span className="inline-flex min-w-12 justify-center rounded-lg bg-violet-50 px-3 py-1.5 text-sm font-bold text-violet-700 ring-1 ring-violet-100">
            {info.getValue()}
            </span>
        )
        }),

        columnHelper.accessor("fecha_generacion", {
        header: "Fecha Generación",
        cell: info => {
            const date = new Date(info.getValue());
            return (
            <span className="text-sm font-medium text-slate-600">
                {date.toLocaleDateString('es-ES', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
                })}
            </span>
            );
        }
        }),

        columnHelper.accessor("estado", {
        header: "Estado",
        cell: info => {
            const estado = info.getValue();
            return estado === 'GENERADO' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle className="w-3 h-3" />
                Generado
            </span>
            ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
                <AlertCircle className="w-3 h-3" />
                Error
            </span>
            );
        }
        }),

        columnHelper.display({
            id: "acciones",
            header: "Archivo",
            cell: ({ row }) => {
                const reporte = row.original;
                const isLoading = loadingId === reporte.id_reporte;

                if (reporte.estado !== "GENERADO") {
                    return (
                        <span className="text-xs text-gray-400 italic">
                            No disponible
                        </span>
                    );
                }

                return (
                    <button
                        onClick={() => abrirPdf(reporte.id_reporte, setLoadingId)}
                        disabled={isLoading}
                        className={`inline-flex items-center gap-2 px-4 py-2 
                                rounded-xl text-sm font-semibold shadow-sm transition-all duration-200
                                ${isLoading 
                                    ? 'cursor-not-allowed bg-indigo-400 text-white opacity-70'
                                    : 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white hover:-translate-y-0.5 hover:from-indigo-700 hover:to-blue-700 hover:shadow-md'
                                }`}
                    >
                        {isLoading ? (
                            <>
                                <Loader className="w-4 h-4 animate-spin" />
                                Descargando...
                            </>
                        ) : (
                            <>
                                <FileText className="w-4 h-4" />
                                Ver PDF
                            </>
                        )}
                    </button>
                );
            }
        })
    ];

    const table = useReactTable({
        data,
        columns,
        getCoreRowModel: getCoreRowModel()
    });

    if (loading) {
        return (
        <div className="bg-white rounded-xl shadow-lg p-12 text-center">
            <div className="animate-pulse">
            <div className="h-4 bg-gray-200 rounded w-3/4 mx-auto mb-4"></div>
            <div className="h-4 bg-gray-200 rounded w-1/2 mx-auto"></div>
            </div>
        </div>
        );
    }

    return (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-1 border-b border-slate-100 px-5 py-5 sm:px-6">
            <h2 className="text-lg font-bold text-slate-900">Historial de reportes</h2>
            <p className="text-sm text-slate-500">
            Listado completo de reportes mensuales generados
            </p>
        </div>

        <div className="overflow-x-auto">
            <table className="w-full">
            <thead className="bg-slate-50/90">
                {table.getHeaderGroups().map(headerGroup => (
                <tr key={headerGroup.id}>
                    {headerGroup.headers.map(header => (
                    <th
                        key={header.id}
                        className="border-b border-slate-200 px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 sm:px-6"
                    >
                        {flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                        )}
                    </th>
                    ))}
                </tr>
                ))}
            </thead>

            <tbody className="divide-y divide-slate-100">
                {table.getRowModel().rows.map(row => (
                <tr key={row.id} className="transition-colors odd:bg-white even:bg-slate-50/40 hover:bg-indigo-50/50">
                    {row.getVisibleCells().map(cell => (
                    <td key={cell.id} className="px-5 py-4 whitespace-nowrap sm:px-6">
                        {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                        )}
                    </td>
                    ))}
                </tr>
                ))}
            </tbody>
            </table>
        </div>

        {data.length === 0 && (
            <div className="px-6 py-14 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-400 ring-1 ring-indigo-100">
                <FileText className="h-7 w-7" />
            </div>
            <p className="text-base font-semibold text-slate-700">No hay reportes generados</p>
            <p className="mt-2 text-sm text-slate-500">
                Los reportes se generan al inicio de cada mes para el periodo anterior
            </p>
            </div>
        )}
        </div>
    );
};

export default ReporteTabla;
