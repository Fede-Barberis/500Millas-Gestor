import { DataTypes } from "sequelize";
import db from "../config/database.js";

const ProduccionOperacion = db.define("ProduccionOperacion", {
    id_operacion: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    id_produccion: { type: DataTypes.INTEGER, allowNull: false },
    revision: { type: DataTypes.INTEGER, allowNull: false },
    estado: { type: DataTypes.ENUM("aplicada", "revertida"), allowNull: false, defaultValue: "aplicada" },
    creada_en: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: "produccion_operaciones", timestamps: false });

export default ProduccionOperacion;
