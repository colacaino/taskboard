import mongoose, { Schema, type Document } from "mongoose"

export type BoardActivityEntityType =
  | "board"
  | "task"
  | "column"
  | "file"
  | "chat"
  | "membership"
  | "timer"

export interface IBoardActivity extends Document {
  _id: mongoose.Types.ObjectId
  board: mongoose.Types.ObjectId
  workspaceId?: mongoose.Types.ObjectId
  user: mongoose.Types.ObjectId
  action: string
  entityType: BoardActivityEntityType
  entityId?: string
  message: string
  metadata?: Record<string, unknown>
  createdAt: Date
}

const boardActivitySchema = new Schema<IBoardActivity>(
  {
    board: { type: Schema.Types.ObjectId, ref: "Board", required: true, index: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: false },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true, trim: true },
    entityType: {
      type: String,
      enum: ["board", "task", "column", "file", "chat", "membership", "timer"],
      required: true,
    },
    entityId: { type: String },
    message: { type: String, required: true, trim: true, maxlength: 280 },
    metadata: { type: Schema.Types.Mixed },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
)

boardActivitySchema.index({ board: 1, createdAt: -1 })

export const BoardActivity = mongoose.model<IBoardActivity>("BoardActivity", boardActivitySchema)
