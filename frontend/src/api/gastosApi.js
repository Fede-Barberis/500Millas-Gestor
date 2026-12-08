import api from "../config/axios";

export async function getGastos(filtros = {}) {
    const { data } = await api.get("/gastos", { params: filtros });
    return data;
}

export async function crearGasto(payload) {
    const { data } = await api.post("/gastos", payload);
    return data;
}

export async function actualizarGasto(id, payload) {
    const { data } = await api.put(`/gastos/${id}`, payload);
    return data;
}

export async function eliminarGasto(id) {
    const { data } = await api.delete(`/gastos/${id}`);
    return data;
}
