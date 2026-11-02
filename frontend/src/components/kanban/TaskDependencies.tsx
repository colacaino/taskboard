import { useState } from "react"
import { CircleCheck, CircleDashed, Lock, LockOpen, X } from "lucide-react"
import toast from "react-hot-toast"
import { taskAPI } from "../../services/taskAPI"
import type { BoardColumn } from "../../types/Board"
import type { Task } from "../../types/Task"
import { getApiErrorMessage } from "../../utils/httpError"
import { IconButton, Select, cn } from "../ui"

interface TaskDependenciesProps {
  task: Task
  tasks: Task[]
  columns: BoardColumn[]
  canEdit: boolean
  onTaskUpdated: (task: Task) => void
}

export const TaskDependencies = ({ task, tasks, columns, canEdit, onTaskUpdated }: TaskDependenciesProps) => {
  const [saving, setSaving] = useState(false)
  const doneKeys = new Set(columns.filter((column) => column.isDoneColumn).map((column) => column.key))
  const columnName = (key: string) => columns.find((column) => column.key === key)?.name ?? key
  const byId = new Map(tasks.map((item) => [item._id, item]))

  const dependencies = (task.dependsOn ?? []).map((id) => byId.get(id)).filter((item): item is Task => Boolean(item))
  const pending = dependencies.filter((item) => !doneKeys.has(item.status))
  const waitingOnThis = tasks.filter((item) => item.dependsOn?.includes(task._id))
  const candidates = tasks.filter((item) => item._id !== task._id && !(task.dependsOn ?? []).includes(item._id))

  const add = async (dependsOnId: string) => {
    if (!dependsOnId) return
    setSaving(true)
    try {
      onTaskUpdated(await taskAPI.addDependency(task._id, dependsOnId))
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo agregar la dependencia"))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (dependencyId: string) => {
    setSaving(true)
    try {
      onTaskUpdated(await taskAPI.removeDependency(task._id, dependencyId))
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo quitar la dependencia"))
    } finally {
      setSaving(false)
    }
  }

  if (!canEdit && dependencies.length === 0 && waitingOnThis.length === 0) return null

  return (
    <section aria-labelledby="dependencias-titulo" className="mt-6 border-t border-line pt-5">
      <h3 id="dependencias-titulo" className="text-xs font-medium">
        Depende de
      </h3>

      {dependencies.length > 0 && (
        <p className={cn("mt-2 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs", pending.length ? "bg-highlight-soft text-ink" : "bg-ok-soft text-ok")}>
          {pending.length ? <Lock className="size-3.5 shrink-0" /> : <LockOpen className="size-3.5 shrink-0" />}
          {pending.length
            ? `Bloqueada: espera a ${pending.length === 1 ? "1 tarea" : `${pending.length} tareas`} antes de poder moverse.`
            : "Lista para avanzar: todo lo que esperaba está terminado."}
        </p>
      )}

      {dependencies.length > 0 && (
        <ul className="mt-2 flex flex-col divide-y divide-line rounded-md border border-line">
          {dependencies.map((item) => {
            const done = doneKeys.has(item.status)
            return (
              <li key={item._id} className="flex items-center gap-2.5 px-3 py-2">
                {done ? <CircleCheck className="size-4 shrink-0 text-ok" aria-label="Terminada" /> : <CircleDashed className="size-4 shrink-0 text-muted" aria-label="Pendiente" />}
                <span className="min-w-0 flex-1 truncate text-sm">{item.title}</span>
                <span className="text-2xs text-muted">{columnName(item.status)}</span>
                {canEdit && (
                  <IconButton label={`Quitar la dependencia de "${item.title}"`} size="sm" onClick={() => remove(item._id)} disabled={saving}>
                    <X />
                  </IconButton>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {canEdit && candidates.length > 0 && (
        <Select
          aria-label="Agregar una tarea de la que depende"
          className="mt-2 h-9 text-xs"
          value=""
          disabled={saving}
          onChange={(event) => void add(event.target.value)}
        >
          <option value="">{dependencies.length ? "Agregar otra tarea…" : "Elige una tarea que debe terminar antes…"}</option>
          {candidates.map((item) => (
            <option key={item._id} value={item._id}>
              {item.title} ({columnName(item.status)})
            </option>
          ))}
        </Select>
      )}
      {canEdit && candidates.length === 0 && dependencies.length === 0 && <p className="mt-1.5 text-xs text-muted">Crea otra tarea en el tablero para poder enlazarlas.</p>}

      {waitingOnThis.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          Esperan a esta tarea: {waitingOnThis.map((item) => `"${item.title}"`).join(", ")}.
        </p>
      )}
    </section>
  )
}
