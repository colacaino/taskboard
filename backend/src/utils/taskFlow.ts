import type { Request } from "express"
import mongoose from "mongoose"
import type { IBoard, IBoardColumn } from "../models/Board"
import { Task, type ITask } from "../models/Task"
import { User } from "../models/User"
import { recordBoardActivity } from "./boardActivity"
import { createNotification } from "./notifyUsers"

export const MAX_SESSION_MINUTES = 24 * 60

export const sortedColumns = (board: IBoard): IBoardColumn[] => [...board.columns].sort((a, b) => a.order - b.order)

export const findColumn = (board: IBoard, status?: string) =>
  status ? board.columns.find((column) => column.key === status || column._id.toString() === status) : undefined

export const isDoneStatus = (board: IBoard, status: string) => findColumn(board, status)?.isDoneColumn ?? false

export const columnNeedsEvidence = (board: IBoard, column?: IBoardColumn) =>
  Boolean(column && (column.requiresEvidence || (column.isDoneColumn && board.boardType === "supervised")))

export const boardAsksEvidence = (board: IBoard) => board.columns.some((column) => columnNeedsEvidence(board, column))

export const emitTask = (req: Request, task: ITask) => {
  req.io?.to(`board:${task.board.toString()}`).emit("task:updated", task)
}

export const peopleOnTask = (task: ITask): string[] =>
  Array.from(new Set([...(task.responsible ? [task.responsible.toString()] : []), ...(task.assignees || []).map(String)]))

export const moveProblem = async (board: IBoard, task: ITask, targetStatus: string): Promise<string | null> => {
  const target = findColumn(board, targetStatus)
  if (!target) return "La columna indicada no existe en este tablero"
  if (target.key === task.status) return null

  if (task.dependsOn?.length) {
    const dependencies = await Task.find({ _id: { $in: task.dependsOn } }).select("status title").lean()
    const pending = dependencies.filter((dependency) => !isDoneStatus(board, dependency.status))
    if (pending.length === 1) return `Esta tarea está bloqueada por "${pending[0].title}", que aún no termina. Complétala antes de moverla.`
    if (pending.length > 1) return `Esta tarea está bloqueada por ${pending.length} tareas sin terminar. Complétalas antes de moverla.`
  }

  if (columnNeedsEvidence(board, target) && !task.evidence?.length) {
    return `"${target.name}" pide evidencia. Sube al menos un archivo de evidencia a la tarea antes de moverla.`
  }

  if (target.isDoneColumn && board.requireApprovalToClose && task.reviewStatus !== "approved") {
    return `En este tablero una tarea se cierra cuando está aprobada. Envíala a revisión antes de moverla a "${target.name}".`
  }

  return null
}

export const setStatus = async (board: IBoard, task: ITask, targetStatus: string) => {
  const target = findColumn(board, targetStatus)
  if (!target || target.key === task.status) return
  task.status = target.key
  task.order = await Task.countDocuments({ board: task.board, status: target.key })
  task.completedAt = target.isDoneColumn ? new Date() : null
}

const sessionIsOpen = (session: { endedAt?: Date | null }) => !session.endedAt

const closeSession = async (taskId: mongoose.Types.ObjectId, sessionId: mongoose.Types.ObjectId, startedAt: Date, now: Date) => {
  const minutes = Math.min(MAX_SESSION_MINUTES * 7, Math.max(0, Math.round((now.getTime() - startedAt.getTime()) / 60_000)))
  return Task.findOneAndUpdate(
    { _id: taskId, workSessions: { $elemMatch: { _id: sessionId, endedAt: null } } },
    { $set: { "workSessions.$.endedAt": now, "workSessions.$.minutes": minutes }, $inc: { timeSpent: minutes } },
    { new: true },
  )
}

export const closeOpenSessions = async (task: ITask, userId?: string, now = new Date()): Promise<{ task: ITask; closed: number }> => {
  let current = task
  let closed = 0
  for (const session of task.workSessions || []) {
    if (!sessionIsOpen(session) || (userId && session.user.toString() !== userId)) continue
    const updated = await closeSession(task._id, session._id, session.startedAt, now)
    if (updated) {
      current = updated
      closed += 1
    }
  }
  if (current.timerStartTime) {
    const minutes = Math.max(0, Math.round((now.getTime() - new Date(current.timerStartTime).getTime()) / 60_000))
    const updated = await Task.findOneAndUpdate(
      { _id: task._id, timerStartTime: { $ne: null } },
      { $set: { timerStartTime: null }, $inc: { timeSpent: Math.min(minutes, MAX_SESSION_MINUTES) } },
      { new: true },
    )
    if (updated) current = updated
  }
  return { task: current, closed }
}

export const pauseOtherSessions = async (req: Request, userId: string, exceptTaskId: string): Promise<Array<{ _id: string; title: string }>> => {
  const running = await Task.find({
    _id: { $ne: exceptTaskId },
    workSessions: { $elemMatch: { user: new mongoose.Types.ObjectId(userId), endedAt: null } },
  })
  const paused: Array<{ _id: string; title: string }> = []
  for (const other of running) {
    const result = await closeOpenSessions(other, userId)
    if (!result.closed) continue
    emitTask(req, result.task)
    paused.push({ _id: other._id.toString(), title: other.title })
  }
  return paused
}

export const openSessionOf = (task: ITask, userId?: string) =>
  userId ? (task.workSessions || []).find((session) => sessionIsOpen(session) && session.user.toString() === userId) : undefined

const notifyDependents = async (req: Request, board: IBoard, task: ITask) => {
  const waiting = await Task.find({ board: board._id, dependsOn: task._id })
  for (const other of waiting) {
    if (isDoneStatus(board, other.status)) continue
    const dependencies = await Task.find({ _id: { $in: other.dependsOn } }).select("status").lean()
    if (dependencies.some((dependency) => !isDoneStatus(board, dependency.status))) continue
    for (const personId of peopleOnTask(other)) {
      if (personId === req.userId) continue
      await createNotification({
        userId: personId,
        sentBy: req.userId,
        title: "Ya puedes continuar",
        message: `Se terminó "${task.title}", así que "${other.title}" ya no espera a ninguna tarea.`,
        kind: "success",
        entityType: "task",
        entityId: other._id.toString(),
        req,
      })
    }
  }
}

export const afterMove = async (
  req: Request,
  board: IBoard,
  task: ITask,
  fromStatus: string,
  options: { automated?: boolean; message?: string } = {},
): Promise<ITask> => {
  const column = findColumn(board, task.status)
  let current = task
  await recordBoardActivity(req, {
    boardId: board._id.toString(),
    userId: req.userId,
    action: "task.moved",
    entityType: "task",
    entityId: task._id.toString(),
    message: options.message ?? `Movió la tarea "${task.title}" a "${column?.name ?? task.status}"`,
    metadata: { fromStatus, toStatus: task.status, priority: task.priority, ...(options.automated ? { automated: true } : {}) },
  })
  if (column?.isDoneColumn) {
    const result = await closeOpenSessions(task)
    if (result.closed) {
      current = result.task
      emitTask(req, current)
    }
    await notifyDependents(req, board, task)
  }
  return current
}

export const submitProblems = (board: IBoard, task: ITask): Array<{ code: "checklist" | "evidence" | "blocked"; message: string }> => {
  const problems: Array<{ code: "checklist" | "evidence" | "blocked"; message: string }> = []
  const pendingSteps = (task.checklist || []).filter((item) => !item.done).length
  if (pendingSteps > 0) {
    problems.push({ code: "checklist", message: pendingSteps === 1 ? "Falta 1 paso del checklist" : `Faltan ${pendingSteps} pasos del checklist` })
  }
  if (!task.evidence?.length && (task.evidenceHint?.trim() || boardAsksEvidence(board))) {
    problems.push({ code: "evidence", message: task.evidenceHint?.trim() ? `Falta la evidencia: ${task.evidenceHint.trim()}` : "Falta subir evidencia" })
  }
  if (task.blocked) problems.push({ code: "blocked", message: "La tarea está marcada como bloqueada" })
  return problems
}

export const reviewersOf = (board: IBoard): string[] => Array.from(new Set([board.owner.toString(), ...(board.supervisors || []).map(String)]))

export const userName = async (userId?: string) => {
  if (!userId) return "Alguien"
  const user = await User.findById(userId).select("name").lean()
  return user?.name ?? "Alguien"
}

export const markReviewRequested = async (task: ITask): Promise<ITask> => {
  const { task: fresh } = await closeOpenSessions(task)
  fresh.reviewStatus = "pending"
  fresh.reviewRequestedAt = new Date()
  fresh.reviewNote = undefined
  await fresh.save()
  return fresh
}
