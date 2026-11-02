import mongoose, { Schema, type Document } from "mongoose"

export interface IClientLink extends Document {
  board: mongoose.Types.ObjectId
  task: mongoose.Types.ObjectId
  tokenHash: string
  clientName: string
  createdBy: mongoose.Types.ObjectId
  expiresAt: Date
  revokedAt?: Date
  usedAt?: Date
  lastViewedAt?: Date
  views: number
  decisionIp?: string
  decisionUserAgent?: string
  createdAt: Date
}

const clientLinkSchema = new Schema<IClientLink>(
  {
    board: { type: Schema.Types.ObjectId, ref: "Board", required: true },
    task: { type: Schema.Types.ObjectId, ref: "Task", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    clientName: { type: String, required: true, trim: true, maxlength: 120 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    usedAt: { type: Date },
    lastViewedAt: { type: Date },
    views: { type: Number, default: 0 },
    decisionIp: { type: String },
    decisionUserAgent: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

export const ClientLink = mongoose.model<IClientLink>("ClientLink", clientLinkSchema)
