import { DataTypes } from "sequelize";
import db from "../config/database.js";

const Produccion = db.define('Produccion', {
    id_produccion: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    fecha: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    id_receta: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    // Guarda si a esta producción se le aplicó desperdicio de dulce de leche.
    // El default true conserva el comportamiento histórico en registros existentes.
    desperdicio_ddl: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    },
    ruta_stock: {
        type: DataTypes.ENUM("legacy", "presentaciones_v1"),
        allowNull: false,
        defaultValue: "legacy"
    },
    estado: {
        type: DataTypes.ENUM("activa", "anulada"),
        allowNull: false,
        defaultValue: "activa"
    }
}, {
    tableName: "produccion",
    timestamps: false
});

export default Produccion;
