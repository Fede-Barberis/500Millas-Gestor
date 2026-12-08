import { DataTypes } from "sequelize";
import db from "../config/database.js";

const Producto = db.define('Producto', {
    id_producto: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    nombre: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true
    },
    stock: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    imagen: {  
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: null
    },
    tipo_producto: {
        type: DataTypes.ENUM("ALFAJOR", "GALLETAS"),
        allowNull: false
    },
    id_articulo_base: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    id_presentacion: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    activo: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    },
}, {
    tableName: "productos",
    timestamps: false
})

export default Producto;
