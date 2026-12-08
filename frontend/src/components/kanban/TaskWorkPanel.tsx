import { useEffect, useState } from "react"
import { Ban, Check, Hand, Hourglass, Pause, Pencil, Play, Send, Undo2 } from "lucide-react"
import toast from "react-hot-toast"
import { taskAPI } from "../../services/taskAPI"
import { notifyWorkChanged } from "../../services/activeWork"
import type { Board } from "../../types/Board"
import type { BlockKind, Task, WorkSession } from "../../types/Task"
import { getApiErrorMessage } from "../../utils/httpError"
import {
  BLOCK_LABELS,
  formatClock,
  formatMinutes,
  formatSpan,
  hasWorked,
  isTaskDone,
  nextStep,
  responsibleOf,
  sessionOf,
  submitProblems,
  taskTimes,
  type StepTone,
} from "../../utils/taskState"
import { Avatar, Button, Field, FormError, Input, Modal, ReviewTag, Select, Textarea, cn } from "../ui"

interface TaskWorkPanelProps {
  task: Task
  board: Board
  members: Array<{ id: string; name: string }>
  userId?: string
  canEdit: boolean
  canReview: boolean
  waitingOn: number
  onTaskUpdated: (task: Task) => void
}

const STEP_CLASS: Record<StepTone, string> = {
  mine: "bg-brand-soft text-brand-ink",
  attention: "bg-highlight-soft text-ink",
  waiting: "bg-sunken text-muted",
  danger: "bg-danger-soft text-danger",
  ok: "bg-ok-soft text-ok",
  neutral: "bg-sunken text-muted",
}

const LONG_SESSION_MINUTES = 10 * 60

const sessionDate = (iso: string) => new Date(iso).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

const Metric = ({ label, value, hint, live }: { label: string; value: string; hint: string; live?: boolean }) => (
  <div className="min-w-0 rounded-md bg-surface px-3 py-2" title={hint}>
    <dt className="truncate text-2xs text-muted">{label}</dt>
    <dd className={cn("mt-0.5 truncate text-sm font-medium tabular-nums", live && "text-brand-ink")}>{value}</dd>
  </div>
)

export const TaskWorkPanel = ({ task, board, members, userId, canEdit, canReview, waitingOn, onTaskUpdated }: TaskWorkPanelProps) => {
  const [busy, setBusy] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [missing, setMissing] = useState<string[]>([])
  const [rejecting, setRejecting] = useState(false)
  const [rejectReason, setRejectReason] = useState("")
  const [blocking, setBlocking] = useState(false)
  const [blockForm, setBlockForm] = useState<{ kind: BlockKind; reason: string; helperId: string }>({ kind: "material", reason: "", helperId: "" })
  const [formError, setFormError] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<WorkSession | null>(null)
  const [adjustForm, setAdjustForm] = useState({ minutes: "", reason: "" })

  const names = Object.fromEntries(members.map((member) => [member.id, member.name]))
  const done = isTaskDone(board, task)
  const mySession = sessionOf(task, userId)
  const responsible = responsibleOf(task)
  const step = nextStep(task, { board, userId, names, waitingOn })
  const times = taskTimes(task, now)
  const running = (task.workSessions || []).some((session) => !session.endedAt)
  const sessions = [...(task.workSessions || [])].sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

  useEffect(() => {
    if (!running && !times.reviewOpen) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [running, times.reviewOpen])

  useEffect(() => setMissing([]), [task._id, task.updatedAt])

  const run = async (key: string, action: () => Promise<Task>, success: string) => {
    setBusy(key)
    try {
      onTaskUpdated(await action())
      notifyWorkChanged()
      toast.success(success)
      return true
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo guardar el cambio. Inténtalo de nuevo."))
      return false
    } finally {
      setBusy(null)
    }
  }

  const start = async () => {
    setBusy("start")
    try {
      const result = await taskAPI.start(task._id)
      onTaskUpdated(result.task)
      notifyWorkChanged()
      toast.success(result.paused.length ? `En marcha. Pausamos "${result.paused[0].title}".` : hasWorked(task) ? "Trabajo retomado" : "Tarea empezada")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo empezar la tarea"))
    } finally {
      setBusy(null)
    }
  }

  const submit = async () => {
    const problems = submitProblems(board, task)
    if (problems.length) {
      setMissing(problems)
      return
    }
    await run("review", () => taskAPI.requestReview(task._id), "Enviada a revisión")
  }

  const reject = async () => {
    if (!rejectReason.trim()) return setFormError("Explica qué hay que corregir para que no tengan que adivinarlo.")
    if (await run("reject", () => taskAPI.reject(task._id, rejectReason.trim()), "Tarea devuelta")) {
      setRejecting(false)
      setRejectReason("")
    }
  }

  const block = async () => {
    if (!blockForm.reason.trim()) return setFormError("Explica qué impide avanzar.")
    const ok = await run(
      "block",
      () => taskAPI.block(task._id, { kind: blockForm.kind, reason: blockForm.reason.trim(), helperId: blockForm.helperId || undefined }),
      "Tarea marcada como bloqueada",
    )
    if (ok) setBlocking(false)
  }

  const adjust = async () => {
    if (!adjusting) return
    const minutes = Number(adjustForm.minutes)
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) return setFormError("Indica entre 0 y 1440 minutos.")
    if (!adjustForm.reason.trim()) return setFormError("Explica por qué corriges este registro.")
    if (await run("adjust", () => taskAPI.adjustSession(task._id, adjusting._id, { minutes, reason: adjustForm.reason.trim() }), "Registro corregido")) {
      setAdjusting(null)
    }
  }

  const canStart = canEdit && !done && !mySession && task.reviewStatus !== "pending" && !task.blocked && waitingOn === 0
  const canSubmit = canEdit && !done && task.reviewStatus !== "pending" && task.reviewStatus !== "approved"
  const sessionSeconds = mySession ? Math.max(0, Math.floor((now - new Date(mySession.startedAt).getTime()) / 1000)) : 0

  return (
    <section aria-label="Estado de la tarea" className={cn("mb-5 flex flex-col gap-3 rounded-md border px-3 py-3", task.reviewStatus === "pending" ? "border-highlight bg-highlight-soft" : "border-line bg-sunken")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <ReviewTag status={task.reviewStatus} />
        {step && <span className={cn("inline-flex h-6 items-center rounded-sm px-2 text-xs font-medium", STEP_CLASS[step.tone])}>{step.label}</span>}
        {done && <span className="inline-flex h-6 items-center gap-1 rounded-sm bg-ok-soft px-2 text-xs font-medium text-ok"><Check className="size-3.5" />Terminada</span>}
        <span className="ml-auto inline-flex items-center gap-2 text-xs text-muted">
          {responsible ? (
            <>
              <Avatar name={names[responsible]} size="sm" />
              <span>
                Responde <span className="font-medium text-ink">{responsible === userId ? "tú" : names[responsible] ?? "alguien que ya no está"}</span>
              </span>
            </>
          ) : (
            "Nadie responde por esta tarea"
          )}
        </span>
      </div>

      {task.reviewStatus === "rejected" && (
        <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-ink">
          <span className="font-medium">Devuelta{task.reviewedBy && names[task.reviewedBy] ? ` por ${names[task.reviewedBy]}` : ""}.</span>{" "}
          {task.reviewNote || "No se indicó el motivo; pregunta a quien revisó."}
        </p>
      )}

      {task.blocked && (
        <div className="flex flex-wrap items-start gap-3 rounded-md bg-danger-soft px-3 py-2 text-sm">
          <p className="min-w-0 flex-1 text-ink">
            <span className="font-medium">{BLOCK_LABELS[task.blocked.kind]}.</span> {task.blocked.reason}
            <span className="mt-0.5 block text-xs text-muted">
              Desde hace {formatSpan(now - new Date(task.blocked.since).getTime())}
              {names[task.blocked.by] ? `, lo marcó ${names[task.blocked.by]}` : ""}
              {task.blocked.helper && names[task.blocked.helper] ? `. Puede ayudar ${names[task.blocked.helper]}` : ""}
            </span>
          </p>
          {canEdit && (
            <Button size="sm" variant="secondary" loading={busy === "unblock"} onClick={() => run("unblock", () => taskAPI.unblock(task._id), "Bloqueo quitado")}>
              Quitar bloqueo
            </Button>
          )}
        </div>
      )}

      {task.evidenceHint && !done && (
        <p className="text-xs text-muted">
          <span className="font-medium text-ink">Evidencia esperada:</span> {task.evidenceHint}
          {task.evidence?.length ? ` (${task.evidence.length} ${task.evidence.length === 1 ? "archivo subido" : "archivos subidos"})` : ""}
        </p>
      )}

      {missing.length > 0 && (
        <div role="alert" className="rounded-md bg-highlight-soft px-3 py-2 text-sm text-ink">
          <p className="font-medium">Aún no se puede enviar a revisión</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {(canEdit || canReview) && (
        <div className="flex flex-wrap gap-2">
          {mySession ? (
            <Button size="sm" variant="secondary" icon={<Pause />} loading={busy === "pause"} onClick={() => run("pause", () => taskAPI.pause(task._id), "Tiempo registrado")}>
              Pausar <span className="tabular-nums">{formatClock(sessionSeconds)}</span>
            </Button>
          ) : (
            canStart && (
              <Button size="sm" icon={<Play />} loading={busy === "start"} onClick={start}>
                {hasWorked(task) ? "Continuar" : "Empezar tarea"}
              </Button>
            )
          )}
          {canEdit && !done && !responsible && (
            <Button size="sm" variant="secondary" icon={<Hand />} loading={busy === "take"} onClick={() => run("take", () => taskAPI.take(task._id), "Ahora respondes por esta tarea")}>
              Tomar tarea
            </Button>
          )}
          {canSubmit && (
            <Button size="sm" variant="secondary" icon={<Send />} loading={busy === "review"} onClick={submit}>
              Enviar a revisión
            </Button>
          )}
          {canReview && task.reviewStatus === "pending" && (
            <>
              <Button
                size="sm"
                variant="secondary"
                icon={<Undo2 />}
                onClick={() => {
                  setFormError(null)
                  setRejecting(true)
                }}
              >
                Devolver
              </Button>
              <Button size="sm" icon={<Check />} loading={busy === "approve"} onClick={() => run("approve", () => taskAPI.approve(task._id), "Tarea aprobada")}>
                Aprobar
              </Button>
            </>
          )}
          {canEdit && !done && !task.blocked && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Ban />}
              className="ml-auto"
              onClick={() => {
                setFormError(null)
                setBlockForm({ kind: "material", reason: "", helperId: "" })
                setBlocking(true)
              }}
            >
              Marcar bloqueada
            </Button>
          )}
        </div>
      )}

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric
          label={times.waitingOpen ? "Esperando empezar" : "Espera antes de empezar"}
          value={times.waiting === null ? "Sin registro" : formatSpan(times.waiting)}
          hint="Tiempo corrido desde que se creó la tarea hasta que alguien la empezó."
        />
        <Metric
          label="Trabajo activo"
          value={formatMinutes(times.activeMinutes)}
          hint="Suma de las sesiones de trabajo de todas las personas. No cuenta pausas ni revisión."
          live={running}
        />
        <Metric
          label={times.reviewOpen ? "Esperando revisión" : "Última revisión"}
          value={times.review === null ? "Sin revisión" : formatSpan(times.review)}
          hint="Tiempo corrido desde que se envió a revisión hasta la respuesta del supervisor."
        />
        <Metric
          label={times.totalOpen ? "Abierta hace" : "Duración total"}
          value={formatSpan(times.total)}
          hint="Tiempo corrido desde que se creó hasta que se terminó, incluidas noches y fines de semana."
        />
      </dl>
      {Boolean(task.timeEstimate) && (
        <p className={cn("text-xs", times.activeMinutes > (task.timeEstimate || 0) ? "text-danger" : "text-muted")}>
          Estimado: {formatMinutes(task.timeEstimate)}. Registrado: {formatMinutes(times.activeMinutes)}.
        </p>
      )}

      {sessions.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted hover:text-brand-ink">
            {sessions.length === 1 ? "1 sesión de trabajo" : `${sessions.length} sesiones de trabajo`}
          </summary>
          <ul className="mt-2 flex flex-col divide-y divide-line rounded-md bg-surface">
            {sessions.map((session) => {
              const open = !session.endedAt
              const minutes = open ? Math.floor((now - new Date(session.startedAt).getTime()) / 60_000) : session.minutes
              const mayAdjust = !open && canEdit && (session.user === userId || canReview)
              return (
                <li key={session._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-ink">{names[session.user] ?? "Alguien que ya no está"}</span>
                    <span className="text-muted"> · {sessionDate(session.startedAt)}</span>
                    {session.adjustedAt && (
                      <span className="block text-muted">
                        Corregido de {formatMinutes(session.originalMinutes)}: {session.adjustReason}
                      </span>
                    )}
                    {!open && !session.adjustedAt && session.minutes >= LONG_SESSION_MINUTES && (
                      <span className="block text-danger">Sesión muy larga. Si quedó abierta por olvido, corrígela.</span>
                    )}
                  </span>
                  <span className={cn("tabular-nums", open ? "inline-flex items-center gap-1 font-medium text-brand-ink" : "text-ink")}>
                    {open && <Hourglass className="size-3" />}
                    {open ? "en marcha, " : ""}
                    {formatMinutes(minutes)}
                  </span>
                  {mayAdjust && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-muted hover:text-brand-ink"
                      onClick={() => {
                        setFormError(null)
                        setAdjustForm({ minutes: String(session.minutes), reason: "" })
                        setAdjusting(session)
                      }}
                    >
                      <Pencil className="size-3" />
                      Corregir
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </details>
      )}

      <Modal
        open={rejecting}
        onClose={() => busy !== "reject" && setRejecting(false)}
        title="Devolver para corregir"
        description={`"${task.title}" vuelve a quien la lleva con tu indicación.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejecting(false)} disabled={busy === "reject"}>
              Cancelar
            </Button>
            <Button onClick={reject} loading={busy === "reject"}>
              Devolver tarea
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <FormError>{formError}</FormError>
          <Field label="Qué hay que corregir" hint="Queda en la tarea y se avisa a quien la lleva.">
            {(props) => <Textarea {...props} rows={3} autoFocus value={rejectReason} maxLength={1000} onChange={(e) => { setRejectReason(e.target.value); setFormError(null) }} />}
          </Field>
        </div>
      </Modal>

      <Modal
        open={blocking}
        onClose={() => busy !== "block" && setBlocking(false)}
        title="Marcar como bloqueada"
        description="La tarea se queda en su columna y se pausa el trabajo. Úsalo cuando no depende de ti seguir."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setBlocking(false)} disabled={busy === "block"}>
              Cancelar
            </Button>
            <Button onClick={block} loading={busy === "block"}>
              Marcar bloqueada
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <FormError>{formError}</FormError>
          <Field label="Qué la detiene">
            {(props) => (
              <Select {...props} value={blockForm.kind} onChange={(e) => setBlockForm((prev) => ({ ...prev, kind: e.target.value as BlockKind }))}>
                {(Object.keys(BLOCK_LABELS) as BlockKind[]).map((kind) => (
                  <option key={kind} value={kind}>
                    {BLOCK_LABELS[kind]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Detalle">
            {(props) => (
              <Textarea {...props} rows={2} maxLength={500} value={blockForm.reason} placeholder="Ej.: no llegó el vidrio templado" onChange={(e) => { setBlockForm((prev) => ({ ...prev, reason: e.target.value })); setFormError(null) }} />
            )}
          </Field>
          <Field label="Quién puede ayudar" hint="Opcional. Si no eliges a nadie, se avisa al dueño y a los supervisores.">
            {(props) => (
              <Select {...props} value={blockForm.helperId} onChange={(e) => setBlockForm((prev) => ({ ...prev, helperId: e.target.value }))}>
                <option value="">Dueño y supervisores</option>
                {members
                  .filter((member) => member.id !== userId)
                  .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(adjusting)}
        onClose={() => busy !== "adjust" && setAdjusting(null)}
        title="Corregir registro de tiempo"
        description="El valor original queda guardado junto al motivo."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjusting(null)} disabled={busy === "adjust"}>
              Cancelar
            </Button>
            <Button onClick={adjust} loading={busy === "adjust"}>
              Guardar corrección
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <FormError>{formError}</FormError>
          <Field label="Minutos trabajados" hint={adjusting ? `Registrado: ${formatMinutes(adjusting.minutes)}` : undefined}>
            {(props) => <Input {...props} type="number" min={0} max={1440} value={adjustForm.minutes} onChange={(e) => { setAdjustForm((prev) => ({ ...prev, minutes: e.target.value })); setFormError(null) }} />}
          </Field>
          <Field label="Motivo">
            {(props) => <Input {...props} maxLength={300} value={adjustForm.reason} placeholder="Ej.: olvidé pausar al almuerzo" onChange={(e) => { setAdjustForm((prev) => ({ ...prev, reason: e.target.value })); setFormError(null) }} />}
          </Field>
        </div>
      </Modal>
    </section>
  )
}
