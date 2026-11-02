import React, { useState } from "react"
import { ArrowLeft, ArrowRight, Check, FileCheck2, MoreHorizontal, Plus, Trash2 } from "lucide-react"
import toast from "react-hot-toast"
import type { BoardColumn } from "../types/Board"
import type { Task } from "../types/Task"
import { boardAPI } from "../services/boardAPI"
import { getApiErrorMessage } from "../utils/httpError"
import { TaskCard } from "./TaskCard"
import { ConfirmDialog, IconButton, Menu, MenuItem, MenuSeparator, cn } from "./ui"

interface KanbanColumnProps {
  column: BoardColumn
  boardId: string
  prevColumn?: BoardColumn
  nextColumn?: BoardColumn
  tasks: Task[]
  index: number
  isFirst: boolean
  isLast: boolean
  onMoveTask: (taskId: string, newStatus: string) => Promise<boolean>
  onEditTask: (task: Task) => void
  onDeleteTask: (id: string) => Promise<boolean>
  onUploadEvidence: (taskId: string, file: File, description?: string) => Promise<boolean>
  onToggleTimer: (taskId: string) => Promise<void>
  onMoveColumn: (fromIndex: number, direction: "left" | "right") => void
  canManageColumns: boolean
  onColumnDeleted?: (columnKey: string, updatedColumns?: BoardColumn[]) => void
  draggingTaskId: string | null
  setDraggingTaskId: (taskId: string | null) => void
  onCreateTask?: (columnKey: string) => void
  memberNames?: Record<string, string>
  blockedCounts?: Record<string, number>
  readOnly?: boolean
}

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
  column,
  boardId,
  prevColumn,
  nextColumn,
  tasks,
  index,
  isFirst,
  isLast,
  onMoveTask,
  onEditTask,
  onDeleteTask,
  onUploadEvidence,
  onToggleTimer,
  onMoveColumn,
  canManageColumns,
  onColumnDeleted,
  draggingTaskId,
  setDraggingTaskId,
  onCreateTask,
  memberNames,
  blockedCounts,
  readOnly,
}) => {
  const [isDragOver, setIsDragOver] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const deleteColumn = async () => {
    try {
      const updatedColumns = await boardAPI.deleteColumn(boardId, column.key)
      toast.success(`Columna "${column.name}" eliminada`)
      onColumnDeleted?.(column.key, updatedColumns)
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo eliminar la columna"))
      throw error
    }
  }

  return (
    <section
      aria-label={column.name}
      className="col-tint flex max-h-full w-[18.5rem] shrink-0 flex-col rounded-lg border-t-[3px] [border-top-color:var(--col-strong)]"
      style={{ "--col": column.color || undefined } as React.CSSProperties}
    >
      <header className={cn("flex items-center gap-2 px-3 pt-2.5 pb-2", canManageColumns && "cursor-grab")}>
        <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-[var(--col-strong)]" />
        <h3 className="min-w-0 truncate font-display text-[15px] font-bold">{column.name}</h3>
        <span className="rounded-full bg-surface/80 px-1.5 text-2xs font-medium text-muted tabular-nums shadow-edge">{tasks.length}</span>
        {column.isDoneColumn && (
          <span title="Columna final: las tareas aquí cuentan como terminadas" className="inline-flex text-ok [&_svg]:stroke-3">
            <Check className="size-3.5" />
            <span className="sr-only">Columna final</span>
          </span>
        )}
        {column.requiresEvidence && (
          <span title="Para entrar aquí, la tarea necesita al menos una evidencia" className="inline-flex text-brand-ink">
            <FileCheck2 className="size-3.5" />
            <span className="sr-only">Pide evidencia</span>
          </span>
        )}
        <div className="ml-auto flex items-center">
          {onCreateTask && (
            <IconButton label={`Nueva tarea en ${column.name}`} size="sm" onClick={() => onCreateTask(column.key)}>
              <Plus />
            </IconButton>
          )}
          {canManageColumns && (
            <Menu
              trigger={
                <IconButton label={`Opciones de la columna ${column.name}`} size="sm">
                  <MoreHorizontal />
                </IconButton>
              }
            >
              {!isFirst && (
                <MenuItem icon={<ArrowLeft />} onSelect={() => onMoveColumn(index, "left")}>
                  Mover a la izquierda
                </MenuItem>
              )}
              {!isLast && (
                <MenuItem icon={<ArrowRight />} onSelect={() => onMoveColumn(index, "right")}>
                  Mover a la derecha
                </MenuItem>
              )}
              {(!isFirst || !isLast) && <MenuSeparator />}
              <MenuItem icon={<Trash2 />} danger onSelect={() => setConfirmDelete(true)}>
                Eliminar columna
              </MenuItem>
            </Menu>
          )}
        </div>
      </header>

      <div
        className={cn(
          "mx-1.5 mb-1.5 flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto rounded-md p-1.5 transition-colors",
          isDragOver && draggingTaskId && "bg-brand-soft/70 outline-2 outline-dashed -outline-offset-2 outline-brand/60",
        )}
        onDragOver={(event) => {
          if (readOnly || !event.dataTransfer.types.includes("text/task-id")) return
          event.preventDefault()
          setIsDragOver(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragOver(false)
        }}
        onDrop={async (event) => {
          event.preventDefault()
          setIsDragOver(false)
          const taskId = event.dataTransfer.getData("text/task-id")
          if (taskId) await onMoveTask(taskId, column.key)
          setDraggingTaskId(null)
        }}
      >
        {tasks.map((task) => (
          <TaskCard
            key={task._id}
            task={task}
            onMoveTask={onMoveTask}
            onEditTask={onEditTask}
            onDeleteTask={onDeleteTask}
            onUploadEvidence={onUploadEvidence}
            onToggleTimer={onToggleTimer}
            previousColumn={prevColumn}
            nextColumn={nextColumn}
            currentColumn={column}
            memberNames={memberNames}
            setDraggingTaskId={setDraggingTaskId}
            blockedCount={blockedCounts?.[task._id] ?? 0}
            readOnly={readOnly}
          />
        ))}

        {tasks.length === 0 && (
          <p className={cn("rounded-md border border-dashed px-2 py-6 text-center text-xs", isDragOver ? "border-brand/50 font-medium text-brand-ink" : "border-ink/10 text-muted")}>
            {isDragOver ? "Suelta la tarea aquí" : "Sin tareas"}
          </p>
        )}

        {onCreateTask && tasks.length > 0 && (
          <button
            type="button"
            onClick={() => onCreateTask(column.key)}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-muted transition-colors hover:bg-surface/80 hover:text-brand-ink"
          >
            <Plus className="size-3.5" />
            Añadir tarea
          </button>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={deleteColumn}
        title={`¿Eliminar la columna "${column.name}"?`}
        confirmLabel="Eliminar columna"
        danger
      >
        {tasks.length > 0
          ? `Sus ${tasks.length} tareas pasarán a la primera columna del tablero.`
          : "La columna está vacía; no se moverá ninguna tarea."}
      </ConfirmDialog>
    </section>
  )
}
