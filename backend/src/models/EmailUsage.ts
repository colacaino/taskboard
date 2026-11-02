import mongoose, { Schema } from "mongoose"

export interface IEmailUsage {
  _id: string
  sent: number
  createdAt: Date
}

const emailUsageSchema = new Schema<IEmailUsage>(
  {
    _id: { type: String, required: true },
    sent: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now, expires: 90 * 86_400 },
  },
  { versionKey: false },
)

export const EmailUsage = mongoose.model<IEmailUsage>("EmailUsage", emailUsageSchema)
