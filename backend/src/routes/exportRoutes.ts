import { Router } from "express"
import { exportWorkspaceData } from "../controllers/exportController"
import { authMiddleware } from "../middleware/authMiddleware"

const router = Router()

router.get("/:workspaceId/export", authMiddleware, exportWorkspaceData)

export default router
