import { Router } from "express"
import { validateObjectIdParam } from "../middleware/validateObjectId"
import {
  createUserByAdmin,
  deleteUserByAdmin,
  getAdminOverview,
  getUserAdminDetail,
  listUsers,
  sendAdminNotification,
  updateUserByAdmin,
} from "../controllers/adminController"
import {
  createCompanyInvitation,
  createPasswordLink,
  deleteCompany,
  listAdminActions,
  recordAdminAction,
  getCapacity,
  getSettings,
  listCompanies,
  resendCompanyInvitation,
  revokeCompanyInvitation,
  updateCompanyPilot,
  updateSettings,
} from "../controllers/companyInvitationController"
import { requireSuperAdmin } from "../middleware/authMiddleware"

const router = Router()

router.param("id", validateObjectIdParam)

router.use(requireSuperAdmin)
router.use(recordAdminAction)

router.get("/overview", getAdminOverview)
router.get("/users", listUsers)
router.get("/users/:id/detail", getUserAdminDetail)
router.post("/users", createUserByAdmin)
router.put("/users/:id", updateUserByAdmin)
router.delete("/users/:id", deleteUserByAdmin)
router.post("/notifications", sendAdminNotification)
router.get("/companies", listCompanies)
router.post("/companies", createCompanyInvitation)
router.post("/companies/:id/resend", resendCompanyInvitation)
router.post("/companies/:id/revoke", revokeCompanyInvitation)
router.patch("/companies/:id/pilot", updateCompanyPilot)
router.delete("/companies/:id", deleteCompany)
router.post("/users/:id/password-link", createPasswordLink)
router.get("/actions", listAdminActions)
router.get("/capacity", getCapacity)
router.get("/settings", getSettings)
router.put("/settings", updateSettings)

export default router
