import type { Request, Response } from "express"
import bcrypt from "bcryptjs"
import mongoose from "mongoose"
import { Board } from "../models/Board"
import { BoardActivity } from "../models/BoardActivity"
import { Notification } from "../models/Notification"
import { Task } from "../models/Task"
import { User } from "../models/User"
import { ChatMessage } from "../models/ChatMessage"
import { deleteWhiteboards } from "../utils/whiteboard"
import { Workspace } from "../models/Workspace"
import { WorkspaceMember } from "../models/WorkspaceMember"
import { WorkspaceInvitation } from "../models/WorkspaceInvitation"
import { deleteStoredFiles } from "../utils/storage"

const MIN_PASSWORD_LENGTH = 8
const MAX_LISTED_USERS = 500

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const allowedUserTypes = new Set([
  "student",
  "professional",
  "entrepreneur",
  "manager",
  "freelancer",
  "other",
])

const sanitizeUser = (user: {
  _id: { toString: () => string }
  name: string
  email: string
  role: string
  userType?: string
  profession?: string
  occupation?: string
  organization?: string
  phone?: string
  city?: string
  bio?: string
  isVerified?: boolean
  isActive?: boolean
  createdAt?: Date
  updatedAt?: Date
  lastLoginAt?: Date
}) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  userType: user.userType || "other",
  profession: user.profession || "",
  occupation: user.occupation || "",
  organization: user.organization || "",
  phone: user.phone || "",
  city: user.city || "",
  bio: user.bio || "",
  isVerified: Boolean(user.isVerified),
  isActive: user.isActive !== false,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
  lastLoginAt: user.lastLoginAt,
})

const normalizeUserType = (
  userType: unknown,
): "student" | "professional" | "entrepreneur" | "manager" | "freelancer" | "other" =>
  typeof userType === "string" && allowedUserTypes.has(userType)
    ? (userType as "student" | "professional" | "entrepreneur" | "manager" | "freelancer" | "other")
    : "other"

const normalizeRole = (role: unknown): "member" | "superadmin" =>
  role === "superadmin" ? "superadmin" : "member"

export const getAdminOverview = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [totalUsers, activeUsers, verifiedUsers, totalBoards, totalTasks, unreadNotifications] =
      await Promise.all([
        User.countDocuments(),
        User.countDocuments({ isActive: true }),
        User.countDocuments({ isVerified: true }),
        Board.countDocuments(),
        Task.countDocuments(),
        Notification.countDocuments({ isRead: false }),
      ])

    res.status(200).json({
      totalUsers,
      activeUsers,
      verifiedUsers,
      totalBoards,
      totalTasks,
      unreadNotifications,
    })
  } catch (error) {
    console.error("Error al cargar resumen admin:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const listUsers = async (req: Request, res: Response): Promise<void> => {
  try {
    const q = typeof req.query.q === "string" ? escapeRegex(req.query.q.trim().slice(0, 100)) : ""
    const role = typeof req.query.role === "string" ? req.query.role.trim() : ""
    const status = typeof req.query.status === "string" ? req.query.status.trim() : ""

    const filters: Record<string, unknown> = {}

    if (q) {
      filters.$or = [
        { name: { $regex: q, $options: "i" } },
        { email: { $regex: q, $options: "i" } },
        { occupation: { $regex: q, $options: "i" } },
        { profession: { $regex: q, $options: "i" } },
        { organization: { $regex: q, $options: "i" } },
      ]
    }

    if (role === "member" || role === "superadmin") {
      filters.role = role
    }

    if (status === "active") {
      filters.isActive = true
    } else if (status === "inactive") {
      filters.isActive = false
    }

    const users = await User.find(filters).sort({ createdAt: -1 }).limit(MAX_LISTED_USERS)
    res.status(200).json(users.map(sanitizeUser))
  } catch (error) {
    console.error("Error al listar usuarios:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const createUserByAdmin = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      name,
      email,
      password,
      role,
      userType,
      profession,
      occupation,
      organization,
      phone,
      city,
      bio,
      isVerified,
      isActive,
    } = req.body

    if (!name || !email || !password) {
      res.status(400).json({ error: "Nombre, correo y contrasena son requeridos" })
      return
    }

    if (typeof password !== "string" || password.trim().length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: `La contrasena debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres` })
      return
    }

    const normalizedEmail = String(email).trim().toLowerCase()
    const existingUser = await User.findOne({ email: normalizedEmail })
    if (existingUser) {
      res.status(400).json({ error: "El correo ya esta registrado" })
      return
    }

    const hashedPassword = await bcrypt.hash(password, 12)
    const user = new User({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: normalizeRole(role),
      userType: normalizeUserType(userType),
      profession: profession?.trim() || undefined,
      occupation: occupation?.trim() || undefined,
      organization: organization?.trim() || undefined,
      phone: phone?.trim() || undefined,
      city: city?.trim() || undefined,
      bio: bio?.trim() || undefined,
      isVerified: isVerified !== false,
      isActive: isActive !== false,
    })

    await user.save()
    res.status(201).json(sanitizeUser(user))
  } catch (error) {
    console.error("Error al crear usuario desde admin:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const updateUserByAdmin = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params
    const currentAdminId = req.userId
    let sessionsEnded = false

    if (!mongoose.isValidObjectId(id)) {
      res.status(400).json({ error: "ID de usuario invalido" })
      return
    }

    const user = await User.findById(id)
    if (!user) {
      res.status(404).json({ error: "Usuario no encontrado" })
      return
    }

    const {
      name,
      role,
      userType,
      profession,
      occupation,
      organization,
      phone,
      city,
      bio,
      isVerified,
      isActive,
      password,
    } = req.body

    if (typeof name === "string" && name.trim()) user.name = name.trim()
    if (typeof role !== "undefined") {
      if (user._id.toString() === currentAdminId && normalizeRole(role) !== "superadmin") {
        res.status(400).json({ error: "No puedes quitarte tu propio rol de administración" })
        return
      }
      user.role = normalizeRole(role)
    }
    if (typeof userType !== "undefined") user.userType = normalizeUserType(userType)
    if (typeof profession === "string") user.profession = profession.trim() || undefined
    if (typeof occupation === "string") user.occupation = occupation.trim() || undefined
    if (typeof organization === "string") user.organization = organization.trim() || undefined
    if (typeof phone === "string") user.phone = phone.trim() || undefined
    if (typeof city === "string") user.city = city.trim() || undefined
    if (typeof bio === "string") user.bio = bio.trim() || undefined
    if (typeof isVerified === "boolean") user.isVerified = isVerified
    if (typeof isActive === "boolean") {
      if (user._id.toString() === currentAdminId && !isActive) {
        res.status(400).json({ error: "No puedes desactivar tu propia cuenta" })
        return
      }
      user.isActive = isActive
    }
    if (typeof password === "string" && password.trim()) {
      if (password.trim().length < MIN_PASSWORD_LENGTH) {
        res.status(400).json({ error: `La contrasena debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres` })
        return
      }
      user.password = await bcrypt.hash(password.trim(), 12)
      user.passwordChangedAt = new Date()
      sessionsEnded = true
    }

    await user.save()
    if (sessionsEnded || user.isActive === false) req.io?.in(`user:${user._id}`).disconnectSockets()
    res.status(200).json(sanitizeUser(user))
  } catch (error) {
    console.error("Error al actualizar usuario desde admin:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const deleteUserByAdmin = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params

    if (id === req.userId) {
      res.status(400).json({ error: "No puedes eliminar tu propia cuenta" })
      return
    }

    const user = await User.findById(id)
    if (!user) {
      res.status(404).json({ error: "Usuario no encontrado" })
      return
    }

    const ownedBoards = await Board.find({ owner: id }).select("_id files").lean()
    const ownedBoardIds = ownedBoards.map((board) => board._id)
    const ownedTasks = await Task.find({ board: { $in: ownedBoardIds } }).select("evidence attachments").lean()
    const fileUrls = [
      ...ownedBoards.flatMap((board) => (board.files || []).map((file) => file.url)),
      ...ownedTasks.flatMap((task) => [...(task.evidence || []), ...(task.attachments || [])].map((file) => file.url)),
    ]
    const ownedWorkspaceIds = (await Workspace.find({ owner: id }).select("_id").lean()).map((ws) => ws._id)

    await Promise.all([
      Task.deleteMany({ board: { $in: ownedBoardIds } }),
      ChatMessage.deleteMany({ board: { $in: ownedBoardIds } }),
      deleteWhiteboards(ownedBoardIds),
      BoardActivity.deleteMany({ board: { $in: ownedBoardIds } }),
      Board.deleteMany({ _id: { $in: ownedBoardIds } }),
      Workspace.deleteMany({ _id: { $in: ownedWorkspaceIds } }),
      WorkspaceMember.deleteMany({ $or: [{ user: id }, { workspace: { $in: ownedWorkspaceIds } }] }),
      WorkspaceInvitation.deleteMany({ workspace: { $in: ownedWorkspaceIds } }),
      Board.updateMany({ workspaceId: { $in: ownedWorkspaceIds } }, { $unset: { workspaceId: "" } }),
    ])
    await deleteStoredFiles(fileUrls)

    await Promise.all([
      User.findByIdAndDelete(id),
      Notification.deleteMany({ user: id }),
      Notification.deleteMany({ sentBy: id }),
      Board.updateMany(
        {},
        {
          $pull: {
            members: user._id,
            observers: user._id,
            supervisors: user._id,
            columnManagers: user._id,
          },
        },
      ),
      Task.updateMany(
        {},
        {
          $pull: {
            assignees: user._id,
          },
        },
      ),
    ])

    res.status(200).json({ message: "Usuario eliminado" })
  } catch (error) {
    console.error("Error al eliminar usuario desde admin:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const sendAdminNotification = async (req: Request, res: Response): Promise<void> => {
  try {
    const { title, message, userIds, sendToAll, kind } = req.body as {
      title?: string
      message?: string
      userIds?: string[]
      sendToAll?: boolean
      kind?: "info" | "warning" | "success" | "admin"
    }

    if (!title?.trim() || !message?.trim()) {
      res.status(400).json({ error: "Titulo y mensaje son requeridos" })
      return
    }

    let targetUsers: Array<{ _id: mongoose.Types.ObjectId }> = []
    if (sendToAll) {
      targetUsers = await User.find({ isActive: true }).select("_id")
    } else if (Array.isArray(userIds) && userIds.length > 0) {
      targetUsers = await User.find({ _id: { $in: userIds }, isActive: true }).select("_id")
    }

    if (targetUsers.length === 0) {
      res.status(400).json({ error: "Debes seleccionar al menos un usuario destino" })
      return
    }

    const notifications = await Notification.insertMany(
      targetUsers.map((user) => ({
        user: user._id,
        sentBy: req.userId,
        title: title.trim(),
        message: message.trim(),
        kind: kind || "admin",
      })),
    )

    res.status(201).json({
      message: "Notificaciones enviadas",
      count: notifications.length,
    })
  } catch (error) {
    console.error("Error al enviar notificaciones admin:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const getUserAdminDetail = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params

    if (!mongoose.isValidObjectId(id)) {
      res.status(400).json({ error: "ID de usuario invalido" })
      return
    }

    const user = await User.findById(id)
    if (!user) {
      res.status(404).json({ error: "Usuario no encontrado" })
      return
    }

    const [boards, taskCount, unreadNotifications] = await Promise.all([
      Board.find({
        $or: [{ owner: id }, { members: id }, { observers: id }, { supervisors: id }],
      })
        .sort({ updatedAt: -1 })
        .select("boardType isPersonal owner members supervisors observers createdAt updatedAt"),
      Task.countDocuments({
        $or: [{ createdBy: id }, { assignees: id }],
      }),
      Notification.countDocuments({ user: id, isRead: false }),
    ])

    const activity = await BoardActivity.find({ user: id })
      .sort({ createdAt: -1 })
      .limit(25)
      .select("action createdAt")

    const boardSummaries = boards.map((board) => ({
      id: board._id.toString(),
      boardType: board.boardType === "classroom" ? "supervised" : board.boardType,
      privacy: board.isPersonal ? "private" : "shared",
      isOwner: board.owner.toString() === id,
      isSupervisor: (board.supervisors || []).some((entry) => entry.toString() === id),
      isObserver: (board.observers || []).some((entry) => entry.toString() === id),
      memberCount: board.members.length,
      createdAt: board.createdAt,
      updatedAt: board.updatedAt,
    }))

    const activityItems = activity.map((item) => ({
      id: item._id.toString(),
      action: item.action,
      createdAt: item.createdAt,
    }))

    res.status(200).json({
      user: sanitizeUser(user),
      stats: {
        boards: boardSummaries.length,
        sharedBoards: boardSummaries.filter((board) => board.privacy === "shared").length,
        privateBoards: boardSummaries.filter((board) => board.privacy === "private").length,
        tasks: taskCount,
        unreadNotifications,
        recentActivity: activityItems.length,
      },
      boards: boardSummaries,
      activity: activityItems,
    })
  } catch (error) {
    console.error("Error al cargar detalle de usuario admin:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
