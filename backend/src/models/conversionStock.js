import { DataTypes } from "sequelize";
import db from "../config/database.js";

const ConversionStock = db.define("ConversionStock", {
    id_conversion: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    clave_solicitud: { type: DataTypes.STRING(36), allowNull: false, unique: true },
    id_articulo_base: { type: DataTypes.INTEGER, allowNull: false },
    id_producto_origen: { type: DataTypes.INTEGER, allowNull: false },
    id_producto_destino: { type: DataTypes.INTEGER, allowNull: false },
    cantidad_origen: { type: DataTypes.INTEGER, allowNull: false },
    cantidad_destino: { type: DataTypes.INTEGER, allowNull: false },
    factor_origen: { type: DataTypes.DECIMAL(12, 4), allowNull: false },
    factor_destino: { type: DataTypes.DECIMAL(12, 4), allowNull: false },
    observacion: { type: DataTypes.STRING(255), allowNull: true },
    usuario_id: { type: DataTypes.INTEGER, allowNull: true },
    fecha: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: "conversiones_stock", timestamps: false });

export default ConversionStock;
