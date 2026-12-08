// src/models/index.js
import db from "../config/database.js";
import Usuario from "./usuario.js";
import Producto from "./producto.js";
import Venta from "./venta.js";
import MateriaPrima from "./materiaPrima.js";
import CompraMP from "./compraMP.js";
import Gasto from "./gasto.js";
import Pedido from "./pedido.js";
import DetallePedido from "./detallePedido.js";
import RecetaMateriaPrima from "./recetaMateriaPrima.js";
import Produccion from "./produccion.js";
import DetalleProduccion from "./detalleProduccion.js";
import Receta from "./receta.js";
import ProductoReceta from "./productoReceta.js";
import ConsumoExtra from "./consumoExtra.js";
import VentaDetalle from "./detalleVenta.js";
import ReporteMensual from "./reporteMensual.js";
import ReciboPago from "./reciboPago.js";
import ReciboPagoVenta from "./reciboPagoVenta.js";
import Remito from "./remito.js";
import StockMovimiento from "./stockMovimiento.js";
import ArticuloBase from "./articuloBase.js";
import Presentacion from "./presentacion.js";
import ProduccionOperacion from "./produccionOperacion.js";
import ConversionStock from "./conversionStock.js";

// Definir asociaciones entre modelos

ArticuloBase.hasMany(Presentacion, { foreignKey: "id_articulo_base" });
Presentacion.belongsTo(ArticuloBase, { foreignKey: "id_articulo_base" });
ArticuloBase.hasMany(Producto, { foreignKey: "id_articulo_base" });
Producto.belongsTo(ArticuloBase, { foreignKey: "id_articulo_base" });
Presentacion.hasMany(Producto, { foreignKey: "id_presentacion" });
Producto.belongsTo(Presentacion, { foreignKey: "id_presentacion" });

// Producto -> Venta (Un producto puede tener muchas ventas)
Producto.hasMany(VentaDetalle, { foreignKey: 'id_producto' });
VentaDetalle.belongsTo(Producto, { foreignKey: 'id_producto' });

Venta.hasMany(VentaDetalle, { foreignKey: "id_venta" });
VentaDetalle.belongsTo(Venta, { foreignKey: "id_venta" });

ReciboPago.hasMany(ReciboPagoVenta, { foreignKey: "id_recibo", onDelete: "CASCADE" });
ReciboPagoVenta.belongsTo(ReciboPago, { foreignKey: "id_recibo" });
Venta.hasMany(ReciboPagoVenta, { foreignKey: "id_venta" });
ReciboPagoVenta.belongsTo(Venta, { foreignKey: "id_venta" });
Venta.hasOne(Remito, { foreignKey: "id_venta" });
Remito.belongsTo(Venta, { foreignKey: "id_venta" });
Producto.hasMany(StockMovimiento, { foreignKey: "id_producto", as: "movimientosStockProducto", onDelete: "SET NULL" });
StockMovimiento.belongsTo(Producto, { foreignKey: "id_producto", as: "Producto", onDelete: "SET NULL" });
MateriaPrima.hasMany(StockMovimiento, { foreignKey: "id_materiaPrima", as: "movimientosStockMateriaPrima", onDelete: "SET NULL" });
StockMovimiento.belongsTo(MateriaPrima, { foreignKey: "id_materiaPrima", as: "MateriaPrima", onDelete: "SET NULL" });
Usuario.hasMany(StockMovimiento, { foreignKey: "usuario_id", as: "movimientosStockUsuario", onDelete: "SET NULL" });
StockMovimiento.belongsTo(Usuario, { foreignKey: "usuario_id", as: "Usuario", onDelete: "SET NULL" });

// MateriaPrima -> CompraMP (Una materia prima puede tener muchas compras)
MateriaPrima.hasMany(CompraMP, { foreignKey: 'id_materiaPrima' });
CompraMP.belongsTo(MateriaPrima, { foreignKey: 'id_materiaPrima' });



// Pedido -> DetallePedido (Un pedido puede tener muchos detalles de pedido)
Pedido.hasMany(DetallePedido, { foreignKey: 'id_pedido' });
DetallePedido.belongsTo(Pedido, { foreignKey: 'id_pedido' });

// Producto -> DetallePedido (Un producto puede estar en muchos detalles de pedido)
Producto.hasMany(DetallePedido, { foreignKey: 'id_producto' });
DetallePedido.belongsTo(Producto, { foreignKey: 'id_producto' });



// Receta → RecetaMateriaPrima
Receta.hasMany(RecetaMateriaPrima, { foreignKey: "id_receta" });
RecetaMateriaPrima.belongsTo(Receta, { foreignKey: "id_receta" });

// MateriaPrima → RecetaMateriaPrima
MateriaPrima.hasMany(RecetaMateriaPrima, { foreignKey: "id_materiaPrima" });
RecetaMateriaPrima.belongsTo(MateriaPrima, { foreignKey: "id_materiaPrima" });

// Relación MANY-TO-MANY explícita (opcional pero recomendable)
Receta.belongsToMany(MateriaPrima, {
    through: RecetaMateriaPrima,
    foreignKey: "id_receta",
    otherKey: "id_materiaPrima"
});

MateriaPrima.belongsToMany(Receta, {
    through: RecetaMateriaPrima,
    foreignKey: "id_materiaPrima",
    otherKey: "id_receta"
});


// Receta → Producto
Receta.hasMany(ProductoReceta, { foreignKey: "id_receta" });
ProductoReceta.belongsTo(Receta, { foreignKey: "id_receta" });

Producto.hasOne(ProductoReceta, { foreignKey: "id_producto" });
ProductoReceta.belongsTo(Producto, { foreignKey: "id_producto" });

// Receta → Producción
Receta.hasMany(Produccion, { foreignKey: "id_receta" });
Produccion.belongsTo(Receta, { foreignKey: "id_receta" });

// Producción → Detalle de producción
Produccion.hasMany(DetalleProduccion, { foreignKey: "id_produccion" });
DetalleProduccion.belongsTo(Produccion, { foreignKey: "id_produccion" });
Produccion.hasMany(ProduccionOperacion, { foreignKey: "id_produccion" });
ProduccionOperacion.belongsTo(Produccion, { foreignKey: "id_produccion" });
ProduccionOperacion.hasMany(StockMovimiento, { foreignKey: "id_operacion" });
StockMovimiento.belongsTo(ProduccionOperacion, { foreignKey: "id_operacion" });
ConversionStock.hasMany(StockMovimiento, { foreignKey: "id_conversion" });
StockMovimiento.belongsTo(ConversionStock, { foreignKey: "id_conversion" });

Producto.hasMany(DetalleProduccion, { foreignKey: "id_producto" });
DetalleProduccion.belongsTo(Producto, { foreignKey: "id_producto" });



Producto.hasMany(ConsumoExtra, { foreignKey: "id_producto" });
ConsumoExtra.belongsTo(Producto, { foreignKey: "id_producto" });

MateriaPrima.hasMany(ConsumoExtra, { foreignKey: "id_materiaPrima" });
ConsumoExtra.belongsTo(MateriaPrima, { foreignKey: "id_materiaPrima" });

Receta.hasMany(ConsumoExtra, { foreignKey: "id_receta" });
ConsumoExtra.belongsTo(Receta, { foreignKey: "id_receta" });



export {
    db,
    Usuario,
    Producto,
    Venta,
    MateriaPrima,
    CompraMP,
    Gasto,
    Pedido,
    DetallePedido,
    Receta,
    RecetaMateriaPrima,
    ProductoReceta,
    Produccion,
    DetalleProduccion,
    ConsumoExtra,
    VentaDetalle,
    ReporteMensual,
    ReciboPago,
    ReciboPagoVenta,
    Remito,
    StockMovimiento,
    ArticuloBase,
    Presentacion,
    ProduccionOperacion,
    ConversionStock
};
