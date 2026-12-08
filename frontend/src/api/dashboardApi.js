import api from "../config/axios";

export const getStats = async () => {
    const res = await api.get("/dashboard/stats");
    return res.data;
};


export const getDataChart = async (year) => {
    const res = await api.get(`/dashboard/areaChart?year=${year}`);
    return res.data;
};

export const getChartYears = async () => {
    const res = await api.get("/dashboard/areaChart/years");
    return res.data;
};


export const getPieChart = async (mes, anio) => {
    const res = await api.get(`/dashboard/pieChart?month=${mes}&year=${anio}`);
    return res.data;
};


export const getAlertas = async () => {
    const res = await api.get("/dashboard/alerts");
    return res.data;
}

export const getCuentasPorCobrar = async () => {
    const res = await api.get("/dashboard/cuentas-por-cobrar");
    return res.data;
};


export const getPedidos = async () => {
    const res = await api.get("/dashboard/pedidos");
    return res.data;
}

export const getDetallePedido = async (id) => {
    const res = await api.get(`/dashboard/pedidos/${id}`);
    return res.data;
}
