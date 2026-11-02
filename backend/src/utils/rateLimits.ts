import type { Request } from "express"
import { ipKeyGenerator } from "express-rate-limit"
import jwt from "jsonwebtoken"

const ipKey = (req: Request) => ipKeyGenerator(req.ip ?? "")

export const authRateKey = (req: Request): string => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : ""
  return `${ipKey(req)}|${email}`
}

export const globalRateKey = (req: Request): string => {
  const header = req.headers.authorization
  if (header?.startsWith("Bearer ")) {
    try {
      const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET as string) as { userId?: string }
      if (decoded.userId) return `user:${decoded.userId}`
    } catch {
    }
  }
  return `ip:${ipKey(req)}`
}

export const hasMongoOperator = (value: unknown, depth = 0): boolean => {
  if (depth > 20 || value === null || typeof value !== "object") return false
  if (Array.isArray(value)) return value.some((item) => hasMongoOperator(item, depth + 1))
  return Object.entries(value).some(([key, item]) => key.startsWith("$") || hasMongoOperator(item, depth + 1))
}
