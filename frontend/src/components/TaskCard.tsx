import React, { useEffect, useRef, useState } from "react"
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckSquare,
  Download,
  Ban,
  FileCheck2,
  Hand,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Trash2,
  Upload,
  MapPin,
  Smartphone,
  UserCheck,
} from "lucide-react"
import type { Task, TaskAttachment } from "../types/Task"
import type { BoardColumn } from "../types/Board"
import { getFileUrl } from "../services/authAPI"
import { useBoardWork } from "./kanban/boardContext"
import { columnNeedsEvidence, formatClock, formatMinutes, hasWorked, liveMinutes, nextStep, openSessions, responsibleOf, sessionOf } from "../utils/taskState"
import {
  AvatarStack,
  Badge,
  Button,
  ConfirmDialog,
  Field,
  IconButton,
  Menu,
  MenuItem,
  MenuSeparator,
  Modal,
  ReviewTag,
  Textarea,
  cn,
  tintFor,
} from "./ui"

interface TaskCardProps {
  task: Task
  onMoveTask: (taskId: string, newStatus: string) => Promise<boolean>
  onEditTask: (task: Task) => void
  onDeleteTask: (id: string) => Promise<boolean>
  onUploadEvidence: (taskId: string, file: File, description?: string) => Promise<boolean>
  onToggleTimer: (taskId: string) => Promise<void>
  previousColumn?: BoardColumn
  nextColumn?: BoardColumn
  currentColumn?: BoardColumn
  memberNames?: Record<string, string>
  setDraggingTaskId: (taskId: string | null) => void
  blockedCount?: number
  readOnly?: boolean
}

const tagTint = (tag: string) => tintFor(tag.toLowerCase())

const formatSize = (bytes?: number) => {
  const kb = (bytes || 0) / 1024
  return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`
}

const dueLabel = (date: Date, today: Date) => {
  const days = Math.round((date.getTime() - today.getTime()) / 86_400_000)
  if (days === 0) return "Hoy"
  if (days === 1) return "Mañana"
  if (days === -1) return "Ayer"
  return date.toLocaleDateString("es", { day: "numeric", month: "short" })
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  onMoveTask,
  onEditTask,
  onDeleteTask,
  onUploadEvidence,
  onToggleTimer,
  previousColumn,
  nextColumn,
  currentColumn,
  memberNames = {},
  setDraggingTaskId,
  blockedCount = 0,
  readOnly = false,
}) => {
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null)
  const [evidenceDescription, setEvidenceDescription] = useState("")
  const [uploading, setUploading] = useState(false)
  const [showFiles, setShowFiles] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [nowTick, setNowTick] = useState(() => Date.now())

  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const dueDate = task.dueDate ? new Date(task.dueDate.split("T")[0] + "T00:00:00") : null
  const isOverdue = Boolean(dueDate && dueDate < today && !currentColumn?.isDoneColumn)
  const evidenceCount = task.evidence?.length || 0
  const attachmentCount = task.attachments?.length || 0
  const work = useBoardWork()
  const rules = work?.board ?? { columns: currentColumn ? [currentColumn] : [] }
  const missingEvidence = Boolean(columnNeedsEvidence(rules, currentColumn) && evidenceCount === 0)
  const nextNeedsEvidence = Boolean(columnNeedsEvidence(rules, nextColumn) && evidenceCount === 0)

  const mySession = sessionOf(task, work?.userId)
  const shownSession = mySession ?? openSessions(task)[0]
  const timerRunning = Boolean(shownSession)
  const sessionSeconds = shownSession ? Math.max(0, Math.floor((nowTick - new Date(shownSession.startedAt).getTime()) / 1000)) : 0
  const totalMinutes = liveMinutes(task, nowTick)
  const overEstimate = Boolean(task.timeEstimate && totalMinutes > task.timeEstimate)
  const isDone = Boolean(currentColumn?.isDoneColumn)
  const canWork = !readOnly && !isDone && task.reviewStatus !== "pending" && !task.blocked && blockedCount === 0

  const checklistTotal = task.checklist?.length || 0
  const checklistDone = task.checklist?.filter((item) => item.done).length || 0

  const responsible = responsibleOf(task)
  const orderedAssignees = responsible ? [responsible, ...(task.assignees || []).filter((id) => id !== responsible)] : task.assignees || []
  const assigneeNames = orderedAssignees.map((id) => memberNames[id]).filter(Boolean)
  const step = work ? nextStep(task, { board: work.board, userId: work.userId, names: memberNames, waitingOn: blockedCount }) : null
  const showStep = Boolean(step && step.mine && task.reviewStatus !== "pending")

  useEffect(() => {
    if (!timerRunning) return
    const id = window.setInterval(() => setNowTick(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [timerRunning])

  const confirmUpload = async () => {
    if (!evidenceFile) return
    setUploading(true)
    const ok = await onUploadEvidence(task._id, evidenceFile, evidenceDescription.trim() || undefined)
    setUploading(false)
    if (ok) {
      setEvidenceFile(null)
      setEvidenceDescription("")
    }
  }

  const files: TaskAttachment[] = [...(task.evidence || []), ...(task.attachments || [])]

  return (
    <article
      draggable={!readOnly}
      onDragStart={(event) => {
        if (readOnly) return
        event.stopPropagation()
        event.dataTransfer.setData("text/task-id", task._id)
        event.dataTransfer.effectAllowed = "move"
        setDraggingTaskId(task._id)
        setDragging(true)
      }}
      onDragEnd={() => {
        setDraggingTaskId(null)
        setDragging(false)
      }}
      className={cn(
        "group relative flex flex-col gap-2 rounded-md border bg-surface px-3 pt-2.5 pb-2.5 shadow-edge transition-[box-shadow,border-color,opacity,transform] hover:-translate-y-px hover:shadow-lift",
        !readOnly && "cursor-grab active:cursor-grabbing",
        timerRunning ? "border-highlight ring-2 ring-highlight/40" : "border-transparent",
        task.reviewStatus === "pending" && !timerRunning && "border-highlight",
        dragging && "rotate-1 opacity-40",
      )}
    >
      {(task.reviewStatus && task.reviewStatus !== "none") || task.clientReview || task.priority === "high" || missingEvidence || blockedCount > 0 || task.blocked || showStep || (!responsible && !isDone) ? (
        <div className="flex flex-wrap items-center gap-1.5 pr-7">
          <ReviewTag status={task.reviewStatus} />
          {task.blocked && (
            <Badge tone="danger">
              <Ban /> Bloqueada
            </Badge>
          )}
          {showStep && !task.blocked && <Badge tone={step?.tone === "attention" ? "attention" : "brand"}>{step?.label}</Badge>}
          {!responsible && !isDone && <Badge tone="outline">Sin responsable</Badge>}
          {task.clientReview && (
            <Badge tone={task.clientReview.status === "approved" ? "ok" : task.clientReview.status === "rejected" ? "danger" : "brand"}>
              <UserCheck />
              {task.clientReview.status === "approved" ? "Cliente aprobó" : task.clientReview.status === "rejected" ? "Cliente pidió cambios" : "Esperando cliente"}
            </Badge>
          )}
          {task.priority === "high" && <Badge tone="danger">Prioridad alta</Badge>}
          {blockedCount > 0 && (
            <Badge tone="outline">
              <Lock /> {blockedCount === 1 ? "Espera 1 tarea" : `Espera ${blockedCount} tareas`}
            </Badge>
          )}
          {missingEvidence && (
            <Badge tone="attention">
              <FileCheck2 /> Falta evidencia
            </Badge>
          )}
        </div>
      ) : null}

      <h4 className="pr-7 text-sm leading-snug font-medium">
        <button
          type="button"
          onClick={() => onEditTask(task)}
          className="text-left after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand"
        >
          {task.title}
        </button>
      </h4>

      {task.description && <p className="line-clamp-2 text-xs text-muted">{task.description}</p>}

      {task.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {task.tags.slice(0, 4).map((tag) => (
            <span key={tag} className={cn("rounded-sm px-1.5 py-0.5 text-2xs font-medium", tagTint(tag))}>
              {tag}
            </span>
          ))}
          {task.tags.length > 4 && <span className="text-2xs text-faint">+{task.tags.length - 4}</span>}
        </div>
      )}

      <div className="mt-0.5 flex items-center gap-3 text-2xs text-muted empty:hidden">
        {dueDate && (
          <span className={cn("inline-flex items-center gap-1", isOverdue && "font-medium text-danger")} title={dueDate.toLocaleDateString("es")}>
            <CalendarDays className="size-3.5" />
            {isOverdue ? `Venció ${dueLabel(dueDate, today).toLowerCase()}` : dueLabel(dueDate, today)}
          </span>
        )}
        {checklistTotal > 0 && (
          <span className={cn("inline-flex items-center gap-1 tabular-nums", checklistDone === checklistTotal && "text-ok")}>
            <CheckSquare className="size-3.5" />
            {checklistDone}/{checklistTotal}
          </span>
        )}
        {files.length > 0 && (
          <button
            type="button"
            onClick={() => setShowFiles(true)}
            className={cn("relative z-10 inline-flex items-center gap-1 rounded-sm hover:text-brand-ink", evidenceCount > 0 && "text-ok")}
            title={`${evidenceCount} evidencias, ${attachmentCount} adjuntos`}
          >
            {evidenceCount > 0 ? <FileCheck2 className="size-3.5" /> : <Paperclip className="size-3.5" />}
            {files.length}
          </button>
        )}
        {(task.comments?.length ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums" title={`${task.comments!.length} comentarios`}>
            <MessageSquare className="size-3.5" />
            {task.comments!.length}
          </span>
        )}
        {(timerRunning || totalMinutes > 0) && (
          <button
            type="button"
            onClick={() => onToggleTimer(task._id)}
            disabled={readOnly || (!mySession && !canWork)}
            className={cn(
              "relative z-10 inline-flex items-center gap-1 rounded-sm px-1 tabular-nums disabled:pointer-events-none",
              timerRunning ? "bg-highlight font-medium text-on-highlight" : "hover:text-brand-ink",
              overEstimate && !timerRunning && "text-danger",
            )}
            title={mySession ? "Pausar mi trabajo" : shownSession ? `${memberNames[shownSession.user] ?? "Alguien"} está trabajando. Pulsa para sumarte.` : "Continuar trabajo"}
          >
            {timerRunning ? <Pause className="size-3" /> : <Play className="size-3" />}
            {timerRunning ? formatClock(sessionSeconds) : formatMinutes(totalMinutes)}
          </button>
        )}
        {assigneeNames.length > 0 && (
          <span className="ml-auto" title={responsible && memberNames[responsible] ? `Responde ${memberNames[responsible]}` : undefined}>
            <AvatarStack names={assigneeNames} max={3} />
          </span>
        )}
      </div>

      <div className={cn("absolute top-1.5 right-1.5 z-10 opacity-100 transition-opacity focus-within:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 has-[[data-state=open]]:opacity-100", readOnly && "hidden")}>
        <Menu
          trigger={
            <IconButton label={`Acciones de "${task.title}"`} size="sm">
              <MoreHorizontal />
            </IconButton>
          }
        >
          <MenuItem icon={<Pencil />} onSelect={() => onEditTask(task)}>
            Editar
          </MenuItem>
          {(mySession || canWork) && (
            <MenuItem icon={mySession ? <Pause /> : <Play />} onSelect={() => onToggleTimer(task._id)}>
              {mySession ? "Pausar trabajo" : hasWorked(task) ? "Continuar trabajo" : "Empezar tarea"}
            </MenuItem>
          )}
          {!responsible && !isDone && work && (
            <MenuItem icon={<Hand />} onSelect={() => void work.onTake(task._id)}>
              Tomar tarea
            </MenuItem>
          )}
          <MenuItem icon={<Upload />} onSelect={() => fileInput.current?.click()}>
            Subir evidencia
          </MenuItem>
          {(previousColumn || nextColumn) && <MenuSeparator />}
          {previousColumn && (
            <MenuItem icon={<ArrowLeft />} onSelect={() => onMoveTask(task._id, previousColumn.key)}>
              Mover a {previousColumn.name}
            </MenuItem>
          )}
          {nextColumn && (
            <MenuItem icon={<ArrowRight />} onSelect={() => onMoveTask(task._id, nextColumn.key)}>
              Mover a {nextColumn.name}
              {blockedCount > 0 ? (
                <span className="ml-auto pl-3 text-2xs text-muted">bloqueada</span>
              ) : (
                nextNeedsEvidence && <span className="ml-auto pl-3 text-2xs text-muted">pide evidencia</span>
              )}
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem icon={<Trash2 />} danger onSelect={() => setConfirmDelete(true)}>
            Eliminar
          </MenuItem>
        </Menu>
      </div>

      <input
        ref={fileInput}
        type="file"
        className="hidden"
        accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) {
            setEvidenceFile(file)
            setEvidenceDescription("")
          }
          event.target.value = ""
        }}
      />

      <Modal
        open={Boolean(evidenceFile)}
        onClose={() => !uploading && setEvidenceFile(null)}
        title="Subir evidencia"
        description={`Para "${task.title}"`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEvidenceFile(null)} disabled={uploading}>
              Cancelar
            </Button>
            <Button onClick={confirmUpload} loading={uploading}>
              Subir evidencia
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3 rounded-md border border-line bg-sunken px-3 py-2">
            <FileCheck2 className="size-4 text-muted" />
            <span className="min-w-0 flex-1 truncate text-sm">{evidenceFile?.name}</span>
            <span className="text-2xs text-muted">{formatSize(evidenceFile?.size)}</span>
          </div>
          <Field label="Qué demuestra este archivo" hint="Opcional. Lo verá quien revise la tarea.">
            {(props) => <Textarea {...props} rows={3} value={evidenceDescription} onChange={(e) => setEvidenceDescription(e.target.value)} />}
          </Field>
        </div>
      </Modal>

      <Modal open={showFiles} onClose={() => setShowFiles(false)} title="Archivos de la tarea" description={task.title}>
        <ul className="flex flex-col divide-y divide-line">
          {files.map((file) => (
            <li key={file._id} className="flex items-start gap-3 py-2.5">
              {file.kind === "evidence" ? <FileCheck2 className="mt-0.5 size-4 text-ok" /> : <Paperclip className="mt-0.5 size-4 text-muted" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm" title={file.name}>
                  {file.name}
                </p>
                <p className="text-2xs text-muted">
                  {file.kind === "evidence" ? "Evidencia" : "Adjunto"}, {formatSize(file.size)},{" "}
                  {new Date(file.createdAt).toLocaleDateString("es", { day: "numeric", month: "short" })}
                </p>
                {file.description && <p className="mt-1 text-xs text-muted">{file.description}</p>}
                {file.capture && file.capture.source !== "upload" && (
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Smartphone className="size-3" />
                      {file.capture.source === "camera" ? "Foto tomada en la app" : "Elegida de la galería del teléfono"}
                      {file.capture.takenAt && `, ${new Date(file.capture.takenAt).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}
                    </span>
                    {file.capture.latitude !== undefined && file.capture.longitude !== undefined && (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${file.capture.latitude},${file.capture.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-brand-ink hover:underline"
                      >
                        <MapPin className="size-3" />
                        Ver en el mapa{file.capture.accuracy ? ` (±${Math.round(file.capture.accuracy)} m)` : ""}
                      </a>
                    )}
                    {file.capture.mocked && <span className="font-medium text-danger">Ubicación simulada en el teléfono</span>}
                  </p>
                )}
              </div>
              <a
                href={getFileUrl(file.url)}
                download={file.name}
                aria-label={`Descargar ${file.name}`}
                className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-brand-soft hover:text-brand-ink"
              >
                <Download className="size-4" />
              </a>
            </li>
          ))}
        </ul>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => onDeleteTask(task._id)}
        title={`¿Eliminar "${task.title}"?`}
        confirmLabel="Eliminar tarea"
        danger
      >
        Se perderán su checklist, comentarios y archivos de evidencia.
      </ConfirmDialog>
    </article>
  )
}
