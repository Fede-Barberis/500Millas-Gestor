import { Router } from "express";
import gastosController from "../controllers/gastosController.js";
import { authenticateToken } from "../middlewares/authMiddlewares.js";

const router = Router();

router.get("/", authenticateToken, gastosController.listar);
router.post("/", authenticateToken, gastosController.crear);
router.put("/:id", authenticateToken, gastosController.actualizar);
router.delete("/:id", authenticateToken, gastosController.eliminar);

export default router;
