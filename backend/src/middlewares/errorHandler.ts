import type { Request, Response, NextFunction } from "express"
import multer from "multer"
import { AppError } from "../utils/AppError"
import logger from "../utils/logger"

export const globalErrorHandler = (
    err: Error | AppError,
    req: Request,
    res: Response,
    _next: NextFunction
): void => {
    let statusCode = 500
    let message = "Error interno del servidor"

    if (err instanceof AppError) {
        statusCode = err.statusCode
        message = err.message
    } else if (err instanceof multer.MulterError) {
        statusCode = err.code === "LIMIT_FILE_SIZE" ? 413 : 400
        message = err.code === "LIMIT_FILE_SIZE" ? "El archivo supera el tamaño máximo de 5 MB" : "Error en el archivo subido"
    } else if (err.name === "ValidationError") {
        statusCode = 400
        message = err.message
    } else if (err.name === "CastError") {
        statusCode = 400
        message = "Dato proporcionado no tiene el formato correcto"
    } else if (err.message === "UNSUPPORTED_FILE_TYPE") {
        statusCode = 415
        message = "Formato de archivo no admitido. Usa PDF, PNG, JPG o Word."
    } else if (err.message === "Not allowed by CORS") {
        statusCode = 403
        message = "Origen no permitido"
    }

    if (statusCode >= 500) {
        logger.error(`[${req.method} ${req.originalUrl}]`, err)
    }

    res.status(statusCode).json({
        error: message,
        stack: process.env.NODE_ENV === "development" ? err.stack : undefined,
    })
}
