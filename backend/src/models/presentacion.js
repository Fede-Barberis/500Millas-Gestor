import { DataTypes } from "sequelize";
import db from "../config/database.js";

const Presentacion = db.define("Presentacion", {
    id_presentacion: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    codigo: {
        type: DataTypes.STRING(60),
        allowNull: false,
        unique: true
    },
    id_articulo_base: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    nombre: {
        type: DataTypes.STRING(100),
        allowNull: false
    },
    factor_equivalencia: {
        type: DataTypes.DECIMAL(12, 4),
        allowNull: false,
        validate: { min: 0.0001 }
    },
    activo: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    }
}, {
    tableName: "presentaciones",
    timestamps: false,
    indexes: [
        { unique: true, fields: ["id_articulo_base", "nombre"] },
        { unique: true, fields: ["id_presentacion", "id_articulo_base"] }
    ]
});

export default Presentacion;
