import { Router } from "express"
import { getWorkspaceAnalytics } from "../controllers/analyticsController"
import { authMiddleware } from "../middleware/authMiddleware"

const router = Router()

router.get("/:workspaceId/analytics", authMiddleware, getWorkspaceAnalytics)

export default router
