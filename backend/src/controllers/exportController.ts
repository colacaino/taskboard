import type { Request, Response } from "express"
import { Board } from "../models/Board"
import { Workspace } from "../models/Workspace"
import { Task } from "../models/Task"
import { jsonToCsv } from "../utils/csvUtils"

export const exportWorkspaceData = async (req: Request, res: Response): Promise<void> => {
    try {
        const { workspaceId } = req.params
        const type = req.query.type as string

        const workspace = await Workspace.findOne({ _id: workspaceId, owner: req.userId })
        if (!workspace) {
            res.status(404).json({ error: "Workspace no encontrado o acceso denegado" })
            return
        }

        if (workspace.plan === "free") {
            res.status(403).json({ error: "La exportación está disponible en los planes Pro y superiores", code: "PLAN_LIMIT" })
            return
        }

        const boards = await Board.find({ workspaceId }).lean()

        if (type === "boards") {
            const data = boards.map((b) => ({
                id: b._id.toString(),
                name: b.name,
                columnsCount: b.columns.length,
                createdAt: b.createdAt.toISOString(),
            }))

            const csv = jsonToCsv(data)
            res.header("Content-Type", "text/csv")
            res.attachment(`workspace_${workspaceId}_boards.csv`)
            res.send(csv)
            return
        }

        if (type === "tasks") {
            const boardsById = new Map(boards.map((b) => [b._id.toString(), b]))
            const tasks = await Task.find({ board: { $in: boards.map((b) => b._id) } })
                .select("board status title description priority dueDate createdAt")
                .lean()

            const data = tasks.map((task) => {
                const board = boardsById.get(task.board.toString())
                return {
                    boardId: task.board.toString(),
                    boardName: board?.name ?? "",
                    columnName: board?.columns.find((col) => col.key === task.status)?.name ?? task.status,
                    taskId: task._id.toString(),
                    title: task.title,
                    description: task.description,
                    priority: task.priority,
                    dueDate: task.dueDate?.toISOString() ?? "",
                    createdAt: task.createdAt?.toISOString() ?? "",
                }
            })

            const csv = jsonToCsv(data)
            res.header("Content-Type", "text/csv")
            res.attachment(`workspace_${workspaceId}_tasks.csv`)
            res.send(csv)
            return
        }

        res.status(400).json({ error: "Tipo de exportación inválido (usa ?type=boards o ?type=tasks)" })
    } catch (error: any) {
        res.status(500).json({ error: "Error exportando datos" })
    }
}
