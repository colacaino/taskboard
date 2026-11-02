import { Router } from "express"
import { changePassword, getMe, updateMe } from "../controllers/accountController"
import { authMiddleware } from "../middleware/authMiddleware"

const router = Router()

router.use(authMiddleware)

router.get("/me", getMe)
router.patch("/me", updateMe)
router.post("/password", changePassword)

export default router
