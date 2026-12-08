import type { Request } from "express"
import type { IBoard } from "../models/Board"
import type { ITask } from "../models/Task"
import { Task } from "../models/Task"
import { recordBoardActivity } from "./boardActivity"
import { createNotification } from "./notifyUsers"
import { afterMove, emitTask, markReviewRequested, moveProblem, setStatus, submitProblems } from "./taskFlow"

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
                    if (task.reviewStatus !== "approved" && task.reviewStatus !== "pending") {
                        const current = await Task.findById(task._id)
                        if (!current || submitProblems(board, current).length) break
                        const fresh = await markReviewRequested(current)
                        task.reviewStatus = fresh.reviewStatus
                        emitTask(req, fresh)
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
                    const fresh = await Task.findById(task._id)
                    if (!fresh) break
                    if (await moveProblem(board, fresh, targetColumn.key)) break
                    const fromStatus = fresh.status
                    await setStatus(board, fresh, targetColumn.key)
                    await fresh.save()
                    task.status = fresh.status
                    emitTask(req, fresh)
                    await afterMove(req, board, fresh, fromStatus, {
                        automated: true,
                        message: `Una automatización movió "${fresh.title}" a "${targetColumn.name}"`,
                    })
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
