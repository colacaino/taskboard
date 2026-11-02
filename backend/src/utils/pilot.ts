import type { NextFunction, Request, Response } from "express"
import type { Server } from "socket.io"
import { Board } from "../models/Board"
import { Task } from "../models/Task"
import { User } from "../models/User"
import { Workspace, type IWorkspace } from "../models/Workspace"
import logger from "./logger"
import { PILOT_ENDED_MESSAGE, isPilotReadOnly } from "./planLimits"
import { webBase } from "./pricing"
import { sendEmail } from "./sendEmail"

const DAY = 86_400_000
export const PILOT_REMINDER_DAYS = 7

const longDate = (date: Date) => date.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" })

export const boardIsReadOnly = async (boardId: unknown): Promise<boolean> => {
  const board = await Board.findById(boardId).select("workspaceId").lean()
  if (!board?.workspaceId) return false
  const workspace = await Workspace.findById(board.workspaceId).select("plan pilotEndsAt").lean()
  return isPilotReadOnly(workspace)
}

const rejectEnded = (res: Response) => res.status(403).json({ error: PILOT_ENDED_MESSAGE, code: "PILOT_ENDED" })

const isRead = (req: Request) => req.method === "GET" || req.method === "HEAD"

const ALLOWED_WHEN_READ_ONLY = /\/(ai\/summary|leave)\/?$/

export const guardBoardParam = async (req: Request, res: Response, next: NextFunction, boardId: string) => {
  try {
    if (isRead(req) || ALLOWED_WHEN_READ_ONLY.test(req.path)) return next()
    if (await boardIsReadOnly(boardId)) return void rejectEnded(res)
    next()
  } catch (error) {
    next(error)
  }
}

export const guardTaskParam = async (req: Request, res: Response, next: NextFunction, taskId: string) => {
  try {
    if (isRead(req)) return next()
    const task = await Task.findById(taskId).select("board").lean()
    if (task && (await boardIsReadOnly(task.board))) return void rejectEnded(res)
    next()
  } catch (error) {
    next(error)
  }
}

const emailOwner = async (workspace: IWorkspace, subject: string, message: string) => {
  try {
    const owner = await User.findById(workspace.owner).select("email name").lean()
    if (owner) await sendEmail({ email: owner.email, subject, message: `Hola ${owner.name.split(" ")[0]}:\n\n${message}` })
  } catch (error) {
    logger.error("No se pudo enviar el aviso del piloto", error)
  }
}

const closeWhiteboards = async (io: Server | undefined, workspace: IWorkspace) => {
  if (!io) return
  const boards = await Board.find({ workspaceId: workspace._id }).select("_id").lean()
  for (const board of boards) {
    const boardId = board._id.toString()
    const sockets = await io.in(`board:${boardId}`).fetchSockets()
    for (const socket of sockets) {
      socket.data.whiteboard = { ...(socket.data.whiteboard || {}), [boardId]: { canDraw: false, canClear: false } }
    }
  }
}

export const runPilotJobs = async (io?: Server, now = new Date()) => {
  const summary = { reminded: 0, ended: 0 }

  const ending = await Workspace.find({
    plan: "pilot",
    pilotEndsAt: { $gt: now, $lte: new Date(now.getTime() + PILOT_REMINDER_DAYS * DAY) },
    pilotReminderSentAt: { $exists: false },
  })
  for (const workspace of ending) {
    await emailOwner(
      workspace,
      "Tu piloto de TaskBoard termina pronto",
      `El piloto de ${workspace.name} termina el ${longDate(workspace.pilotEndsAt as Date)}. Desde ese día podrán seguir viendo y descargando todo, pero no agregar ni cambiar información.\n\nNo se borra nada y no hay ningún cobro. Si quieren continuar, responde a quien te invitó.`,
    )
    workspace.pilotReminderSentAt = now
    await workspace.save()
    summary.reminded += 1
  }

  const ended = await Workspace.find({ plan: "pilot", pilotEndsAt: { $lte: now }, pilotEndedNoticeSentAt: { $exists: false } })
  for (const workspace of ended) {
    await closeWhiteboards(io, workspace)
    await emailOwner(
      workspace,
      "Tu piloto de TaskBoard terminó",
      `El piloto de ${workspace.name} terminó. El espacio quedó en modo de solo lectura: pueden ver y descargar todo, pero no agregar ni cambiar información.\n\nNo se borró nada y no hay ningún cobro. Entra aquí: ${webBase()}/dashboard`,
    )
    workspace.pilotEndedNoticeSentAt = now
    await workspace.save()
    summary.ended += 1
  }

  return summary
}

export const schedulePilotJobs = (io: Server) => {
  const run = () => runPilotJobs(io).catch((error) => logger.error("Error en las tareas del piloto", error))
  setTimeout(run, 45_000).unref()
  setInterval(run, 60 * 60_000).unref()
}
