import type { Request, Response } from "express"
import { Board } from "../models/Board"
import { Task } from "../models/Task"
import { runEvidenceCheck } from "../utils/evidenceCheck"
import { canUseBoard } from "./taskController"

export const getEvidenceCheck = async (req: Request, res: Response): Promise<void> => {
  try {
    const task = await Task.findById(req.params.id)
    if (!task) {
      res.status(404).json({ error: "Esta tarea ya no existe" })
      return
    }
    const board = await Board.findById(task.board)
    if (!board || !canUseBoard(board, req.userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }
    res.status(200).json({ ...(await runEvidenceCheck(board, task)), checkedAt: new Date() })
  } catch (error) {
    console.error("Error en la pre-revisión de evidencia:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
