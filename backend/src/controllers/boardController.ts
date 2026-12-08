import type { Request, Response } from "express"
import bcrypt from "bcryptjs"
import crypto from "crypto"
import mongoose from "mongoose"
import { Board, type IBoard } from "../models/Board"
import { BoardActivity } from "../models/BoardActivity"
import { ChatMessage } from "../models/ChatMessage"
import { Task } from "../models/Task"
import { deleteWhiteboards, refreshWhiteboardAccess } from "../utils/whiteboard"
import { recordBoardActivity } from "../utils/boardActivity"
import { getTemplateColumns } from "../constants/boardTemplates"
import { deleteStoredFiles, enforceStorageLimit, uploadedFileUrl } from "../utils/storage"
import { Workspace } from "../models/Workspace"
import { WorkspaceMember } from "../models/WorkspaceMember"
import { checkAutomationLimit, checkBoardLimit } from "../utils/planLimits"
import { closeOpenSessions } from "../utils/taskFlow"
import { createNotification } from "../utils/notifyUsers"
import { User } from "../models/User"

const AUTOMATION_TRIGGERS = ["task.moved", "task.approved", "task.assigned"]
const AUTOMATION_ACTIONS = ["request_review", "move_task", "notify_assignees", "record_activity"]
const MAX_BOARD_NAME = 120
const MAX_BOARD_DESCRIPTION = 2000
const MAX_BOARDS_WITHOUT_WORKSPACE = 50

const refId = (value: unknown): string =>
  String(value && typeof value === "object" && "_id" in value ? (value as { _id: unknown })._id : value)

const userCanAccessBoard = (board: IBoard, userId?: string): boolean => {
  if (!userId) return false
  const normalized = userId.toString()

  return (
    refId(board.owner) === normalized ||
    board.members.some((member) => refId(member) === normalized) ||
    board.observers.some((observer) => refId(observer) === normalized) ||
    (board.supervisors || []).some((supervisor) => refId(supervisor) === normalized)
  )
}

const userCanManageBoard = (board: IBoard, userId?: string): boolean => {
  if (!userId) return false
  const isOwner = board.owner.toString() === userId.toString()
  const isSupervisor = (board.supervisors || []).some((supervisor) => refId(supervisor) === userId.toString())
  return isOwner || isSupervisor
}

const userCanEditColumns = (board: IBoard, userId?: string): boolean => {
  if (!userId) return false
  if (userCanManageBoard(board, userId)) return true
  return (board.columnManagers || []).some((manager) => manager.toString() === userId.toString())
}

const ensureBoardColumns = async (board: IBoard, template?: string): Promise<void> => {
  if (!board.columns || board.columns.length === 0) {
    const templateCols = getTemplateColumns(template)
    board.columns = templateCols.map((col) => ({
      ...col,
      _id: new mongoose.Types.ObjectId(),
    })) as any
    await board.save()
  }

  board.columns = board.columns.sort((a, b) => a.order - b.order)
}

const ensureColumnManagers = async (board: IBoard): Promise<void> => {
  if (!board.columnManagers || board.columnManagers.length === 0) {
    board.columnManagers = [board.owner] as any
    await board.save()
  }
}

const ensureSupervisors = async (board: IBoard): Promise<void> => {
  const hasSupervisors = Array.isArray(board.supervisors) && board.supervisors.length > 0
  if (hasSupervisors) {
    return
  }

  if (board.boardType === "supervised" || board.boardType === "classroom") {
    board.supervisors = [board.owner] as any
    await board.save()
  }
}

const findColumnByKey = (board: IBoard, columnKey?: string) => {
  if (!columnKey) return undefined
  return board.columns.find((col) => col.key === columnKey || col._id.toString() === columnKey)
}

const boardRoom = (boardId: string) => `board:${boardId}`

const emitBoardEvent = (req: Request, boardId: string, event: string, payload: unknown) => {
  req.io?.to(boardRoom(boardId)).emit(event, payload)
}

const workspacePeople = async (workspaceId: mongoose.Types.ObjectId, raw: unknown, exceptUserId: string): Promise<mongoose.Types.ObjectId[]> => {
  if (!Array.isArray(raw)) return []
  const wanted = Array.from(new Set(raw.map((id) => String(id)))).filter((id) => mongoose.isValidObjectId(id) && id !== exceptUserId).slice(0, 200)
  if (wanted.length === 0) return []
  const memberships = await WorkspaceMember.find({ workspace: workspaceId, user: { $in: wanted } }).select("user").lean()
  return memberships.map((membership) => membership.user as mongoose.Types.ObjectId)
}

const notifyAddedToBoard = async (req: Request, board: IBoard, userIds: string[]) => {
  if (userIds.length === 0) return
  const author = await User.findById(req.userId).select("name").lean()
  for (const id of userIds) {
    await createNotification({
      userId: id,
      sentBy: req.userId,
      title: "Te sumaron a un tablero",
      message: `${author?.name ?? "Alguien"} te agregó al tablero "${board.name}".`,
      kind: "info",
      entityType: "board",
      entityId: board._id.toString(),
      req,
    })
  }
}

export const getBoardCandidates = async (req: Request, res: Response): Promise<void> => {
  try {
    const board = await Board.findById(req.params.id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (!userCanManageBoard(board, req.userId)) {
      res.status(403).json({ error: "Solo el dueño o un supervisor pueden agregar personas" })
      return
    }
    if (!board.workspaceId) {
      res.status(200).json([])
      return
    }
    const inside = new Set([board.owner, ...board.members, ...board.observers, ...(board.supervisors || [])].map(String))
    const memberships = await WorkspaceMember.find({ workspace: board.workspaceId }).populate("user", "name email").lean()
    const people = memberships
      .map((membership) => membership.user as unknown as { _id: mongoose.Types.ObjectId; name: string; email: string } | null)
      .filter((person): person is { _id: mongoose.Types.ObjectId; name: string; email: string } => Boolean(person) && !inside.has(String(person!._id)))
      .map((person) => ({ id: person._id.toString(), name: person.name, email: person.email }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"))
    res.status(200).json(people)
  } catch (error) {
    console.error("Error al listar personas disponibles:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const addBoardMembers = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (!userCanManageBoard(board, req.userId)) {
      res.status(403).json({ error: "Solo el dueño o un supervisor pueden agregar personas" })
      return
    }
    if (board.isPersonal || !board.workspaceId) {
      res.status(400).json({ error: "A este tablero solo se entra con el código y la clave." })
      return
    }
    const inside = new Set([board.owner, ...board.members, ...board.observers, ...(board.supervisors || [])].map(String))
    const people = (await workspacePeople(board.workspaceId, req.body?.userIds, String(req.userId))).filter((person) => !inside.has(person.toString()))
    if (people.length === 0) {
      res.status(400).json({ error: "Elige al menos una persona de tu empresa que aún no esté en el tablero." })
      return
    }
    const added = new Set(people.map(String))
    board.members.push(...(people as any[]))
    board.removedUsers = (board.removedUsers || []).filter((entry) => !added.has(entry.toString())) as any
    await board.save()
    emitBoardEvent(req, id, "board:updated", board)
    await refreshWhiteboardAccess(req.io, board)
    await recordBoardActivity(req, {
      boardId: id,
      userId: req.userId,
      action: "membership.added",
      entityType: "membership",
      message: people.length === 1 ? "Agregó a una persona al tablero" : `Agregó a ${people.length} personas al tablero`,
      metadata: { memberIds: [...added] },
    })
    await notifyAddedToBoard(req, board, [...added])
    res.status(200).json({ added: [...added] })
  } catch (error) {
    console.error("Error al agregar personas:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

const releaseTasksOf = async (req: Request, board: IBoard, memberId: string): Promise<number> => {
  const affected = await Task.find({ board: board._id, assignees: new mongoose.Types.ObjectId(memberId) })
  let orphaned = 0
  for (const found of affected) {
    const { task } = await closeOpenSessions(found, memberId)
    task.assignees = task.assignees.filter((entry) => entry.toString() !== memberId)
    await task.save()
    const column = board.columns.find((entry) => entry.key === task.status)
    if (task.assignees.length === 0 && !column?.isDoneColumn) orphaned += 1
    emitBoardEvent(req, board._id.toString(), "task:updated", task)
  }
  return orphaned
}

export const getUserBoards = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.userId
    const boards = await Board.find({
      $or: [{ owner: userId }, { members: userId }, { observers: userId }, { supervisors: userId }],
    }).sort({ createdAt: -1 })

    res.status(200).json(boards)
  } catch (error) {
    console.error("Error al obtener tableros:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const createBoard = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, description, isPersonal, boardType, template, workspaceId } = req.body
    let password = typeof req.body.password === "string" && req.body.password.trim() ? req.body.password : undefined
    const userId = req.userId

    if (typeof name !== "string" || !name.trim()) {
      res.status(400).json({ error: "El nombre del tablero es requerido" })
      return
    }
    if (name.trim().length > MAX_BOARD_NAME || (typeof description === "string" && description.length > MAX_BOARD_DESCRIPTION)) {
      res.status(400).json({ error: `El nombre admite hasta ${MAX_BOARD_NAME} caracteres y la descripción hasta ${MAX_BOARD_DESCRIPTION}.` })
      return
    }

    let workspace = null
    if (workspaceId) {
      if (!mongoose.isValidObjectId(workspaceId)) {
        res.status(400).json({ error: "Workspace inválido" })
        return
      }
      workspace = await Workspace.findById(workspaceId)
      const membership = workspace
        ? await WorkspaceMember.findOne({ workspace: workspaceId, user: userId })
        : null
      if (!workspace || !membership || membership.role === "guest") {
        res.status(403).json({ error: "No puedes crear tableros en este workspace" })
        return
      }
      const limitError = await checkBoardLimit(workspace)
      if (limitError) {
        res.status(403).json({ error: limitError, code: "PLAN_LIMIT" })
        return
      }
    }

    if (!workspace && (await Board.countDocuments({ owner: userId, workspaceId: { $exists: false } })) >= MAX_BOARDS_WITHOUT_WORKSPACE) {
      res.status(403).json({ error: `Llegaste al máximo de ${MAX_BOARDS_WITHOUT_WORKSPACE} tableros fuera de un workspace.`, code: "PLAN_LIMIT" })
      return
    }

    const requestedType = boardType === "classroom" ? "supervised" : boardType
    const type: IBoard["boardType"] = requestedType || (isPersonal ? "personal" : "team")
    const personal = type === "personal"

    if (!personal && !password && workspace) password = crypto.randomBytes(24).toString("hex")

    if (!personal && !password) {
      res.status(400).json({ error: "La contrasena es requerida para tableros compartidos" })
      return
    }

    const invited = personal || !workspace ? [] : await workspacePeople(workspace._id, req.body.memberIds, String(userId))

    if (!personal && String(password).trim().length < 6) {
      res.status(400).json({ error: "La clave del tablero debe tener al menos 6 caracteres" })
      return
    }

    let hashedPassword
    if (!personal && password) {
      hashedPassword = await bcrypt.hash(password, 10)
    }

    const board = new Board({
      name: name.trim(),
      description,
      workspaceId: workspace?._id,
      isPersonal: personal,
      boardType: type,
      password: hashedPassword,
      owner: userId,
      members: [userId, ...invited],
      observers: [],
      supervisors: type === "supervised" ? [userId] : [],
      columnManagers: [userId],
      columns: getTemplateColumns(template).map((col) => ({ ...col, _id: new mongoose.Types.ObjectId() })),
    })

    await board.save()
    await ensureBoardColumns(board, template)
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId,
      action: "board.created",
      entityType: "board",
      entityId: board._id.toString(),
      message: `Creó el tablero "${board.name}"`,
      metadata: { boardType: board.boardType, isPersonal: board.isPersonal },
    })
    await notifyAddedToBoard(req, board, invited.map(String))

    res.status(201).json(board)
  } catch (error) {
    console.error("Error al crear tablero:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getBoardById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const board = await Board.findById(id).populate(
      "members supervisors",
      "name email role occupation profession userType",
    )

    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanAccessBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    await ensureBoardColumns(board)
    await ensureColumnManagers(board)
    await ensureSupervisors(board)
    res.status(200).json(board)
  } catch (error) {
    console.error("Error al obtener tablero:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const updateBoard = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { name, description, password, requireApprovalToClose } = req.body as {
      name?: string
      description?: string
      password?: string
      requireApprovalToClose?: boolean
    }
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanManageBoard(board, userId)) {
      res.status(403).json({ error: "No tienes permisos para actualizar este tablero" })
      return
    }

    if (typeof name === "string") {
      const trimmedName = name.trim()
      if (!trimmedName) {
        res.status(400).json({ error: "El nombre del tablero no puede estar vacio" })
        return
      }
      if (trimmedName.length > MAX_BOARD_NAME) {
        res.status(400).json({ error: `El nombre admite hasta ${MAX_BOARD_NAME} caracteres.` })
        return
      }
      board.name = trimmedName
    }

    if (typeof description === "string") {
      const trimmedDescription = description.trim()
      if (trimmedDescription.length > MAX_BOARD_DESCRIPTION) {
        res.status(400).json({ error: `La descripción admite hasta ${MAX_BOARD_DESCRIPTION} caracteres.` })
        return
      }
      board.description = trimmedDescription || undefined
    }

    if (typeof requireApprovalToClose === "boolean") board.requireApprovalToClose = requireApprovalToClose

    if (typeof password === "string" && !board.isPersonal) {
      const trimmedPassword = password.trim()
      if (!trimmedPassword) {
        res.status(400).json({ error: "La contrasena no puede estar vacia" })
        return
      }
      if (trimmedPassword.length < 6) {
        res.status(400).json({ error: "La clave del tablero debe tener al menos 6 caracteres" })
        return
      }
      board.password = await bcrypt.hash(trimmedPassword, 10)
      board.removedUsers = []
    }

    await board.save()
    emitBoardEvent(req, board._id.toString(), "board:updated", board)
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId,
      action: "board.updated",
      entityType: "board",
      entityId: board._id.toString(),
      message: `Actualizó la configuración del tablero "${board.name}"`,
    })
    res.status(200).json(board)
  } catch (error) {
    console.error("Error al actualizar tablero:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const joinBoard = async (req: Request, res: Response): Promise<void> => {
  try {
    const { boardId, password } = req.body
    const userId = req.userId

    if (typeof boardId !== "string" || typeof password !== "string" || !boardId || !password) {
      res.status(400).json({ error: "ID del tablero y contrasena son requeridos" })
      return
    }
    if (!mongoose.isValidObjectId(boardId)) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (String(password).trim().length < 6) {
      res.status(400).json({ error: "La clave debe tener al menos 6 caracteres" })
      return
    }

    const board = await Board.findById(boardId)

    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (board.isPersonal) {
      res.status(400).json({ error: "No puedes unirte a un tablero personal" })
      return
    }

    const isMember = board.members.some((member) => member.toString() === userId)
    const isObserver = board.observers.some((observer) => observer.toString() === userId)
    if (isMember || isObserver) {
      res.status(400).json({ error: "Ya eres parte de este tablero" })
      return
    }

    if ((board.removedUsers || []).some((removed) => removed.toString() === userId)) {
      res.status(403).json({ error: "Te quitaron de este tablero. Pídele acceso a su dueño." })
      return
    }

    const isPasswordValid = await bcrypt.compare(password, board.password || "")
    if (!isPasswordValid) {
      res.status(401).json({ error: "La clave del tablero no es correcta. Pídela de nuevo a quien te invitó." })
      return
    }

    board.members.push(userId as any)
    await board.save()
    await ensureBoardColumns(board)
    emitBoardEvent(req, board._id.toString(), "board:updated", board)
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId,
      action: "membership.joined",
      entityType: "membership",
      entityId: userId,
      message: "Se unió al tablero",
    })


    res.status(200).json({
      message: "Te has unido al tablero exitosamente",
      board,
    })
  } catch (error) {
    console.error("Error al unirse al tablero:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const deleteBoard = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const board = await Board.findById(id)

    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (board.owner.toString() !== userId) {
      res.status(403).json({ error: "Solo el propietario puede eliminar el tablero" })
      return
    }

    const boardTasks = await Task.find({ board: id }).select("evidence attachments").lean()
    const fileUrls = [
      ...(board.files || []).map((file) => file.url),
      ...boardTasks.flatMap((task) => [...(task.evidence || []), ...(task.attachments || [])].map((file) => file.url)),
    ]

    await Promise.all([
      Task.deleteMany({ board: id }),
      ChatMessage.deleteMany({ board: id }),
      BoardActivity.deleteMany({ board: id }),
      deleteWhiteboards([board._id]),
      Board.findByIdAndDelete(id),
    ])

    await deleteStoredFiles(fileUrls)

    res.status(200).json({
      message: "Tablero eliminado exitosamente",
      boardId: id,
    })
  } catch (error) {
    console.error("Error al eliminar tablero:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const addBoardColumn = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { name, color, isDoneColumn } = req.body
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanEditColumns(board, userId)) {
      res.status(403).json({ error: "No tienes permisos para administrar columnas" })
      return
    }

    const newColumn = {
      _id: new mongoose.Types.ObjectId(),
      key: new mongoose.Types.ObjectId().toString(),
      name: name || "Nueva columna",
      color: color || "#e5e7eb",
      order: board.columns.length,
      isDoneColumn: Boolean(isDoneColumn),
    }

    board.columns.push(newColumn as any)
    await board.save()
    emitBoardEvent(req, id, "board:column:created", newColumn)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: "column.created",
      entityType: "column",
      entityId: newColumn.key,
      message: `Creó la columna "${newColumn.name}"`,
      metadata: { isDoneColumn: newColumn.isDoneColumn },
    })
    res.status(201).json(newColumn)
  } catch (error) {
    console.error("Error al crear columna:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const updateBoardColumn = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id, columnKey } = req.params
    const { name, color, isDoneColumn, order } = req.body
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanEditColumns(board, userId)) {
      res.status(403).json({ error: "No tienes permisos para administrar columnas" })
      return
    }

    const column = findColumnByKey(board, columnKey)
    if (!column) {
      res.status(404).json({ error: "Columna no encontrada" })
      return
    }

    if (name) column.name = name
    if (color) column.color = color
    if (typeof isDoneColumn === "boolean") column.isDoneColumn = isDoneColumn
    if (typeof order === "number") column.order = order

    board.columns = board.columns.sort((a, b) => a.order - b.order)
    await board.save()
    emitBoardEvent(req, id, "board:column:updated", column)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: "column.updated",
      entityType: "column",
      entityId: column.key,
      message: `Actualizó la columna "${column.name}"`,
      metadata: { isDoneColumn: column.isDoneColumn, color: column.color },
    })
    res.status(200).json(column)
  } catch (error) {
    console.error("Error al actualizar columna:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const reorderBoardColumns = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { orderedKeys } = req.body as { orderedKeys: string[] }
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanEditColumns(board, userId)) {
      res.status(403).json({ error: "No tienes permisos para administrar columnas" })
      return
    }

    if (!Array.isArray(orderedKeys) || orderedKeys.length === 0) {
      res.status(400).json({ error: "Debes enviar el orden de columnas" })
      return
    }

    board.columns.forEach((column) => {
      const index = orderedKeys.findIndex(
        (key) => key === column.key || key === column._id.toString(),
      )
      if (index >= 0) {
        column.order = index
      }
    })

    board.columns = board.columns.sort((a, b) => a.order - b.order)
    await board.save()
    emitBoardEvent(req, id, "board:columns:reordered", board.columns)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: "column.reordered",
      entityType: "column",
      message: "Reordenó las columnas del tablero",
      metadata: { orderedKeys },
    })

    res.status(200).json(board.columns)
  } catch (error) {
    console.error("Error al reordenar columnas:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const deleteBoardColumn = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id, columnKey } = req.params
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanEditColumns(board, userId)) {
      res.status(403).json({ error: "No tienes permisos para administrar columnas" })
      return
    }

    const column = findColumnByKey(board, columnKey)
    if (!column) {
      res.status(404).json({ error: "Columna no encontrada" })
      return
    }

    if (board.columns.length <= 1) {
      res.status(400).json({ error: "No puedes eliminar la unica columna" })
      return
    }

    const fallback = board.columns.filter((c) => c.key !== column.key).sort((a, b) => a.order - b.order)[0]
    board.columns = board.columns.filter((c) => c.key !== column.key)
    board.columns = board.columns.map((c, idx) => ({ ...c, order: idx })) as any
    await board.save()

    await Task.updateMany(
      { board: id, status: { $in: [column.key, column._id.toString()] } },
      { $set: { status: fallback.key } },
    )
    emitBoardEvent(req, id, "board:columns:updated", board.columns)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: "column.deleted",
      entityType: "column",
      entityId: column.key,
      message: `Eliminó la columna "${column.name}"`,
      metadata: { fallbackColumn: fallback.key },
    })

    res.status(200).json(board.columns)
  } catch (error) {
    console.error("Error al eliminar columna:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const updateColumnManagers = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { memberId, allow } = req.body as { memberId: string; allow: boolean }
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanManageBoard(board, userId)) {
      res.status(403).json({ error: "Solo el propietario o un supervisor pueden asignar permisos" })
      return
    }

    const isMember = board.members.some((m) => m.toString() === memberId)
    if (!isMember) {
      res.status(400).json({ error: "El usuario no pertenece al tablero" })
      return
    }

    const already = board.columnManagers.some((m) => m.toString() === memberId)
    if (allow && !already) {
      board.columnManagers.push(new mongoose.Types.ObjectId(memberId) as any)
    } else if (!allow && already) {
      board.columnManagers = board.columnManagers.filter((m) => m.toString() !== memberId)
    }

    await board.save()
    emitBoardEvent(req, id, "board:managers:updated", board.columnManagers)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: allow ? "membership.permission.granted" : "membership.permission.revoked",
      entityType: "membership",
      entityId: memberId,
      message: allow
        ? "Habilitó permisos para gestionar columnas"
        : "Revocó permisos para gestionar columnas",
      metadata: { memberId, allow },
    })
    res.status(200).json(board.columnManagers)
  } catch (error) {
    console.error("Error al actualizar permisos de columnas:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const updateBoardSupervisors = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { memberId, allow } = req.body as { memberId: string; allow: boolean }
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    const isOwner = board.owner.toString() === userId
    if (!isOwner) {
      res.status(403).json({ error: "Solo el propietario puede asignar supervisores" })
      return
    }

    const isMember = board.members.some((m) => m.toString() === memberId)
    if (!isMember) {
      res.status(400).json({ error: "El usuario no pertenece al tablero" })
      return
    }

    const already = (board.supervisors || []).some((m) => m.toString() === memberId)
    if (allow && !already) {
      board.supervisors.push(new mongoose.Types.ObjectId(memberId) as any)
    } else if (!allow && already) {
      board.supervisors = board.supervisors.filter((m) => m.toString() !== memberId)
    }

    if (allow) {
      const canManageColumns = board.columnManagers.some((m) => m.toString() === memberId)
      if (!canManageColumns) {
        board.columnManagers.push(new mongoose.Types.ObjectId(memberId) as any)
      }
    }

    await board.save()
    emitBoardEvent(req, id, "board:supervisors:updated", board.supervisors)
    await refreshWhiteboardAccess(req.io, board)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: allow ? "membership.supervisor.granted" : "membership.supervisor.revoked",
      entityType: "membership",
      entityId: memberId,
      message: allow ? "Asigno rol de supervisor" : "Revoco rol de supervisor",
      metadata: { memberId, allow },
    })

    res.status(200).json(board.supervisors)
  } catch (error) {
    console.error("Error al actualizar supervisores:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const updateBoardObserver = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { memberId, observer } = req.body as { memberId?: string; observer?: boolean }
    if (!memberId || !mongoose.isValidObjectId(memberId) || typeof observer !== "boolean") {
      res.status(400).json({ error: "Indica la persona y si será observadora" })
      return
    }

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (board.owner.toString() !== req.userId) {
      res.status(403).json({ error: "Solo el dueño puede cambiar quién participa y quién solo mira" })
      return
    }
    if (memberId === board.owner.toString()) {
      res.status(400).json({ error: "El dueño siempre participa en su tablero" })
      return
    }

    const isNot = (entry: { toString: () => string }) => entry.toString() !== memberId
    const isMember = board.members.some((entry) => !isNot(entry))
    const isObserver = board.observers.some((entry) => !isNot(entry))
    if (!isMember && !isObserver) {
      res.status(404).json({ error: "Esa persona no está en el tablero" })
      return
    }

    const objectId = new mongoose.Types.ObjectId(memberId)
    if (observer) {
      board.members = board.members.filter(isNot)
      board.supervisors = (board.supervisors || []).filter(isNot)
      board.columnManagers = (board.columnManagers || []).filter(isNot)
      if (!isObserver) board.observers.push(objectId as any)
    } else {
      board.observers = board.observers.filter(isNot)
      if (!isMember) board.members.push(objectId as any)
    }
    await board.save()

    const orphanedTasks = observer ? await releaseTasksOf(req, board, memberId) : 0

    emitBoardEvent(req, id, "board:updated", board)
    await refreshWhiteboardAccess(req.io, board)
    await recordBoardActivity(req, {
      boardId: id,
      userId: req.userId,
      action: observer ? "membership.observer.granted" : "membership.observer.revoked",
      entityType: "membership",
      entityId: memberId,
      message: observer ? "Dejó a una persona como observadora" : "Devolvió a una persona a participante",
      metadata: { memberId, observer },
    })

    res.status(200).json({ observers: board.observers, members: board.members, orphanedTasks })
  } catch (error) {
    console.error("Error al actualizar observadores:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getBoardMembers = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const board = await Board.findById(id)
      .populate("members", "name email role occupation profession userType")
      .populate("observers", "name email role occupation profession userType")
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanAccessBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const toMember = (m: any, isObserver: boolean) => ({
      id: m._id.toString(),
      name: m.name,
      email: m.email,
      role: m.role,
      occupation: m.occupation,
      profession: m.profession,
      userType: m.userType,
      isSupervisor: (board.supervisors || []).some((cm) => cm.toString() === m._id.toString()),
      canManageColumns: (board.columnManagers || []).some((cm) => cm.toString() === m._id.toString()),
      isObserver,
    })
    const members = [
      ...(board.members as any[]).map((m) => toMember(m, false)),
      ...(board.observers as any[]).filter((m) => m && !(board.members as any[]).some((x) => x._id.toString() === m._id.toString())).map((m) => toMember(m, true)),
    ]

    res.status(200).json(members)
  } catch (error) {
    console.error("Error al obtener miembros:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getBoardActivity = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const parsedLimit = Number(req.query.limit)
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(Math.floor(parsedLimit), 1), 100)
      : 20
    const before = typeof req.query.before === "string" ? req.query.before : undefined

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanAccessBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const filter: Record<string, unknown> = { board: id }
    if (before && mongoose.isValidObjectId(before)) {
      filter._id = { $lt: before }
    }

    const [activity, total] = await Promise.all([
      BoardActivity.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .populate("user", "name email role"),
      BoardActivity.countDocuments({ board: id }),
    ])

    const hasMore = activity.length === limit
    const nextCursor = hasMore ? activity[activity.length - 1]._id.toString() : null

    res.status(200).json({ data: activity, total, hasMore, nextCursor })
  } catch (error) {
    console.error("Error al obtener historial del tablero:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getBoardChat = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanAccessBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const messages = await ChatMessage.find({ board: id })
      .sort({ createdAt: 1 })
      .limit(200)
      .populate("user", "name email role")

    res.status(200).json(messages)
  } catch (error) {
    console.error("Error al obtener chat:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const postBoardChat = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { message } = req.body
    const userId = req.userId

    if (typeof message !== "string" || !message.trim()) {
      res.status(400).json({ error: "El mensaje no puede estar vacio" })
      return
    }
    if (message.trim().length > 2000) {
      res.status(400).json({ error: "El mensaje admite hasta 2000 caracteres." })
      return
    }

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanAccessBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const chatMessage = new ChatMessage({
      board: id,
      user: userId,
      message: message.trim(),
    })

    await chatMessage.save()
    const populated = await chatMessage.populate("user", "name email role")
    emitBoardEvent(req, id, "chat:message", populated)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: "chat.message",
      entityType: "chat",
      entityId: chatMessage.id,
      message: "Envió un mensaje al chat del tablero",
    })

    res.status(201).json(populated)
  } catch (error) {
    console.error("Error al enviar mensaje:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const listBoardFiles = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanAccessBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    res.status(200).json(board.files || [])
  } catch (error) {
    console.error("Error al obtener archivos:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const uploadBoardFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const { description } = req.body
    const userId = req.userId
    const file = (req as Request & { file?: Express.Multer.File }).file

    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }

    if (!userCanAccessBoard(board, userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }

    const canUploadAsSupervisor = (board.supervisors || []).some(
      (supervisor) => supervisor.toString() === userId,
    )
    const isOwner = board.owner.toString() === userId
    if (
      (board.boardType === "supervised" || board.boardType === "classroom") &&
      !isOwner &&
      !canUploadAsSupervisor
    ) {
      res.status(403).json({ error: "Solo el propietario o los supervisores pueden subir archivos" })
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

    const fileData = {
      _id: new mongoose.Types.ObjectId(),
      name: file.originalname,
      url: uploadedFileUrl(file),
      description: description?.trim() || undefined,
      mimeType: file.mimetype,
      size: file.size,
      uploadedBy: userId as any,
      createdAt: new Date(),
      kind: "board" as const,
    }

    board.files.push(fileData as any)
    await board.save()
    emitBoardEvent(req, id, "board:file:uploaded", fileData)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: "file.uploaded",
      entityType: "file",
      entityId: fileData._id.toString(),
      message: `Subió el archivo "${fileData.name}"`,
      metadata: { kind: fileData.kind, size: fileData.size },
    })

    res.status(201).json(fileData)
  } catch (error) {
    console.error("Error al subir archivo:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getBoardAutomations = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId
    const board = await Board.findById(id)
    if (!board) { res.status(404).json({ error: "Tablero no encontrado" }); return }
    if (!userCanAccessBoard(board, userId)) {
      res.status(403).json({ error: "Sin acceso" }); return
    }
    res.status(200).json(board.automations ?? [])
  } catch (error) {
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const createBoardAutomation = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId
    const { trigger, triggerValue, action, actionValue, label } = req.body
    if (!AUTOMATION_TRIGGERS.includes(trigger) || !AUTOMATION_ACTIONS.includes(action)) {
      res.status(400).json({ error: "trigger o action inválidos" }); return
    }

    const board = await Board.findById(id)
    if (!board) { res.status(404).json({ error: "Tablero no encontrado" }); return }
    if (board.owner.toString() !== userId) {
      res.status(403).json({ error: "Solo el dueño puede gestionar automatizaciones" }); return
    }

    if (board.workspaceId) {
      const workspace = await Workspace.findById(board.workspaceId)
      const limitError = workspace ? await checkAutomationLimit(workspace, board.automations?.length ?? 0) : null
      if (limitError) { res.status(403).json({ error: limitError, code: "PLAN_LIMIT" }); return }
    }

    board.automations = board.automations ?? []
    board.automations.push({ trigger, triggerValue, action, actionValue, label, isActive: true } as any)
    await board.save()
    res.status(201).json(board.automations[board.automations.length - 1])
  } catch (error) {
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const updateBoardAutomation = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id, automationId } = req.params
    const userId = req.userId
    const board = await Board.findById(id)
    if (!board) { res.status(404).json({ error: "Tablero no encontrado" }); return }
    if (board.owner.toString() !== userId) {
      res.status(403).json({ error: "Sin permiso" }); return
    }
    const automation = (board.automations ?? []).find((a) => a._id.toString() === automationId)
    if (!automation) { res.status(404).json({ error: "Automatización no encontrada" }); return }
    const { trigger, triggerValue, action, actionValue, label, isActive } = req.body
    if ((trigger && !AUTOMATION_TRIGGERS.includes(trigger)) || (action && !AUTOMATION_ACTIONS.includes(action))) {
      res.status(400).json({ error: "trigger o action inválidos" }); return
    }
    if (trigger) automation.trigger = trigger
    if (triggerValue !== undefined) automation.triggerValue = triggerValue
    if (action) automation.action = action
    if (actionValue !== undefined) automation.actionValue = actionValue
    if (label !== undefined) automation.label = label
    if (isActive !== undefined) automation.isActive = isActive
    await board.save()
    res.status(200).json(automation)
  } catch (error) {
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const deleteBoardAutomation = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id, automationId } = req.params
    const userId = req.userId
    const board = await Board.findById(id)
    if (!board) { res.status(404).json({ error: "Tablero no encontrado" }); return }
    if (board.owner.toString() !== userId) {
      res.status(403).json({ error: "Sin permiso" }); return
    }
    board.automations = (board.automations ?? []).filter((a) => a._id.toString() !== automationId) as any
    await board.save()
    res.status(200).json({ message: "Automatización eliminada" })
  } catch (error) {
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

const detachFromBoard = async (req: Request, board: IBoard, memberId: string) => {
  const isNot = (entry: { toString: () => string }) => entry.toString() !== memberId
  board.members = board.members.filter(isNot)
  board.observers = board.observers.filter(isNot)
  board.supervisors = (board.supervisors || []).filter(isNot)
  board.columnManagers = (board.columnManagers || []).filter(isNot)
  await board.save()
  const orphanedTasks = await releaseTasksOf(req, board, memberId)

  req.io?.in(`user:${memberId}`).socketsLeave(boardRoom(board._id.toString()))
  emitBoardEvent(req, board._id.toString(), "board:updated", board)
  return orphanedTasks
}

export const removeBoardMember = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id, memberId } = req.params
    const board = await Board.findById(id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (board.owner.toString() !== req.userId) {
      res.status(403).json({ error: "Solo el dueño puede quitar personas del tablero" })
      return
    }
    if (memberId === board.owner.toString()) {
      res.status(400).json({ error: "No puedes quitar al dueño del tablero" })
      return
    }
    if (!userCanAccessBoard(board, memberId)) {
      res.status(404).json({ error: "Esa persona no está en el tablero" })
      return
    }

    board.removedUsers = [...(board.removedUsers || []), new mongoose.Types.ObjectId(memberId)] as any
    const orphanedTasks = await detachFromBoard(req, board, memberId)
    await recordBoardActivity(req, {
      boardId: id,
      userId: req.userId,
      action: "membership.removed",
      entityType: "membership",
      entityId: memberId,
      message: orphanedTasks ? `Quitó a una persona del tablero. Quedaron ${orphanedTasks} tareas sin responsable` : "Quitó a una persona del tablero",
      metadata: { orphanedTasks },
    })
    res.status(200).json({ message: "Persona quitada del tablero", orphanedTasks })
  } catch (error) {
    console.error("Error al quitar miembro:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const leaveBoard = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const userId = req.userId as string
    const board = await Board.findById(id)
    if (!board || !userCanAccessBoard(board, userId)) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (board.owner.toString() === userId) {
      res.status(400).json({ error: "El dueño no puede salir; elimina el tablero si ya no lo necesitas" })
      return
    }

    const orphanedTasks = await detachFromBoard(req, board, userId)
    await recordBoardActivity(req, {
      boardId: id,
      userId,
      action: "membership.left",
      entityType: "membership",
      entityId: userId,
      message: orphanedTasks ? `Salió del tablero. Quedaron ${orphanedTasks} tareas sin responsable` : "Salió del tablero",
      metadata: { orphanedTasks },
    })
    if (orphanedTasks) {
      await createNotification({
        userId: board.owner.toString(),
        sentBy: userId,
        title: "Tareas sin responsable",
        message: `Una persona salió de "${board.name}" y ${orphanedTasks === 1 ? "quedó 1 tarea" : `quedaron ${orphanedTasks} tareas`} sin responsable.`,
        kind: "warning",
        entityType: "board",
        entityId: board._id.toString(),
        req,
      })
    }
    res.status(200).json({ message: "Saliste del tablero" })
  } catch (error) {
    console.error("Error al salir del tablero:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
