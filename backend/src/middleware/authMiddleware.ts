import type { Request, Response, NextFunction } from "express"
import jwt from "jsonwebtoken"
import { User } from "../models/User"

interface JwtPayload {
  userId: string
  iat?: number
}

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    throw new Error("JWT_SECRET no configurado")
  }
  return secret
}

declare global {
  namespace Express {
    interface Request {
      userId?: string
      userRole?: string
      userIsSuperAdmin?: boolean
    }
  }
}

export const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "No autorizado - Token no proporcionado" })
      return
    }

    const token = authHeader.split(" ")[1]
    const decoded = jwt.verify(token, getJwtSecret()) as JwtPayload
    const user = await User.findById(decoded.userId).select("_id role isActive passwordChangedAt")

    if (!user || user.isActive === false) {
      res.status(401).json({ error: "No autorizado - Usuario no disponible" })
      return
    }

    if (user.passwordChangedAt && decoded.iat && decoded.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
      res.status(401).json({ error: "No autorizado - Sesión expirada" })
      return
    }

    req.userId = decoded.userId
    req.userRole = user.role
    req.userIsSuperAdmin = user.role === "superadmin"
    next()
  } catch (error) {
    res.status(401).json({ error: "No autorizado - Token invalido" })
  }
}

export const requireSuperAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await authMiddleware(req, res, async () => {
    if (req.userRole !== "superadmin") {
      res.status(403).json({ error: "Acceso restringido a super administracion" })
      return
    }

    next()
  })
}
