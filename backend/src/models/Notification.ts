import mongoose, { Schema, type Document } from "mongoose"

export interface INotification extends Document {
  _id: mongoose.Types.ObjectId
  user: mongoose.Types.ObjectId
  sentBy?: mongoose.Types.ObjectId
  title: string
  message: string
  kind: "info" | "warning" | "success" | "admin"
  entityType?: "task" | "board" | "comment"
  entityId?: mongoose.Types.ObjectId
  isRead: boolean
  createdAt: Date
  updatedAt: Date
}

const notificationSchema = new Schema<INotification>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    sentBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    kind: {
      type: String,
      enum: ["info", "warning", "success", "admin"],
      default: "info",
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    entityType: {
      type: String,
      enum: ["task", "board", "comment"],
    },
    entityId: {
      type: Schema.Types.ObjectId,
    },
  },
  {
    timestamps: true,
  },
)

export const Notification = mongoose.model<INotification>("Notification", notificationSchema)
