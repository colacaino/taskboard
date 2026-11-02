import type { IBoard } from "../models/Board"
import { Task, type ITask } from "../models/Task"
import { readStoredFile, sha256 } from "./storage"

export type FindingLevel = "alert" | "warn" | "info"

export interface Finding {
  level: FindingLevel
  code: string
  message: string
  evidenceId?: string
}

export interface CheckedFile {
  id: string
  name: string
  url: string
  mimeType?: string
  createdAt: Date
  sha256?: string
  capture?: { source?: string; takenAt?: Date; latitude?: number; longitude?: number; accuracy?: number; mocked?: boolean }
}

export interface CheckedTask {
  id: string
  title: string
  createdAt: Date
  checklist: { done: boolean }[]
  evidence: CheckedFile[]
}

export interface BoardEvidence {
  taskId: string
  taskTitle: string
  sha256?: string
  latitude?: number
  longitude?: number
  accuracy?: number
  mocked?: boolean
}

export const distanceMeters = (a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) => {
  const rad = Math.PI / 180
  const dLat = (b.latitude - a.latitude) * rad
  const dLng = (b.longitude - a.longitude) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const formatDistance = (meters: number) => (meters >= 1000 ? `${(meters / 1000).toFixed(meters >= 10_000 ? 0 : 1).replace(".", ",")} km` : `${Math.round(meters)} m`)
const quote = (text: string) => `«${text.length > 50 ? `${text.slice(0, 47)}…` : text}»`
const isImage = (file: CheckedFile) => /^image\//.test(file.mimeType ?? "") || /\.(jpe?g|png|webp)$/i.test(file.url)

const RELIABLE_ACCURACY = 100

export const checkEvidence = async (task: CheckedTask, others: BoardEvidence[]) => {
  const findings: Finding[] = []

  if (!task.evidence.length) {
    findings.push({ level: "alert", code: "no-evidence", message: "La tarea no tiene evidencia." })
  }

  const reference = others.filter((item) => item.latitude !== undefined && item.longitude !== undefined && !item.mocked && (item.accuracy ?? 0) <= RELIABLE_ACCURACY)
  const site =
    reference.length >= 3 ? { latitude: median(reference.map((item) => item.latitude!)), longitude: median(reference.map((item) => item.longitude!)) } : null

  for (const file of task.evidence) {
    const capture = file.capture
    const label = quote(file.name)

    if (file.sha256) {
      const elsewhere = others.find((item) => item.sha256 === file.sha256)
      const twiceHere = task.evidence.some((other) => other.id !== file.id && other.sha256 === file.sha256)
      if (elsewhere)
        findings.push({ level: "alert", code: "duplicate", evidenceId: file.id, message: `${label} es el mismo archivo que ya se usó como evidencia en ${quote(elsewhere.taskTitle)}.` })
      else if (twiceHere) findings.push({ level: "warn", code: "duplicate-here", evidenceId: file.id, message: `${label} está subido dos veces en esta tarea.` })
    }

    const content = await readStoredFile(file.url)
    if (!content) findings.push({ level: "alert", code: "missing-file", evidenceId: file.id, message: `${label} ya no está en el servidor.` })
    else if (file.sha256 && sha256(content) !== file.sha256)
      findings.push({ level: "alert", code: "modified", evidenceId: file.id, message: `${label} cambió después de subirse: no es el mismo archivo.` })

    if (!isImage(file)) continue

    if (capture?.mocked) {
      findings.push({ level: "alert", code: "mocked-location", evidenceId: file.id, message: `${label}: el teléfono informó una ubicación simulada (GPS falso).` })
      continue
    }

    const hasPlace = capture?.latitude !== undefined && capture?.longitude !== undefined
    if (!hasPlace) {
      findings.push({
        level: capture?.source === "camera" ? "warn" : "info",
        code: "no-location",
        evidenceId: file.id,
        message:
          capture?.source === "camera"
            ? `${label} se tomó sin ubicación: el teléfono no dio permiso o no tenía señal.`
            : `${label} no tiene ubicación (${capture?.source === "gallery" ? "se eligió de la galería" : "se subió desde la web"}).`,
      })
    } else {
      if ((capture.accuracy ?? 0) > RELIABLE_ACCURACY)
        findings.push({ level: "info", code: "low-accuracy", evidenceId: file.id, message: `${label}: la ubicación es poco precisa (±${Math.round(capture.accuracy!)} m).` })
      if (site) {
        const meters = distanceMeters(site, { latitude: capture.latitude!, longitude: capture.longitude! })
        const tolerance = Math.max(500, 3 * (capture.accuracy ?? 0))
        if (meters > tolerance)
          findings.push({
            level: meters > 5_000 ? "alert" : "warn",
            code: "far-away",
            evidenceId: file.id,
            message: `${label} se tomó a ${formatDistance(meters)} de donde se tomaron las demás fotos del tablero.`,
          })
      }
    }

    if (capture?.source === "gallery")
      findings.push({ level: "info", code: "from-gallery", evidenceId: file.id, message: `${label} se eligió de la galería: no se sabe cuándo se tomó en realidad.` })

    const takenAt = capture?.takenAt ?? file.createdAt
    if (capture?.source === "camera" && takenAt.getTime() < task.createdAt.getTime() - 86_400_000)
      findings.push({ level: "warn", code: "before-task", evidenceId: file.id, message: `${label} se tomó antes de que existiera la tarea.` })
  }

  const done = task.checklist.filter((item) => item.done).length
  if (task.checklist.length && done < task.checklist.length)
    findings.push({ level: "warn", code: "checklist", message: `La checklist está incompleta: ${done} de ${task.checklist.length} puntos.` })

  const order: Record<FindingLevel, number> = { alert: 0, warn: 1, info: 2 }
  findings.sort((a, b) => order[a.level] - order[b.level])

  const alerts = findings.filter((item) => item.level === "alert").length
  const warnings = findings.filter((item) => item.level === "warn").length
  const verdict: "ok" | "review" | "alert" = alerts ? "alert" : warnings ? "review" : "ok"
  const headline =
    verdict === "ok"
      ? task.evidence.length === 1
        ? "La evidencia no muestra problemas."
        : `Las ${task.evidence.length} evidencias no muestran problemas.`
      : verdict === "alert"
        ? alerts === 1
          ? "Hay una alerta: revísala antes de aprobar."
          : `Hay ${alerts} alertas: revísalas antes de aprobar.`
        : warnings === 1
          ? "Hay un punto a revisar con atención."
          : `Hay ${warnings} puntos a revisar con atención.`

  const located = task.evidence.filter((file) => file.capture?.latitude !== undefined && !file.capture.mocked).length
  return { verdict, headline, findings, stats: { evidence: task.evidence.length, located, siteKnown: Boolean(site) } }
}

export const boardEvidenceExcept = async (board: IBoard, taskId: string): Promise<BoardEvidence[]> => {
  const tasks = await Task.find({ board: board._id, _id: { $ne: taskId } }).select("title evidence.sha256 evidence.capture").lean()
  return tasks.flatMap((task) =>
    task.evidence.map((file) => ({
      taskId: String(task._id),
      taskTitle: task.title,
      sha256: file.sha256,
      latitude: file.capture?.latitude,
      longitude: file.capture?.longitude,
      accuracy: file.capture?.accuracy,
      mocked: file.capture?.mocked,
    })),
  )
}

export const runEvidenceCheck = async (board: IBoard, task: ITask) =>
  checkEvidence(
    {
      id: String(task._id),
      title: task.title,
      createdAt: task.createdAt,
      checklist: task.checklist.map((item) => ({ done: item.done })),
      evidence: task.evidence.map((file) => ({
        id: String(file._id),
        name: file.name,
        url: file.url,
        mimeType: file.mimeType,
        createdAt: file.createdAt,
        sha256: file.sha256,
        capture: file.capture,
      })),
    },
    await boardEvidenceExcept(board, String(task._id)),
  )
