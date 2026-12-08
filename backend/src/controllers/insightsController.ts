import type { Request, Response } from "express"
import { Board } from "../models/Board"
import { BoardActivity } from "../models/BoardActivity"
import { Task } from "../models/Task"
import { User } from "../models/User"
import { canUseBoard } from "./taskController"

const HOUR = 3_600_000
const DAY = 24 * HOUR
const WEEKS = 8

const median = (values: number[]) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const round = (value: number | null, digits = 1) => (value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits)

type Move = { at: Date; to: string }

export const getBoardInsights = async (req: Request, res: Response): Promise<void> => {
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

    const now = Date.now()
    const since = new Date(now - 180 * DAY)
    const [tasks, events] = await Promise.all([
      Task.find({ board: board._id }).select("title status assignees dueDate reviewStatus evidence createdAt updatedAt clientReview startedAt workSessions timeEstimate timeSpent blocked").lean(),
      BoardActivity.find({
        board: board._id,
        createdAt: { $gte: since },
        action: { $in: ["task.created", "task.moved", "task.review.requested", "task.review.approved", "task.review.rejected"] },
      })
        .sort({ createdAt: 1 })
        .select("action entityId metadata createdAt")
        .lean(),
    ])

    const columns = [...board.columns].sort((a, b) => a.order - b.order)
    const doneKeys = new Set(columns.filter((column) => column.isDoneColumn).map((column) => column.key))
    const isDone = (status: string) => doneKeys.has(status)

    const moves = new Map<string, Move[]>()
    const createdIn = new Map<string, string>()
    for (const event of events) {
      if (!event.entityId) continue
      const metadata = (event.metadata ?? {}) as Record<string, unknown>
      if (event.action === "task.moved" && typeof metadata.toStatus === "string") {
        const list = moves.get(event.entityId) ?? []
        list.push({ at: event.createdAt, to: metadata.toStatus })
        moves.set(event.entityId, list)
      }
      if (event.action === "task.created" && typeof metadata.status === "string") createdIn.set(event.entityId, metadata.status)
    }

    const enteredColumn = (task: (typeof tasks)[number]) => {
      const list = moves.get(String(task._id)) ?? []
      const last = [...list].reverse().find((move) => move.to === task.status)
      return (last?.at ?? task.createdAt).getTime()
    }

    const finishedAt = (task: (typeof tasks)[number]) => {
      if (!isDone(task.status)) return null
      const list = moves.get(String(task._id)) ?? []
      const last = [...list].reverse().find((move) => isDone(move.to))
      if (last) return last.at.getTime()
      if (createdIn.has(String(task._id)) && isDone(createdIn.get(String(task._id))!)) return task.createdAt.getTime()
      return task.updatedAt.getTime()
    }

    const weekStart = (index: number) => now - (WEEKS - index) * 7 * DAY
    const weeks = Array.from({ length: WEEKS }, (_, index) => ({ start: new Date(weekStart(index)).toISOString(), created: 0, finished: 0 }))
    const bucket = (time: number) => {
      const index = Math.floor((time - weekStart(0)) / (7 * DAY))
      return index >= 0 && index < WEEKS ? index : -1
    }
    const finished = tasks.map((task) => ({ task, at: finishedAt(task) }))
    for (const { task, at } of finished) {
      const createdBucket = bucket(task.createdAt.getTime())
      if (createdBucket >= 0) weeks[createdBucket].created += 1
      if (at !== null) {
        const finishedBucket = bucket(at)
        if (finishedBucket >= 0) weeks[finishedBucket].finished += 1
      }
    }

    const leadTimes = (from: number, to: number) =>
      finished.filter(({ at }) => at !== null && at >= from && at < to).map(({ task, at }) => (at! - task.createdAt.getTime()) / DAY)
    const recentLead = leadTimes(now - 30 * DAY, now + 1)
    const previousLead = leadTimes(now - 60 * DAY, now - 30 * DAY)

    const requested = new Map<string, number>()
    const reviewHours: number[] = []
    let approved = 0
    let rejected = 0
    for (const event of events) {
      if (!event.entityId) continue
      const time = event.createdAt.getTime()
      if (event.action === "task.review.requested") requested.set(event.entityId, time)
      if (event.action === "task.review.approved" || event.action === "task.review.rejected") {
        if (time < now - 30 * DAY) {
          requested.delete(event.entityId)
          continue
        }
        if (event.action === "task.review.approved") approved += 1
        else rejected += 1
        const start = requested.get(event.entityId)
        if (start !== undefined) reviewHours.push((time - start) / HOUR)
        requested.delete(event.entityId)
      }
    }
    const waiting = tasks
      .filter((task) => task.reviewStatus === "pending")
      .map((task) => ({ _id: String(task._id), title: task.title, days: (now - (requested.get(String(task._id)) ?? task.updatedAt.getTime())) / DAY }))
      .sort((a, b) => b.days - a.days)

    const columnStats = columns.map((column) => {
      const inColumn = tasks.filter((task) => task.status === column.key)
      const ages = inColumn.map((task) => ({ task, days: (now - enteredColumn(task)) / DAY }))
      return {
        key: column.key,
        name: column.name,
        isDone: column.isDoneColumn,
        count: inColumn.length,
        medianDays: column.isDoneColumn ? null : round(median(ages.map((age) => age.days))),
        oldest: column.isDoneColumn
          ? []
          : ages
              .sort((a, b) => b.days - a.days)
              .slice(0, 3)
              .map(({ task, days }) => ({ _id: String(task._id), title: task.title, days: round(days) })),
      }
    })
    const bottleneck = columnStats
      .slice(1)
      .filter((column) => !column.isDone && column.count >= 2 && (column.medianDays ?? 0) >= 3)
      .sort((a, b) => (b.medianDays ?? 0) - (a.medianDays ?? 0) || columnStats.indexOf(b) - columnStats.indexOf(a))[0]

    const open = tasks.filter((task) => !isDone(task.status))
    const peopleIds = new Set<string>([
      String(board.owner),
      ...board.members.map(String),
      ...(board.supervisors ?? []).map(String),
      ...open.flatMap((task) => task.assignees.map(String)),
    ])
    const users = await User.find({ _id: { $in: [...peopleIds] } }).select("name").lean()
    const people = users
      .map((user) => {
        const mine = open.filter((task) => task.assignees.some((assignee) => String(assignee) === String(user._id)))
        return {
          _id: String(user._id),
          name: user.name,
          open: mine.length,
          overdue: mine.filter((task) => task.dueDate && task.dueDate.getTime() < now).length,
          inReview: mine.filter((task) => task.reviewStatus === "pending").length,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, "es"))
    const assignedPeople = people.filter((person) => person.open > 0)
    const average = assignedPeople.length ? assignedPeople.reduce((sum, person) => sum + person.open, 0) / assignedPeople.length : 0
    const workload = people.map((person) => ({ ...person, heavy: assignedPeople.length > 1 && person.open >= 4 && person.open >= average * 1.75 }))

    const monthAgo = now - 30 * DAY
    const startedRecently = tasks.filter((task) => task.startedAt && task.startedAt.getTime() >= monthAgo)
    const waitHours = startedRecently.map((task) => (task.startedAt!.getTime() - task.createdAt.getTime()) / HOUR)
    let activeMinutes = 0
    for (const task of tasks) {
      for (const session of task.workSessions ?? []) {
        const start = session.startedAt.getTime()
        if (start < monthAgo) continue
        activeMinutes += session.endedAt ? session.minutes : Math.min(24 * 60, Math.max(0, (now - start) / 60_000))
      }
    }
    const notStarted = open
      .filter((task) => task.assignees.length > 0 && !task.startedAt && !(task.workSessions ?? []).length && !(task.timeSpent > 0))
      .map((task) => ({ _id: String(task._id), title: task.title, days: (now - task.createdAt.getTime()) / DAY }))
      .sort((a, b) => b.days - a.days)
    const estimated = tasks.filter((task) => isDone(task.status) && task.timeEstimate > 0 && task.timeSpent > 0)
    const blockedTasks = open
      .filter((task) => task.blocked)
      .map((task) => ({
        _id: String(task._id),
        title: task.title,
        kind: task.blocked!.kind,
        reason: task.blocked!.reason,
        days: (now - new Date(task.blocked!.since).getTime()) / DAY,
      }))
      .sort((a, b) => b.days - a.days)
    const blockedByKind: Record<string, number> = { material: 0, dependency: 0, decision: 0, other: 0 }
    for (const item of blockedTasks) blockedByKind[item.kind] = (blockedByKind[item.kind] ?? 0) + 1

    const evidenceColumns = new Set(columns.filter((column) => column.requiresEvidence).map((column) => column.key))
    const needEvidence = tasks.filter((task) => evidenceColumns.has(task.status))
    const photos = tasks.flatMap((task) => task.evidence ?? []).filter((file) => file.mimeType?.startsWith("image/"))
    const fromField = photos.filter((photo) => photo.capture?.source === "camera")

    res.status(200).json({
      generatedAt: new Date(now).toISOString(),
      totals: {
        tasks: tasks.length,
        open: open.length,
        done: tasks.length - open.length,
        overdue: open.filter((task) => task.dueDate && task.dueDate.getTime() < now).length,
        unassigned: open.filter((task) => task.assignees.length === 0).length,
      },
      flow: {
        weeks,
        finished30: recentLead.length,
        finishedPrevious30: previousLead.length,
        leadTimeDays: round(median(recentLead)),
        leadTimePreviousDays: round(median(previousLead)),
      },
      review: {
        approved,
        rejected,
        rejectionRate: approved + rejected ? round(rejected / (approved + rejected), 2) : null,
        medianHours: round(median(reviewHours)),
        waiting: waiting.slice(0, 5).map((item) => ({ ...item, days: round(item.days) })),
        waitingCount: waiting.length,
      },
      time: {
        startedCount: startedRecently.length,
        waitMedianHours: round(median(waitHours)),
        activeMinutes: Math.round(activeMinutes),
        notStartedCount: notStarted.length,
        notStarted: notStarted.slice(0, 5).map((item) => ({ ...item, days: round(item.days) })),
        estimate: {
          tasks: estimated.length,
          estimatedMinutes: estimated.reduce((sum, task) => sum + task.timeEstimate, 0),
          spentMinutes: estimated.reduce((sum, task) => sum + task.timeSpent, 0),
        },
      },
      blocked: {
        count: blockedTasks.length,
        byKind: blockedByKind,
        tasks: blockedTasks.slice(0, 5).map((item) => ({ ...item, days: round(item.days) })),
      },
      columns: columnStats,
      bottleneck: bottleneck ? bottleneck.key : null,
      workload,
      evidence: {
        required: needEvidence.length,
        requiredWithEvidence: needEvidence.filter((task) => (task.evidence ?? []).length > 0).length,
        doneWithEvidence: tasks.filter((task) => isDone(task.status) && (task.evidence ?? []).length > 0).length,
        photos: photos.length,
        fromField: fromField.length,
        withLocation: fromField.filter((photo) => typeof photo.capture?.latitude === "number").length,
        mocked: fromField.filter((photo) => photo.capture?.mocked).length,
      },
      client: {
        pending: tasks.filter((task) => task.clientReview?.status === "pending").length,
        approved: tasks.filter((task) => task.clientReview?.status === "approved").length,
        rejected: tasks.filter((task) => task.clientReview?.status === "rejected").length,
      },
    })
  } catch (error) {
    console.error("Error al calcular indicadores:", error)
    res.status(500).json({ error: "Error interno del servidor" })
  }
}
