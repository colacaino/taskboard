import { Router } from "express"
import { getInvitationByToken, acceptInvitation } from "../controllers/workspaceController"
import { acceptCompanyInvitation } from "../controllers/companyInvitationController"
import { authMiddleware } from "../middleware/authMiddleware"

const router = Router()

router.post("/company/:token/accept", authMiddleware, acceptCompanyInvitation)

router.get("/:token", getInvitationByToken)

router.post("/:token/accept", authMiddleware, acceptInvitation)

export default router
