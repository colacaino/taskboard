import type React from "react"
import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { CalendarDays, ClipboardList, UserPlus } from "lucide-react"
import { taskAPI } from "../../services/taskAPI"
import type { Task } from "../../types/Task"
import type { BoardColumn } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { useDocumentTitle } from "../../utils/useDocumentTitle"
import { useWorkspace } from "../../contexts/WorkspaceContext"
import { PageContainer, PageHeader } from "../layout/AppShell"
import { Badge, EmptyState, FormError, ReviewTag, Skeleton, buttonClasses, cn } from "../ui"

type MyTask = Omit<Task, "board"> & { board: { _id: string; name: string; columns?: BoardColumn[] } | string }

const boardOf = (task: MyTask) => (typeof task.board === "string" ? { _id: task.board, name: "Tablero", columns: [] } : task.board)

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

type Group = "overdue" | "week" | "later" | "nodate" | "done"

const GROUP_TITLES: Record<Group, string> = {
  overdue: "Vencidas",
  week: "Próximos 7 días",
  later: "Más adelante",
  nodate: "Sin fecha",
  done: "Terminadas",
}

export const MyTasksPage: React.FC = () => {
  useDocumentTitle("Mis tareas")
  const { activeWorkspace } = useWorkspace()
  const [tasks, setTasks] = useState<MyTask[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    taskAPI
      .getMyTasks()
      .then((data) => setTasks(data as unknown as MyTask[]))
      .catch((err: unknown) => setError(getApiErrorMessage(err, "No se pudieron cargar tus tareas")))
      .finally(() => setLoading(false))
  }, [])

  const groups = useMemo(() => {
    const today = startOfDay(new Date())
    const inAWeek = new Date(today.getTime() + 7 * 86_400_000)
    const result: Record<Group, MyTask[]> = { overdue: [], week: [], later: [], nodate: [], done: [] }

    for (const task of tasks) {
      const column = boardOf(task).columns?.find((col) => col.key === task.status)
      if (column?.isDoneColumn || task.reviewStatus === "approved") {
        result.done.push(task)
        continue
      }
      if (!task.dueDate) {
        result.nodate.push(task)
        continue
      }
      const due = new Date(task.dueDate.split("T")[0] + "T00:00:00")
      result[due < today ? "overdue" : due <= inAWeek ? "week" : "later"].push(task)
    }
    for (const list of Object.values(result)) list.sort((a, b) => (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9"))
    return result
  }, [tasks])

  const showInvite =
    activeWorkspace?.memberCount === 1 && (activeWorkspace.callerRole === "workspace_owner" || activeWorkspace.callerRole === "workspace_admin")

  return (
    <PageContainer className="max-w-4xl">
      <PageHeader title="Mis tareas" description="Lo que tienes asignado o creaste, en todos tus tableros." />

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

      <div className="mt-7 flex flex-col gap-8">
        {error && <FormError>{error}</FormError>}

        {loading &&
          Array.from({ length: 2 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ))}

        {!loading && !error && tasks.length === 0 && (
          <EmptyState icon={<ClipboardList />} title="No tienes tareas asignadas" action={<Link to="/dashboard" className={buttonClasses("secondary", "sm")}>Ir a mis tableros</Link>}>
            Cuando alguien te asigne una tarea, o crees una, aparecerá aquí ordenada por fecha.
          </EmptyState>
        )}

        {(Object.keys(GROUP_TITLES) as Group[]).map((group) =>
          groups[group].length === 0 ? null : (
            <section key={group}>
              <h2 className={cn("mb-2 flex items-center gap-2 text-sm font-semibold", group === "overdue" && "text-danger")}>
                {GROUP_TITLES[group]}
                <span className="font-normal text-muted tabular-nums">{groups[group].length}</span>
              </h2>
              <ul className={cn("overflow-hidden rounded-lg border border-line bg-surface", group === "done" && "opacity-70")}>
                {groups[group].map((task) => {
                  const board = boardOf(task)
                  const column = board.columns?.find((col) => col.key === task.status)
                  return (
                    <li key={task._id} className="relative flex items-center gap-4 border-b border-line px-4 py-3 last:border-b-0 hover:bg-sunken/60">
                      <div className="min-w-0 flex-1">
                        <Link to={`/board/${board._id}`} className="block truncate text-sm font-medium after:absolute after:inset-0">
                          {task.title}
                        </Link>
                        <p className="truncate text-xs text-muted">
                          {board.name}
                          {column && ` / ${column.name}`}
                        </p>
                      </div>
                      <ReviewTag status={task.reviewStatus} className="hidden sm:inline-flex" />
                      {task.priority === "high" && <Badge tone="danger">Alta</Badge>}
                      {task.dueDate && (
                        <span className={cn("inline-flex w-20 items-center justify-end gap-1 text-xs", group === "overdue" ? "font-medium text-danger" : "text-muted")}>
                          <CalendarDays className="size-3.5" />
                          {new Date(task.dueDate.split("T")[0] + "T00:00:00").toLocaleDateString("es", { day: "numeric", month: "short" })}
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ),
        )}
      </div>
    </PageContainer>
  )
}
