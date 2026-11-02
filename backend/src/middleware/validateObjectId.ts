import type { NextFunction, Request, Response } from "express"
import mongoose from "mongoose"

export const validateObjectIdParam = (req: Request, res: Response, next: NextFunction, value: string): void => {
  if (!mongoose.isValidObjectId(value)) {
    res.status(400).json({ error: "Identificador inválido" })
    return
  }
  next()
}
