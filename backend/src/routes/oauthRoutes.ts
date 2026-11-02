import { Router } from "express"
import rateLimit from "express-rate-limit"
import { exchangeOAuthCode, oauthCallback, startOAuth } from "../controllers/oauthController"

const router = Router()

router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    message: { error: "Demasiados intentos de inicio de sesión. Espera unos minutos." },
    skip: () => process.env.NODE_ENV === "test",
    standardHeaders: true,
    legacyHeaders: false,
  }),
)

router.post("/exchange", exchangeOAuthCode)
router.get("/:provider/start", startOAuth)
router.get("/:provider/callback", oauthCallback)

export default router
