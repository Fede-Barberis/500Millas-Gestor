import { useMemo, useState } from "react";
import { ArrowLeftRight, Loader, X } from "lucide-react";
import { toast } from "sonner";
import { convertirStock } from "../api/productoApi.js";

export default function ConvertirStockModal({ productos = [], onClose, onConverted }) {
    const [origenId, setOrigenId] = useState("");
    const [destinoId, setDestinoId] = useState("");
    const [cantidad, setCantidad] = useState("");
    const [observacion, setObservacion] = useState("");
    const [guardando, setGuardando] = useState(false);
    const [claveSolicitud, setClaveSolicitud] = useState(() => crypto.randomUUID());
    const alfajores = productos.filter((p) => p.activo && p.ArticuloBase?.tipo_producto === "ALFAJOR" && p.Presentacion?.activo);
    const origen = alfajores.find((p) => Number(p.id_producto) === Number(origenId));
    const destinos = alfajores.filter((p) => p.id_producto !== origen?.id_producto);
    const destino = destinos.find((p) => Number(p.id_producto) === Number(destinoId));
    const resultado = useMemo(() => {
        if (!origen || !destino || !Number.isInteger(Number(cantidad)) || Number(cantidad) <= 0) return null;
        return Number(cantidad) * Number(origen.Presentacion.factor_equivalencia) / Number(destino.Presentacion.factor_equivalencia);
    }, [origen, destino, cantidad]);

    const enviar = async (event) => {
        event.preventDefault();
        if (!origen || !destino || !Number.isInteger(Number(cantidad)) || Number(cantidad) <= 0 || !Number.isInteger(resultado) || Number(cantidad) > Number(origen.stock)) return;
        setGuardando(true);
        const response = await convertirStock({ clave_solicitud: claveSolicitud, id_producto_origen: origen.id_producto, id_producto_destino: destino.id_producto, cantidad_origen: Number(cantidad), observacion });
        setGuardando(false);
        if (!response?.ok) {
            toast.error("No se pudo convertir el stock", { description: response?.error || "Intenta nuevamente" });
            return;
        }
        toast.success("Conversión registrada", { description: `${cantidad} ${origen.nombre} → ${resultado} ${destino.nombre}` });
        await onConverted?.();
        onClose();
    };

    return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
        <section className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-start justify-between bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-5 text-white">
                <div className="flex items-center gap-3"><ArrowLeftRight className="h-6 w-6" /><div><h2 className="text-xl font-bold">Convertir presentación</h2><p className="mt-1 text-sm text-amber-50">El stock equivalente se conserva en el artículo Alfajor.</p></div></div>
                <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-white/15" aria-label="Cerrar"><X className="h-5 w-5" /></button>
            </header>
            <form onSubmit={enviar} className="space-y-5 p-6">
                <div>
                    <label className="block text-sm font-semibold text-slate-700">Presentación de origen<select required value={origenId} onChange={(e) => { setOrigenId(e.target.value); setDestinoId(""); setClaveSolicitud(crypto.randomUUID()); }} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal"><option value="">Seleccionar origen</option>{alfajores.map((p) => <option key={p.id_producto} value={p.id_producto}>{p.nombre}</option>)}</select></label>
                    {origen && <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600"><span>Stock disponible</span><strong className="text-slate-800">{origen.stock}</strong></div>}
                </div>
                <label className="block text-sm font-semibold text-slate-700">Presentación de destino<select required value={destinoId} onChange={(e) => { setDestinoId(e.target.value); setClaveSolicitud(crypto.randomUUID()); }} disabled={!origen} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal disabled:bg-slate-100"><option value="">Seleccionar destino</option>{destinos.map((p) => <option key={p.id_producto} value={p.id_producto}>{p.nombre}</option>)}</select></label>
                <label className="block text-sm font-semibold text-slate-700">Cantidad de origen<input required type="number" min="1" step="1" max={origen?.stock} value={cantidad} onChange={(e) => { setCantidad(e.target.value); setClaveSolicitud(crypto.randomUUID()); }} disabled={!origen} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal disabled:bg-slate-100" /></label>
                {origen && destino && <div className={`rounded-xl border px-4 py-3 text-sm ${Number.isInteger(resultado) ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800"}`}>
                    {Number.isInteger(resultado) ? <><strong>{cantidad || 0} {origen.nombre}</strong> se convertirán en <strong>{resultado} {destino.nombre}</strong>. Stock origen: {origen.stock}.</> : "Esa cantidad no se puede expresar como unidades enteras de la presentación destino."}
                </div>}
                <label className="block text-sm font-semibold text-slate-700">Observación <span className="font-normal text-slate-400">(opcional)</span><input maxLength={255} value={observacion} onChange={(e) => setObservacion(e.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" placeholder="Motivo de la conversión" /></label>
                <footer className="flex justify-end gap-3 border-t border-slate-100 pt-4"><button type="button" onClick={onClose} disabled={guardando} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700">Cancelar</button><button type="submit" disabled={guardando || !origen || !destino || !Number.isInteger(resultado) || Number(cantidad) > Number(origen?.stock)} className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 font-semibold text-white disabled:opacity-50">{guardando && <Loader className="h-4 w-4 animate-spin" />}Convertir stock</button></footer>
            </form>
        </section>
    </div>;
}
