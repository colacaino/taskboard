import { Router } from "express"
import { cancelSubscription, createSubscription, getBillingPortal, getPlans, mercadoPagoWebhook, mockUpgrade, startProTrial, syncMercadoPago } from "../controllers/billingController"
import { authMiddleware } from "../middleware/authMiddleware"

const router = Router()

router.get("/plans", getPlans)
router.post("/mercadopago/webhook", mercadoPagoWebhook)
router.post("/checkout", authMiddleware, createSubscription)
router.post("/trial", authMiddleware, startProTrial)
router.post("/cancel", authMiddleware, cancelSubscription)
router.post("/mercadopago/sync", authMiddleware, syncMercadoPago)
router.get("/portal/:workspaceId", authMiddleware, getBillingPortal)
router.post("/mock-upgrade", authMiddleware, mockUpgrade)

export default router
