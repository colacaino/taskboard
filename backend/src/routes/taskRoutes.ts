import { Router } from "express"
import { getTaskReport } from "../controllers/reportController"
import { getEvidenceCheck } from "../controllers/evidenceCheckController"
import { createClientLink, listClientLinks, revokeClientLink } from "../controllers/clientReviewController"
import { validateObjectIdParam } from "../middleware/validateObjectId"
import { authMiddleware } from "../middleware/authMiddleware"
import {
  getBoardTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
  reorderTasks,
  uploadTaskEvidence,
  uploadTaskAttachment,
  getMyTasks,
  addTaskComment,
  deleteTaskComment,
  getTaskComments,
  requestTaskReview,
  approveTask,
  rejectTask,
  addTaskDependency,
  removeTaskDependency,
} from "../controllers/taskController"
import {
  adjustWorkSession,
  blockTask,
  getActiveSession,
  pauseTask,
  startTask,
  takeTask,
  toggleTaskTimer,
  unblockTask,
} from "../controllers/workController"
import { cleanupUploadOnError, upload } from "../utils/upload"
import { guardBoardParam, guardTaskParam } from "../utils/pilot"

const router = Router()

router.param("id", validateObjectIdParam)
router.param("boardId", validateObjectIdParam)
router.param("linkId", validateObjectIdParam)
router.param("commentId", validateObjectIdParam)
router.param("dependencyId", validateObjectIdParam)
router.param("sessionId", validateObjectIdParam)

router.use(authMiddleware)

router.param("id", guardTaskParam)
router.param("boardId", guardBoardParam)

router.get("/board/:boardId", getBoardTasks)
router.get("/my-tasks", getMyTasks)
router.get("/active-session", getActiveSession)
router.post("/board/:boardId", createTask)
router.post("/reorder", reorderTasks)
router.post("/:id/evidence", cleanupUploadOnError, upload.single("file"), uploadTaskEvidence)
router.post("/:id/attachments", cleanupUploadOnError, upload.single("file"), uploadTaskAttachment)
router.get("/:id/comments", getTaskComments)
router.post("/:id/comments", addTaskComment)
router.delete("/:id/comments/:commentId", deleteTaskComment)
router.post("/:id/timer", toggleTaskTimer)
router.post("/:id/start", startTask)
router.post("/:id/pause", pauseTask)
router.post("/:id/take", takeTask)
router.post("/:id/block", blockTask)
router.delete("/:id/block", unblockTask)
router.put("/:id/sessions/:sessionId", adjustWorkSession)
router.post("/:id/review", requestTaskReview)
router.post("/:id/approve", approveTask)
router.post("/:id/reject", rejectTask)
router.get("/:id/report", getTaskReport)
router.get("/:id/evidence-check", getEvidenceCheck)
router.post("/:id/client-link", createClientLink)
router.get("/:id/client-links", listClientLinks)
router.delete("/:id/client-links/:linkId", revokeClientLink)
router.get("/:id", getTask)
router.put("/:id", updateTask)
router.delete("/:id", deleteTask)
router.post("/:id/dependencies", addTaskDependency)
router.delete("/:id/dependencies/:dependencyId", removeTaskDependency)

export default router
