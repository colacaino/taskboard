import dotenv from "dotenv"
dotenv.config()

import express from "express"
import cors from "cors"
import helmet from "helmet"
import morgan from "morgan"
import rateLimit from "express-rate-limit"
import path from "path"
import { createServer } from "http"
import { Server } from "socket.io"
import jwt from "jsonwebtoken"
import { Board } from "./models/Board"
import { User } from "./models/User"
import authRoutes from "./routes/authRoutes"
import accountRoutes from "./routes/accountRoutes"
import adminRoutes from "./routes/adminRoutes"
import boardRoutes from "./routes/boardRoutes"
import notificationRoutes from "./routes/notificationRoutes"
import publicRoutes from "./routes/publicRoutes"
import taskRoutes from "./routes/taskRoutes"
import workspaceRoutes from "./routes/workspaceRoutes"
import invitationRoutes from "./routes/invitationRoutes"
import billingRoutes from "./routes/billingRoutes"
import { getPublicConfig } from "./controllers/companyInvitationController"
import oauthRoutes from "./routes/oauthRoutes"
import { isValidFileRequest, signFilesInResponses, signingSocketParser } from "./utils/fileAccess"
import { streamStoredFile } from "./utils/storage"
import { boardIsReadOnly } from "./utils/pilot"
import exportRoutes from "./routes/exportRoutes"
import analyticsRoutes from "./routes/analyticsRoutes"
import { globalErrorHandler } from "./middlewares/errorHandler"
import { handleWebhook } from "./controllers/billingController"
import logger from "./utils/logger"
import { registerWhiteboardHandlers, whiteboardAccess } from "./utils/whiteboard"
import { isDevelopmentEnv, productionConfigProblems } from "./utils/env"
import { authRateKey, globalRateKey, hasMongoOperator } from "./utils/rateLimits"

declare global {
  namespace Express {
    interface Request {
      io?: Server
    }
  }
}

const requiredEnvVars = ["MONGODB_URI", "JWT_SECRET"] as const
const missingEnvVars = requiredEnvVars.filter((name) => !process.env[name])
if (missingEnvVars.length > 0) {
  throw new Error(`Faltan variables de entorno requeridas: ${missingEnvVars.join(", ")}`)
}

if (!isDevelopmentEnv()) {
  const problems = productionConfigProblems()
  if (problems.length > 0) throw new Error(`Configuración insegura para producción: ${problems.join("; ")}`)
}

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    throw new Error("JWT_SECRET no configurado")
  }
  return secret
}

const canAccessBoard = (
  board: {
    owner: { toString: () => string }
    members: Array<{ toString: () => string }>
    observers: Array<{ toString: () => string }>
    supervisors?: Array<{ toString: () => string }>
  },
  userId: string,
) => {
  const normalized = userId.toString()
  return (
    board.owner.toString() === normalized ||
    board.members.some((member) => member.toString() === normalized) ||
    board.observers.some((observer) => observer.toString() === normalized) ||
    (board.supervisors || []).some((supervisor) => supervisor.toString() === normalized)
  )
}

const app = express()

app.set("trust proxy", 1)

app.use(helmet())

const globalLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX_GLOBAL) || 600,
  keyGenerator: globalRateKey,
  message: { error: "Demasiadas peticiones desde esta IP, por favor intenta mas tarde." },
  skip: () => process.env.NODE_ENV === "test",
  standardHeaders: true,
  legacyHeaders: false,
})

const authLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX_AUTH) || 10,
  keyGenerator: authRateKey,
  message: { error: "Demasiados intentos de autenticación, por favor intenta mas tarde." },
  skip: () => process.env.NODE_ENV === "test",
  standardHeaders: true,
  legacyHeaders: false,
})

const authIpLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX_AUTH_IP) || 100,
  message: { error: "Demasiados intentos de autenticación desde esta red, por favor intenta mas tarde." },
  skip: () => process.env.NODE_ENV === "test",
  standardHeaders: true,
  legacyHeaders: false,
})

const httpServer = createServer(app)
const socketOrigins = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : ["http://localhost:5173"]
const io = new Server(httpServer, {
  parser: signingSocketParser,
  cors: {
    origin: process.env.NODE_ENV === "development" ? true : socketOrigins,
    credentials: true,
  },
})

io.use(async (socket, next) => {
  try {
    const rawToken = socket.handshake.auth?.token
    if (typeof rawToken !== "string" || !rawToken.trim()) {
      next(new Error("No autorizado"))
      return
    }

    const token = rawToken.replace(/^Bearer\s+/i, "")
    const decoded = jwt.verify(token, getJwtSecret()) as { userId: string; iat?: number }
    const user = await User.findById(decoded.userId).select("_id name role isActive passwordChangedAt")

    if (!user || user.isActive === false) {
      next(new Error("No autorizado"))
      return
    }

    if (user.passwordChangedAt && decoded.iat && decoded.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
      next(new Error("No autorizado"))
      return
    }

    socket.data.userId = user._id.toString()
    socket.data.userRole = user.role
    socket.data.userName = user.name
    next()
  } catch (error) {
    next(new Error("No autorizado"))
  }
})

io.on("connection", (socket) => {
  socket.on("board:join", async (boardId: string) => {
    try {
      if (typeof boardId !== "string" || !boardId.trim()) return
      const userId = socket.data.userId as string | undefined
      if (!userId) return

      const board = await Board.findById(boardId).select("owner members observers supervisors")
      if (!board) return

      if (!canAccessBoard(board, userId)) return
      const access = (await boardIsReadOnly(boardId)) ? { canDraw: false, canClear: false } : whiteboardAccess(board, userId)
      socket.data.whiteboard = { ...(socket.data.whiteboard || {}), [boardId]: access }
      socket.join(`board:${boardId}`)
    } catch (error) {
      logger.error("Error al unir socket al tablero:", error)
    }
  })

  socket.on("board:leave", (boardId: string) => {
    if (typeof boardId !== "string" || !boardId.trim()) return
    socket.leave(`board:${boardId}`)
  })

  registerWhiteboardHandlers(socket)

  const userId = socket.data.userId as string | undefined
  if (userId) {
    socket.join(`user:${userId}`)
  }
})

const allowedOrigins = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : ["http://localhost:5173"]
app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV === "development") {
        callback(null, true)
      } else {
        callback(new Error("Not allowed by CORS"))
      }
    },
    credentials: true,
    exposedHeaders: ["Content-Disposition"],
  })
)
app.post("/api/billing/webhook", express.raw({ type: "application/json" }), handleWebhook)
app.use(express.json({ limit: "256kb" }))
app.use((req, res, next) => {
  if (hasMongoOperator(req.body)) {
    res.status(400).json({ error: "Datos no válidos" })
    return
  }
  next()
})

morgan.token("safe-url", (req) =>
  String((req as express.Request).originalUrl).replace(/(reset-password|client-review|invitations)\/[^/?]+/, "$1/***"),
)
const morganFormat = isDevelopmentEnv() ? "dev" : ':remote-addr [:date[clf]] ":method :safe-url" :status :res[content-length] :response-time ms'
if (process.env.NODE_ENV !== "test") app.use(morgan(morganFormat, { stream: logger.stream }))

app.use(signFilesInResponses)

app.use("/api", globalLimiter)

app.get("/files/:name", async (req, res) => {
  const { name } = req.params
  if (!/^[A-Za-z0-9._-]{1,200}$/.test(name) || name.startsWith(".") || !isValidFileRequest(name, req.query.exp, req.query.sig)) {
    res.status(403).json({ error: "Este enlace venció o no es válido. Vuelve a abrir el archivo desde TaskBoard." })
    return
  }
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox")
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin")
  res.setHeader("Cache-Control", "private, max-age=3600")
  res.type(path.extname(name) || "application/octet-stream")
  if (!/\.(png|jpe?g|webp|gif)$/i.test(name)) res.setHeader("Content-Disposition", "attachment")
  await streamStoredFile(name, res)
})
app.use((req, _res, next) => {
  req.io = io
  next()
})


app.use("/api/auth", authIpLimiter, authLimiter, authRoutes)
app.use("/api/account", accountRoutes)
app.use("/api/admin", adminRoutes)
app.use("/api/boards", boardRoutes)
app.use("/api/notifications", notificationRoutes)
app.use("/api/tasks", taskRoutes)
app.get("/api/config", getPublicConfig)
app.use("/api/oauth", oauthRoutes)
app.use("/api/public", publicRoutes)
app.use("/api/workspaces", workspaceRoutes)
app.use("/api/invitations", invitationRoutes)

app.use("/api/billing", billingRoutes)

app.use("/api/workspaces", exportRoutes)
app.use("/api/workspaces", analyticsRoutes)

app.get("/", (_req, res) => {
  res.json({ message: "Servidor de TaskBoard funcionando" })
})

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", uptime: process.uptime() })
})

app.use(globalErrorHandler)

export { app, httpServer, io }
