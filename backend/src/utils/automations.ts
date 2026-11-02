import type { Request } from "express"
import type { IBoard } from "../models/Board"
import type { ITask } from "../models/Task"
import { Task } from "../models/Task"
import { recordBoardActivity } from "./boardActivity"
import { createNotification } from "./notifyUsers"

export async function runAutomations(
    req: Request,
    board: IBoard,
    task: ITask,
    trigger: "task.moved" | "task.approved" | "task.assigned",
    triggerContext?: { fromColumn?: string },
): Promise<void> {
    if (!board.automations?.length) return

    const activeRules = board.automations.filter(
        (a) => a.isActive && a.trigger === trigger,
    )

    for (const rule of activeRules) {
        try {
            if (
                trigger === "task.moved" &&
                rule.triggerValue &&
                triggerContext?.fromColumn !== rule.triggerValue
            ) {
                continue
            }

            switch (rule.action) {
                case "request_review": {
                    if (task.reviewStatus !== "approved") {
                        task.reviewStatus = "pending"
                        await task.save()
                        req.io
                            ?.to(`board:${board._id}`)
                            .emit("task:updated", task)
                    }
                    break
                }

                case "move_task": {
                    if (!rule.actionValue) break
                    const targetColumn = board.columns.find(
                        (c) => c.key === rule.actionValue,
                    )
                    if (!targetColumn) break
                    if (task.status === rule.actionValue) break
                    const fromStatus = task.status
                    task.status = rule.actionValue
                    task.order = await Task.countDocuments({
                        board: board._id,
                        status: rule.actionValue,
                    })
                    await task.save()
                    req.io?.to(`board:${board._id}`).emit("task:updated", task)
                    if (req.userId) {
                        await recordBoardActivity(req, {
                            boardId: board._id.toString(),
                            userId: req.userId,
                            action: "task.moved",
                            entityType: "task",
                            entityId: task._id.toString(),
                            message: `Una automatización movió "${task.title}" a "${targetColumn.name}"`,
                            metadata: { fromStatus, toStatus: task.status, priority: task.priority, automated: true },
                        })
                    }
                    break
                }

                case "notify_assignees": {
                    const label = rule.label ?? trigger
                    for (const assigneeId of task.assignees || []) {
                        await createNotification({
                            userId: assigneeId.toString(),
                            title: "Automatización activada",
                            message: `La tarea "${task.title}" activó la automatización: ${label}`,
                            kind: "info",
                            entityType: "task",
                            entityId: task._id.toString(),
                            req,
                        })
                    }
                    break
                }

                case "record_activity": {
                    const userId = req.userId
                    if (!userId) break
                    await recordBoardActivity(req, {
                        boardId: board._id.toString(),
                        userId,
                        action: `automation.${trigger}`,
                        entityType: "task",
                        entityId: task._id.toString(),
                        message: `Automatización ejecutada en la tarea "${task.title}" (${rule.label ?? trigger})`,
                    })
                    break
                }
            }
        } catch (err) {
            console.error("[automations] Error ejecutando regla:", rule._id, err)
        }
    }
}
