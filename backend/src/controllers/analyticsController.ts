import type { Request, Response } from "express"
import { Workspace } from "../models/Workspace"
import { WorkspaceMember } from "../models/WorkspaceMember"
import { Board } from "../models/Board"
import { BoardActivity } from "../models/BoardActivity"
import { Task } from "../models/Task"

export const getWorkspaceAnalytics = async (req: Request, res: Response): Promise<void> => {
    try {
        const { workspaceId } = req.params

        const member = await WorkspaceMember.findOne({ workspace: workspaceId, user: req.userId })
        if (!member) {
            res.status(403).json({ error: "No tienes acceso a este workspace" })
            return
        }

        const workspace = await Workspace.findById(workspaceId).select("plan")
        if (!workspace || workspace.plan === "free") {
            res.status(403).json({ error: "Las métricas están disponibles en los planes Pro y superiores", code: "PLAN_LIMIT" })
            return
        }

        const totalMembers = await WorkspaceMember.countDocuments({ workspace: workspaceId })
        const totalBoards = await Board.countDocuments({ workspaceId })
        const totalActivity = await BoardActivity.countDocuments({ workspaceId })

        const boards = await Board.find({ workspaceId }).select("_id columns").lean()
        const boardIds = boards.map((board) => board._id)
        const doneFilters = boards.map((board) => ({
            board: board._id,
            status: { $in: board.columns.filter((col) => col.isDoneColumn).map((col) => col.key) },
        }))

        const [totalTasks, totalCompletedTasks] = await Promise.all([
            Task.countDocuments({ board: { $in: boardIds } }),
            doneFilters.length > 0 ? Task.countDocuments({ $or: doneFilters }) : Promise.resolve(0),
        ])

        const completionRate = totalTasks > 0 ? Math.round((totalCompletedTasks / totalTasks) * 100) : 0

        res.json({
            totalMembers,
            totalBoards,
            totalTasks,
            totalCompletedTasks,
            completionRate,
            totalActivity,
        })
    } catch (error: any) {
        console.error("Error in getWorkspaceAnalytics:", error)
        res.status(500).json({ error: "Error interno obteniendo analytics" })
    }
}
