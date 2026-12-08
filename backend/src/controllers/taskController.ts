import { PILOT_ENDED_MESSAGE } from "../utils/planLimits"
import { boardIsReadOnly } from "../utils/pilot"
import type { Request, Response } from "express"
import mongoose from "mongoose"
import { Task, type ITask } from "../models/Task"
import { Board, type IBoard } from "../models/Board"
import { User } from "../models/User"
import { recordBoardActivity } from "../utils/boardActivity"
import { runAutomations } from "../utils/automations"
import { createNotification } from "../utils/notifyUsers"
import { deleteStoredFiles, enforceStorageLimit, fileSha256, uploadedFileUrl } from "../utils/storage"
import { runEvidenceCheck } from "../utils/evidenceCheck"
import {
  afterMove,
  closeOpenSessions,
  columnNeedsEvidence,
  findColumn,
  markReviewRequested,
  moveProblem,
  peopleOnTask,
  reviewersOf,
  setStatus,
  submitProblems,
  userName,
} from "../utils/taskFlow"

const boardRoom = (boardId: string) => `board:${boardId}`

const emitBoardEvent = (req: Request, boardId: string, event: string, payload: unknown) => {
  req.io?.to(boardRoom(boardId)).emit(event, payload)
}

export const canUseBoard = (board: IBoard, userId?: string) => {
  if (!userId) return false
  const normalized = userId.toString()
  return (
    board.owner.toString() === normalized ||
    board.members.some((member) => member.toString() === normalized) ||
    board.observers.some((observer) => observer.toString() === normalized) ||
    (board.supervisors || []).some((supervisor) => supervisor.toString() === normalized)
  )
}

export const canEditTasks = (board: IBoard, userId?: string) => {
  if (!canUseBoard(board, userId)) return false
  const normalized = userId!.toString()
  const isObserverOnly =
    board.observers.some((observer) => observer.toString() === normalized) &&
    board.owner.toString() !== normalized &&
    !board.members.some((member) => member.toString() === normalized) &&
    !(board.supervisors || []).some((supervisor) => supervisor.toString() === normalized)
  return !isObserverOnly
}

const participantIds = (board: IBoard) => new Set([board.owner, ...board.members, ...(board.supervisors || [])].map((id) => id.toString()))

const sanitizeAssignees = (board: IBoard, raw: unknown): mongoose.Types.ObjectId[] => {
  if (!Array.isArray(raw)) return []
  const participants = participantIds(board)
  return Array.from(new Set(raw.map((id) => String(id))))
    .filter((id) => participants.has(id))
    .map((id) => new mongoose.Types.ObjectId(id))
}

const notifyNewAssignees = async (req: Request, task: ITask, boardName: string, newIds: string[]) => {
  const userId = req.userId
  const others = newIds.filter((id) => id !== String(userId))
  if (others.length === 0) return
  const assigner = await User.findById(userId).select("name").lean()
  await Promise.all(
    others.map((id) =>
      createNotification({
        userId: id,
        sentBy: userId,
        title: "Te asignaron una tarea",
        message: `${assigner?.name ?? "Alguien"} te asignó "${task.title}" en el tablero "${boardName}".`,
        kind: "info",
        entityType: "task",
        entityId: task._id.toString(),
        req,
      }),
    ),
  )
}

const applyResponsible = (board: IBoard, task: ITask, raw: unknown) => {
  if (raw === undefined) return
  if (raw === null || raw === "") {
    if (task.assignees.length) task.responsible = task.assignees[0]
    return
  }
  const id = String(raw)
  if (!participantIds(board).has(id)) return
  if (!task.assignees.some((assignee) => assignee.toString() === id)) task.assignees.push(new mongoose.Types.ObjectId(id))
  if (task.responsible?.toString() !== id) {
    task.responsible = new mongoose.Types.ObjectId(id)
    task.responsibleSince = new Date()
  }
}

const checklistSignature = (items: Array<{ label: string; done: boolean }> = []) => items.map((item) => `${item.done ? 1 : 0}:${item.label}`).join("\n")

const MAX_EVIDENCE_HINT = 300
const MAX_TASK_TITLE = 300
const MAX_TASK_DESCRIPTION = 20_000
const MAX_COMMENT = 5000
const MAX_COMMENTS_PER_TASK = 1000
const MAX_CHECKLIST_ITEMS = 200

const taskTextError = (title: unknown, description: unknown): string | null => {
  if (typeof title === "string" && title.trim().length > MAX_TASK_TITLE) return `El título admite hasta ${MAX_TASK_TITLE} caracteres.`
  if (typeof description === "string" && description.length > MAX_TASK_DESCRIPTION) return `La descripción admite hasta ${MAX_TASK_DESCRIPTION} caracteres.`
  return null
}

const sanitizeTags = (raw: unknown): string[] =>
  Array.isArray(raw)
    ? raw.map((tag) => String(tag).trim().slice(0, 40)).filter(Boolean).slice(0, 20)
    : []

const normalizeChecklist = (raw?: any[]) => {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item) => item && item.label)
    .slice(0, MAX_CHECKLIST_ITEMS)
    .map((item) => ({
      _id: mongoose.isValidObjectId(item._id) ? new mongoose.Types.ObjectId(item._id) : new mongoose.Types.ObjectId(),
      label: String(item.label).slice(0, 200),
      done: Boolean(item.done),
    }))
}

const getColumnOrDefault = (board: IBoard, status?: string): string => {
  if (status) {
    const column = board.columns.find((col) => col.key === status || col._id.toString() === status)
    if (column) return column.key
  }
  const sorted = [...board.columns].sort((a, b) => a.order - b.order)
  return sorted[0]?.key || "todo"
}

export const getMyTasks = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.userId

    if (!userId) {
      res.status(401).json({ error: "No autorizado" })
      return
    }

    const boards = await Board.find({
      $or: [{ owner: userId }, { members: userId }, { observers: userId }, { supervisors: userId }],
    })
      .select("owner supervisors")
      .lean()
    const boardIds = boards.map((board) => board._id)
    const reviewBoardIds = boards
      .filter((board) => board.owner.toString() === userId || (board.supervisors || []).some((supervisor) => supervisor.toString() === userId))
      .map((board) => board._id)

    const tasks = await Task.find({
      board: { $in: boardIds },
      $or: [{ assignees: userId }, { createdBy: userId }, { board: { $in: reviewBoardIds }, reviewStatus: "pending" }],
    })
      .populate("board", "name columns owner supervisors boardType requireApprovalToClose")
      .populate("assignees", "name email")
      .sort({ updatedAt: -1 })

    res.status(200).json(tasks)
  } catch (error) {
    console.error("Error al obtener mis tareas:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const task = await Task.findById(req.params.id)
    if (!task) {
      res.status(404).json({ error: "Esta tarea ya no existe" })
      return
    }
    const board = await Board.findById(task.board)
    if (!board || !canUseBoard(board, req.userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }
    res.status(200).json(task)
  } catch (error) {
    console.error("Error al obtener la tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getBoardTasks = async (req: Request, res: Response): Promise<void> => {
  try {
    const { boardId } = req.params
    const userId = req.userId

    const board = await Board.findById(boardId)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!canUseBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const tasks = await Task.find({ board: boardId }).sort({ status: 1, order: 1, createdAt: -1 })

    res.status(200).json(tasks)
  } catch (error) {
    console.error("Error al obtener tareas:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const createTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const { boardId } = req.params
    const { title, description, priority, status, dueDate, tags, assignees, checklist } = req.body
    const userId = req.userId

    if (typeof title !== "string" || !title.trim()) {
      res.status(400).json({ error: "El título es requerido" })
      return
    }
    const textError = taskTextError(title, description)
    if (textError) {
      res.status(400).json({ error: textError })
      return
    }

    const board = await Board.findById(boardId)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!canEditTasks(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const columnKey = getColumnOrDefault(board, status)

    const targetColumn = findColumn(board, columnKey)
    if (columnNeedsEvidence(board, targetColumn)) {
      res.status(400).json({ error: `"${targetColumn?.name}" pide evidencia. Crea la tarea en otra columna, sube la evidencia y luego muévela.` })
      return
    }
    if (targetColumn?.isDoneColumn && board.requireApprovalToClose) {
      res.status(400).json({ error: "En este tablero una tarea se cierra cuando está aprobada. Créala en otra columna." })
      return
    }
    const order = await Task.countDocuments({ board: boardId, status: columnKey })

    const task = new Task({
      title: title.trim(),
      description: typeof description === "string" ? description : "",
      priority: priority || "medium",
      status: columnKey,
      board: boardId,
      createdBy: userId,
      order,
      dueDate: dueDate ? new Date(dueDate) : undefined,
      tags: sanitizeTags(tags),
      assignees: sanitizeAssignees(board, assignees),
      checklist: normalizeChecklist(checklist),
      timeEstimate: typeof req.body.timeEstimate === "number" && req.body.timeEstimate >= 0 ? req.body.timeEstimate : 0,
      evidenceHint: typeof req.body.evidenceHint === "string" ? req.body.evidenceHint.trim().slice(0, MAX_EVIDENCE_HINT) : "",
      completedAt: targetColumn?.isDoneColumn ? new Date() : null,
    })
    applyResponsible(board, task, req.body.responsible)

    await task.save()
    emitBoardEvent(req, boardId, "task:created", task)
    await recordBoardActivity(req, {
      boardId,
      userId,
      action: "task.created",
      entityType: "task",
      entityId: task._id.toString(),
      message: `Creó la tarea "${task.title}"`,
      metadata: { status: task.status, priority: task.priority },
    })

    await notifyNewAssignees(req, task, board.name, task.assignees.map(String))

    res.status(201).json(task)
  } catch (error) {
    console.error("Error al crear tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const updateTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { title, description, status, priority, dueDate, tags, assignees, checklist, order } = req.body
    const userId = req.userId

    if (title !== undefined && typeof title !== "string") {
      res.status(400).json({ error: "El título no es válido" })
      return
    }
    const textError = taskTextError(title, description)
    if (textError) {
      res.status(400).json({ error: textError })
      return
    }

    const foundTask = await Task.findById(id)
    if (!foundTask) {
      res.status(404).json({ error: "Tarea no encontrada" })
      return
    }
    let task: ITask = foundTask

    const board = await Board.findById(task.board)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!canEditTasks(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const previousStatus = task.status
    const previousTitle = task.title
    const previousDescription = task.description
    const previousAssignees = new Set(task.assignees.map(String))
    const previousResponsible = task.responsible?.toString() ?? task.assignees[0]?.toString()
    const previousChecklist = checklistSignature(task.checklist)

    if (title) task.title = title
    if (typeof description === "string") task.description = description
    if (priority) task.priority = priority
    if (dueDate) task.dueDate = new Date(dueDate)
    else if (dueDate === "" || dueDate === null) task.dueDate = undefined
    if (typeof req.body.timeEstimate === "number" && req.body.timeEstimate >= 0) task.timeEstimate = req.body.timeEstimate
    if (Array.isArray(tags)) task.tags = sanitizeTags(tags)
    if (Array.isArray(assignees)) task.assignees = sanitizeAssignees(board, assignees)
    if (checklist) task.checklist = normalizeChecklist(checklist) as any
    if (typeof req.body.evidenceHint === "string") task.evidenceHint = req.body.evidenceHint.trim().slice(0, MAX_EVIDENCE_HINT)
    applyResponsible(board, task, req.body.responsible)

    const criticalFieldChanged =
      (title && title !== previousTitle) ||
      (typeof description === "string" && description.trim() !== (previousDescription ?? "").trim()) ||
      (checklist && checklistSignature(task.checklist) !== previousChecklist)
    const approvalReset = task.reviewStatus === "approved" && Boolean(criticalFieldChanged)
    if (approvalReset) {
      task.reviewStatus = "none"
      task.reviewedBy = undefined
      task.reviewedAt = undefined
    }

    if (typeof order === "number") {
      task.order = order
    }

    if (status) {
      const newColumnKey = getColumnOrDefault(board, status)
      if (task.status !== newColumnKey) {
        const problem = await moveProblem(board, task, newColumnKey)
        if (problem) {
          res.status(400).json({ error: problem, code: "MOVE_BLOCKED" })
          return
        }
        await setStatus(board, task, newColumnKey)
      }
    }

    await task.save()
    const removedAssignees = [...previousAssignees].filter((id) => !task.assignees.some((assignee) => assignee.toString() === id))
    for (const removedId of removedAssignees) {
      const result = await closeOpenSessions(task, removedId)
      if (result.closed) task = result.task
    }
    emitBoardEvent(req, task.board.toString(), "task:updated", task)

    const moved = previousStatus !== task.status
    if (moved) {
      task = await afterMove(req, board, task, previousStatus)
    } else {
      await recordBoardActivity(req, {
        boardId: task.board.toString(),
        userId,
        action: "task.updated",
        entityType: "task",
        entityId: task._id.toString(),
        message: `Actualizó la tarea "${task.title}"`,
        metadata: { fromStatus: previousStatus, toStatus: task.status, priority: task.priority },
      })
    }

    if (approvalReset) {
      await recordBoardActivity(req, {
        boardId: task.board.toString(),
        userId,
        action: "task.review.reset",
        entityType: "task",
        entityId: task._id.toString(),
        message: `Cambió "${task.title}" después de aprobada, así que la aprobación se anuló`,
        metadata: { taskId: task._id.toString() },
      })
    }

    const newResponsible = task.responsible?.toString()
    if (newResponsible && previousResponsible && newResponsible !== previousResponsible) {
      const [fromName, toName] = await Promise.all([userName(previousResponsible), userName(newResponsible)])
      await recordBoardActivity(req, {
        boardId: task.board.toString(),
        userId,
        action: "task.responsible.changed",
        entityType: "task",
        entityId: task._id.toString(),
        message: `Pasó "${task.title}" de ${fromName} a ${toName}`,
        metadata: { taskId: task._id.toString(), from: previousResponsible, to: newResponsible },
      })
      if (newResponsible !== userId && previousAssignees.has(newResponsible)) {
        await createNotification({
          userId: newResponsible,
          sentBy: userId,
          title: "Ahora respondes por una tarea",
          message: `${await userName(userId)} te dejó como responsable de "${task.title}" en el tablero "${board.name}". Antes la llevaba ${fromName}.`,
          kind: "info",
          entityType: "task",
          entityId: task._id.toString(),
          req,
        })
      }
    }

    if (moved) {
      await runAutomations(req, board, task, "task.moved", { fromColumn: previousStatus })
    }
    const addedAssignees = task.assignees.map(String).filter((id) => !previousAssignees.has(id))
    if (addedAssignees.length > 0) {
      await notifyNewAssignees(req, task, board.name, addedAssignees)
      await runAutomations(req, board, task, "task.assigned")
    }

    res.status(200).json((await Task.findById(task._id)) ?? task)
  } catch (error) {
    console.error("Error al actualizar tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const deleteTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const task = await Task.findById(id)
    if (!task) {
      res.status(404).json({ error: "Tarea no encontrada" })
      return
    }

    const board = await Board.findById(task.board)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!canEditTasks(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    if ((task.evidence?.length || task.reviewStatus === "approved") && !userCanReviewTask(board, userId)) {
      res.status(403).json({ error: "Solo el dueño o un supervisor pueden eliminar una tarea con evidencia o aprobada" })
      return
    }

    await Task.findByIdAndDelete(id)
    await deleteStoredFiles([...(task.evidence || []), ...(task.attachments || [])].map((file) => file.url))
    emitBoardEvent(req, board._id.toString(), "task:deleted", { taskId: id })

    const waiting = await Task.find({ board: board._id, dependsOn: task._id })
    for (const other of waiting) {
      other.dependsOn = other.dependsOn.filter((dep) => dep.toString() !== id)
      await other.save()
      emitBoardEvent(req, board._id.toString(), "task:updated", other)
    }
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId,
      action: "task.deleted",
      entityType: "task",
      entityId: id,
      message: `Eliminó la tarea "${task.title}"`,
    })

    res.status(200).json({ message: "Tarea eliminada exitosamente" })
  } catch (error) {
    console.error("Error al eliminar tarea:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const reorderTasks = async (req: Request, res: Response): Promise<void> => {
  try {
    const { boardId, columnKey, orderedIds } = req.body as { boardId: string; columnKey: string; orderedIds: string[] }
    const userId = req.userId

    if (!boardId || !columnKey || !Array.isArray(orderedIds)) {
      res.status(400).json({ error: "Datos incompletos para reordenar" })
      return
    }

    const board = await Board.findById(boardId)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!canEditTasks(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    if (await boardIsReadOnly(board._id)) {
      res.status(403).json({ error: PILOT_ENDED_MESSAGE, code: "PILOT_ENDED" })
      return
    }

    const column = board.columns.find((col) => col.key === columnKey || col._id.toString() === columnKey)
    if (!column) {
      res.status(400).json({ error: "La columna indicada no existe en este tablero" })
      return
    }

    const sanitizedIds = orderedIds.map((id) => String(id).trim()).filter((id) => id.length > 0)
    const uniqueIds = Array.from(new Set(sanitizedIds))
    if (uniqueIds.length !== orderedIds.length) {
      res.status(400).json({ error: "Hay tareas repetidas en el orden enviado" })
      return
    }

    if (uniqueIds.length > 0) {
      const validTasks = await Task.find({ _id: { $in: uniqueIds }, board: boardId })
      if (validTasks.length !== uniqueIds.length) {
        res.status(400).json({ error: "Hay tareas invalidas o que no pertenecen al tablero" })
        return
      }

      const arriving = validTasks.filter((task) => task.status !== column.key)
      for (const task of arriving) {
        const problem = await moveProblem(board, task, column.key)
        if (problem) {
          res.status(400).json({ error: `"${task.title}": ${problem}`, code: "MOVE_BLOCKED" })
          return
        }
      }

      await Task.bulkWrite(
        uniqueIds.map((taskId, index) => ({
          updateOne: {
            filter: { _id: taskId, board: boardId },
            update: { $set: { order: index } },
          },
        })),
      )

      for (const task of arriving) {
        const fromStatus = task.status
        const fresh = await Task.findById(task._id)
        if (!fresh) continue
        fresh.status = column.key
        fresh.completedAt = column.isDoneColumn ? new Date() : null
        await fresh.save()
        const moved = await afterMove(req, board, fresh, fromStatus)
        await runAutomations(req, board, moved, "task.moved", { fromColumn: fromStatus })
      }
    }

    emitBoardEvent(req, boardId, "tasks:reordered", { boardId, columnKey: column.key, orderedIds: uniqueIds })
    await recordBoardActivity(req, {
      boardId,
      userId,
      action: "task.reordered",
      entityType: "task",
      message: `Reordenó ${uniqueIds.length} tarea(s) en la columna "${column.name}"`,
      metadata: { columnKey: column.key, orderedIds: uniqueIds },
    })

    res.status(200).json({ message: "Orden actualizado" })
  } catch (error) {
    console.error("Error al reordenar tareas:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

const readCapture = (body: Record<string, unknown>) => {
  const source = body.source === "camera" || body.source === "gallery" ? body.source : "upload"
  const number = (value: unknown, min: number, max: number) => {
    const n = typeof value === "string" ? Number(value) : value
    return typeof n === "number" && Number.isFinite(n) && n >= min && n <= max ? n : undefined
  }
  const latitude = number(body.latitude, -90, 90)
  const longitude = number(body.longitude, -180, 180)
  const hasPlace = latitude !== undefined && longitude !== undefined
  const takenAt = typeof body.takenAt === "string" ? new Date(body.takenAt) : undefined
  const validTime = takenAt && !Number.isNaN(takenAt.getTime()) && takenAt.getTime() <= Date.now() + 5 * 60_000 && takenAt.getTime() > Date.now() - 365 * 86_400_000
  if (source === "upload" && !hasPlace && !validTime) return undefined
  return {
    source,
    ...(validTime ? { takenAt } : {}),
    ...(hasPlace ? { latitude, longitude, accuracy: number(body.accuracy, 0, 100_000), ...(body.mocked === "true" || body.mocked === true ? { mocked: true } : {}) } : {}),
  }
}

export const uploadTaskEvidence = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { description } = req.body
    const userId = req.userId
    const file = (req as Request & { file?: Express.Multer.File }).file

    const task = await Task.findById(id)
    if (!task) {
      res.status(404).json({ error: "Tarea no encontrada" })
      return
    }

    const board = await Board.findById(task.board)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!canEditTasks(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    if (!file) {
      res.status(400).json({ error: "Debes adjuntar un archivo de evidencia" })
      return
    }

    const clientId = typeof req.body?.clientId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(req.body.clientId) ? req.body.clientId : undefined
    const existing = clientId ? task.evidence.find((item) => item.clientId === clientId) : undefined
    if (existing) {
      await deleteStoredFiles([uploadedFileUrl(file)])
      res.status(200).json({ task, evidence: existing, duplicate: true })
      return
    }

    const storageError = await enforceStorageLimit(board, file)
    if (storageError) {
      res.status(403).json({ error: storageError, code: "PLAN_LIMIT" })
      return
    }

    const evidence = {
      _id: new mongoose.Types.ObjectId(),
      name: file.originalname,
      url: uploadedFileUrl(file),
      description: description?.trim() || undefined,
      mimeType: file.mimetype,
      size: file.size,
      uploadedBy: userId as any,
      createdAt: new Date(),
      kind: "evidence" as const,
      capture: readCapture(req.body ?? {}),
      sha256: await fileSha256(uploadedFileUrl(file)),
      clientId,
    }

    task.evidence.push(evidence as any)
    const approvalReset = task.reviewStatus === "approved"
    if (approvalReset) {
      task.reviewStatus = "none"
      task.reviewedBy = undefined
      task.reviewedAt = undefined
    }
    await task.save()
    emitBoardEvent(req, task.board.toString(), "task:updated", task)
    await recordBoardActivity(req, {
      boardId: task.board.toString(),
      userId,
      action: "task.evidence.uploaded",
      entityType: "file",
      entityId: evidence._id.toString(),
      message: `Subió evidencia en la tarea "${task.title}"`,
      metadata: { taskId: task._id.toString(), fileName: evidence.name },
    })
    if (approvalReset) {
      await recordBoardActivity(req, {
        boardId: task.board.toString(),
        userId,
        action: "task.review.reset",
        entityType: "task",
        entityId: task._id.toString(),
        message: `Agregó evidencia a "${task.title}" después de aprobada, así que la aprobación se anuló`,
        metadata: { taskId: task._id.toString() },
      })
    }

    res.status(201).json({ task, evidence })
  } catch (error) {
    console.error("Error al subir evidencia:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const uploadTaskAttachment = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId
    const file = (req as Request & { file?: Express.Multer.File }).file

    const task = await Task.findById(id)
    if (!task) {
      res.status(404).json({ error: "Tarea no encontrada" })
      return
    }

    const board = await Board.findById(task.board)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!canEditTasks(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    if (!file) {
      res.status(400).json({ error: "Debes adjuntar un archivo" })
      return
    }

    const storageError = await enforceStorageLimit(board, file)
    if (storageError) {
      res.status(403).json({ error: storageError, code: "PLAN_LIMIT" })
      return
    }

    const attachment = {
      _id: new mongoose.Types.ObjectId(),
      name: file.originalname,
      url: uploadedFileUrl(file),
      mimeType: file.mimetype,
      size: file.size,
      uploadedBy: userId as any,
      createdAt: new Date(),
      kind: "support" as const,
    }

    task.attachments.push(attachment as any)
    await task.save()
    emitBoardEvent(req, task.board.toString(), "task:updated", task)
    await recordBoardActivity(req, {
      boardId: task.board.toString(),
      userId,
      action: "task.attachment.uploaded",
      entityType: "file",
      entityId: attachment._id.toString(),
      message: `Adjuntó un archivo en la tarea "${task.title}"`,
      metadata: { taskId: task._id.toString(), fileName: attachment.name },
    })

    res.status(201).json({ task, attachment })
  } catch (error) {
    console.error("Error al subir archivo adjunto:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const addTaskComment = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { text } = req.body
    const userId = req.userId

    if (typeof text !== "string" || !text.trim()) {
      res.status(400).json({ error: "El comentario no puede estar vacío" })
      return
    }
    if (text.trim().length > MAX_COMMENT) {
      res.status(400).json({ error: `El comentario admite hasta ${MAX_COMMENT} caracteres.` })
      return
    }

    const task = await Task.findById(id)
    if (!task) {
      res.status(404).json({ error: "Tarea no encontrada" })
      return
    }

    const board = await Board.findById(task.board)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!canUseBoard(board, userId)) {
      res.status(403).json({ error: "No tienes permiso para comentar en esta tarea" })
      return
    }

    const comment = {
      _id: new mongoose.Types.ObjectId(),
      author: userId,
      text: text.trim(),
      createdAt: new Date(),
    }

    task.comments = task.comments || []
    if (task.comments.length >= MAX_COMMENTS_PER_TASK) {
      res.status(400).json({ error: "Esta tarea llegó al máximo de comentarios." })
      return
    }
    task.comments.push(comment as any)

    await task.save()
    emitBoardEvent(req, task.board.toString(), "task:updated", task)

    await recordBoardActivity(req, {
      boardId: task.board.toString(),
      userId,
      action: "task.comment.added",
      entityType: "task",
      entityId: comment._id.toString(),
      message: `Comentó en la tarea "${task.title}"`,
      metadata: { taskId: task._id.toString(), type: "comment" },
    })

    const author = await User.findById(userId).select("name").lean()
    const recipients = new Set([...(task.assignees || []).map(String), task.createdBy.toString()])
    for (const assigneeId of recipients) {
      if (assigneeId.toString() === userId) continue
      await createNotification({
        userId: assigneeId.toString(),
        sentBy: userId,
        title: "Nuevo comentario",
        message: `${author?.name ?? "Alguien"} comentó en "${task.title}": ${comment.text.slice(0, 120)}`,
        kind: "info",
        entityType: "task",
        entityId: task._id.toString(),
        req,
      })
    }

    res.status(201).json(task)
  } catch (error) {
    console.error("Error al agregar comentario:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const deleteTaskComment = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id, commentId } = req.params
    const userId = req.userId

    const task = await Task.findById(id)
    if (!task) {
      res.status(404).json({ error: "Tarea no encontrada" })
      return
    }

    const board = await Board.findById(task.board)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    task.comments = task.comments || []
    const commentIndex = task.comments.findIndex((c: any) => c._id.toString() === commentId)

    if (commentIndex === -1) {
      res.status(404).json({ error: "Comentario no encontrado" })
      return
    }

    const comment = task.comments[commentIndex]

    if (!canUseBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const isAuthor = comment.author.toString() === userId
    const isManager = board.owner.toString() === userId ||
      (board.columnManagers && board.columnManagers.some((m) => m.toString() === userId))

    if (!isAuthor && !isManager) {
      res.status(403).json({ error: "No tienes permiso para eliminar este comentario" })
      return
    }

    task.comments.splice(commentIndex, 1)
    await task.save()

    emitBoardEvent(req, task.board.toString(), "task:updated", task)

    res.status(200).json(task)
  } catch (error) {
    console.error("Error al eliminar comentario:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getTaskComments = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const parsedLimit = Number(req.query.limit)
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(Math.floor(parsedLimit), 1), 50)
      : 20
    const before = typeof req.query.before === "string" ? req.query.before : undefined

    const task = await Task.findById(id)
    if (!task) { res.status(404).json({ error: "Tarea no encontrada" }); return }

    const board = await Board.findById(task.board)
    if (!board || !canUseBoard(board, userId)) {
      res.status(403).json({ error: "No tienes permiso para ver esta tarea" })
      return
    }

    const allComments = [...(task.comments || [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )

    const startIndex = before
      ? allComments.findIndex((c) => c._id.toString() === before) + 1
      : 0

    const page = allComments.slice(startIndex, startIndex + limit)
    const hasMore = startIndex + limit < allComments.length
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null

    res.status(200).json({
      data: page,
      total: allComments.length,
      hasMore,
      nextCursor,
    })
  } catch (error) {
    console.error("Error al obtener comentarios:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const userCanReviewTask = (board: IBoard, userId?: string): boolean => {
  if (!userId) return false
  const normalized = userId.toString()
  return (
    board.owner.toString() === normalized ||
    (board.supervisors || []).some((supervisor) => supervisor.toString() === normalized)
  )
}

export const requestTaskReview = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const found = await Task.findById(id)
    if (!found) { res.status(404).json({ error: "Tarea no encontrada" }); return }

    const board = await Board.findById(found.board)
    if (!board || !canEditTasks(board, userId)) {
      res.status(403).json({ error: "No tienes permiso" })
      return
    }

    if (found.reviewStatus === "pending") {
      res.status(200).json(found)
      return
    }
    if (found.reviewStatus === "approved") {
      res.status(400).json({ error: "Esta tarea ya está aprobada. Si cambió el trabajo, edítala y vuelve a enviarla." })
      return
    }

    const problems = submitProblems(board, found)
    if (problems.length) {
      res.status(400).json({
        error: `Aún no se puede enviar a revisión. ${problems.map((problem) => problem.message).join(". ")}.`,
        code: "REVIEW_INCOMPLETE",
        missing: problems,
      })
      return
    }

    const task = await markReviewRequested(found)
    emitBoardEvent(req, task.board.toString(), "task:updated", task)
    await recordBoardActivity(req, {
      boardId: task.board.toString(),
      userId,
      action: "task.review.requested",
      entityType: "task",
      entityId: task._id.toString(),
      message: `Envió a revisión la tarea "${task.title}"`,
      metadata: { taskId: task._id.toString() },
    })

    const reviewers = reviewersOf(board).filter((reviewer) => reviewer !== String(userId))
    if (reviewers.length) {
      const [check, requester] = await Promise.all([runEvidenceCheck(board, task), userName(userId)])
      await Promise.all(
        reviewers.map((reviewer) =>
          createNotification({
            userId: reviewer,
            sentBy: userId,
            title: check.verdict === "alert" ? "Revisión pendiente con alertas" : "Revisión pendiente",
            message: `${requester} pidió revisión de "${task.title}". Pre-revisión: ${check.headline}`,
            kind: check.verdict === "alert" ? "warning" : "info",
            entityType: "task",
            entityId: task._id.toString(),
            req,
          }),
        ),
      )
    }

    res.status(200).json(task)
  } catch (error) {
    console.error("Error al enviar a revisión:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

const notifyDecision = async (req: Request, task: ITask, title: string, message: string, kind: "success" | "warning") => {
  const recipients = new Set([...peopleOnTask(task), task.createdBy.toString()])
  recipients.delete(String(req.userId))
  for (const recipient of recipients) {
    await createNotification({ userId: recipient, sentBy: req.userId, title, message, kind, entityType: "task", entityId: task._id.toString(), req })
  }
}

export const approveTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const found = await Task.findById(id)
    if (!found) { res.status(404).json({ error: "Tarea no encontrada" }); return }

    const board = await Board.findById(found.board)
    if (!board || !userCanReviewTask(board, userId)) {
      res.status(403).json({ error: "Solo supervisores o dueños pueden aprobar tareas" })
      return
    }
    if (found.reviewStatus === "approved") {
      res.status(200).json(found)
      return
    }

    const { task } = await closeOpenSessions(found)
    task.reviewStatus = "approved"
    task.reviewedBy = new mongoose.Types.ObjectId(userId)
    task.reviewedAt = new Date()
    task.reviewNote = undefined
    await task.save()
    emitBoardEvent(req, task.board.toString(), "task:updated", task)
    await recordBoardActivity(req, {
      boardId: task.board.toString(),
      userId,
      action: "task.review.approved",
      entityType: "task",
      entityId: task._id.toString(),
      message: `Aprobó la tarea "${task.title}"`,
      metadata: { taskId: task._id.toString() },
    })

    await notifyDecision(req, task, "Tarea aprobada", `${await userName(userId)} aprobó "${task.title}".`, "success")
    await runAutomations(req, board, task, "task.approved")

    res.status(200).json((await Task.findById(task._id)) ?? task)
  } catch (error) {
    console.error("Error al aprobar:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const rejectTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 1000) : ""

    const found = await Task.findById(id)
    if (!found) { res.status(404).json({ error: "Tarea no encontrada" }); return }

    const board = await Board.findById(found.board)
    if (!board || !userCanReviewTask(board, userId)) {
      res.status(403).json({ error: "Solo supervisores o dueños pueden rechazar tareas" })
      return
    }

    const { task } = await closeOpenSessions(found)
    task.reviewStatus = "rejected"
    task.reviewedBy = new mongoose.Types.ObjectId(userId)
    task.reviewedAt = new Date()
    task.reviewNote = reason || undefined
    if (reason && (task.comments?.length ?? 0) < MAX_COMMENTS_PER_TASK) {
      task.comments.push({ _id: new mongoose.Types.ObjectId(), author: userId, text: `Devuelta para corregir: ${reason}`, createdAt: new Date() } as any)
    }
    await task.save()
    emitBoardEvent(req, task.board.toString(), "task:updated", task)
    await recordBoardActivity(req, {
      boardId: task.board.toString(),
      userId,
      action: "task.review.rejected",
      entityType: "task",
      entityId: task._id.toString(),
      message: reason ? `Devolvió la tarea "${task.title}": ${reason.slice(0, 200)}` : `Devolvió la tarea "${task.title}"`,
      metadata: { taskId: task._id.toString() },
    })

    const reviewer = await userName(userId)
    await notifyDecision(
      req,
      task,
      "Tarea devuelta para corregir",
      reason ? `${reviewer} devolvió "${task.title}": ${reason.slice(0, 200)}` : `${reviewer} devolvió "${task.title}". Revisa qué hay que corregir.`,
      "warning",
    )

    res.status(200).json(task)
  } catch (error) {
    console.error("Error al rechazar:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const addTaskDependency = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { dependsOnId } = req.body
    const userId = req.userId
    if (!mongoose.isValidObjectId(dependsOnId)) { res.status(400).json({ error: "dependsOnId inválido" }); return }
    if (id === dependsOnId) { res.status(400).json({ error: "Una tarea no puede depender de sí misma" }); return }

    const task = await Task.findById(id)
    if (!task) { res.status(404).json({ error: "Tarea no encontrada" }); return }
    const board = await Board.findById(task.board)
    if (!board || !canEditTasks(board, userId)) {
      res.status(403).json({ error: "Sin permiso" }); return
    }

    const dependency = await Task.findOne({ _id: dependsOnId, board: task.board }).select("_id")
    if (!dependency) { res.status(400).json({ error: "La dependencia debe ser una tarea del mismo tablero" }); return }

    const boardTasks = await Task.find({ board: task.board }).select("_id dependsOn").lean()
    const graph = new Map(boardTasks.map((item) => [item._id.toString(), (item.dependsOn ?? []).map((dep) => dep.toString())]))
    const pending = [dependsOnId as string]
    const seen = new Set<string>()
    while (pending.length) {
      const current = pending.pop() as string
      if (current === id) {
        res.status(400).json({ error: "Esa tarea ya depende de esta. Se formaría un ciclo y ninguna de las dos podría avanzar." })
        return
      }
      if (seen.has(current)) continue
      seen.add(current)
      pending.push(...(graph.get(current) ?? []))
    }

    const alreadyDep = (task.dependsOn ?? []).some((d) => d.toString() === dependsOnId)
    if (!alreadyDep) {
      task.dependsOn = task.dependsOn ?? []
      task.dependsOn.push(new mongoose.Types.ObjectId(dependsOnId))
      await task.save()
      emitBoardEvent(req, task.board.toString(), "task:updated", task)
    }
    res.status(200).json(task)
  } catch (error) {
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const removeTaskDependency = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id, dependencyId } = req.params
    const userId = req.userId

    const task = await Task.findById(id)
    if (!task) { res.status(404).json({ error: "Tarea no encontrada" }); return }
    const board = await Board.findById(task.board)
    if (!board || !canEditTasks(board, userId)) {
      res.status(403).json({ error: "Sin permiso" }); return
    }

    task.dependsOn = (task.dependsOn ?? []).filter((d) => d.toString() !== dependencyId) as any
    await task.save()
    emitBoardEvent(req, task.board.toString(), "task:updated", task)
    res.status(200).json(task)
  } catch (error) {
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
