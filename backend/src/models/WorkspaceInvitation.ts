import mongoose, { Schema, type Document } from "mongoose"
import type { WorkspaceMemberRole } from "./WorkspaceMember"

export type InvitationStatus = "pending" | "accepted" | "expired"

export interface IWorkspaceInvitation extends Document {
    _id: mongoose.Types.ObjectId
    workspace: mongoose.Types.ObjectId
    invitedBy: mongoose.Types.ObjectId
    email?: string
    token: string
    role: WorkspaceMemberRole
    status: InvitationStatus
    expiresAt: Date
    acceptedAt?: Date
    createdAt: Date
    updatedAt: Date
}

const workspaceInvitationSchema = new Schema<IWorkspaceInvitation>(
    {
        workspace: {
            type: Schema.Types.ObjectId,
            ref: "Workspace",
            required: true,
        },
        invitedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        email: {
            type: String,
            trim: true,
            lowercase: true,
            required: false,
        },
        token: {
            type: String,
            required: true,
            unique: true,
        },
        role: {
            type: String,
            enum: ["workspace_owner", "workspace_admin", "member", "guest"],
            default: "member",
        },
        status: {
            type: String,
            enum: ["pending", "accepted", "expired"],
            default: "pending",
        },
        expiresAt: {
            type: Date,
            required: true,
        },
        acceptedAt: {
            type: Date,
            required: false,
        },
    },
    { timestamps: true },
)

workspaceInvitationSchema.index({ workspace: 1, status: 1 })

export const WorkspaceInvitation = mongoose.model<IWorkspaceInvitation>(
    "WorkspaceInvitation",
    workspaceInvitationSchema,
)
