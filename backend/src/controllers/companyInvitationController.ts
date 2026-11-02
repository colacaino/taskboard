import type { NextFunction, Request, Response } from "express"
import crypto from "crypto"
import mongoose from "mongoose"
import { AdminAction } from "../models/AdminAction"
import { Board } from "../models/Board"
import { BoardActivity } from "../models/BoardActivity"
import { ChatMessage } from "../models/ChatMessage"
import { ClientLink } from "../models/ClientLink"
import { CompanyInvitation, type ICompanyInvitation } from "../models/CompanyInvitation"
import { EmailUsage } from "../models/EmailUsage"
import { Notification } from "../models/Notification"
import { Task } from "../models/Task"
import { User } from "../models/User"
import { Workspace, type IWorkspace } from "../models/Workspace"
import { WorkspaceInvitation } from "../models/WorkspaceInvitation"
import { WorkspaceMember } from "../models/WorkspaceMember"
import { PLAN_LIMITS, isPilotReadOnly } from "../utils/planLimits"
import { webBase } from "../utils/pricing"
import { hashInvitationToken, isRegistrationOpen, setRegistrationOpen } from "../utils/registration"
import { sendEmail } from "../utils/sendEmail"
import { deleteStoredFiles, getBoardsStorageBytes, getWorkspaceStorageBytes } from "../utils/storage"
import { deleteWhiteboards } from "../utils/whiteboard"
import { enabledOAuthProviders } from "./oauthController"
import { generateWorkspaceSlug } from "../utils/workspaceSlug"

const DAY = 86_400_000
const INVITATION_VALID_DAYS = 14
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const GENERIC_ERROR = "No se pudo completar la operación. Inténtalo de nuevo."

const BOUNDS = {
  pilotDays: { min: 7, max: 365, label: "La duración" },
  maxMembers: { min: 1, max: 200, label: "El máximo de personas" },
  maxStorageMb: { min: 100, max: 20_000, label: "El almacenamiento" },
} as const

const boundsError = (key: keyof typeof BOUNDS, value: unknown): string | null => {
  const { min, max, label } = BOUNDS[key]
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? null : `${label} debe estar entre ${min} y ${max}`
}

const longDate = (date: Date) => date.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" })

const newToken = () => {
  const token = crypto.randomBytes(32).toString("hex")
  return { tokenHash: hashInvitationToken(token), link: `${webBase()}/empresa/${token}` }
}

const sendInvitationEmail = async (invitation: ICompanyInvitation, link: string) => {
  try {
    const greeting = invitation.contactName ? `Hola ${invitation.contactName.split(" ")[0]}:` : "Hola:"
    const sent = await sendEmail({
      email: invitation.contactEmail,
      subject: `Invitación para probar TaskBoard en ${invitation.companyName}`,
      message: `${greeting}\n\nTe invitamos a usar TaskBoard en ${invitation.companyName} durante ${invitation.pilotDays} días, sin costo y sin tarjeta. TaskBoard organiza el trabajo del equipo en tableros y deja las evidencias y aprobaciones de cada tarea en un solo lugar.\n\nPara aceptar, abre este enlace:\n${link}\n\nEs válido hasta el ${longDate(invitation.expiresAt)} y solo funciona con este correo. Después de aceptar podrás invitar a tu equipo.`,
    })
    invitation.emailStatus = sent ? "sent" : "not_sent"
    if (sent) invitation.emailSentAt = new Date()
  } catch (error) {
    console.error("[invitación] No se pudo enviar el correo:", error instanceof Error ? error.message : error)
    invitation.emailStatus = "not_sent"
  }
}

type DisplayStatus = "pending" | "expired" | "revoked" | "active" | "read_only" | "closed"

const displayStatus = (invitation: ICompanyInvitation, workspace: IWorkspace | null): DisplayStatus => {
  if (invitation.status === "revoked") return "revoked"
  if (invitation.status === "pending") return invitation.expiresAt.getTime() <= Date.now() ? "expired" : "pending"
  if (!workspace) return "closed"
  return isPilotReadOnly(workspace) ? "read_only" : "active"
}

const companyMetrics = async (workspace: IWorkspace, acceptedAt: Date) => {
  const boards = await Board.find({ workspaceId: workspace._id }).select("_id createdAt").sort({ createdAt: 1 }).lean()
  const boardIds = boards.map((board) => board._id)
  const weekAgo = new Date(Date.now() - 7 * DAY)
  const [members, tasks, evidence, storageBytes, activity, activeUsers, returned] = await Promise.all([
    WorkspaceMember.countDocuments({ workspace: workspace._id }),
    Task.countDocuments({ board: { $in: boardIds } }),
    Task.aggregate<{ total: number; first: Date }>([
      { $match: { board: { $in: boardIds }, "evidence.0": { $exists: true } } },
      { $project: { "evidence.createdAt": 1 } },
      { $unwind: "$evidence" },
      { $group: { _id: null, total: { $sum: 1 }, first: { $min: "$evidence.createdAt" } } },
    ]),
    getWorkspaceStorageBytes(workspace._id),
    BoardActivity.findOne({ board: { $in: boardIds } }).sort({ createdAt: -1 }).select("createdAt").lean(),
    BoardActivity.distinct("user", { board: { $in: boardIds }, createdAt: { $gte: weekAgo } }),
    BoardActivity.exists({ board: { $in: boardIds }, createdAt: { $gte: new Date(acceptedAt.getTime() + 7 * DAY) } }),
  ])
  return {
    metrics: {
      members,
      boards: boards.length,
      tasks,
      evidence: evidence[0]?.total ?? 0,
      storageBytes,
      activeMembers7d: activeUsers.length,
      lastActivityAt: activity?.createdAt ?? null,
    },
    milestones: {
      firstBoardAt: boards[0]?.createdAt ?? null,
      firstEvidenceAt: evidence[0]?.first ?? null,
      returnedAfterWeek: Boolean(returned),
    },
  }
}

const presentCompany = async (invitation: ICompanyInvitation) => {
  const workspace = invitation.workspace ? await Workspace.findById(invitation.workspace) : null
  const status = displayStatus(invitation, workspace)
  const usage = workspace && invitation.acceptedAt ? await companyMetrics(workspace, invitation.acceptedAt) : null
  return {
    id: invitation._id.toString(),
    companyName: invitation.companyName,
    contactName: invitation.contactName ?? "",
    contactEmail: invitation.contactEmail,
    status,
    pilotDays: invitation.pilotDays,
    maxMembers: workspace?.planLimits?.maxMembers ?? invitation.maxMembers,
    maxStorageMb: workspace?.planLimits?.maxStorageMb ?? invitation.maxStorageMb,
    invitedAt: invitation.createdAt,
    expiresAt: invitation.expiresAt,
    emailStatus: invitation.emailStatus,
    emailSentAt: invitation.emailSentAt ?? null,
    acceptedAt: invitation.acceptedAt ?? null,
    pilotEndsAt: workspace?.pilotEndsAt ?? null,
    metrics: usage?.metrics ?? null,
    milestones: usage?.milestones ?? null,
  }
}

export const listCompanies = async (_req: Request, res: Response): Promise<void> => {
  try {
    const invitations = await CompanyInvitation.find().sort({ createdAt: -1 }).limit(200)
    res.json(await Promise.all(invitations.map(presentCompany)))
  } catch (error) {
    console.error("Error al listar empresas:", error)
    res.status(500).json({ error: "No se pudieron cargar las empresas. Inténtalo de nuevo." })
  }
}

export const createCompanyInvitation = async (req: Request, res: Response): Promise<void> => {
  try {
    const { companyName, contactName, contactEmail, pilotDays = 90, maxMembers = 25, maxStorageMb = 1024 } = req.body ?? {}

    if (typeof companyName !== "string" || companyName.trim().length < 2 || companyName.trim().length > 80) {
      res.status(400).json({ error: "Escribe el nombre de la empresa, de 2 a 80 caracteres" })
      return
    }
    if (typeof contactEmail !== "string" || contactEmail.length > 254 || !emailRegex.test(contactEmail.trim())) {
      res.status(400).json({ error: "Escribe un correo de contacto válido" })
      return
    }
    if (contactName !== undefined && (typeof contactName !== "string" || contactName.length > 120)) {
      res.status(400).json({ error: "El nombre de contacto admite hasta 120 caracteres" })
      return
    }
    const invalid = boundsError("pilotDays", pilotDays) ?? boundsError("maxMembers", maxMembers) ?? boundsError("maxStorageMb", maxStorageMb)
    if (invalid) {
      res.status(400).json({ error: invalid })
      return
    }

    const email = contactEmail.trim().toLowerCase()
    if (await CompanyInvitation.exists({ contactEmail: email, status: "pending", expiresAt: { $gt: new Date() } })) {
      res.status(409).json({ error: "Este correo ya tiene una invitación pendiente. Reenvíala o revócala." })
      return
    }

    const { tokenHash, link } = newToken()
    const invitation = new CompanyInvitation({
      companyName: companyName.trim(),
      contactName: contactName?.trim() || undefined,
      contactEmail: email,
      tokenHash,
      pilotDays,
      maxMembers,
      maxStorageMb,
      expiresAt: new Date(Date.now() + INVITATION_VALID_DAYS * DAY),
      createdBy: req.userId,
    })
    await sendInvitationEmail(invitation, link)
    await invitation.save()
    res.status(201).json({ company: await presentCompany(invitation), link })
  } catch (error) {
    console.error("Error al crear la invitación:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

export const resendCompanyInvitation = async (req: Request, res: Response): Promise<void> => {
  try {
    const invitation = await CompanyInvitation.findById(req.params.id)
    if (!invitation) {
      res.status(404).json({ error: "Invitación no encontrada" })
      return
    }
    if (invitation.status !== "pending") {
      res.status(409).json({ error: invitation.status === "accepted" ? "La empresa ya aceptó esta invitación." : "Esta invitación fue revocada. Crea una nueva." })
      return
    }
    const { tokenHash, link } = newToken()
    invitation.tokenHash = tokenHash
    invitation.expiresAt = new Date(Date.now() + INVITATION_VALID_DAYS * DAY)
    await sendInvitationEmail(invitation, link)
    await invitation.save()
    res.json({ company: await presentCompany(invitation), link })
  } catch (error) {
    console.error("Error al reenviar la invitación:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

export const revokeCompanyInvitation = async (req: Request, res: Response): Promise<void> => {
  try {
    const invitation = await CompanyInvitation.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      { status: "revoked", revokedAt: new Date() },
      { new: true },
    )
    if (!invitation) {
      res.status(409).json({ error: "Solo se puede revocar una invitación que sigue pendiente." })
      return
    }
    res.json({ company: await presentCompany(invitation) })
  } catch (error) {
    console.error("Error al revocar la invitación:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

export const updateCompanyPilot = async (req: Request, res: Response): Promise<void> => {
  try {
    const { extendDays = 0, maxMembers, maxStorageMb, endNow } = req.body ?? {}
    if (extendDays !== 0) {
      const invalidDays = boundsError("pilotDays", extendDays)
      if (invalidDays) {
        res.status(400).json({ error: invalidDays.replace("La duración", "La extensión") })
        return
      }
    }
    const invalid =
      (maxMembers !== undefined ? boundsError("maxMembers", maxMembers) : null) ?? (maxStorageMb !== undefined ? boundsError("maxStorageMb", maxStorageMb) : null)
    if (invalid) {
      res.status(400).json({ error: invalid })
      return
    }

    const invitation = await CompanyInvitation.findById(req.params.id)
    const workspace = invitation?.workspace ? await Workspace.findById(invitation.workspace) : null
    if (!invitation || !workspace || workspace.plan !== "pilot") {
      res.status(404).json({ error: "Esta empresa no tiene un piloto en curso." })
      return
    }

    if (endNow === true) {
      workspace.pilotEndsAt = new Date()
      workspace.pilotReminderSentAt = undefined
      workspace.pilotEndedNoticeSentAt = undefined
    } else if (extendDays) {
      const base = Math.max(Date.now(), workspace.pilotEndsAt?.getTime() ?? 0)
      workspace.pilotEndsAt = new Date(base + extendDays * DAY)
      workspace.pilotReminderSentAt = undefined
      workspace.pilotEndedNoticeSentAt = undefined
    }
    if (maxMembers !== undefined) workspace.planLimits.maxMembers = maxMembers
    if (maxStorageMb !== undefined) workspace.planLimits.maxStorageMb = maxStorageMb
    await workspace.save()

    res.json({ company: await presentCompany(invitation) })
  } catch (error) {
    console.error("Error al actualizar el piloto:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

export const deleteCompany = async (req: Request, res: Response): Promise<void> => {
  try {
    const invitation = await CompanyInvitation.findById(req.params.id)
    if (!invitation) {
      res.status(404).json({ error: "Empresa no encontrada" })
      return
    }
    if (req.body?.confirmName !== invitation.companyName) {
      res.status(400).json({ error: "Escribe el nombre exacto de la empresa para confirmar." })
      return
    }

    const workspaceId = invitation.workspace
    if (workspaceId) {
      const boards = await Board.find({ workspaceId }).select("_id files").lean()
      const boardIds = boards.map((board) => board._id)
      const tasks = await Task.find({ board: { $in: boardIds } }).select("_id evidence attachments").lean()
      const files = [
        ...boards.flatMap((board) => (board.files || []).map((file) => file.url)),
        ...tasks.flatMap((task) => [...(task.evidence || []), ...(task.attachments || [])].map((file) => file.url)),
      ]
      await deleteWhiteboards(boardIds)
      await Promise.all([
        Task.deleteMany({ board: { $in: boardIds } }),
        ChatMessage.deleteMany({ board: { $in: boardIds } }),
        BoardActivity.deleteMany({ board: { $in: boardIds } }),
        ClientLink.deleteMany({ task: { $in: tasks.map((task) => task._id) } }),
        Board.deleteMany({ _id: { $in: boardIds } }),
        WorkspaceMember.deleteMany({ workspace: workspaceId }),
        WorkspaceInvitation.deleteMany({ workspace: workspaceId }),
        Workspace.deleteOne({ _id: workspaceId }),
      ])
      await deleteStoredFiles(files)
    }
    invitation.workspace = undefined
    if (invitation.status === "pending") invitation.status = "revoked"
    await invitation.save()
    res.json({ company: await presentCompany(invitation) })
  } catch (error) {
    console.error("Error al eliminar la empresa:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

export const createPasswordLink = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findById(req.params.id)
    if (!user) {
      res.status(404).json({ error: "Usuario no encontrado" })
      return
    }
    const token = crypto.randomBytes(32).toString("hex")
    user.resetPasswordToken = crypto.createHash("sha256").update(token).digest("hex")
    user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000)
    await user.save()
    const link = `${webBase()}/auth/reset-password/${token}`
    const emailSent = await sendEmail({
      email: user.email,
      subject: "Elige una contraseña nueva - TaskBoard",
      message: `Para elegir una contraseña nueva, abre este enlace:\n\n${link}\n\nVence en 1 hora. Si no lo pediste, ignora este correo.`,
    }).catch(() => false)
    res.json({ link, emailSent })
  } catch (error) {
    console.error("Error al crear el enlace de contraseña:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

const ACTION_LABELS: Array<[RegExp, string, string]> = [
  [/^POST \/companies\/[^/]+\/resend$/, "Reenvió una invitación", "company"],
  [/^POST \/companies\/[^/]+\/revoke$/, "Revocó una invitación", "company"],
  [/^PATCH \/companies\/[^/]+\/pilot$/, "Cambió un piloto", "company"],
  [/^DELETE \/companies\/[^/]+$/, "Eliminó una empresa", "company"],
  [/^POST \/companies$/, "Invitó a una empresa", ""],
  [/^PUT \/settings$/, "Cambió el registro público", ""],
  [/^POST \/users\/[^/]+\/password-link$/, "Creó un enlace de contraseña", "user"],
  [/^POST \/users$/, "Creó una cuenta", ""],
  [/^PUT \/users\/[^/]+$/, "Cambió una cuenta", "user"],
  [/^DELETE \/users\/[^/]+$/, "Eliminó una cuenta", "user"],
  [/^POST \/notifications$/, "Envió un aviso", ""],
]

export const recordAdminAction = (req: Request, res: Response, next: NextFunction) => {
  if (req.method === "GET") return next()
  const route = `${req.method} ${req.path.replace(/\/$/, "")}`
  res.on("finish", () => {
    if (res.statusCode >= 400 || !req.userId) return
    const match = ACTION_LABELS.find(([pattern]) => pattern.test(route))
    if (!match) return
    AdminAction.create({ admin: req.userId, action: match[1], targetId: req.params.id }).catch((error) => console.error("[panel] No se pudo registrar la acción:", error))
  })
  next()
}

export const listAdminActions = async (_req: Request, res: Response): Promise<void> => {
  try {
    const actions = await AdminAction.find().sort({ createdAt: -1 }).limit(100).populate("admin", "name").lean()
    res.json(
      actions.map((item) => ({
        id: String(item._id),
        action: item.action,
        adminName: (item.admin as unknown as { name?: string } | null)?.name ?? "Cuenta eliminada",
        createdAt: item.createdAt,
      })),
    )
  } catch (error) {
    console.error("Error al leer el registro de acciones:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

const limitFromEnv = (name: string, fallback: number | null) => {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? value : fallback
}

export const getCapacity = async (_req: Request, res: Response): Promise<void> => {
  try {
    const stats = await mongoose.connection.db?.stats().catch(() => null)
    const today = new Date().toISOString().slice(0, 10)
    const [fileBytes, emails, tasks, activity, notifications, chat, users, boards, personalBoards, active7d] = await Promise.all([
      getBoardsStorageBytes({}),
      EmailUsage.findById(today).lean(),
      Task.estimatedDocumentCount(),
      BoardActivity.estimatedDocumentCount(),
      Notification.estimatedDocumentCount(),
      ChatMessage.estimatedDocumentCount(),
      User.countDocuments(),
      Board.countDocuments(),
      Board.countDocuments({ isPersonal: true }),
      User.countDocuments({ lastLoginAt: { $gte: new Date(Date.now() - 7 * DAY) } }),
    ])
    const filesLimitMb = limitFromEnv("FILES_LIMIT_MB", null)
    res.json({
      database: {
        usedBytes: stats ? Number(stats.dataSize) + Number(stats.indexSize) : null,
        limitBytes: (limitFromEnv("DB_LIMIT_MB", 512) as number) * 1024 * 1024,
      },
      files: { usedBytes: fileBytes, limitBytes: filesLimitMb ? filesLimitMb * 1024 * 1024 : null },
      emails: { sentToday: emails?.sent ?? 0, dailyLimit: limitFromEnv("EMAIL_DAILY_LIMIT", 300) },
      records: { tasks, activity, notifications, chat },
      usage: { users, active7d, boards, personalBoards, sharedBoards: boards - personalBoards },
    })
  } catch (error) {
    console.error("Error al calcular la capacidad:", error)
    res.status(500).json({ error: "No se pudo calcular la capacidad. Inténtalo de nuevo." })
  }
}

export const getSettings = async (_req: Request, res: Response): Promise<void> => {
  try {
    res.json({ registrationOpen: await isRegistrationOpen() })
  } catch (error) {
    console.error("Error al leer los ajustes:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

export const updateSettings = async (req: Request, res: Response): Promise<void> => {
  try {
    if (typeof req.body?.registrationOpen !== "boolean") {
      res.status(400).json({ error: "Indica si el registro queda abierto o cerrado" })
      return
    }
    res.json({ registrationOpen: await setRegistrationOpen(req.body.registrationOpen) })
  } catch (error) {
    console.error("Error al guardar los ajustes:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

export const getPublicConfig = async (_req: Request, res: Response): Promise<void> => {
  try {
    res.json({ registrationOpen: await isRegistrationOpen(), oauth: enabledOAuthProviders() })
  } catch {
    res.json({ registrationOpen: false, oauth: enabledOAuthProviders() })
  }
}

const findByToken = (token: unknown) =>
  typeof token === "string" && token.length <= 200 ? CompanyInvitation.findOne({ tokenHash: hashInvitationToken(token) }) : null

export const getCompanyInvitationByToken = async (req: Request, res: Response): Promise<void> => {
  try {
    const invitation = await findByToken(req.params.token)
    if (!invitation) {
      res.status(404).json({ error: "Este enlace no es válido. Pide uno nuevo a quien te invitó." })
      return
    }
    const status = invitation.status === "pending" && invitation.expiresAt.getTime() <= Date.now() ? "expired" : invitation.status
    res.json({
      companyName: invitation.companyName,
      contactEmail: invitation.contactEmail,
      contactName: invitation.contactName ?? "",
      pilotDays: invitation.pilotDays,
      maxMembers: invitation.maxMembers,
      expiresAt: invitation.expiresAt,
      status,
    })
  } catch (error) {
    console.error("Error al leer la invitación:", error)
    res.status(500).json({ error: GENERIC_ERROR })
  }
}

export const acceptCompanyInvitation = async (req: Request, res: Response): Promise<void> => {
  try {
    const invitation = await findByToken(req.params.token)
    if (!invitation) {
      res.status(404).json({ error: "Este enlace no es válido. Pide uno nuevo a quien te invitó." })
      return
    }
    const user = await User.findById(req.userId).select("email")
    if (!user) {
      res.status(401).json({ error: "Inicia sesión para aceptar la invitación" })
      return
    }
    if (user.email !== invitation.contactEmail) {
      res.status(403).json({ error: `Esta invitación se envió a ${invitation.contactEmail}. Inicia sesión con ese correo.` })
      return
    }
    if (invitation.status === "accepted") {
      if (invitation.acceptedBy?.toString() === req.userId && invitation.workspace) {
        res.json({ workspaceId: invitation.workspace })
        return
      }
      res.status(409).json({ error: "Esta invitación ya se usó." })
      return
    }
    if (invitation.status === "revoked") {
      res.status(410).json({ error: "Esta invitación fue revocada. Pide una nueva a quien te invitó." })
      return
    }
    if (invitation.expiresAt.getTime() <= Date.now()) {
      res.status(410).json({ error: "Esta invitación venció. Pide una nueva a quien te invitó." })
      return
    }

    const now = new Date()
    const claimed = await CompanyInvitation.findOneAndUpdate(
      { _id: invitation._id, status: "pending" },
      { status: "accepted", acceptedAt: now, acceptedBy: user._id },
      { new: true },
    )
    if (!claimed) {
      res.status(409).json({ error: "Esta invitación ya se usó." })
      return
    }

    try {
      const userId = user._id.toString()
      const workspace = await Workspace.create({
        name: invitation.companyName,
        slug: `${generateWorkspaceSlug(user.email, userId)}-${crypto.randomBytes(3).toString("hex")}`,
        owner: user._id,
        plan: "pilot",
        planLimits: { ...PLAN_LIMITS.pilot, maxMembers: invitation.maxMembers, maxStorageMb: invitation.maxStorageMb },
        pilotStartedAt: now,
        pilotEndsAt: new Date(now.getTime() + invitation.pilotDays * DAY),
      })
      await WorkspaceMember.create({ workspace: workspace._id, user: user._id, role: "workspace_owner" })
      claimed.workspace = workspace._id
      await claimed.save()
      res.status(201).json({ workspaceId: workspace._id })
    } catch (error) {
      await CompanyInvitation.updateOne({ _id: invitation._id }, { status: "pending", $unset: { acceptedAt: "", acceptedBy: "" } })
      throw error
    }
  } catch (error) {
    console.error("Error al aceptar la invitación:", error)
    res.status(500).json({ error: "No se pudo aceptar la invitación. Inténtalo de nuevo." })
  }
}
