import type { NextFunction, Request, Response } from "express"
import multer from "multer"
import { Board } from "../models/Board"
import { Whiteboard } from "../models/Whiteboard"
import { recordBoardActivity } from "../utils/boardActivity"
import { deleteStoredFiles, enforceStorageLimit, uploadedFileUrl } from "../utils/storage"
import { imageUpload } from "../utils/upload"
import { MAX_ITEMS, loadWhiteboardItems, whiteboardAccess } from "../utils/whiteboard"

const canSeeBoard = (board: InstanceType<typeof Board>, userId?: string) => {
  if (!userId) return false
  const id = userId.toString()
  return (
    board.owner.toString() === id ||
    board.members.some((user) => user.toString() === id) ||
    board.observers.some((user) => user.toString() === id) ||
    (board.supervisors || []).some((user) => user.toString() === id)
  )
}

export const getBoardWhiteboard = async (req: Request, res: Response): Promise<void> => {
  try {
    const board = await Board.findById(req.params.id).select("owner members observers supervisors isPersonal")
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (!canSeeBoard(board, req.userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }
    const { items, updatedAt } = await loadWhiteboardItems(board._id)
    res.status(200).json({
      items: items.map(({ createdAt: _createdAt, ...item }) => ({ ...item, user: item.user?.toString() })),
      maxItems: MAX_ITEMS,
      updatedAt,
      ...whiteboardAccess(board, req.userId as string),
    })
  } catch (error) {
    console.error("Error al obtener la pizarra:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const clearBoardWhiteboard = async (req: Request, res: Response): Promise<void> => {
  try {
    const board = await Board.findById(req.params.id).select("owner members observers supervisors isPersonal")
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (!whiteboardAccess(board, req.userId as string).canClear) {
      res.status(403).json({ error: "Solo el dueño o un supervisor puede limpiar la pizarra" })
      return
    }
    const { items } = await loadWhiteboardItems(board._id)
    await Whiteboard.updateOne({ board: board._id }, { $set: { items: [] } }, { upsert: true })
    await deleteStoredFiles(items.filter((item) => item.type === "image").map((item) => item.src))
    req.io?.to(`board:${board._id}`).emit("wb:clear", { user: req.userId })
    await recordBoardActivity(req, {
      boardId: board._id.toString(),
      userId: req.userId as string,
      action: "whiteboard.cleared",
      entityType: "board",
      message: "Limpió la pizarra",
    })
    res.status(200).json({ ok: true })
  } catch (error) {
    console.error("Error al limpiar la pizarra:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}

export const receiveWhiteboardImage = (req: Request, res: Response, next: NextFunction) => {
  imageUpload.single("image")(req, res, (error: unknown) => {
    if (!error) return next()
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "La imagen pesa más de 5 MB. Prueba con una más liviana." })
      return
    }
    res.status(415).json({ error: "Formato no admitido. Usa PNG, JPG, WEBP o GIF." })
  })
}

export const uploadWhiteboardImage = async (req: Request, res: Response): Promise<void> => {
  const file = (req as Request & { file?: Express.Multer.File & { location?: string } }).file
  try {
    const board = await Board.findById(req.params.id).select("owner members observers supervisors isPersonal workspaceId")
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (!whiteboardAccess(board, req.userId as string).canDraw) {
      res.status(403).json({ error: "No tienes permiso para editar esta pizarra" })
      return
    }
    if (!file) {
      res.status(400).json({ error: "Elige una imagen para subir" })
      return
    }
    const storageError = await enforceStorageLimit(board, file)
    if (storageError) {
      res.status(403).json({ error: storageError, code: "PLAN_LIMIT" })
      return
    }
    res.status(201).json({ url: uploadedFileUrl(file), size: file.size })
  } catch (error) {
    console.error("Error al subir imagen de la pizarra:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
