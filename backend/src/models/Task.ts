import mongoose, { Schema, type Document } from "mongoose"

export interface IChecklistItem {
  _id: mongoose.Types.ObjectId
  label: string
  done: boolean
}

export interface ICapture {
  source: "camera" | "gallery" | "upload"
  takenAt?: Date
  latitude?: number
  longitude?: number
  accuracy?: number
  mocked?: boolean
}

export interface IAttachment {
  _id: mongoose.Types.ObjectId
  name: string
  url: string
  description?: string
  mimeType?: string
  size?: number
  uploadedBy: mongoose.Types.ObjectId
  createdAt: Date
  kind: "support" | "evidence"
  capture?: ICapture
  sha256?: string
  clientId?: string
}

export interface IComment {
  _id: mongoose.Types.ObjectId
  text: string
  author: mongoose.Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

export interface IClientReview {
  status: "pending" | "approved" | "rejected"
  clientName: string
  requestedBy: mongoose.Types.ObjectId
  requestedAt: Date
  decidedBy?: string
  comment?: string
  decidedAt?: Date
}

export interface ITask extends Document {
  _id: mongoose.Types.ObjectId
  title: string
  description: string
  status: string
  priority: "low" | "medium" | "high"
  board: mongoose.Types.ObjectId
  createdBy: mongoose.Types.ObjectId
  order: number
  dueDate?: Date
  tags: string[]
  assignees: mongoose.Types.ObjectId[]
  checklist: IChecklistItem[]
  evidence: IAttachment[]
  attachments: IAttachment[]
  comments: IComment[]
  timeEstimate: number
  timeSpent: number
  timerStartTime: Date | null
  reviewStatus?: "none" | "pending" | "approved" | "rejected"
  reviewedBy?: mongoose.Types.ObjectId
  clientReview?: IClientReview
  dependsOn: mongoose.Types.ObjectId[]
  createdAt: Date
  updatedAt: Date
}

const checklistSchema = new Schema<IChecklistItem>(
  {
    label: { type: String, required: true, trim: true },
    done: { type: Boolean, default: false },
  },
  { _id: true },
)

const captureSchema = new Schema<ICapture>(
  {
    source: { type: String, enum: ["camera", "gallery", "upload"], default: "upload" },
    takenAt: { type: Date },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    accuracy: { type: Number, min: 0 },
    mocked: { type: Boolean },
  },
  { _id: false },
)

const attachmentSchema = new Schema<IAttachment>(
  {
    name: { type: String, required: true },
    url: { type: String, required: true },
    description: { type: String, trim: true },
    mimeType: { type: String },
    size: { type: Number },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdAt: { type: Date, default: Date.now },
    kind: { type: String, enum: ["support", "evidence"], default: "support" },
    capture: { type: captureSchema, default: undefined },
    sha256: { type: String },
    clientId: { type: String },
  },
  { _id: true },
)

const commentSchema = new Schema<IComment>(
  {
    text: { type: String, required: true, trim: true },
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: true, timestamps: true },
)

const taskSchema = new Schema<ITask>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      default: "todo",
    },
    order: {
      type: Number,
      default: 0,
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high"],
      default: "medium",
    },
    board: {
      type: Schema.Types.ObjectId,
      ref: "Board",
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    dueDate: { type: Date },
    tags: { type: [String], default: [] },
    assignees: [{ type: Schema.Types.ObjectId, ref: "User" }],
    checklist: { type: [checklistSchema], default: [] },
    evidence: { type: [attachmentSchema], default: [] },
    attachments: { type: [attachmentSchema], default: [] },
    comments: { type: [commentSchema], default: [] },
    timeEstimate: { type: Number, default: 0 },
    timeSpent: { type: Number, default: 0 },
    timerStartTime: { type: Date, default: null },
    clientReview: {
      type: new Schema<IClientReview>(
        {
          status: { type: String, enum: ["pending", "approved", "rejected"], required: true },
          clientName: { type: String, required: true, trim: true },
          requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
          requestedAt: { type: Date, required: true },
          decidedBy: { type: String, trim: true },
          comment: { type: String, trim: true },
          decidedAt: { type: Date },
        },
        { _id: false },
      ),
      default: undefined,
    },
    reviewStatus: {
      type: String,
      enum: ["none", "pending", "approved", "rejected"],
      default: "none",
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    dependsOn: [{ type: Schema.Types.ObjectId, ref: "Task", default: [] }],
  },
  {
    timestamps: true,
  },
)

taskSchema.index({ board: 1, status: 1, order: 1 })
taskSchema.index({ assignees: 1 })

export const Task = mongoose.model<ITask>("Task", taskSchema)
