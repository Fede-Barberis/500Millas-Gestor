import { DataTypes } from "sequelize";
import db from "../config/database.js";

const Gasto = db.define("Gasto", {
    id_gasto: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    fecha: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    concepto: {
        type: DataTypes.STRING(120),
        allowNull: false,
        validate: { notEmpty: true, len: [1, 120] }
    },
    precio: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        validate: { min: 0.01 }
    },
    observacion: {
        type: DataTypes.STRING(500),
        allowNull: true
    }
}, {
    tableName: "gastos",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at"
});

export default Gasto;
