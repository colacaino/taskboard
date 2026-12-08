import type { BlockKind, Task, WorkSession } from "../types/Task"
import type { Board, BoardColumn } from "../types/Board"

export type BoardRules = Pick<Board, "columns"> & Partial<Pick<Board, "boardType" | "owner" | "supervisors" | "requireApprovalToClose">>

export const BLOCK_LABELS: Record<BlockKind, string> = {
  material: "Faltan materiales o recursos",
  dependency: "Espera a otra persona o equipo",
  decision: "Falta una decisión",
  other: "Otro motivo",
}

const idOf = (value: unknown): string => (typeof value === "string" ? value : String((value as { _id?: string } | null)?._id ?? ""))

export const responsibleOf = (task: Pick<Task, "responsible" | "assignees">): string | null => task.responsible || task.assignees?.[0] || null

export const collaboratorsOf = (task: Pick<Task, "responsible" | "assignees">): string[] => {
  const responsible = responsibleOf(task)
  return (task.assignees || []).filter((id) => id !== responsible)
}

export const sortedColumns = (board: BoardRules): BoardColumn[] => [...(board.columns || [])].sort((a, b) => a.order - b.order)

export const columnOf = (board: BoardRules, status: string) => (board.columns || []).find((column) => column.key === status)

export const isTaskDone = (board: BoardRules, task: Pick<Task, "status">) => Boolean(columnOf(board, task.status)?.isDoneColumn)

export const columnNeedsEvidence = (board: BoardRules, column?: BoardColumn) =>
  Boolean(column && (column.requiresEvidence || (column.isDoneColumn && board.boardType === "supervised")))

export const boardAsksEvidence = (board: BoardRules) => (board.columns || []).some((column) => columnNeedsEvidence(board, column))

export const canReviewBoard = (board: BoardRules, userId?: string) =>
  Boolean(userId && (idOf(board.owner) === userId || (board.supervisors || []).some((entry) => idOf(entry) === userId)))

export const openSessions = (task: Pick<Task, "workSessions">): WorkSession[] => (task.workSessions || []).filter((session) => !session.endedAt)

export const sessionOf = (task: Pick<Task, "workSessions">, userId?: string) => openSessions(task).find((session) => session.user === userId)

export const liveMinutes = (task: Pick<Task, "workSessions" | "timeSpent" | "timerStartTime">, now = Date.now()) => {
  const running = openSessions(task).reduce((sum, session) => sum + Math.max(0, now - new Date(session.startedAt).getTime()) / 60_000, 0)
  const legacy = task.timerStartTime ? Math.max(0, now - new Date(task.timerStartTime).getTime()) / 60_000 : 0
  return (task.timeSpent || 0) + Math.floor(running + legacy)
}

export const hasWorked = (task: Pick<Task, "workSessions" | "timeSpent" | "startedAt">) =>
  Boolean(task.startedAt || (task.timeSpent || 0) > 0 || (task.workSessions || []).length)

export const formatMinutes = (value?: number) => {
  const total = Math.max(0, Math.round(value || 0))
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (hours <= 0) return `${minutes} min`
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`
}

export const formatSpan = (ms: number) => {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  const hours = minutes / 60
  if (hours < 24) return formatMinutes(minutes)
  const days = Math.floor(hours / 24)
  const rest = Math.round(hours - days * 24)
  return rest ? `${days} d ${rest} h` : `${days} d`
}

export const formatClock = (seconds: number) => {
  const h = Math.floor(seconds / 3600)
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")
  const s = String(seconds % 60).padStart(2, "0")
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`
}

export const submitProblems = (board: BoardRules, task: Task): string[] => {
  const problems: string[] = []
  const pending = (task.checklist || []).filter((item) => !item.done).length
  if (pending > 0) problems.push(pending === 1 ? "Falta 1 paso del checklist" : `Faltan ${pending} pasos del checklist`)
  if (!task.evidence?.length && (task.evidenceHint?.trim() || boardAsksEvidence(board))) {
    problems.push(task.evidenceHint?.trim() ? `Falta la evidencia: ${task.evidenceHint.trim()}` : "Falta subir evidencia")
  }
  if (task.blocked) problems.push("La tarea está marcada como bloqueada")
  return problems
}

export type StepTone = "mine" | "attention" | "waiting" | "danger" | "ok" | "neutral"

export interface NextStep {
  label: string
  tone: StepTone
  mine: boolean
}

interface StepContext {
  board: BoardRules
  userId?: string
  names?: Record<string, string>
  waitingOn?: number
}

const firstName = (name?: string) => (name ? name.trim().split(/\s+/)[0] : "")

export const nextStep = (task: Task, { board, userId, names = {}, waitingOn = 0 }: StepContext): NextStep | null => {
  if (isTaskDone(board, task)) return null
  const responsible = responsibleOf(task)
  const iAmResponsible = Boolean(userId && responsible === userId)
  const iAmOnIt = Boolean(userId && (task.assignees || []).includes(userId))
  const reviewer = canReviewBoard(board, userId)
  const who = firstName(responsible ? names[responsible] : undefined)

  if (task.blocked) return { label: "Bloqueada", tone: "danger", mine: Boolean(userId && task.blocked.helper === userId) }
  if (waitingOn > 0) return { label: waitingOn === 1 ? "Espera 1 tarea" : `Espera ${waitingOn} tareas`, tone: "waiting", mine: false }
  if (task.reviewStatus === "pending") {
    return reviewer ? { label: "Te toca revisar", tone: "attention", mine: true } : { label: "Espera revisión", tone: "waiting", mine: false }
  }
  if (task.clientReview?.status === "pending") return { label: "Espera al cliente", tone: "waiting", mine: false }
  if (task.reviewStatus === "rejected") {
    return iAmOnIt ? { label: "Te toca corregir", tone: "attention", mine: true } : { label: who ? `${who} debe corregir` : "Devuelta para corregir", tone: "waiting", mine: false }
  }
  if (task.reviewStatus === "approved") {
    return { label: "Aprobada, falta cerrarla", tone: "ok", mine: iAmOnIt || reviewer }
  }
  if (!responsible) return { label: "Sin responsable", tone: "neutral", mine: false }

  const mine = sessionOf(task, userId)
  if (mine) return { label: "Trabajando ahora", tone: "mine", mine: true }
  const working = openSessions(task)[0]
  if (working) return { label: `${firstName(names[working.user]) || "Alguien"} está trabajando`, tone: "waiting", mine: false }

  const started = hasWorked(task)
  const problems = started ? submitProblems(board, task) : []
  if (iAmResponsible || iAmOnIt) {
    if (!started) return { label: "Te toca empezar", tone: "mine", mine: true }
    if (problems.some((problem) => problem.startsWith("Falta la evidencia") || problem === "Falta subir evidencia") && !(task.checklist || []).some((item) => !item.done)) {
      return { label: "Falta evidencia", tone: "attention", mine: true }
    }
    if (problems.length === 0 && (task.checklist?.length || task.evidence?.length)) return { label: "Lista para enviar a revisión", tone: "mine", mine: true }
    return { label: "Te toca continuar", tone: "mine", mine: true }
  }
  if (!started) return { label: who ? `${who} aún no empieza` : "Sin empezar", tone: "neutral", mine: false }
  return { label: who ? `La lleva ${who}` : "En curso", tone: "neutral", mine: false }
}

export const taskTimes = (task: Task, now = Date.now()) => {
  const created = new Date(task.createdAt).getTime()
  const started = task.startedAt ? new Date(task.startedAt).getTime() : null
  const completed = task.completedAt ? new Date(task.completedAt).getTime() : null
  const requested = task.reviewRequestedAt ? new Date(task.reviewRequestedAt).getTime() : null
  const reviewed = task.reviewedAt ? new Date(task.reviewedAt).getTime() : null
  const end = completed ?? now
  let review: number | null = null
  if (requested !== null) {
    if (task.reviewStatus === "pending") review = now - requested
    else if (reviewed !== null && reviewed >= requested) review = reviewed - requested
  }
  return {
    waiting: started !== null ? started - created : completed !== null ? null : now - created,
    waitingOpen: started === null && completed === null,
    activeMinutes: liveMinutes(task, now),
    review,
    reviewOpen: task.reviewStatus === "pending",
    total: end - created,
    totalOpen: completed === null,
  }
}
