import { Edit2, Trash2, AlertCircle, Package } from "lucide-react";
import sinImg from "/assets/img/default.webp";
import ConfirmModal from "../components/ModalConfirmacion";
import { useEffect, useState } from "react";

export default function ProductoCard({ producto, onDelete, onEdit }) {
    const [modalOpen, setModalOpen] = useState(false);

    const confirmarEliminacion = async () => {
        await onDelete(producto.id_producto);
        setModalOpen(false);
    };

    const stock = Number(producto.stock || 0);
    const stockStatus = stock <= 10
        ? { label: "Crítico", color: "bg-red-50 text-red-700 ring-red-200" }
        : stock <= 30
            ? { label: "Bajo", color: "bg-amber-50 text-amber-700 ring-amber-200" }
            : { label: "Óptimo", color: "bg-emerald-50 text-emerald-700 ring-emerald-200" };

    const imagenesPorPresentacion = {
        ALF_PAQUETE_COMUN: "/assets/img/pa-1-BBn00qZt.webp",
        ALF_CAJA_PREMIUM: "/assets/img/ca-1-CcZbLTVE.webp",
        ALF_MEDIA_DOCENA: "/assets/img/alfajores.jpg",
        ALF_INDIVIDUAL: "/assets/img/alfajor-1.webp",
        GAL_COMUN_PAQUETE: "/assets/img/gc-1-IRd1IuRs.jpg",
        GAL_SEMILLAS_PAQUETE: "/assets/img/gcs-1-Boappfqz.webp",
    };
    const codigoPresentacion = producto.Presentacion?.codigo;
    const imagen = imagenesPorPresentacion[codigoPresentacion] || producto.imagen || sinImg;
    const [mostrarImagenRespaldo, setMostrarImagenRespaldo] = useState(false);
    useEffect(() => {
        setMostrarImagenRespaldo(false);
    }, [producto.id_producto, producto.imagen, codigoPresentacion]);

    const imagenVisible = mostrarImagenRespaldo ? sinImg : imagen;
    const usaImagenPorDefecto = imagenVisible === sinImg || imagenVisible === "/assets/img/default.webp";
    const encuadrePorPresentacion = {
        ALF_PAQUETE_COMUN: "object-cover object-[50%_72%] scale-[1.35] group-hover:scale-[1.45]",
        ALF_CAJA_PREMIUM: "object-cover object-[50%_82%] scale-[1.4] group-hover:scale-[1.5]",
        ALF_MEDIA_DOCENA: "object-cover",
        ALF_INDIVIDUAL: "object-contain scale-110 group-hover:scale-125",
        GAL_COMUN_PAQUETE: "object-cover object-[50%_68%] scale-[1.3] group-hover:scale-[1.4]",
        GAL_SEMILLAS_PAQUETE: "object-cover object-[50%_68%] scale-[1.3] group-hover:scale-[1.4]",
    };
    const encuadreImagen = usaImagenPorDefecto
        ? "object-cover"
        : (encuadrePorPresentacion[codigoPresentacion] || "object-contain");
    return (
        <>
            <article className="group mx-auto flex h-full w-full max-w-[460px] flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg">
                <div className="flex min-w-0 items-center gap-4">
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 sm:h-28 sm:w-28">
                        <img
                            src={imagenVisible}
                            alt={producto.nombre}
                            loading="lazy"
                            className={`h-full w-full ${encuadreImagen} transition-transform duration-300`}
                            onError={() => {
                                if (!mostrarImagenRespaldo && imagenVisible !== sinImg) setMostrarImagenRespaldo(true);
                            }}
                        />
                    </div>

                    <div className="min-w-0 flex-1 rounded-2xl bg-gradient-to-br from-slate-50 to-blue-50/70 p-3.5 sm:p-4">
                        <div className="mb-2 flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <h3 className="line-clamp-2 text-base font-bold leading-tight text-slate-800 sm:text-lg">{producto.nombre}</h3>
                                <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                                    <Package className="h-3 w-3" />Producto #{producto.id_producto}
                                </p>
                            </div>
                            <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ring-1 ${stockStatus.color}`}>
                                {stockStatus.label}
                            </span>
                        </div>
                        <div className="flex items-end justify-between gap-2">
                            <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Stock disponible</p>
                                <div className="mt-1 flex items-baseline gap-1.5">
                                    <span className="text-3xl font-bold leading-none tracking-tight text-slate-900">{Math.round(stock)}</span>
                                    <span className="text-xs font-medium text-slate-500">unidades</span>
                                </div>
                            </div>
                            {stock <= 10 && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700" title={stock === 0 ? "Sin stock" : "Poco stock"}>
                                    <AlertCircle className="h-3.5 w-3.5" />{stock === 0 ? "Sin stock" : "Poco stock"}
                                </span>
                            )}
                        </div>
                        {producto.Presentacion?.nombre && (
                            <span className="mt-3 inline-flex max-w-full truncate rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-blue-700 ring-1 ring-blue-100">
                                {producto.Presentacion.nombre}
                            </span>
                        )}
                    </div>
                </div>

                <div className="mt-auto flex gap-2 border-t border-slate-100 pt-4">
                    <button
                        type="button"
                        onClick={() => onEdit(producto)}
                        className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-indigo-700 hover:shadow-md"
                    >
                        <Edit2 className="h-4 w-4" />
                        Editar producto
                    </button>
                    <button
                        type="button"
                        onClick={() => setModalOpen(true)}
                        className="rounded-lg border border-red-100 bg-red-50 px-3 py-2.5 text-red-600 transition hover:border-red-200 hover:bg-red-100"
                        title="Eliminar producto"
                        aria-label={`Eliminar ${producto.nombre}`}
                    >
                        <Trash2 className="h-4 w-4" />
                    </button>
                </div>
            </article>

            <ConfirmModal
                open={modalOpen}
                onClose={() => setModalOpen(false)}
                onConfirm={confirmarEliminacion}
                title="Confirmar eliminación"
                message="¿Seguro que deseas eliminar este producto? Esta acción eliminará su stock."
            />
        </>
    );
}
