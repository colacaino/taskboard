import mongoose, { Schema, type Document } from "mongoose"

export type WorkspaceMemberRole =
    | "workspace_owner"
    | "workspace_admin"
    | "member"
    | "guest"

export interface IWorkspaceMember extends Document {
    _id: mongoose.Types.ObjectId
    workspace: mongoose.Types.ObjectId
    user: mongoose.Types.ObjectId
    role: WorkspaceMemberRole
    joinedAt: Date
    createdAt: Date
    updatedAt: Date
}

const workspaceMemberSchema = new Schema<IWorkspaceMember>(
    {
        workspace: {
            type: Schema.Types.ObjectId,
            ref: "Workspace",
            required: true,
        },
        user: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        role: {
            type: String,
            enum: ["workspace_owner", "workspace_admin", "member", "guest"],
            default: "member",
        },
        joinedAt: {
            type: Date,
            default: () => new Date(),
        },
    },
    { timestamps: true },
)

workspaceMemberSchema.index({ workspace: 1, user: 1 }, { unique: true })

export const WorkspaceMember = mongoose.model<IWorkspaceMember>(
    "WorkspaceMember",
    workspaceMemberSchema,
)
