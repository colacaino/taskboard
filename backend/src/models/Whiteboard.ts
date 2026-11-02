import mongoose, { Schema, type Document } from "mongoose"

export type WhiteboardItemType = "path" | "rect" | "ellipse" | "diamond" | "line" | "arrow" | "sticky" | "text" | "image" | "task"

export interface IWhiteboardItem {
  id: string
  type: WhiteboardItemType
  user: string
  x: number
  y: number
  w: number
  h: number
  points?: number[]
  stroke?: string
  fill?: string
  strokeWidth?: number
  text?: string
  fontSize?: number
  src?: string
  size?: number
  taskId?: string
  startId?: string | null
  endId?: string | null
  createdAt?: Date
}

export interface ILegacyStroke {
  id: string
  user: mongoose.Types.ObjectId
  color: string
  width: number
  points: number[]
  createdAt: Date
}

export interface IWhiteboard extends Document {
  board: mongoose.Types.ObjectId
  items: IWhiteboardItem[]
  strokes?: ILegacyStroke[]
  updatedAt: Date
}

const whiteboardSchema = new Schema<IWhiteboard>(
  {
    board: { type: Schema.Types.ObjectId, ref: "Board", required: true, unique: true },
    items: { type: Schema.Types.Mixed, default: () => [] },
    strokes: { type: Schema.Types.Mixed, default: undefined },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
)

export const Whiteboard = mongoose.model<IWhiteboard>("Whiteboard", whiteboardSchema)
