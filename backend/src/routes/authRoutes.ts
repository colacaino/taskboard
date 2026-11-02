import { Router } from "express"
import { register, verify, login, resendCode, forgotPassword, resetPassword } from "../controllers/authController"

const router = Router()

router.post("/register", register)

router.post("/verify", verify)

router.post("/login", login)

router.post("/resend-code", resendCode)

router.post("/forgot-password", forgotPassword)

router.post("/reset-password/:token", resetPassword)

export default router
