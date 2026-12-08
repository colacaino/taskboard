import { Router } from "express"
import rateLimit from "express-rate-limit"
import { validateObjectIdParam } from "../middleware/validateObjectId"
import { authMiddleware } from "../middleware/authMiddleware"
import {
  getUserBoards,
  createBoard,
  getBoardById,
  updateBoard,
  joinBoard,
  deleteBoard,
  addBoardColumn,
  updateBoardColumn,
  reorderBoardColumns,
  deleteBoardColumn,
  getBoardChat,
  postBoardChat,
  listBoardFiles,
  uploadBoardFile,
  updateColumnManagers,
  updateBoardSupervisors,
  updateBoardObserver,
  getBoardMembers,
  getBoardCandidates,
  addBoardMembers,
  getBoardActivity,
  getBoardAutomations,
  createBoardAutomation,
  updateBoardAutomation,
  deleteBoardAutomation,
  removeBoardMember,
  leaveBoard,
} from "../controllers/boardController"
import { getBoardReport } from "../controllers/reportController"
import { getBoardInsights } from "../controllers/insightsController"
import { getAiStatus, proposeWhiteboardTasks, summarizeBoard } from "../controllers/aiController"
import { clearBoardWhiteboard, getBoardWhiteboard, receiveWhiteboardImage, uploadWhiteboardImage } from "../controllers/whiteboardController"
import { cleanupUploadOnError, upload } from "../utils/upload"
import { guardBoardParam } from "../utils/pilot"

const router = Router()

const joinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => String(req.userId),
  message: { error: "Demasiados intentos con la clave del tablero. Espera unos minutos." },
  skip: () => process.env.NODE_ENV === "test",
  standardHeaders: true,
  legacyHeaders: false,
})

router.param("id", validateObjectIdParam)
router.param("automationId", validateObjectIdParam)
router.param("memberId", validateObjectIdParam)

router.use(authMiddleware)

router.param("id", guardBoardParam)

router.get("/ai/status", getAiStatus)
router.get("/", getUserBoards)
router.post("/", createBoard)
router.post("/join", joinLimiter, joinBoard)
router.put("/:id", updateBoard)
router.get("/:id", getBoardById)
router.post("/:id/columns", addBoardColumn)
router.put("/:id/columns/:columnKey", updateBoardColumn)
router.post("/:id/columns/reorder", reorderBoardColumns)
router.delete("/:id/columns/:columnKey", deleteBoardColumn)
router.post("/:id/columns/managers", updateColumnManagers)
router.post("/:id/supervisors", updateBoardSupervisors)
router.post("/:id/observers", updateBoardObserver)
router.get("/:id/members", getBoardMembers)
router.get("/:id/candidates", getBoardCandidates)
router.post("/:id/members", addBoardMembers)
router.delete("/:id/members/:memberId", removeBoardMember)
router.post("/:id/leave", leaveBoard)
router.get("/:id/activity", getBoardActivity)
router.get("/:id/chat", getBoardChat)
router.get("/:id/report", getBoardReport)
router.get("/:id/insights", getBoardInsights)
router.post("/:id/ai/summary", summarizeBoard)
router.post("/:id/ai/whiteboard-tasks", proposeWhiteboardTasks)
router.get("/:id/whiteboard", getBoardWhiteboard)
router.delete("/:id/whiteboard", clearBoardWhiteboard)
router.post("/:id/whiteboard/images", cleanupUploadOnError, receiveWhiteboardImage, uploadWhiteboardImage)
router.post("/:id/chat", postBoardChat)
router.get("/:id/files", listBoardFiles)
router.post("/:id/files", cleanupUploadOnError, upload.single("file"), uploadBoardFile)
router.delete("/:id", deleteBoard)
router.get("/:id/automations", getBoardAutomations)
router.post("/:id/automations", createBoardAutomation)
router.put("/:id/automations/:automationId", updateBoardAutomation)
router.delete("/:id/automations/:automationId", deleteBoardAutomation)

export default router
