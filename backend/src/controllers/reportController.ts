import type { Request, Response } from "express"
import mongoose from "mongoose"
import { Board, type IBoard } from "../models/Board"
import { BoardActivity } from "../models/BoardActivity"
import { Task, type ITask } from "../models/Task"
import { User } from "../models/User"
import { Workspace } from "../models/Workspace"
import { recordBoardActivity } from "../utils/boardActivity"
import { runEvidenceCheck } from "../utils/evidenceCheck"
import { renderEvidenceReport, type ReportTask } from "../utils/evidenceReport"
import { canUseBoard } from "./taskController"

const MAX_TASKS = 150

const HISTORY_ACTIONS = ["task.created", "task.moved", "task.evidence.uploaded", "task.review.requested", "task.review.approved", "task.review.rejected"]

type Scope = "evidence" | "approved" | "all"
const SCOPE_LABEL: Record<Scope, string> = {
  evidence: "Tareas con evidencia",
  approved: "Tareas aprobadas",
  all: "Todas las tareas",
}

const parseDate = (value: unknown, endOfDay = false) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}-03:00`)
  return Number.isNaN(date.getTime()) ? undefined : date
}

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "tablero"

const buildTasks = async (board: IBoard, tasks: ITask[], evidenceRange?: { from?: Date; to?: Date }): Promise<ReportTask[]> => {
  const taskIds = tasks.map((task) => task._id.toString())
  const history = await BoardActivity.find({
    board: board._id,
    action: { $in: HISTORY_ACTIONS },
    $or: [{ entityId: { $in: taskIds } }, { "metadata.taskId": { $in: taskIds } }],
  })
    .sort({ createdAt: 1 })
    .lean()

  const people = new Set<string>()
  for (const task of tasks) {
    task.assignees.forEach((id) => people.add(id.toString()))
    task.evidence.forEach((file) => people.add(file.uploadedBy.toString()))
    task.comments.forEach((comment) => people.add(comment.author.toString()))
  }
  history.forEach((event) => people.add(event.user.toString()))
  const users = await User.find({ _id: { $in: [...people].filter((id) => mongoose.Types.ObjectId.isValid(id)) } }).select("name").lean()
  const name = (id: unknown) => users.find((user) => user._id.toString() === String(id))?.name ?? "Persona que ya no está en TaskBoard"

  const inRange = (date: Date) => (!evidenceRange?.from || date >= evidenceRange.from) && (!evidenceRange?.to || date <= evidenceRange.to)

  const checks = await Promise.all(tasks.map((task) => runEvidenceCheck(board, task)))
  return tasks.map((task, index) => {
    const id = task._id.toString()
    const column = board.columns.find((item) => item.key === task.status)
    return {
      id,
      title: task.title,
      description: task.description,
      column: column?.name ?? task.status,
      columnColor: column?.color,
      reviewStatus: task.reviewStatus,
      assignees: task.assignees.map(name),
      dueDate: task.dueDate,
      createdAt: task.createdAt,
      checklist: task.checklist.map((item) => ({ label: item.label, done: item.done })),
      evidence: task.evidence
        .filter((file) => inRange(file.capture?.takenAt ?? file.createdAt))
        .map((file) => ({
          name: file.name,
          url: file.url,
          mimeType: file.mimeType,
          size: file.size,
          description: file.description,
          uploadedBy: name(file.uploadedBy),
          createdAt: file.createdAt,
          capture: file.capture,
          sha256: file.sha256,
        })),
      comments: task.comments.map((comment) => ({ author: name(comment.author), text: comment.text, at: comment.createdAt })),
      history: history
        .filter((event) => event.entityId === id || (event.metadata as { taskId?: string } | undefined)?.taskId === id)
        .map((event) => ({ at: event.createdAt, person: name(event.user), message: event.message, action: event.action })),
      check: checks[index],
      client: task.clientReview && {
        status: task.clientReview.status,
        clientName: task.clientReview.clientName,
        decidedBy: task.clientReview.decidedBy,
        comment: task.clientReview.comment,
        decidedAt: task.clientReview.decidedAt,
        requestedAt: task.clientReview.requestedAt,
      },
    }
  })
}

const sendPdf = async (req: Request, res: Response, board: IBoard, tasks: ReportTask[], scopeLabel: string, omitted: number, fileName: string) => {
  const [requester, workspace] = await Promise.all([
    User.findById(req.userId).select("name").lean(),
    board.workspaceId ? Workspace.findById(board.workspaceId).select("name").lean() : null,
  ])
  const pdf = await renderEvidenceReport({
    boardName: board.name,
    workspaceName: workspace?.name,
    scopeLabel,
    generatedBy: requester?.name ?? "TaskBoard",
    generatedAt: new Date(),
    tasks,
    omitted,
  })
  await recordBoardActivity(req, {
    boardId: board._id.toString(),
    userId: req.userId as string,
    action: "report.generated",
    entityType: "board",
    message: `Descargó un informe de evidencias (${scopeLabel.toLowerCase()}, ${tasks.length} ${tasks.length === 1 ? "tarea" : "tareas"})`,
  })
  res.setHeader("Content-Type", "application/pdf")
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`)
  res.setHeader("Content-Length", String(pdf.length))
  res.status(200).end(pdf)
}

export const getTaskReport = async (req: Request, res: Response): Promise<void> => {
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
    const tasks = await buildTasks(board, [task])
    const date = new Date().toISOString().slice(0, 10)
    await sendPdf(req, res, board, tasks, "Una tarea", 0, `informe-${slug(task.title)}-${date}.pdf`)
  } catch (error) {
    console.error("Error al generar el informe de la tarea:", error)
    if (!res.headersSent) res.status(500).json({ error: "No se pudo generar el informe" })
  }
}

export const getBoardReport = async (req: Request, res: Response): Promise<void> => {
  try {
    const board = await Board.findById(req.params.id)
    if (!board) {
      res.status(404).json({ error: "Tablero no encontrado" })
      return
    }
    if (!canUseBoard(board, req.userId)) {
      res.status(403).json({ error: "No tienes acceso a este tablero" })
      return
    }
    const scope: Scope = req.query.scope === "approved" || req.query.scope === "all" ? req.query.scope : "evidence"
    const from = parseDate(req.query.from)
    const to = parseDate(req.query.to, true)
    if (from && to && from > to) {
      res.status(400).json({ error: "La fecha de inicio es posterior a la fecha de término" })
      return
    }

    const order = new Map(board.columns.map((column) => [column.key, column.order]))
    let tasks = await Task.find({ board: board._id })
    const hasEvidenceInRange = (task: ITask) =>
      task.evidence.some((file) => {
        const at = file.capture?.takenAt ?? file.createdAt
        return (!from || at >= from) && (!to || at <= to)
      })
    if (scope === "approved") tasks = tasks.filter((task) => task.reviewStatus === "approved" && (!from && !to ? true : hasEvidenceInRange(task)))
    else if (scope === "evidence") tasks = tasks.filter(hasEvidenceInRange)
    else if (from || to) tasks = tasks.filter((task) => (!from || task.updatedAt >= from) && (!to || task.updatedAt <= to))
    tasks.sort((a, b) => (order.get(a.status) ?? 99) - (order.get(b.status) ?? 99) || a.order - b.order)

    const omitted = Math.max(0, tasks.length - MAX_TASKS)
    const report = await buildTasks(board, tasks.slice(0, MAX_TASKS), scope === "all" ? undefined : { from, to })
    const range = from || to ? ` · ${from ? String(req.query.from) : "inicio"} a ${to ? String(req.query.to) : "hoy"}` : ""
    const date = new Date().toISOString().slice(0, 10)
    await sendPdf(req, res, board, report, `${SCOPE_LABEL[scope]}${range}`, omitted, `informe-evidencias-${slug(board.name)}-${date}.pdf`)
  } catch (error) {
    console.error("Error al generar el informe del tablero:", error)
    if (!res.headersSent) res.status(500).json({ error: "No se pudo generar el informe" })
  }
}
