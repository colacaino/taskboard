import { Router } from "express"
import rateLimit from "express-rate-limit"
import { decideClientReview, getClientReview } from "../controllers/clientReviewController"
import { getCompanyInvitationByToken } from "../controllers/companyInvitationController"

const router = Router()

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { error: "Demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo." },
  skip: () => process.env.NODE_ENV === "test",
  standardHeaders: true,
  legacyHeaders: false,
})

router.use(publicLimiter)
router.get("/client-review/:token", getClientReview)
router.post("/client-review/:token/decision", decideClientReview)
router.get("/company-invitations/:token", getCompanyInvitationByToken)

export default router
