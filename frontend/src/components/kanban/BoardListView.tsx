import React, { useMemo, useState } from "react"
import { ArrowDown, ArrowUp, FileCheck2 } from "lucide-react"
import type { Task } from "../../types/Task"
import type { BoardColumn } from "../../types/Board"
import { AvatarStack, Badge, ReviewTag, cn } from "../ui"

interface BoardListViewProps {
  tasks: Task[]
  columns: BoardColumn[]
  onEditTask: (task: Task) => void
  members: { id: string; name: string }[]
}

type SortField = "title" | "status" | "priority" | "dueDate" | "reviewStatus"
type SortDir = "asc" | "desc"

const PRIORITY_ORDER: Record<string, number> = { low: 0, medium: 1, high: 2 }
const PRIORITY_LABEL: Record<string, string> = { low: "Baja", medium: "Media", high: "Alta" }

export const BoardListView: React.FC<BoardListViewProps> = ({ tasks, columns, onEditTask, members }) => {
  const [sort, setSort] = useState<{ field: SortField; dir: SortDir }>({ field: "status", dir: "asc" })

  const columnOrder = useMemo(() => Object.fromEntries(columns.map((c, index) => [c.key, index])), [columns])
  const columnName = useMemo(() => Object.fromEntries(columns.map((c) => [c.key, c.name])), [columns])
  const memberMap = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m.name])), [members])
  const doneKeys = useMemo(() => new Set(columns.filter((c) => c.isDoneColumn).map((c) => c.key)), [columns])

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const isOverdue = (task: Task) => Boolean(task.dueDate && new Date(task.dueDate) < today && !doneKeys.has(task.status))

  const sorted = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        let cmp = 0
        if (sort.field === "title") cmp = a.title.localeCompare(b.title)
        else if (sort.field === "status") cmp = (columnOrder[a.status] ?? 99) - (columnOrder[b.status] ?? 99)
        else if (sort.field === "priority") cmp = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
        else if (sort.field === "dueDate") cmp = (a.dueDate ? +new Date(a.dueDate) : Infinity) - (b.dueDate ? +new Date(b.dueDate) : Infinity)
        else cmp = (a.reviewStatus ?? "none").localeCompare(b.reviewStatus ?? "none")
        return sort.dir === "asc" ? cmp : -cmp
      }),
    [tasks, sort, columnOrder],
  )

  const header = (label: string, field: SortField, className?: string) => {
    const active = sort.field === field
    return (
      <th aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-4 py-2 text-left font-medium", className)}>
        <button
          className={cn("inline-flex items-center gap-1 hover:text-ink", active && "text-ink")}
          onClick={() => setSort((prev) => (prev.field === field ? { field, dir: prev.dir === "asc" ? "desc" : "asc" } : { field, dir: "asc" }))}
        >
          {label}
          {active && (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
        </button>
      </th>
    )
  }

  return (
    <div className="p-4 sm:p-6">
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="min-w-full text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              {header("Tarea", "title")}
              {header("Columna", "status")}
              {header("Prioridad", "priority")}
              {header("Revisión", "reviewStatus")}
              {header("Vence", "dueDate")}
              <th className="px-4 py-2 text-left font-medium">Responsables</th>
              <th className="px-4 py-2 text-left font-medium">
                <span className="sr-only">Evidencia</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sorted.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-xs text-muted">
                  No hay tareas con estos filtros.
                </td>
              </tr>
            )}
            {sorted.map((task) => (
              <tr key={task._id} onClick={() => onEditTask(task)} className="cursor-pointer hover:bg-sunken/60">
                <td className="max-w-xs px-4 py-2.5">
                  <button className="truncate text-left font-medium" onClick={() => onEditTask(task)}>
                    {task.title}
                  </button>
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-muted">{columnName[task.status] ?? task.status}</td>
                <td className="px-4 py-2.5">
                  {task.priority === "high" ? <Badge tone="danger">Alta</Badge> : <span className="text-muted">{PRIORITY_LABEL[task.priority]}</span>}
                </td>
                <td className="px-4 py-2.5">
                  {task.reviewStatus && task.reviewStatus !== "none" ? <ReviewTag status={task.reviewStatus} /> : <span className="text-faint">—</span>}
                </td>
                <td className={cn("px-4 py-2.5 whitespace-nowrap", isOverdue(task) ? "font-medium text-danger" : "text-muted")}>
                  {task.dueDate ? new Date(task.dueDate.split("T")[0] + "T00:00:00").toLocaleDateString("es", { day: "numeric", month: "short" }) : <span className="text-faint">—</span>}
                </td>
                <td className="px-4 py-2.5">
                  {task.assignees?.length ? <AvatarStack names={task.assignees.map((id) => memberMap[id] ?? "?")} max={3} /> : <span className="text-faint">—</span>}
                </td>
                <td className="px-4 py-2.5">
                  {(task.evidence?.length ?? 0) > 0 && (
                    <span title={`${task.evidence.length} evidencias`} className="inline-flex items-center gap-1 text-2xs text-ok">
                      <FileCheck2 className="size-3.5" />
                      {task.evidence.length}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex justify-between border-t border-line px-4 py-2 text-2xs text-muted">
          <span>{sorted.length} tareas</span>
          <span>{tasks.filter(isOverdue).length} vencidas</span>
        </div>
      </div>
    </div>
  )
}
