import { DataTypes } from "sequelize";
import db from "../config/database.js";

const ArticuloBase = db.define("ArticuloBase", {
    id_articulo_base: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    codigo: {
        type: DataTypes.STRING(60),
        allowNull: false,
        unique: true
    },
    nombre: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true
    },
    tipo_producto: {
        type: DataTypes.ENUM("ALFAJOR", "GALLETAS"),
        allowNull: false
    },
    unidad_base: {
        type: DataTypes.STRING(30),
        allowNull: false
    },
    activo: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    }
}, {
    tableName: "articulos_base",
    timestamps: false
});

export default ArticuloBase;
