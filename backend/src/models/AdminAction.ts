import mongoose, { Schema } from "mongoose"

export interface IAdminAction {
  admin: mongoose.Types.ObjectId
  action: string
  targetId?: string
  createdAt: Date
}

const adminActionSchema = new Schema<IAdminAction>(
  {
    admin: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true },
    targetId: { type: String },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false },
)

export const AdminAction = mongoose.model<IAdminAction>("AdminAction", adminActionSchema)
