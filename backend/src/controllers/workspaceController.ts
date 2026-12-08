import type { Request, Response } from "express"
import crypto from "crypto"
import mongoose from "mongoose"
import { Workspace } from "../models/Workspace"
import { WorkspaceMember } from "../models/WorkspaceMember"
import { WorkspaceInvitation } from "../models/WorkspaceInvitation"
import { Board } from "../models/Board"
import { Task } from "../models/Task"
import { PLAN_LIMITS, checkBoardLimit, checkMemberLimit, getWorkspaceLimits } from "../utils/planLimits"
import { generateWorkspaceSlug } from "../utils/workspaceSlug"

const uid = (req: Request): string => req.userId as string

const MAX_OWNED_WORKSPACES = 5

async function getWorkspaceAndMember(
    workspaceId: string,
    userId: string,
): Promise<{
    workspace: InstanceType<typeof Workspace> | null
    membership: InstanceType<typeof WorkspaceMember> | null
}> {
    const workspace = await Workspace.findById(workspaceId)
    if (!workspace) return { workspace: null, membership: null }

    const membership = await WorkspaceMember.findOne({ workspace: workspaceId, user: userId })
    return { workspace, membership }
}

const ROLE_RANK: Record<string, number> = {
    workspace_owner: 4,
    workspace_admin: 3,
    member: 2,
    guest: 1,
}

function hasRole(
    membership: { role: string } | null,
    required: "workspace_owner" | "workspace_admin" | "member" | "guest",
): boolean {
    if (!membership) return false
    return (ROLE_RANK[membership.role] ?? 0) >= (ROLE_RANK[required] ?? 0)
}

export const listMyWorkspaces = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = uid(req)
        const memberships = await WorkspaceMember.find({ user: userId }).lean()
        const workspaceIds = memberships.map((m) => m.workspace)
        const workspaces = await Workspace.find({ _id: { $in: workspaceIds } })
            .lean()
            .sort({ createdAt: -1 })

        const result = await Promise.all(
            workspaces.map(async (ws) => {
                const role = memberships.find((m) => m.workspace.toString() === ws._id.toString())?.role
                const boardCount = await Board.countDocuments({ workspaceId: ws._id })
                const memberCount = await WorkspaceMember.countDocuments({ workspace: ws._id })
                const limits = getWorkspaceLimits(ws)
                return { ...ws, callerRole: role, boardCount, memberCount, limits }
            }),
        )

        res.status(200).json(result)
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const createWorkspace = async (req: Request, res: Response): Promise<void> => {
    try {
        const { name, description } = req.body
        const userId = uid(req)

        if (typeof name !== "string" || !name.trim() || name.trim().length > 120) {
            res.status(400).json({ error: "Escribe un nombre de workspace de hasta 120 caracteres" })
            return
        }
        if (description !== undefined && (typeof description !== "string" || description.length > 2000)) {
            res.status(400).json({ error: "La descripción admite hasta 2000 caracteres" })
            return
        }
        if ((await Workspace.countDocuments({ owner: userId })) >= MAX_OWNED_WORKSPACES) {
            res.status(403).json({ error: `Puedes tener hasta ${MAX_OWNED_WORKSPACES} workspaces propios`, code: "PLAN_LIMIT" })
            return
        }

        const user = await (await import("../models/User")).User.findById(userId).lean()
        if (!user) { res.status(404).json({ error: "Usuario no encontrado" }); return }

        const slug = `${generateWorkspaceSlug(user.email, userId)}-${crypto.randomBytes(3).toString("hex")}`

        const workspace = await Workspace.create({
            name: name.trim(),
            slug,
            description: description?.trim(),
            owner: new mongoose.Types.ObjectId(userId),
            plan: "free",
            planLimits: PLAN_LIMITS.free,
        })

        await WorkspaceMember.create({
            workspace: workspace._id,
            user: new mongoose.Types.ObjectId(userId),
            role: "workspace_owner",
        })

        res.status(201).json(workspace)
    } catch (error: any) {
        if (error.code === 11000 && error.keyPattern?.slug) {
            res.status(409).json({ error: "El nombre de workspace ya está en uso" })
        } else {
            res.status(500).json({ error: "Error interno del servidor" })
        }
    }
}

export const getWorkspace = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!membership) { res.status(403).json({ error: "Sin acceso al workspace" }); return }

        const boardCount = await Board.countDocuments({ workspaceId: workspace._id })
        const memberCount = await WorkspaceMember.countDocuments({ workspace: workspace._id })
        const limits = getWorkspaceLimits(workspace)

        res.status(200).json({
            ...workspace.toObject(),
            callerRole: membership.role,
            boardCount,
            memberCount,
            limits,
        })
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const updateWorkspace = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params
        const { name, description } = req.body
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!hasRole(membership, "workspace_admin")) {
            res.status(403).json({ error: "Solo admins pueden editar el workspace" }); return
        }

        if (name?.trim()) workspace.name = name.trim()
        if (description !== undefined) workspace.description = description?.trim()
        await workspace.save()

        res.status(200).json(workspace)
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const deleteWorkspace = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!hasRole(membership, "workspace_owner")) {
            res.status(403).json({ error: "Solo el owner puede eliminar el workspace" }); return
        }

        await Promise.all([
            Workspace.findByIdAndDelete(id),
            WorkspaceMember.deleteMany({ workspace: id }),
            WorkspaceInvitation.deleteMany({ workspace: id }),
            Board.updateMany({ workspaceId: id }, { $unset: { workspaceId: "" } }),
        ])

        res.status(200).json({ message: "Workspace eliminado" })
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const listWorkspaceMembers = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!membership) { res.status(403).json({ error: "Sin acceso" }); return }

        const members = await WorkspaceMember.find({ workspace: id })
            .populate("user", "name email role")
            .lean()

        res.status(200).json(members)
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const removeWorkspaceMember = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id, memberId } = req.params
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!hasRole(membership, "workspace_admin")) {
            res.status(403).json({ error: "Solo admins pueden remover miembros" }); return
        }
        if (memberId === workspace.owner.toString()) {
            res.status(400).json({ error: "No puedes remover al owner del workspace" }); return
        }

        const deleted = await WorkspaceMember.findOneAndDelete({ workspace: id, user: memberId })
        if (!deleted) { res.status(404).json({ error: "Miembro no encontrado" }); return }

        const memberObjectId = new mongoose.Types.ObjectId(memberId)
        const boards = await Board.find({ workspaceId: id, owner: { $ne: memberObjectId } }).select("_id")
        const boardIds = boards.map((board) => board._id)
        await Promise.all([
            Board.updateMany(
                { _id: { $in: boardIds } },
                {
                    $pull: { members: memberObjectId, observers: memberObjectId, supervisors: memberObjectId, columnManagers: memberObjectId },
                    $addToSet: { removedUsers: memberObjectId },
                },
            ),
            Task.updateMany({ board: { $in: boardIds } }, { $pull: { assignees: memberObjectId } }),
        ])
        for (const boardId of boardIds) req.io?.in(`user:${memberId}`).socketsLeave(`board:${boardId}`)

        res.status(200).json({ message: "Miembro removido" })
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const updateMemberRole = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id, memberId } = req.params
        const { role } = req.body
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!hasRole(membership, "workspace_owner")) {
            res.status(403).json({ error: "Solo el owner puede cambiar roles" }); return
        }

        const validRoles = ["workspace_admin", "member", "guest"]
        if (!validRoles.includes(role)) {
            res.status(400).json({ error: `Rol inválido. Opciones: ${validRoles.join(", ")}` }); return
        }
        if (memberId === workspace.owner.toString()) {
            res.status(400).json({ error: "No puedes cambiar el rol del owner del workspace" }); return
        }

        const updated = await WorkspaceMember.findOneAndUpdate(
            { workspace: id, user: memberId },
            { role },
            { new: true },
        ).populate("user", "name email")

        if (!updated) { res.status(404).json({ error: "Miembro no encontrado" }); return }
        res.status(200).json(updated)
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const listWorkspaceBoards = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!membership) { res.status(403).json({ error: "Sin acceso" }); return }

        let boards
        if (hasRole(membership, "workspace_admin")) {
            boards = await Board.find({ workspaceId: id }).select("-password").lean()
        } else {
            boards = await Board.find({
                workspaceId: id,
                $or: [{ owner: userId }, { members: userId }, { observers: userId }, { supervisors: userId }],
            }).select("-password").lean()
        }

        res.status(200).json(boards)
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const createInvitation = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params
        const { email, role = "member", expiresInDays = 7 } = req.body
        const userId = uid(req)

        const { workspace, membership } = await getWorkspaceAndMember(id, userId)
        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!hasRole(membership, "workspace_admin")) {
            res.status(403).json({ error: "Solo admins pueden invitar miembros" }); return
        }

        const limitError = await checkMemberLimit(workspace)
        if (limitError) { res.status(403).json({ error: limitError }); return }

        const validRoles = ["workspace_admin", "member", "guest"]
        if (!validRoles.includes(role)) {
            res.status(400).json({ error: `Rol inválido para invitación. Opciones: ${validRoles.join(", ")}` }); return
        }

        if (email !== undefined && typeof email !== "string") {
            res.status(400).json({ error: "Correo inválido" }); return
        }
        if (email) {
            await WorkspaceInvitation.updateMany(
                { workspace: id, email: email.toLowerCase().trim(), status: "pending" },
                { status: "expired" },
            )
        }

        const token = crypto.randomBytes(24).toString("hex")
        const expiry = new Date()
        expiry.setDate(expiry.getDate() + Math.max(1, Math.min(30, expiresInDays)))

        const invitation = await WorkspaceInvitation.create({
            workspace: new mongoose.Types.ObjectId(id),
            invitedBy: new mongoose.Types.ObjectId(userId),
            email: email?.toLowerCase().trim(),
            token,
            role,
            status: "pending",
            expiresAt: expiry,
        })

        const inviteLink = `${process.env.FRONTEND_URL || "http://localhost:5173"}/invitations/${token}`

        res.status(201).json({
            invitation,
            inviteLink,
            token,
        })
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const listInvitations = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!hasRole(membership, "workspace_admin")) {
            res.status(403).json({ error: "Sin permiso" }); return
        }

        const invitations = await WorkspaceInvitation.find({ workspace: id })
            .populate("invitedBy", "name email")
            .sort({ createdAt: -1 })
            .lean()

        res.status(200).json(invitations)
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const revokeInvitation = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id, invitationId } = req.params
        const { workspace, membership } = await getWorkspaceAndMember(id, uid(req))
        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!hasRole(membership, "workspace_admin")) {
            res.status(403).json({ error: "Sin permiso" }); return
        }
        const result = await WorkspaceInvitation.updateOne({ _id: invitationId, workspace: id, status: "pending" }, { status: "expired" })
        if (!result.matchedCount) { res.status(404).json({ error: "Esa invitación ya no está pendiente" }); return }
        res.status(200).json({ message: "Invitación anulada" })
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const getInvitationByToken = async (req: Request, res: Response): Promise<void> => {
    try {
        const { token } = req.params

        const invitation = await WorkspaceInvitation.findOne({ token })
            .populate("workspace", "name slug plan")
            .populate("invitedBy", "name email")
            .lean()

        if (!invitation) { res.status(404).json({ error: "Invitación no encontrada" }); return }

        if (invitation.status === "pending" && new Date() > new Date(invitation.expiresAt)) {
            await WorkspaceInvitation.updateOne({ _id: invitation._id }, { status: "expired" })
            res.status(200).json({ ...invitation, status: "expired" })
            return
        }

        res.status(200).json(invitation)
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}

export const acceptInvitation = async (req: Request, res: Response): Promise<void> => {
    try {
        const { token } = req.params
        const userId = uid(req)

        const invitation = await WorkspaceInvitation.findOne({ token, status: "pending" })
        if (!invitation) {
            res.status(404).json({ error: "Invitación no encontrada o ya utilizada" }); return
        }

        if (invitation.email) {
            const user = await (await import("../models/User")).User.findById(userId).select("email").lean()
            if (!user || user.email !== invitation.email) {
                res.status(403).json({ error: "Esta invitación fue enviada a otro correo" }); return
            }
        }

        if (new Date() > invitation.expiresAt) {
            await WorkspaceInvitation.updateOne({ _id: invitation._id }, { status: "expired" })
            res.status(410).json({ error: "La invitación ha expirado" }); return
        }

        const workspace = await Workspace.findById(invitation.workspace)
        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }

        const limitError = await checkMemberLimit(workspace)
        if (limitError) { res.status(403).json({ error: limitError }); return }

        const existingMember = await WorkspaceMember.findOne({
            workspace: invitation.workspace,
            user: userId,
        })

        if (!existingMember) {
            await WorkspaceMember.create({
                workspace: invitation.workspace,
                user: new mongoose.Types.ObjectId(userId),
                role: invitation.role,
            })
        }

        await WorkspaceInvitation.updateOne(
            { _id: invitation._id },
            { status: "accepted", acceptedAt: new Date() },
        )

        res.status(200).json({
            message: "Invitación aceptada exitosamente",
            workspaceId: invitation.workspace,
            role: existingMember?.role ?? invitation.role,
        })
    } catch (error: any) {
        if (error.code === 11000) {
            await WorkspaceInvitation.updateOne({ token: req.params.token }, { status: "accepted", acceptedAt: new Date() })
            res.status(200).json({ message: "Ya eres miembro de este workspace" })
        } else {
            res.status(500).json({ error: "Error interno del servidor" })
        }
    }
}

export const getWorkspaceLimitsInfo = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params
        const userId = uid(req)
        const { workspace, membership } = await getWorkspaceAndMember(id, userId)

        if (!workspace) { res.status(404).json({ error: "Workspace no encontrado" }); return }
        if (!membership) { res.status(403).json({ error: "Sin acceso" }); return }

        const boardCount = await Board.countDocuments({ workspaceId: id })
        const memberCount = await WorkspaceMember.countDocuments({ workspace: id })
        const limits = getWorkspaceLimits(workspace)

        res.status(200).json({
            plan: workspace.plan,
            limits,
            usage: {
                boards: boardCount,
                members: memberCount,
            },
        })
    } catch (error) {
        res.status(500).json({ error: "Error interno del servidor" })
    }
}
