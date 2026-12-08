import { ArrowLeftRight, Package, Plus } from "lucide-react";
import { useState } from "react";
import { useProductoData } from "../hooks/useProductoData.js";
import ProductoCard from "../components/ProductoCard.jsx";
import ProductoForm from "../components/ProductoForm.jsx";
import { Loading, ErrorMessage } from "../components/Loading.jsx";
import ConvertirStockModal from "../components/ConvertirStockModal.jsx";

export default function Productos() {
    const { productos, loading, error, deleteProducto, modificarProducto, movimientos, reload } = useProductoData();
    const [modalOpen, setModalOpen] = useState(false);
    const [productoAEditar, setProductoAEditar] = useState(null);
    const [conversionOpen, setConversionOpen] = useState(false);

    const abrirModalCrear = () => {
        setProductoAEditar(null); // Limpiar datos de edición
        setModalOpen(true);
    };

    const abrirModalEditar = (producto) => {
        setProductoAEditar(producto); // Guardar producción a editar
        setModalOpen(true);
    };

    const cerrarModal = () => {
        setModalOpen(false);
        setProductoAEditar(null); // Limpiar al cerrar
    };

    if (loading) return <Loading />;
    if (error) return <ErrorMessage error={error} />;


    return (
        <div className="px-6 py-2 space-y-4">
            
            {/* Header */}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-5">
                <div>
                    <h2 className="text-center sm:text-left font-heading text-4xl font-semibold text-gray-800">
                        Productos
                    </h2>
                    <p className="text-center sm:text-left text-gray-500 mt-1">
                        Gestiona tu catálogo de productos
                    </p>
                </div>
                
                <div className="flex flex-wrap justify-center gap-3">
                    <button onClick={() => setConversionOpen(true)} className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-3 font-heading font-semibold text-white shadow-md transition-all hover:from-amber-600 hover:to-orange-600 hover:shadow-lg">
                        <ArrowLeftRight className="h-5 w-5" />Convertir stock
                    </button>
                    <button onClick={abrirModalCrear} className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-3 font-heading font-semibold text-white shadow-md transition-all duration-300 hover:from-blue-700 hover:to-blue-800 hover:shadow-lg">
                        <Plus className="h-5 w-5" />Agregar Producto
                    </button>
                </div>
            </div>

            {/* Cards de productos */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 justify-items-center gap-4 lg:gap-5">
                {productos.map((producto) => (
                    <ProductoCard
                        key={producto.id_producto}
                        producto={producto}
                        onEdit={abrirModalEditar}
                        onDelete={deleteProducto}
                        movimientos={movimientos[producto.id_producto]}
                    />
                ))}
            </div>

            {/* Mensaje si no hay productos */}
            {productos.length === 0 && (
                <div className="bg-white rounded-xl shadow-md p-12 text-center">
                    <Package className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-xl font-semibold text-gray-600 mb-2">
                        No hay productos registrados
                    </h3>
                    <p className="text-gray-400 mb-6">
                        Comienza agregando tu primer producto al catálogo
                    </p>
                    <button
                        onClick={() => setModalOpen(true)}
                        className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors inline-flex items-center gap-2"
                    >
                        <Plus className="w-5 h-5" />
                        Agregar Primer Producto
                    </button>
                </div>
            )}

            <div className='space-y-0'>
                {conversionOpen && <ConvertirStockModal productos={productos} onClose={() => setConversionOpen(false)} onConverted={reload} />}
                {modalOpen && (
                    <ProductoForm
                        productos={productos}
                        initialData={productoAEditar} 
                        isEditing={!!productoAEditar} 
                        onCreated={() => {
                            reload(); 
                            setModalOpen(false);
                        }}
                        onClose={cerrarModal}
                        onSubmitProducto={modificarProducto}
                    />
                )}
            </div>
        </div>
    );
}
