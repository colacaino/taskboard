import mongoose, { Schema, type Document } from "mongoose"

export type AiKind = "summary" | "whiteboard"

export interface IAiInsight extends Document {
  board: mongoose.Types.ObjectId
  workspace?: mongoose.Types.ObjectId
  user: mongoose.Types.ObjectId
  kind: AiKind
  inputHash: string
  result: unknown
  aiModel: string
  inputTokens: number
  outputTokens: number
  createdAt: Date
}

const aiInsightSchema = new Schema<IAiInsight>(
  {
    board: { type: Schema.Types.ObjectId, ref: "Board", required: true },
    workspace: { type: Schema.Types.ObjectId, ref: "Workspace" },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["summary", "whiteboard"], required: true },
    inputHash: { type: String, required: true },
    result: { type: Schema.Types.Mixed, required: true },
    aiModel: { type: String, required: true },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

aiInsightSchema.index({ board: 1, kind: 1, inputHash: 1, createdAt: -1 })
aiInsightSchema.index({ workspace: 1, createdAt: -1 })

export const AiInsight = mongoose.model<IAiInsight>("AiInsight", aiInsightSchema)
