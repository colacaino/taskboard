import mongoose, { Schema, type Document } from "mongoose"

export interface IChatMessage extends Document {
  board: mongoose.Types.ObjectId
  user: mongoose.Types.ObjectId
  message: string
  createdAt: Date
}

const chatMessageSchema = new Schema<IChatMessage>({
  board: { type: Schema.Types.ObjectId, ref: "Board", required: true },
  user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  createdAt: { type: Date, default: Date.now },
})

chatMessageSchema.index({ board: 1, createdAt: 1 })

export const ChatMessage = mongoose.model<IChatMessage>("ChatMessage", chatMessageSchema)
