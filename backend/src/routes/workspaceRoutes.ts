import { Router } from "express"
import { validateObjectIdParam } from "../middleware/validateObjectId"
import { authMiddleware } from "../middleware/authMiddleware"
import {
    listMyWorkspaces,
    createWorkspace,
    getWorkspace,
    updateWorkspace,
    deleteWorkspace,
    listWorkspaceMembers,
    removeWorkspaceMember,
    updateMemberRole,
    listWorkspaceBoards,
    createInvitation,
    listInvitations,
    getInvitationByToken,
    acceptInvitation,
    getWorkspaceLimitsInfo,
} from "../controllers/workspaceController"

const router = Router()

router.param("id", validateObjectIdParam)
router.param("memberId", validateObjectIdParam)

router.use(authMiddleware)

router.get("/", listMyWorkspaces)
router.post("/", createWorkspace)
router.get("/:id", getWorkspace)
router.put("/:id", updateWorkspace)
router.delete("/:id", deleteWorkspace)

router.get("/:id/boards", listWorkspaceBoards)

router.get("/:id/members", listWorkspaceMembers)
router.delete("/:id/members/:memberId", removeWorkspaceMember)
router.patch("/:id/members/:memberId/role", updateMemberRole)

router.get("/:id/invitations", listInvitations)
router.post("/:id/invitations", createInvitation)

router.get("/:id/limits", getWorkspaceLimitsInfo)

export default router
