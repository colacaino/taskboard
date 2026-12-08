import type React from "react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Ban, CalendarDays, ClipboardCheck, ClipboardList, Pause, Play, Send, UserPlus } from "lucide-react"
import toast from "react-hot-toast"
import { taskAPI } from "../../services/taskAPI"
import { notifyWorkChanged, onWorkChanged } from "../../services/activeWork"
import type { Task } from "../../types/Task"
import type { Board } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { useDocumentTitle } from "../../utils/useDocumentTitle"
import { useAuth } from "../../contexts/AuthContext"
import { useWorkspace } from "../../contexts/WorkspaceContext"
import { PageContainer, PageHeader } from "../layout/AppShell"
import { Badge, Button, EmptyState, FormError, ReviewTag, Skeleton, Tabs, buttonClasses, cn } from "../ui"
import { canReviewBoard, formatSpan, hasWorked, isTaskDone, nextStep, sessionOf, submitProblems, type BoardRules } from "../../utils/taskState"

type TaskBoard = Pick<Board, "_id" | "name" | "columns" | "owner" | "supervisors" | "boardType" | "requireApprovalToClose">
type MyTask = Omit<Task, "board"> & { board: TaskBoard | string }

const boardOf = (task: MyTask): TaskBoard =>
  typeof task.board === "string" ? { _id: task.board, name: "Tablero", columns: [], owner: "", supervisors: [], boardType: "team" } : task.board

const normalize = (task: MyTask): MyTask => ({
  ...task,
  assignees: ((task.assignees || []) as unknown as Array<string | { _id: string }>).map((entry) => (typeof entry === "string" ? entry : entry._id)),
})

const asTask = (task: MyTask): Task => ({ ...task, board: boardOf(task)._id })

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const dueDay = (task: MyTask) => (task.dueDate ? new Date(task.dueDate.split("T")[0] + "T00:00:00") : null)

type Tab = "assigned" | "review" | "created"
type Group = "today" | "week" | "later" | "nodate"

const GROUP_TITLES: Record<Group, string> = {
  today: "Hoy",
  week: "Próximos 7 días",
  later: "Más adelante",
  nodate: "Sin fecha",
}

const GROUP_HINTS: Partial<Record<Group, string>> = {
  today: "En marcha, vencidas, para hoy, devueltas o de prioridad alta.",
}

export const MyTasksPage: React.FC = () => {
  useDocumentTitle("Mis tareas")
  const { state } = useAuth()
  const userId = state.user?.id
  const { activeWorkspace } = useWorkspace()
  const [tasks, setTasks] = useState<MyTask[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(
    () =>
      taskAPI
        .getMyTasks()
        .then((data) => {
          setTasks((data as unknown as MyTask[]).map(normalize))
          setError(null)
        })
        .catch((err: unknown) => setError(getApiErrorMessage(err, "No se pudieron cargar tus tareas")))
        .finally(() => setLoading(false)),
    [],
  )

  useEffect(() => {
    void load()
    return onWorkChanged(() => void load())
  }, [load])

  const lists = useMemo(() => {
    const today = startOfDay(new Date())
    const inAWeek = new Date(today.getTime() + 7 * 86_400_000)
    const assigned: Record<Group, MyTask[]> = { today: [], week: [], later: [], nodate: [] }
    const done: MyTask[] = []
    const review: MyTask[] = []
    const created: MyTask[] = []

    for (const task of tasks) {
      const board = boardOf(task)
      const finished = isTaskDone(board, task)
      const mine = Boolean(userId && (task.assignees || []).includes(userId))
      if (!finished && task.reviewStatus === "pending" && canReviewBoard(board, userId)) review.push(task)
      if (!mine) {
        if (task.createdBy === userId && !finished) created.push(task)
        continue
      }
      if (finished) {
        done.push(task)
        continue
      }
      const due = dueDay(task)
      const urgent =
        Boolean(sessionOf(task, userId)) || task.reviewStatus === "rejected" || task.priority === "high" || Boolean(due && due <= today)
      if (urgent) assigned.today.push(task)
      else if (!due) assigned.nodate.push(task)
      else assigned[due <= inAWeek ? "week" : "later"].push(task)
    }

    const byDue = (a: MyTask, b: MyTask) => (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9")
    for (const list of Object.values(assigned)) list.sort(byDue)
    assigned.today.sort((a, b) => Number(Boolean(sessionOf(b, userId))) - Number(Boolean(sessionOf(a, userId))) || byDue(a, b))
    review.sort((a, b) => (a.reviewRequestedAt ?? a.updatedAt).localeCompare(b.reviewRequestedAt ?? b.updatedAt))
    created.sort(byDue)
    done.sort((a, b) => (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt))
    const assignedCount = Object.values(assigned).reduce((sum, list) => sum + list.length, 0)
    return { assigned, assignedCount, done, review, created }
  }, [tasks, userId])

  const activeTab: Tab = tab ?? (lists.assignedCount === 0 && lists.review.length > 0 ? "review" : "assigned")

  const replace = (updated: Task) =>
    setTasks((prev) => prev.map((task) => (task._id === updated._id ? ({ ...updated, board: task.board } as MyTask) : task)))

  const act = async (task: MyTask, action: "start" | "pause" | "review") => {
    setBusy(`${action}:${task._id}`)
    try {
      if (action === "start") {
        const result = await taskAPI.start(task._id)
        toast.success(result.paused.length ? `En marcha. Pausamos "${result.paused[0].title}".` : hasWorked(asTask(task)) ? "Trabajo retomado" : "Tarea empezada")
        notifyWorkChanged()
        await load()
      } else if (action === "pause") {
        replace(await taskAPI.pause(task._id))
        toast.success("Tiempo registrado")
        notifyWorkChanged()
      } else {
        replace(await taskAPI.requestReview(task._id))
        toast.success("Enviada a revisión")
        notifyWorkChanged()
      }
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo guardar el cambio. Inténtalo de nuevo."))
    } finally {
      setBusy(null)
    }
  }

  const showInvite =
    activeWorkspace?.memberCount === 1 && (activeWorkspace.callerRole === "workspace_owner" || activeWorkspace.callerRole === "workspace_admin")

  const today = startOfDay(new Date())

  const renderRow = (task: MyTask, mode: Tab | "done") => {
    const board = boardOf(task)
    const rules: BoardRules = board
    const plain = asTask(task)
    const column = board.columns?.find((col) => col.key === task.status)
    const due = dueDay(task)
    const overdue = Boolean(due && due < today && mode !== "done")
    const mySession = sessionOf(task, userId)
    const step = mode === "done" ? null : nextStep(plain, { board: rules, userId })
    const canStart = mode === "assigned" && !mySession && task.reviewStatus !== "pending" && !task.blocked
    const canSend =
      mode === "assigned" && !mySession && hasWorked(plain) && task.reviewStatus !== "pending" && task.reviewStatus !== "approved" && submitProblems(rules, plain).length === 0
    const waiting = task.reviewRequestedAt ? formatSpan(Date.now() - new Date(task.reviewRequestedAt).getTime()) : null

    return (
      <li key={task._id} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-b-0 hover:bg-sunken/60">
        <div className="min-w-0 flex-1 basis-56">
          <Link to={`/board/${board._id}?tarea=${task._id}`} className="block truncate text-sm font-medium after:absolute after:inset-0">
            {task.title}
          </Link>
          <p className="truncate text-xs text-muted">
            {board.name}
            {column && ` / ${column.name}`}
            {mode === "review" && waiting && ` · espera hace ${waiting}`}
            {task.reviewStatus === "rejected" && task.reviewNote && ` · ${task.reviewNote}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {task.blocked && (
            <Badge tone="danger">
              <Ban /> Bloqueada
            </Badge>
          )}
          {mode !== "review" && <ReviewTag status={task.reviewStatus} className="hidden sm:inline-flex" />}
          {step && !task.blocked && task.reviewStatus !== "pending" && task.reviewStatus !== "approved" && (
            <Badge tone={step.tone === "attention" ? "attention" : step.mine ? "brand" : "neutral"}>{step.label}</Badge>
          )}
          {task.priority === "high" && <Badge tone="danger">Alta</Badge>}
          {due && (
            <span className={cn("inline-flex items-center gap-1 text-xs", overdue ? "font-medium text-danger" : "text-muted")}>
              <CalendarDays className="size-3.5" />
              {overdue && "Venció "}
              {due.toLocaleDateString("es", { day: "numeric", month: "short" })}
            </span>
          )}
          {mySession && (
            <Button size="sm" variant="secondary" icon={<Pause />} className="relative z-10" loading={busy === `pause:${task._id}`} onClick={() => act(task, "pause")}>
              Pausar
            </Button>
          )}
          {canStart && (
            <Button size="sm" variant={canSend ? "secondary" : "primary"} icon={<Play />} className="relative z-10" loading={busy === `start:${task._id}`} onClick={() => act(task, "start")}>
              {hasWorked(plain) ? "Continuar" : "Empezar"}
            </Button>
          )}
          {canSend && (
            <Button size="sm" icon={<Send />} className="relative z-10" loading={busy === `review:${task._id}`} onClick={() => act(task, "review")}>
              Enviar a revisión
            </Button>
          )}
          {mode === "review" && <span className={cn(buttonClasses("secondary", "sm"), "pointer-events-none")}>Revisar</span>}
        </div>
      </li>
    )
  }

  const renderList = (items: MyTask[], mode: Tab | "done", dim = false) => (
    <ul className={cn("overflow-hidden rounded-lg border border-line bg-surface", dim && "opacity-70")}>{items.map((task) => renderRow(task, mode))}</ul>
  )

  return (
    <PageContainer className="max-w-4xl">
      <PageHeader title="Mis tareas" description="Lo que te toca hacer y lo que espera tu decisión, en todos tus tableros." />

      {showInvite && (
        <div className="mt-6 flex flex-col gap-3 rounded-lg border border-line bg-surface px-4 py-3 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm">
            <span className="font-medium">Estás solo en {activeWorkspace.name}.</span>{" "}
            <span className="text-muted">Invita a tu equipo para asignar tareas y pedir revisiones.</span>
          </p>
          <Link to="/workspace/settings" className={buttonClasses("secondary", "sm")}>
            <UserPlus />
            Invitar personas
          </Link>
        </div>
      )}

      <Tabs
        className="mt-6"
        label="Qué tareas ver"
        value={activeTab}
        onChange={setTab}
        items={[
          { value: "assigned", label: "Asignadas a mí", count: lists.assignedCount },
          { value: "review", label: "Por revisar", count: lists.review.length },
          { value: "created", label: "Creadas por mí", count: lists.created.length },
        ]}
      />

      <div className="mt-6 flex flex-col gap-8">
        {error && <FormError>{error}</FormError>}

        {loading &&
          Array.from({ length: 2 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ))}

        {!loading && !error && activeTab === "assigned" && (
          <>
            {lists.assignedCount === 0 && (
              <EmptyState icon={<ClipboardList />} title="No tienes tareas asignadas" action={<Link to="/dashboard" className={buttonClasses("secondary", "sm")}>Ir a mis tableros</Link>}>
                Aquí aparecen las tareas en las que trabajas, con lo urgente primero. Abre un tablero para tomar una tarea sin responsable o crea una y asígnatela.
              </EmptyState>
            )}
            {(Object.keys(GROUP_TITLES) as Group[]).map((group) =>
              lists.assigned[group].length === 0 ? null : (
                <section key={group}>
                  <h2 className="mb-2 flex flex-wrap items-baseline gap-2 text-sm font-semibold">
                    {GROUP_TITLES[group]}
                    <span className="font-normal text-muted tabular-nums">{lists.assigned[group].length}</span>
                    {GROUP_HINTS[group] && <span className="text-xs font-normal text-muted">{GROUP_HINTS[group]}</span>}
                  </h2>
                  {renderList(lists.assigned[group], "assigned")}
                </section>
              ),
            )}
            {lists.done.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm font-semibold text-muted hover:text-brand-ink">
                  Terminadas <span className="font-normal tabular-nums">{lists.done.length}</span>
                </summary>
                <div className="mt-2">
                  {renderList(lists.done.slice(0, 30), "done", true)}
                </div>
              </details>
            )}
          </>
        )}

        {!loading && !error && activeTab === "review" && (
          lists.review.length === 0 ? (
            <EmptyState icon={<ClipboardCheck />} title="Nada espera tu revisión">
              Cuando alguien envíe una tarea a revisión en un tablero donde eres dueño o supervisor, aparecerá aquí, con la más antigua primero.
            </EmptyState>
          ) : (
            <section>
              <h2 className="mb-2 text-sm font-semibold">
                Esperan tu decisión <span className="font-normal text-muted">La que lleva más tiempo va primero.</span>
              </h2>
              {renderList(lists.review, "review")}
            </section>
          )
        )}

        {!loading && !error && activeTab === "created" && (
          lists.created.length === 0 ? (
            <EmptyState icon={<ClipboardList />} title="No hay tareas tuyas en manos de otros">
              Aquí verás las tareas abiertas que creaste y que lleva otra persona, o que aún no tienen responsable.
            </EmptyState>
          ) : (
            <section>
              <h2 className="mb-2 text-sm font-semibold">
                Las creaste tú, las hace otra persona <span className="font-normal text-muted">Solo las que siguen abiertas.</span>
              </h2>
              {renderList(lists.created, "created")}
            </section>
          )
        )}
      </div>
    </PageContainer>
  )
}
