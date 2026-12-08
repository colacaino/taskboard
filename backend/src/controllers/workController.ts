import type { Request, Response } from "express"
import mongoose from "mongoose"
import { Board, type IBoard } from "../models/Board"
import { Task, type BlockKind, type ITask } from "../models/Task"
import { recordBoardActivity } from "../utils/boardActivity"
import { createNotification } from "../utils/notifyUsers"
import {
  MAX_SESSION_MINUTES,
  afterMove,
  closeOpenSessions,
  emitTask,
  findColumn,
  isDoneStatus,
  moveProblem,
  openSessionOf,
  pauseOtherSessions,
  peopleOnTask,
  reviewersOf,
  setStatus,
  sortedColumns,
  userName,
} from "../utils/taskFlow"
import { runAutomations } from "../utils/automations"
import { canEditTasks, canUseBoard, userCanReviewTask } from "./taskController"

const BLOCK_KINDS: BlockKind[] = ["material", "dependency", "decision", "other"]
const BLOCK_LABEL: Record<BlockKind, string> = {
  material: "faltan materiales o recursos",
  dependency: "espera a otra persona o equipo",
  decision: "falta una decisión",
  other: "otro motivo",
}

type Loaded = { task: ITask; board: IBoard }

const loadForEdit = async (req: Request, res: Response): Promise<Loaded | null> => {
  const task = await Task.findById(req.params.id)
  if (!task) {
    res.status(404).json({ error: "Tarea no encontrada" })
    return null
  }
  const board = await Board.findById(task.board)
  if (!board || !canEditTasks(board, req.userId)) {
    res.status(403).json({ error: "No tienes permiso para trabajar en esta tarea" })
    return null
  }
  return { task, board }
}

const fail = (res: Response, status: number, error: string, code?: string) => {
  res.status(status).json(code ? { error, code } : { error })
}

const startTargetColumn = (board: IBoard, task: ITask) => {
  const columns = sortedColumns(board)
  if (columns[0]?.key !== task.status) return null
  const next = columns[1]
  return next && !next.isDoneColumn ? next : null
}

type StartResult = { status: number; error?: string; task?: ITask; paused?: Array<{ _id: string; title: string }> }

const startWork = async (req: Request, { task, board }: Loaded): Promise<StartResult> => {
  const userId = req.userId as string

  if (openSessionOf(task, userId)) {
    return { status: 200, task, paused: [] }
  }
  if (isDoneStatus(board, task.status)) return { status: 400, error: "Esta tarea ya está terminada. Muévela a otra columna si hay que retomarla." }
  if (task.reviewStatus === "pending") return { status: 400, error: "Esta tarea espera revisión. Podrás seguir cuando la aprueben o la devuelvan." }
  if (task.blocked) return { status: 400, error: `Esta tarea está bloqueada: ${task.blocked.reason}. Quita el bloqueo para empezar.` }

  if (task.dependsOn?.length) {
    const dependencies = await Task.find({ _id: { $in: task.dependsOn } }).select("status").lean()
    const pending = dependencies.filter((dependency) => !isDoneStatus(board, dependency.status)).length
    if (pending > 0) {
      return { status: 400, error: pending === 1 ? "Esta tarea está bloqueada por otra que aún no termina." : `Esta tarea está bloqueada por ${pending} tareas que aún no terminan.` }
    }
  }

  const target = startTargetColumn(board, task)
  const canMove = target ? (await moveProblem(board, task, target.key)) === null : false

  const paused = await pauseOtherSessions(req, userId, task._id.toString())
  const now = new Date()
  const userObjectId = new mongoose.Types.ObjectId(userId)
  const started = await Task.findOneAndUpdate(
    { _id: task._id, workSessions: { $not: { $elemMatch: { user: userObjectId, endedAt: null } } } },
    {
      $push: { workSessions: { _id: new mongoose.Types.ObjectId(), user: userObjectId, startedAt: now, endedAt: null, minutes: 0 } },
      $addToSet: { assignees: userObjectId },
    },
    { new: true },
  )

  if (!started) {
    const current = await Task.findById(task._id)
    return { status: 200, task: current ?? task, paused }
  }

  const fromStatus = started.status
  const firstStart = !started.startedAt
  if (firstStart) started.startedAt = now
  if (target && canMove) await setStatus(board, started, target.key)
  await started.save()
  emitTask(req, started)

  await recordBoardActivity(req, {
    boardId: board._id.toString(),
    userId,
    action: "task.timer.started",
    entityType: "timer",
    entityId: started._id.toString(),
    message: firstStart ? `Empezó la tarea "${started.title}"` : `Retomó la tarea "${started.title}"`,
    metadata: { taskId: started._id.toString(), firstStart },
  })

  let result: ITask = started
  if (fromStatus !== started.status) {
    result = await afterMove(req, board, started, fromStatus)
    await runAutomations(req, board, result, "task.moved", { fromColumn: fromStatus })
    result = (await Task.findById(started._id)) ?? result
  }

  return { status: 200, task: result, paused }
}

const pauseWork = async (req: Request, res: Response, { task, board }: Loaded): Promise<ITask | null> => {
  const userId = req.userId as string
  const { task: updated, closed } = await closeOpenSessions(task, userId)
  if (!closed) return updated
  emitTask(req, updated)
  await recordBoardActivity(req, {
    boardId: board._id.toString(),
    userId,
    action: "task.timer.stopped",
    entityType: "timer",
    entityId: updated._id.toString(),
    message: `Pausó el trabajo en "${updated.title}"`,
    metadata: { taskId: updated._id.toString(), timeSpent: updated.timeSpent || 0 },
  })
  return updated
}

export const startTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const loaded = await loadForEdit(req, res)
    if (!loaded) return
    const result = await startWork(req, loaded)
    if (result.error) return fail(res, result.status, result.error)
    res.status(200).json({ task: result.task, paused: result.paused ?? [] })
  } catch (error) {
    console.error("Error al empezar la tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const pauseTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const loaded = await loadForEdit(req, res)
    if (!loaded) return
    res.status(200).json(await pauseWork(req, res, loaded))
  } catch (error) {
    console.error("Error al pausar la tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const toggleTaskTimer = async (req: Request, res: Response): Promise<void> => {
  try {
    const loaded = await loadForEdit(req, res)
    if (!loaded) return
    if (openSessionOf(loaded.task, req.userId) || loaded.task.timerStartTime) {
      res.status(200).json(await pauseWork(req, res, loaded))
      return
    }
    const result = await startWork(req, loaded)
    if (result.error) return fail(res, result.status, result.error)
    res.status(200).json(result.task)
  } catch (error) {
    console.error("Error al alternar el cronómetro:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const takeTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const loaded = await loadForEdit(req, res)
    if (!loaded) return
    const { task, board } = loaded
    const userId = req.userId as string
    if (isDoneStatus(board, task.status)) return fail(res, 400, "Esta tarea ya está terminada.")

    const me = new mongoose.Types.ObjectId(userId)
    const taken = await Task.findOneAndUpdate(
      { _id: task._id, assignees: { $size: 0 } },
      { $set: { responsible: me, responsibleSince: new Date() }, $push: { assignees: me } },
      { new: true },
    )
    if (!taken) {
      const current = await Task.findById(task._id)
      const holder = current?.responsible?.toString() ?? current?.assignees[0]?.toString()
      if (holder === userId) {
        res.status(200).json(current)
        return
      }
      return fail(res, 409, `${await userName(holder)} ya tomó esta tarea.`, "TASK_TAKEN")
    }

    emitTask(req, taken)
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId,
      action: "task.responsible.changed",
      entityType: "task",
      entityId: taken._id.toString(),
      message: `Tomó la tarea "${taken.title}"`,
      metadata: { taskId: taken._id.toString(), to: userId, taken: true },
    })
    await runAutomations(req, board, taken, "task.assigned")
    res.status(200).json((await Task.findById(taken._id)) ?? taken)
  } catch (error) {
    console.error("Error al tomar la tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const blockTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const loaded = await loadForEdit(req, res)
    if (!loaded) return
    const { board } = loaded
    const userId = req.userId as string
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : ""
    const kind: BlockKind = BLOCK_KINDS.includes(req.body?.kind) ? req.body.kind : "other"
    if (!reason) return fail(res, 400, "Explica qué impide avanzar, para que alguien pueda ayudar.")
    if (reason.length > 500) return fail(res, 400, "El motivo admite hasta 500 caracteres.")
    if (isDoneStatus(board, loaded.task.status)) return fail(res, 400, "Una tarea terminada no se puede bloquear.")

    const participants = new Set([board.owner.toString(), ...board.members.map(String), ...(board.supervisors || []).map(String)])
    const helperId = typeof req.body?.helperId === "string" && participants.has(req.body.helperId) ? req.body.helperId : undefined

    const { task } = await closeOpenSessions(loaded.task)
    task.blocked = { kind, reason, since: new Date(), by: new mongoose.Types.ObjectId(userId), ...(helperId ? { helper: new mongoose.Types.ObjectId(helperId) } : {}) }
    await task.save()
    emitTask(req, task)
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId,
      action: "task.blocked",
      entityType: "task",
      entityId: task._id.toString(),
      message: `Marcó como bloqueada "${task.title}": ${reason}`,
      metadata: { taskId: task._id.toString(), kind },
    })

    const author = await userName(userId)
    const recipients = new Set(helperId ? [helperId] : reviewersOf(board))
    recipients.delete(userId)
    for (const recipient of recipients) {
      await createNotification({
        userId: recipient,
        sentBy: userId,
        title: helperId ? "Te pidieron ayuda con un bloqueo" : "Tarea bloqueada",
        message: `${author} marcó "${task.title}" como bloqueada (${BLOCK_LABEL[kind]}): ${reason.slice(0, 200)}`,
        kind: "warning",
        entityType: "task",
        entityId: task._id.toString(),
        req,
      })
    }
    res.status(200).json(task)
  } catch (error) {
    console.error("Error al bloquear la tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const unblockTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const loaded = await loadForEdit(req, res)
    if (!loaded) return
    const { task, board } = loaded
    const userId = req.userId as string
    if (!task.blocked) {
      res.status(200).json(task)
      return
    }
    const { kind, since } = task.blocked
    task.blocked = null
    await task.save()
    emitTask(req, task)
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId,
      action: "task.unblocked",
      entityType: "task",
      entityId: task._id.toString(),
      message: `Quitó el bloqueo de "${task.title}"`,
      metadata: { taskId: task._id.toString(), kind, hours: Math.round(((Date.now() - new Date(since).getTime()) / 3_600_000) * 10) / 10 },
    })
    const author = await userName(userId)
    for (const personId of peopleOnTask(task)) {
      if (personId === userId) continue
      await createNotification({
        userId: personId,
        sentBy: userId,
        title: "Ya puedes continuar",
        message: `${author} quitó el bloqueo de "${task.title}".`,
        kind: "success",
        entityType: "task",
        entityId: task._id.toString(),
        req,
      })
    }
    res.status(200).json(task)
  } catch (error) {
    console.error("Error al desbloquear la tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const adjustWorkSession = async (req: Request, res: Response): Promise<void> => {
  try {
    const loaded = await loadForEdit(req, res)
    if (!loaded) return
    const { task, board } = loaded
    const userId = req.userId as string
    const minutes = Number(req.body?.minutes)
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 300) : ""
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > MAX_SESSION_MINUTES) {
      return fail(res, 400, "Indica una duración entre 0 minutos y 24 horas.")
    }
    if (!reason) return fail(res, 400, "Explica por qué corriges este registro.")

    const session = task.workSessions.find((item) => item._id.toString() === req.params.sessionId)
    if (!session) return fail(res, 404, "Ese registro de trabajo ya no existe.")
    if (!session.endedAt) return fail(res, 400, "Pausa el trabajo antes de corregir el registro.")
    if (session.user.toString() !== userId && !userCanReviewTask(board, userId)) {
      return fail(res, 403, "Solo quien registró el tiempo, el dueño o un supervisor pueden corregirlo.")
    }

    const rounded = Math.round(minutes)
    const previous = session.minutes
    if (session.originalMinutes === undefined) session.originalMinutes = previous
    session.minutes = rounded
    session.adjustedBy = new mongoose.Types.ObjectId(userId)
    session.adjustedAt = new Date()
    session.adjustReason = reason
    task.timeSpent = Math.max(0, (task.timeSpent || 0) + rounded - previous)
    await task.save()
    emitTask(req, task)
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId,
      action: "task.session.adjusted",
      entityType: "timer",
      entityId: task._id.toString(),
      message: `Corrigió un registro de tiempo de "${task.title}" de ${previous} a ${rounded} min: ${reason}`,
      metadata: { taskId: task._id.toString(), sessionId: session._id.toString(), previous, minutes: rounded },
    })
    res.status(200).json(task)
  } catch (error) {
    console.error("Error al corregir el registro de tiempo:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getActiveSession = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.userId as string
    const me = new mongoose.Types.ObjectId(userId)
    const tasks = await Task.find({ workSessions: { $elemMatch: { user: me, endedAt: null } } })
      .select("title board status workSessions")
      .limit(5)
    for (const task of tasks) {
      const board = await Board.findById(task.board).select("name owner members observers supervisors columns")
      if (!board || !canUseBoard(board, userId)) continue
      const session = openSessionOf(task, userId)
      if (!session) continue
      res.status(200).json({
        taskId: task._id.toString(),
        title: task.title,
        boardId: board._id.toString(),
        boardName: board.name,
        column: findColumn(board, task.status)?.name ?? "",
        startedAt: session.startedAt,
      })
      return
    }
    res.status(200).json(null)
  } catch (error) {
    console.error("Error al consultar el trabajo activo:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
