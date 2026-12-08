import { Router } from "express";
import dashboardController from "../controllers/dashboardController.js";
import { authenticateToken } from "../middlewares/authMiddlewares.js";

const router = Router();

// Todas las rutas del dashboard requieren autenticación
router.get("/stats", authenticateToken, dashboardController.getStats);
router.get("/cuentas-por-cobrar", authenticateToken, dashboardController.getCuentasPorCobrar);
router.get("/areaChart/years", authenticateToken, dashboardController.getDataChartYears);
router.get("/areaChart", authenticateToken, dashboardController.getDataChart);
router.get("/pieChart", authenticateToken, dashboardController.getPieDataChart);
router.get("/alerts", authenticateToken, dashboardController.getAlertas);
router.get("/pedidos", authenticateToken, dashboardController.getPedidos);
router.get("/pedidos/:id", authenticateToken, dashboardController.getDetallePedido);

export default router;
