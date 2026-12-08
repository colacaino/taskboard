import type { BlockKind, Board, BoardColumn, Task, WorkSession } from "./types"

export type BoardRules = Pick<Board, "boardType" | "columns"> & { requireApprovalToClose?: boolean }

export const BLOCK_LABELS: Record<BlockKind, string> = {
  material: "Faltan materiales o recursos",
  dependency: "Espera a otra persona o equipo",
  decision: "Falta una decisión",
  other: "Otro motivo",
}

export const responsibleOf = (task: Pick<Task, "responsible" | "assignees">): string | null => task.responsible || task.assignees?.[0] || null

export const columnNeedsEvidence = (board: BoardRules | undefined, column?: BoardColumn) =>
  Boolean(column && (column.requiresEvidence || (column.isDoneColumn && board?.boardType === "supervised")))

export const boardAsksEvidence = (board: BoardRules) => board.columns.some((column) => columnNeedsEvidence(board, column))

export const openSessions = (task: Pick<Task, "workSessions">): WorkSession[] => (task.workSessions ?? []).filter((session) => !session.endedAt)

export const sessionOf = (task: Pick<Task, "workSessions">, userId?: string) => openSessions(task).find((session) => session.user === userId)

export const liveMinutes = (task: Pick<Task, "workSessions" | "timeSpent" | "timerStartTime">, now = Date.now()) => {
  const running = openSessions(task).reduce((sum, session) => sum + Math.max(0, now - new Date(session.startedAt).getTime()) / 60_000, 0)
  const legacy = task.timerStartTime ? Math.max(0, now - new Date(task.timerStartTime).getTime()) / 60_000 : 0
  return (task.timeSpent ?? 0) + Math.floor(running + legacy)
}

export const hasWorked = (task: Pick<Task, "workSessions" | "timeSpent" | "startedAt">) =>
  Boolean(task.startedAt || (task.timeSpent ?? 0) > 0 || (task.workSessions ?? []).length)

export const formatMinutes = (total: number) => {
  const rounded = Math.max(0, Math.round(total))
  if (rounded < 60) return `${rounded} min`
  const rest = rounded % 60
  return rest ? `${Math.floor(rounded / 60)} h ${rest} min` : `${Math.floor(rounded / 60)} h`
}

export const formatSpan = (ms: number) => {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60 * 24) return formatMinutes(minutes)
  const days = Math.floor(minutes / 1440)
  const hours = Math.round((minutes - days * 1440) / 60)
  return hours ? `${days} d ${hours} h` : `${days} d`
}

export const submitProblems = (board: BoardRules, task: Task): string[] => {
  const problems: string[] = []
  const pending = task.checklist.filter((item) => !item.done).length
  if (pending > 0) problems.push(pending === 1 ? "Falta 1 paso de la checklist" : `Faltan ${pending} pasos de la checklist`)
  if (!task.evidence.length && (task.evidenceHint?.trim() || boardAsksEvidence(board))) {
    problems.push(task.evidenceHint?.trim() ? `Falta la evidencia: ${task.evidenceHint.trim()}` : "Falta tomar la evidencia")
  }
  if (task.blocked) problems.push("La tarea está marcada como bloqueada")
  return problems
}
