import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CircleDollarSign, ClipboardList, Pencil, Plus, ReceiptText, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { actualizarGasto, crearGasto, eliminarGasto, getGastos } from "../api/gastosApi";

const fechaLocalHoy = () => {
    const hoy = new Date();
    hoy.setMinutes(hoy.getMinutes() - hoy.getTimezoneOffset());
    return hoy.toISOString().slice(0, 10);
};

const formularioVacio = () => ({ fecha: fechaLocalHoy(), concepto: "", precio: "", observacion: "" });
const dinero = (valor) => `$${Number(valor || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fechaVisible = (valor) => valor ? new Date(`${String(valor).slice(0, 10)}T00:00:00`).toLocaleDateString("es-AR") : "—";

export default function Gastos() {
    const [formulario, setFormulario] = useState(formularioVacio);
    const [gastoEditando, setGastoEditando] = useState(null);
    const [filtros, setFiltros] = useState({ buscar: "", desde: "", hasta: "" });
    const [datos, setDatos] = useState({ gastos: [], resumen: { cantidad: 0, total_filtrado: 0, total_mes: 0, total_historico: 0 } });
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");

    const obtenerDatos = async (filtrosActuales = filtros) => {
        setCargando(true);
        setError("");
        try {
            const respuesta = await getGastos(filtrosActuales);
            setDatos(respuesta);
        } catch (err) {
            setError(err.response?.data?.error || "No se pudieron cargar los gastos.");
        } finally {
            setCargando(false);
        }
    };

    useEffect(() => {
        let activo = true;
        const temporizador = setTimeout(async () => {
            setCargando(true);
            setError("");
            try {
                const respuesta = await getGastos(filtros);
                if (activo) setDatos(respuesta);
            } catch (err) {
                if (activo) setError(err.response?.data?.error || "No se pudieron cargar los gastos.");
            } finally {
                if (activo) setCargando(false);
            }
        }, 250);
        return () => { activo = false; clearTimeout(temporizador); };
    }, [filtros]);

    const filas = useMemo(() => datos.gastos || [], [datos.gastos]);
    const resumen = datos.resumen || {};

    const actualizarCampo = (campo, valor) => setFormulario((actual) => ({ ...actual, [campo]: valor }));
    const cambiarFiltro = (campo, valor) => setFiltros((actual) => ({ ...actual, [campo]: valor }));
    const limpiarFiltros = () => setFiltros({ buscar: "", desde: "", hasta: "" });

    const cancelarEdicion = () => {
        setGastoEditando(null);
        setFormulario(formularioVacio());
    };

    const enviarFormulario = async (event) => {
        event.preventDefault();
        setGuardando(true);
        try {
            if (gastoEditando) {
                await actualizarGasto(gastoEditando, formulario);
                toast.success("Gasto actualizado.");
            } else {
                await crearGasto(formulario);
                toast.success("Gasto registrado.");
            }
            cancelarEdicion();
            await obtenerDatos();
        } catch (err) {
            toast.error(err.response?.data?.error || "No se pudo guardar el gasto.");
        } finally {
            setGuardando(false);
        }
    };

    const comenzarEdicion = (gasto) => {
        setGastoEditando(gasto.id_gasto);
        setFormulario({
            fecha: String(gasto.fecha).slice(0, 10),
            concepto: gasto.concepto,
            precio: String(gasto.precio),
            observacion: gasto.observacion || ""
        });
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const borrarGasto = async (gasto) => {
        if (!window.confirm(`¿Eliminar el gasto “${gasto.concepto}” por ${dinero(gasto.precio)}?`)) return;
        try {
            await eliminarGasto(gasto.id_gasto);
            if (gastoEditando === gasto.id_gasto) cancelarEdicion();
            toast.success("Gasto eliminado.");
            await obtenerDatos();
        } catch (err) {
            toast.error(err.response?.data?.error || "No se pudo eliminar el gasto.");
        }
    };

    return (
        <main className="space-y-5 px-4 py-5 md:px-6">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-3xl font-bold text-slate-800">Gastos</h1>
                    <p className="mt-1 text-slate-500">Registrá gastos generales y consultá su impacto financiero.</p>
                </div>
                <span className="inline-flex w-fit items-center gap-2 rounded-xl bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700"><ReceiptText size={17} />{resumen.cantidad || 0} registros</span>
            </header>

            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50 via-white to-orange-50 p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-semibold text-rose-700"><CalendarDays size={17} />Gastos de este mes</div>
                    <p className="mt-2 text-2xl font-bold text-slate-800">{dinero(resumen.total_mes)}</p>
                </div>
                <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-semibold text-indigo-700"><CircleDollarSign size={17} />Acumulado histórico</div>
                    <p className="mt-2 text-2xl font-bold text-slate-800">{dinero(resumen.total_historico)}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-600"><ClipboardList size={17} />Total con filtros</div>
                    <p className="mt-2 text-2xl font-bold text-slate-800">{dinero(resumen.total_filtrado)}</p>
                </div>
            </section>

            <section className="rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50/80 via-white to-orange-50/70 p-4 shadow-sm md:p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                        <h2 className="text-lg font-bold text-slate-800">{gastoEditando ? "Editar gasto" : "Registrar gasto"}</h2>
                        <p className="mt-0.5 text-sm text-slate-500">El importe se incorpora a los egresos del dashboard.</p>
                    </div>
                    {gastoEditando && <button type="button" onClick={cancelarEdicion} className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"><X size={16} />Cancelar</button>}
                </div>
                <form onSubmit={enviarFormulario} className="grid grid-cols-1 gap-4 border-t border-rose-100/80 pt-4 md:grid-cols-6 xl:grid-cols-12">
                    <label className="text-xs font-semibold text-slate-500 md:col-span-2 xl:col-span-2">Fecha
                        <input required type="date" value={formulario.fecha} onChange={(e) => actualizarCampo("fecha", e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-700 outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                    </label>
                    <label className="text-xs font-semibold text-slate-500 md:col-span-4 xl:col-span-4">Concepto del gasto
                        <input required maxLength={120} value={formulario.concepto} onChange={(e) => actualizarCampo("concepto", e.target.value)} placeholder="Ej.: electricidad, flete, mantenimiento" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-700 outline-none placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                    </label>
                    <label className="text-xs font-semibold text-slate-500 md:col-span-2 xl:col-span-2">Importe
                        <div className="relative mt-1.5"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">$</span><input required type="number" min="0.01" step="0.01" value={formulario.precio} onChange={(e) => actualizarCampo("precio", e.target.value)} placeholder="0,00" className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-sm font-normal text-slate-700 outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100" /></div>
                    </label>
                    <label className="text-xs font-semibold text-slate-500 md:col-span-6 xl:col-span-3">Observación <span className="font-normal">(opcional)</span>
                        <input maxLength={500} value={formulario.observacion} onChange={(e) => actualizarCampo("observacion", e.target.value)} placeholder="Detalle adicional" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-700 outline-none placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100" />
                    </label>
                    <div className="flex items-end md:col-span-6 xl:col-span-1">
                        <button disabled={guardando} type="submit" className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 px-4 text-sm font-semibold text-white shadow-sm transition hover:from-rose-700 hover:to-orange-600 disabled:cursor-not-allowed disabled:opacity-60"><Plus size={17} />{guardando ? "Guardando…" : gastoEditando ? "Guardar" : "Agregar"}</button>
                    </div>
                </form>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between md:px-5">
                    <div><h2 className="text-lg font-bold text-slate-800">Historial de gastos</h2><p className="text-sm text-slate-500">{resumen.cantidad || 0} registros · {dinero(resumen.total_filtrado)} encontrados</p></div>
                    {(filtros.buscar || filtros.desde || filtros.hasta) && <button type="button" onClick={limpiarFiltros} className="text-sm font-semibold text-rose-700 hover:text-rose-900">Limpiar filtros</button>}
                </div>
                <div className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50/70 p-4 md:grid-cols-6 md:px-5">
                    <label className="text-xs font-semibold text-slate-500 md:col-span-3">Buscar concepto u observación
                        <span className="relative mt-1.5 block"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={filtros.buscar} onChange={(e) => cambiarFiltro("buscar", e.target.value)} placeholder="Ej.: flete" className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm font-normal text-slate-700 outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100" /></span>
                    </label>
                    <label className="text-xs font-semibold text-slate-500 md:col-span-1">Desde<input type="date" value={filtros.desde} onChange={(e) => cambiarFiltro("desde", e.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal text-slate-700 outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100" /></label>
                    <label className="text-xs font-semibold text-slate-500 md:col-span-1">Hasta<input type="date" value={filtros.hasta} onChange={(e) => cambiarFiltro("hasta", e.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm font-normal text-slate-700 outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100" /></label>
                </div>
                {error ? <div className="p-8 text-center text-sm text-red-600">{error}</div> : cargando ? <div className="p-8 text-center text-sm text-slate-500">Cargando gastos…</div> : filas.length === 0 ? <div className="p-10 text-center"><ReceiptText className="mx-auto mb-3 h-10 w-10 text-slate-300" /><p className="font-semibold text-slate-600">No hay gastos para mostrar</p><p className="mt-1 text-sm text-slate-400">Registrá un gasto o ajustá los filtros.</p></div> : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] text-left text-sm">
                            <thead className="bg-white text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Fecha</th><th className="px-5 py-3 font-semibold">Concepto</th><th className="px-5 py-3 font-semibold">Observación</th><th className="px-5 py-3 text-right font-semibold">Importe</th><th className="px-5 py-3 text-right font-semibold">Acciones</th></tr></thead>
                            <tbody className="divide-y divide-slate-100">{filas.map((gasto) => <tr key={gasto.id_gasto} className="transition hover:bg-rose-50/30"><td className="whitespace-nowrap px-5 py-4 text-slate-600">{fechaVisible(gasto.fecha)}</td><td className="px-5 py-4"><span className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">{gasto.concepto}</span></td><td className="max-w-sm px-5 py-4 text-slate-500">{gasto.observacion || <span className="text-slate-300">—</span>}</td><td className="whitespace-nowrap px-5 py-4 text-right font-bold text-rose-700">{dinero(gasto.precio)}</td><td className="px-5 py-4"><div className="flex justify-end gap-2"><button type="button" onClick={() => comenzarEdicion(gasto)} title="Editar gasto" aria-label={`Editar ${gasto.concepto}`} className="rounded-lg p-2 text-blue-600 transition hover:bg-blue-50"><Pencil size={17} /></button><button type="button" onClick={() => borrarGasto(gasto)} title="Eliminar gasto" aria-label={`Eliminar ${gasto.concepto}`} className="rounded-lg p-2 text-rose-600 transition hover:bg-rose-50"><Trash2 size={17} /></button></div></td></tr>)}</tbody>
                        </table>
                    </div>
                )}
            </section>
        </main>
    );
}
