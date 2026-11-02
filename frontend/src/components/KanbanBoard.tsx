import React, { memo, useCallback, useMemo, useState } from "react"
import { Plus } from "lucide-react"
import type { Task } from "../types/Task"
import type { BoardColumn } from "../types/Board"
import { KanbanColumn } from "./KanbanColumn"
import { Button, Input, Skeleton, cn } from "./ui"

interface KanbanBoardProps {
  columns: BoardColumn[]
  tasks: Task[]
  boardId: string
  onMoveTask: (taskId: string, newStatus: string) => Promise<boolean>
  onEditTask: (task: Task) => void
  onDeleteTask: (id: string) => Promise<boolean>
  onUploadEvidence: (taskId: string, file: File, description?: string) => Promise<boolean>
  onToggleTimer: (taskId: string) => Promise<void>
  onMoveColumn: (fromIndex: number, direction: "left" | "right") => void
  canManageColumns: boolean
  onColumnDeleted: (columnKey: string, updatedColumns?: BoardColumn[]) => void
  onCreateTask: (columnKey: string) => void
  onCreateColumn?: (name: string, isDoneColumn: boolean) => Promise<boolean>
  memberNames?: Record<string, string>
  loading: boolean
  blockedCounts?: Record<string, number>
  readOnly?: boolean
}

const AddColumn = ({ onCreate }: { onCreate: (name: string, isDoneColumn: boolean) => Promise<boolean> }) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [isDone, setIsDone] = useState(false)
  const [saving, setSaving] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    const ok = await onCreate(name.trim(), isDone)
    setSaving(false)
    if (ok) {
      setName("")
      setIsDone(false)
      setOpen(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-12 w-[18.5rem] shrink-0 items-center gap-2 rounded-lg border-2 border-dashed border-line-strong px-3 text-sm font-medium text-muted transition-colors hover:border-brand/50 hover:bg-brand-soft/50 hover:text-brand-ink"
      >
        <Plus className="size-4" />
        Añadir columna
      </button>
    )
  }

  return (
    <form onSubmit={submit} className="flex w-[18.5rem] shrink-0 flex-col gap-2.5 self-start rounded-lg border border-line bg-surface p-3">
      <Input autoFocus aria-label="Nombre de la columna" placeholder="Nombre de la columna" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      <label className="flex items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={isDone} onChange={(e) => setIsDone(e.target.checked)} className="size-4 accent-[var(--brand)]" />
        Columna final (las tareas aquí cuentan como terminadas)
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button type="submit" size="sm" loading={saving} disabled={!name.trim()}>
          Crear columna
        </Button>
      </div>
    </form>
  )
}

export const KanbanBoard: React.FC<KanbanBoardProps> = memo(
  ({
    columns,
    tasks,
    boardId,
    onMoveTask,
    onEditTask,
    onDeleteTask,
    onUploadEvidence,
    onToggleTimer,
    onMoveColumn,
    canManageColumns,
    onColumnDeleted,
    onCreateTask,
    onCreateColumn,
    memberNames,
    loading,
    blockedCounts,
    readOnly,
  }) => {
    const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null)
    const [draggingColumnIndex, setDraggingColumnIndex] = useState<number | null>(null)
    const [dragOverColumnIndex, setDragOverColumnIndex] = useState<number | null>(null)

    const tasksByColumn = useMemo(() => {
      const map: Record<string, Task[]> = {}
      for (const col of columns) map[col.key] = []
      for (const task of tasks) {
        if (!task) continue
        const key = map[task.status] ? task.status : columns[0]?.key
        if (key) map[key].push(task)
      }
      for (const key of Object.keys(map)) map[key].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      return map
    }, [tasks, columns])

    const handleColumnDrop = useCallback(
      (dropIndex: number) => {
        if (draggingColumnIndex === null || draggingColumnIndex === dropIndex) return
        const direction = dropIndex > draggingColumnIndex ? "right" : "left"
        let currentIndex = draggingColumnIndex
        for (let i = 0; i < Math.abs(dropIndex - draggingColumnIndex); i++) {
          onMoveColumn(currentIndex, direction)
          currentIndex += direction === "right" ? 1 : -1
        }
      },
      [draggingColumnIndex, onMoveColumn],
    )

    const resetColumnDrag = () => {
      setDraggingColumnIndex(null)
      setDragOverColumnIndex(null)
    }

    if (loading && tasks.length === 0) {
      return (
        <div className="flex gap-3" aria-busy>
          {Array.from({ length: Math.max(columns.length, 3) }, (_, index) => (
            <Skeleton key={index} className="h-80 w-[18.5rem] shrink-0 rounded-lg" />
          ))}
        </div>
      )
    }

    return (
      <div className="flex h-full items-start gap-3 overflow-x-auto pb-3">
        {columns.map((column, index) => (
          <div
            key={column.key}
            draggable={canManageColumns}
            onDragStart={(event) => {
              if (!canManageColumns || (event.target as HTMLElement).closest("article")) return
              setDraggingColumnIndex(index)
              event.dataTransfer.setData("text/column-index", String(index))
              event.dataTransfer.effectAllowed = "move"
            }}
            onDragOver={(event) => {
              if (draggingColumnIndex === null) return
              event.preventDefault()
              setDragOverColumnIndex(index)
            }}
            onDrop={(event) => {
              if (draggingColumnIndex === null) return
              event.preventDefault()
              handleColumnDrop(index)
              resetColumnDrag()
            }}
            onDragEnd={resetColumnDrag}
            className={cn(
              "flex max-h-full shrink-0 rounded-lg transition-opacity",
              draggingColumnIndex === index && "opacity-40",
              dragOverColumnIndex === index && draggingColumnIndex !== null && draggingColumnIndex !== index && "ring-2 ring-brand",
            )}
          >
            <KanbanColumn
              column={column}
              boardId={boardId}
              prevColumn={columns[index - 1]}
              nextColumn={columns[index + 1]}
              index={index}
              isFirst={index === 0}
              isLast={index === columns.length - 1}
              tasks={tasksByColumn[column.key] ?? []}
              onMoveTask={onMoveTask}
              onEditTask={onEditTask}
              onDeleteTask={onDeleteTask}
              onUploadEvidence={onUploadEvidence}
              onToggleTimer={onToggleTimer}
              onMoveColumn={onMoveColumn}
              canManageColumns={canManageColumns}
              onColumnDeleted={onColumnDeleted}
              onCreateTask={readOnly ? undefined : onCreateTask}
              draggingTaskId={draggingTaskId}
              setDraggingTaskId={setDraggingTaskId}
              memberNames={memberNames}
              blockedCounts={blockedCounts}
              readOnly={readOnly}
            />
          </div>
        ))}
        {canManageColumns && onCreateColumn && <AddColumn onCreate={onCreateColumn} />}
      </div>
    )
  },
)

KanbanBoard.displayName = "KanbanBoard"
