import { boardIsReadOnly } from "../utils/pilot"
import crypto from "crypto"
import type { Request, Response } from "express"
import { Board } from "../models/Board"
import { ClientLink, type IClientLink } from "../models/ClientLink"
import { Task } from "../models/Task"
import { User } from "../models/User"
import { Workspace } from "../models/Workspace"
import { recordBoardActivity } from "../utils/boardActivity"
import { createNotification } from "../utils/notifyUsers"
import { userCanReviewTask } from "./taskController"

const DAY = 86_400_000
const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex")

const webBase = (req: Request) => (process.env.CLIENT_URL || process.env.FRONTEND_URL || req.get("origin") || "http://localhost:5173").replace(/\/$/, "")

const linkView = (link: IClientLink) => ({
  _id: String(link._id),
  clientName: link.clientName,
  createdAt: link.createdAt,
  expiresAt: link.expiresAt,
  revokedAt: link.revokedAt,
  usedAt: link.usedAt,
  views: link.views,
  lastViewedAt: link.lastViewedAt,
  active: !link.revokedAt && !link.usedAt && link.expiresAt.getTime() > Date.now(),
})

const loadTaskForReviewer = async (req: Request, res: Response) => {
  const task = await Task.findById(req.params.id)
  if (!task) {
    res.status(404).json({ error: "Esta tarea ya no existe" })
    return null
  }
  const board = await Board.findById(task.board)
  if (!board || !userCanReviewTask(board, req.userId)) {
    res.status(403).json({ error: "Solo el dueño o un supervisor pueden pedir la aprobación del cliente" })
    return null
  }
  return { task, board }
}

export const createClientLink = async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await loadTaskForReviewer(req, res)
    if (!found) return
    const { task, board } = found
    const clientName = typeof req.body?.clientName === "string" ? req.body.clientName.trim() : ""
    if (clientName.length < 2 || clientName.length > 120) {
      res.status(400).json({ error: "Escribe el nombre del cliente (entre 2 y 120 caracteres)." })
      return
    }
    const days = Math.min(60, Math.max(1, Math.round(Number(req.body?.days) || 14)))

    const token = crypto.randomBytes(24).toString("base64url")
    const link = await ClientLink.create({
      board: board._id,
      task: task._id,
      tokenHash: hashToken(token),
      clientName,
      createdBy: req.userId,
      expiresAt: new Date(Date.now() + days * DAY),
    })
    task.clientReview = { status: "pending", clientName, requestedBy: req.userId as never, requestedAt: new Date() }
    await task.save()
    req.io?.to(`board:${board._id}`).emit("task:updated", task)
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId: req.userId as string,
      action: "task.client.requested",
      entityType: "task",
      entityId: task._id.toString(),
      message: `Envió la tarea "${task.title}" a ${clientName} para su aprobación`,
      metadata: { taskId: task._id.toString() },
    })
    res.status(201).json({ url: `${webBase(req)}/aprobar/${token}`, link: linkView(link), task })
  } catch (error) {
    console.error("Error al crear el enlace para el cliente:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const listClientLinks = async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await loadTaskForReviewer(req, res)
    if (!found) return
    const links = await ClientLink.find({ task: found.task._id }).sort({ createdAt: -1 }).limit(20)
    res.status(200).json(links.map(linkView))
  } catch (error) {
    console.error("Error al listar enlaces del cliente:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const revokeClientLink = async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await loadTaskForReviewer(req, res)
    if (!found) return
    const link = await ClientLink.findOne({ _id: req.params.linkId, task: found.task._id })
    if (!link) {
      res.status(404).json({ error: "Enlace no encontrado" })
      return
    }
    if (!link.revokedAt) {
      link.revokedAt = new Date()
      await link.save()
    }
    const active = await ClientLink.countDocuments({ task: found.task._id, revokedAt: { $exists: false }, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } })
    if (!active && found.task.clientReview?.status === "pending") {
      found.task.clientReview = undefined
      await found.task.save()
      req.io?.to(`board:${found.board._id}`).emit("task:updated", found.task)
    }
    res.status(200).json({ link: linkView(link), task: found.task })
  } catch (error) {
    console.error("Error al anular el enlace del cliente:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

const loadLink = async (req: Request, res: Response) => {
  const token = String(req.params.token || "")
  const link = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await ClientLink.findOne({ tokenHash: hashToken(token) }) : null
  if (!link || link.revokedAt) {
    res.status(404).json({ error: "Este enlace no existe o fue anulado. Pide uno nuevo a quien te lo envió." })
    return null
  }
  if (link.expiresAt.getTime() <= Date.now() && !link.usedAt) {
    res.status(410).json({ error: "Este enlace venció. Pide uno nuevo a quien te lo envió." })
    return null
  }
  const task = await Task.findById(link.task)
  const board = task ? await Board.findById(task.board).select("name columns workspaceId") : null
  if (!task || !board) {
    res.status(404).json({ error: "La tarea de este enlace ya no existe." })
    return null
  }
  return { link, task, board }
}

export const getClientReview = async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await loadLink(req, res)
    if (!found) return
    const { link, task, board } = found
    link.views += 1
    link.lastViewedAt = new Date()
    await link.save()

    const [workspace, uploaders, requester] = await Promise.all([
      board.workspaceId ? Workspace.findById(board.workspaceId).select("name").lean() : null,
      User.find({ _id: { $in: task.evidence.map((file) => file.uploadedBy) } }).select("name").lean(),
      User.findById(link.createdBy).select("name").lean(),
    ])
    const column = board.columns.find((item) => item.key === task.status)
    res.status(200).json({
      clientName: link.clientName,
      requestedBy: requester?.name ?? "El equipo",
      expiresAt: link.expiresAt,
      answered: Boolean(link.usedAt),
      board: { name: board.name, workspace: workspace?.name },
      task: {
        title: task.title,
        description: task.description,
        column: column?.name ?? task.status,
        dueDate: task.dueDate,
        checklist: task.checklist.map((item) => ({ label: item.label, done: item.done })),
        supervisorReview: task.reviewStatus,
        evidence: task.evidence.map((file) => ({
          name: file.name,
          url: file.url,
          mimeType: file.mimeType,
          description: file.description,
          createdAt: file.createdAt,
          uploadedBy: uploaders.find((user) => String(user._id) === String(file.uploadedBy))?.name ?? "El equipo",
          capture: file.capture && {
            source: file.capture.source,
            takenAt: file.capture.takenAt,
            latitude: file.capture.latitude,
            longitude: file.capture.longitude,
            accuracy: file.capture.accuracy,
          },
        })),
        clientReview: task.clientReview && {
          status: task.clientReview.status,
          decidedBy: task.clientReview.decidedBy,
          comment: task.clientReview.comment,
          decidedAt: task.clientReview.decidedAt,
        },
      },
    })
  } catch (error) {
    console.error("Error al mostrar la tarea al cliente:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const decideClientReview = async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await loadLink(req, res)
    if (!found) return
    const { link, task, board } = found
    if (await boardIsReadOnly(board._id)) {
      res.status(403).json({ error: "Este espacio está en modo de solo lectura y ya no recibe respuestas.", code: "PILOT_ENDED" })
      return
    }
    if (link.usedAt) {
      res.status(409).json({ error: "Este enlace ya se usó para responder. Si necesitas cambiar tu respuesta, pide un enlace nuevo." })
      return
    }
    const decision = req.body?.decision
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : ""
    const comment = typeof req.body?.comment === "string" ? req.body.comment.trim() : ""
    if (decision !== "approved" && decision !== "rejected") {
      res.status(400).json({ error: "Elige si apruebas o pides cambios." })
      return
    }
    if (name.length < 2 || name.length > 120) {
      res.status(400).json({ error: "Escribe tu nombre para firmar la respuesta." })
      return
    }
    if (decision === "rejected" && comment.length < 3) {
      res.status(400).json({ error: "Cuéntale al equipo qué hay que cambiar." })
      return
    }
    if (comment.length > 2000) {
      res.status(400).json({ error: "El comentario es muy largo (máximo 2000 caracteres)." })
      return
    }

    const now = new Date()
    task.clientReview = {
      status: decision,
      clientName: link.clientName,
      requestedBy: task.clientReview?.requestedBy ?? link.createdBy,
      requestedAt: task.clientReview?.requestedAt ?? link.createdAt,
      decidedBy: name,
      comment: comment || undefined,
      decidedAt: now,
    }
    await task.save()
    link.usedAt = now
    link.decisionIp = req.ip
    link.decisionUserAgent = String(req.get("user-agent") || "").slice(0, 300)
    await link.save()

    req.io?.to(`board:${board._id}`).emit("task:updated", task)
    const verb = decision === "approved" ? "aprobó" : "pidió cambios en"
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId: link.createdBy.toString(),
      action: decision === "approved" ? "task.client.approved" : "task.client.rejected",
      entityType: "task",
      entityId: task._id.toString(),
      message: `${name} (cliente) ${verb} la tarea "${task.title}"${comment ? `: ${comment.slice(0, 120)}` : ""}`,
      metadata: { taskId: task._id.toString() },
    })
    const full = await Board.findById(board._id).select("owner supervisors")
    const notify = [...new Set([String(link.createdBy), String(full?.owner), ...(full?.supervisors || []).map(String)])].filter(Boolean)
    await Promise.all(
      notify.map((userId) =>
        createNotification({
          userId,
          title: decision === "approved" ? "El cliente aprobó" : "El cliente pidió cambios",
          message: `${name} ${verb} "${task.title}"${comment ? `: "${comment.slice(0, 160)}"` : "."}`,
          kind: decision === "approved" ? "success" : "warning",
          entityType: "task",
          entityId: task._id.toString(),
          req,
        }),
      ),
    )
    res.status(200).json({ status: decision, decidedBy: name, comment: comment || undefined, decidedAt: now })
  } catch (error) {
    console.error("Error al registrar la respuesta del cliente:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
