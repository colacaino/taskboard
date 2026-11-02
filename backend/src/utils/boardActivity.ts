import type { Request } from "express"
import { BoardActivity, type BoardActivityEntityType } from "../models/BoardActivity"

const boardRoom = (boardId: string) => `board:${boardId}`

interface RecordBoardActivityInput {
  boardId: string
  userId?: string
  action: string
  entityType: BoardActivityEntityType
  entityId?: string
  message: string
  metadata?: Record<string, unknown>
}

export const recordBoardActivity = async (
  req: Request,
  input: RecordBoardActivityInput,
): Promise<void> => {
  const { boardId, userId, action, entityType, entityId, message, metadata } = input
  if (!userId) return

  try {
    const activity = await BoardActivity.create({
      board: boardId,
      user: userId,
      action,
      entityType,
      entityId,
      message,
      metadata,
    })

    const populated = await activity.populate("user", "name email role")
    req.io?.to(boardRoom(boardId)).emit("board:activity", populated)
  } catch (error) {
    console.error("Error al registrar actividad del tablero:", error)
  }
}
