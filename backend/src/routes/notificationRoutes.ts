import { Router } from "express"
import { validateObjectIdParam } from "../middleware/validateObjectId"
import {
  listMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "../controllers/notificationController"
import { authMiddleware } from "../middleware/authMiddleware"

const router = Router()

router.param("id", validateObjectIdParam)

router.use(authMiddleware)

router.get("/", listMyNotifications)
router.post("/read-all", markAllNotificationsAsRead)
router.patch("/read-all", markAllNotificationsAsRead)
router.post("/:id/read", markNotificationAsRead)
router.patch("/:id/read", markNotificationAsRead)

export default router
