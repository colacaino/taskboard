import mongoose, { Schema, type Document } from "mongoose"

export type AutomationTrigger = "task.moved" | "task.approved" | "task.assigned"
export type AutomationAction = "request_review" | "move_task" | "notify_assignees" | "record_activity"

export interface IAutomation {
  _id: mongoose.Types.ObjectId
  trigger: AutomationTrigger
  triggerValue?: string
  action: AutomationAction
  actionValue?: string
  isActive: boolean
  label?: string
}

export interface IBoardColumn {
  _id: mongoose.Types.ObjectId
  key: string
  name: string
  order: number
  color?: string
  isDoneColumn: boolean
  requiresEvidence?: boolean
  tasks?: any[]

}

export interface IBoardFile {
  _id: mongoose.Types.ObjectId
  name: string
  url: string
  description?: string
  mimeType?: string
  size?: number
  uploadedBy: mongoose.Types.ObjectId
  createdAt: Date
  task?: mongoose.Types.ObjectId
  kind: "board" | "task-evidence"
}

export interface IBoard extends Document {
  _id: mongoose.Types.ObjectId
  name: string
  description?: string
  isPersonal: boolean
  password?: string
  removedUsers?: mongoose.Types.ObjectId[]
  owner: mongoose.Types.ObjectId
  members: mongoose.Types.ObjectId[]
  observers: mongoose.Types.ObjectId[]
  supervisors: mongoose.Types.ObjectId[]
  boardType: "personal" | "team" | "supervised" | "classroom"
  columns: IBoardColumn[]
  files: IBoardFile[]
  columnManagers: mongoose.Types.ObjectId[]
  automations: IAutomation[]
  workspaceId?: mongoose.Types.ObjectId
  requireApprovalToClose: boolean
  createdAt: Date
  updatedAt: Date
}

const columnSchema = new Schema<IBoardColumn>(
  {
    key: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    order: {
      type: Number,
      default: 0,
    },
    color: {
      type: String,
      default: "#e2e8f0",
    },
    isDoneColumn: {
      type: Boolean,
      default: false,
    },
    requiresEvidence: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true },
)

const fileSchema = new Schema<IBoardFile>(
  {
    name: { type: String, required: true },
    url: { type: String, required: true },
    description: { type: String, trim: true },
    mimeType: { type: String },
    size: { type: Number },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdAt: { type: Date, default: Date.now },
    task: { type: Schema.Types.ObjectId, ref: "Task" },
    kind: { type: String, enum: ["board", "task-evidence"], default: "board" },
  },
  { _id: true },
)

const boardSchema = new Schema<IBoard>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    isPersonal: {
      type: Boolean,
      default: true,
    },
    boardType: {
      type: String,
      enum: ["personal", "team", "supervised", "classroom"],
      default: "personal",
    },
    password: {
      type: String,
      required: function (this: IBoard) {
        return !this.isPersonal
      },
    },
    removedUsers: [{ type: Schema.Types.ObjectId, ref: "User" }],
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    members: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    observers: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    supervisors: {
      type: [Schema.Types.ObjectId],
      ref: "User",
      default: [],
    },
    columnManagers: {
      type: [Schema.Types.ObjectId],
      ref: "User",
      default: [],
    },
    columns: {
      type: [columnSchema],
      default: () => [
        {
          _id: new mongoose.Types.ObjectId(),
          key: "todo",
          name: "Por hacer",
          order: 0,
          color: "#fee2e2",
          isDoneColumn: false,
        },
        {
          _id: new mongoose.Types.ObjectId(),
          key: "doing",
          name: "En progreso",
          order: 1,
          color: "#fef3c7",
          isDoneColumn: false,
        },
        {
          _id: new mongoose.Types.ObjectId(),
          key: "done",
          name: "Listo",
          order: 2,
          color: "#dcfce7",
          isDoneColumn: true,
        },
      ],
    },
    files: {
      type: [fileSchema],
      default: [],
    },
    automations: {
      type: [
        new Schema<IAutomation>(
          {
            trigger: { type: String, required: true },
            triggerValue: { type: String },
            action: { type: String, required: true },
            actionValue: { type: String },
            isActive: { type: Boolean, default: true },
            label: { type: String },
          },
          { _id: true },
        ),
      ],
      default: [],
    },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: false,
    },
    requireApprovalToClose: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.password
        delete ret.removedUsers
        return ret
      },
    },
  },
)

boardSchema.index({ owner: 1 })
boardSchema.index({ members: 1 })
boardSchema.index({ workspaceId: 1 })

export const Board = mongoose.model<IBoard>("Board", boardSchema)
