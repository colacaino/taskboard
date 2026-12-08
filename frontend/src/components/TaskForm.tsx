import React, { useEffect, useRef, useState } from "react"
import { Plus, Star, X } from "lucide-react"
import type { Task, CreateTaskData, ChecklistItem } from "../types/Task"
import type { BoardColumn } from "../types/Board"
import { Avatar, Field, FormError, IconButton, Input, Select, Textarea, cn } from "./ui"

interface TaskFormProps {
  formId: string
  task?: Task | null
  columns: BoardColumn[]
  members: Array<{ id: string; name: string }>
  load?: Record<string, { open: number; overdue: number }>
  initialStatus?: string
  onSubmit: (taskData: CreateTaskData) => Promise<boolean>
  onSubmittingChange?: (submitting: boolean) => void
  readOnly?: boolean
}

const emptyForm = (status: string): CreateTaskData => ({
  title: "",
  description: "",
  priority: "medium",
  status,
  dueDate: "",
  tags: [],
  assignees: [],
  responsible: null,
  evidenceHint: "",
  checklist: [],
  timeEstimate: 0,
})

const loadLabel = (load?: { open: number; overdue: number }) => {
  if (!load || load.open === 0) return "Sin tareas abiertas"
  const open = load.open === 1 ? "1 tarea abierta" : `${load.open} tareas abiertas`
  return load.overdue ? `${open}, ${load.overdue === 1 ? "1 vencida" : `${load.overdue} vencidas`}` : open
}

export const TaskForm: React.FC<TaskFormProps> = ({ formId, task, columns, members, load, initialStatus, onSubmit, onSubmittingChange, readOnly }) => {
  const defaultColumn = initialStatus || columns[0]?.key || "todo"
  const [formData, setFormData] = useState<CreateTaskData>(emptyForm(defaultColumn))
  const [tagsInput, setTagsInput] = useState("")
  const [newChecklistItem, setNewChecklistItem] = useState("")
  const [error, setError] = useState<string | null>(null)
  const loadedKey = useRef<string | null>(null)

  useEffect(() => {
    const key = task ? task._id : `nueva:${defaultColumn}`
    if (loadedKey.current === key) return
    loadedKey.current = key
    if (task) {
      setFormData({
        title: task.title,
        description: task.description,
        priority: task.priority,
        status: task.status,
        dueDate: task.dueDate ? task.dueDate.split("T")[0] : "",
        tags: task.tags || [],
        assignees: task.assignees || [],
        responsible: task.responsible || task.assignees?.[0] || null,
        evidenceHint: task.evidenceHint || "",
        checklist: task.checklist || [],
        timeEstimate: task.timeEstimate ?? 0,
      })
      setTagsInput(task.tags?.join(", ") || "")
    } else {
      setFormData(emptyForm(defaultColumn))
      setTagsInput("")
    }
    setError(null)
  }, [task, defaultColumn])

  const liveStatus = task?.status
  const liveAssignees = task ? (task.assignees || []).join(",") : null
  const liveResponsible = task ? task.responsible || task.assignees?.[0] || null : null

  useEffect(() => {
    if (liveStatus) setFormData((prev) => (prev.status === liveStatus ? prev : { ...prev, status: liveStatus }))
  }, [liveStatus])

  useEffect(() => {
    if (liveAssignees === null) return
    setFormData((prev) => ({ ...prev, assignees: liveAssignees ? liveAssignees.split(",") : [], responsible: liveResponsible }))
  }, [liveAssignees, liveResponsible])

  const set = <K extends keyof CreateTaskData>(key: K, value: CreateTaskData[K]) => setFormData((prev) => ({ ...prev, [key]: value }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.title.trim()) return setError("Escribe un título para la tarea")

    onSubmittingChange?.(true)
    await onSubmit({
      ...formData,
      title: formData.title.trim(),
      tags: tagsInput
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    })
    onSubmittingChange?.(false)
  }

  const toggleAssignee = (id: string) =>
    setFormData((prev) => {
      const current = prev.assignees || []
      const assignees = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
      const responsible = prev.responsible && assignees.includes(prev.responsible) ? prev.responsible : assignees[0] ?? null
      return { ...prev, assignees, responsible }
    })

  const selectedMembers = members.filter((member) => (formData.assignees || []).includes(member.id))

  const addChecklistItem = () => {
    if (!newChecklistItem.trim()) return
    const item: ChecklistItem = { _id: crypto.randomUUID(), label: newChecklistItem.trim(), done: false }
    set("checklist", [...(formData.checklist || []), item])
    setNewChecklistItem("")
  }

  const estimateHours = Math.floor((formData.timeEstimate || 0) / 60)
  const estimateMinutes = (formData.timeEstimate || 0) % 60

  return (
    <form id={formId} onSubmit={handleSubmit}>
      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-5">
      <FormError>{error}</FormError>

      <Field label="Título">
        {(props) => (
          <Input
            {...props}
            autoFocus={!task}
            value={formData.title}
            onChange={(e) => {
              set("title", e.target.value)
              setError(null)
            }}
            placeholder="Qué hay que hacer"
            maxLength={160}
          />
        )}
      </Field>

      <Field label="Descripción">
        {(props) => (
          <Textarea {...props} rows={3} value={formData.description} onChange={(e) => set("description", e.target.value)} placeholder="Contexto, criterios de aceptación, enlaces…" />
        )}
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Columna">
          {(props) => (
            <Select {...props} value={formData.status} onChange={(e) => set("status", e.target.value)}>
              {columns.map((column) => (
                <option key={column.key} value={column.key}>
                  {column.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Prioridad">
          {(props) => (
            <Select {...props} value={formData.priority} onChange={(e) => set("priority", e.target.value as CreateTaskData["priority"])}>
              <option value="low">Baja</option>
              <option value="medium">Media</option>
              <option value="high">Alta</option>
            </Select>
          )}
        </Field>
        <Field label="Fecha límite">
          {(props) => <Input {...props} type="date" value={formData.dueDate || ""} onChange={(e) => set("dueDate", e.target.value)} />}
        </Field>
      </div>

      {members.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium">Quién trabaja en la tarea</legend>
          <div className="flex flex-wrap gap-1.5">
            {members.map((member) => {
              const selected = (formData.assignees || []).includes(member.id)
              return (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={selected}
                  title={`${member.name}: ${loadLabel(load?.[member.id]).toLowerCase()}`}
                  onClick={() => toggleAssignee(member.id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-2 rounded-full border py-0 pr-3 pl-1 text-xs transition-colors",
                    selected ? "border-brand bg-brand text-white dark:text-[#120c2e]" : "border-line-strong bg-surface text-ink hover:border-brand/50",
                  )}
                >
                  <Avatar name={member.name} size="sm" className={selected ? "border-canvas/30 bg-canvas/15 text-canvas" : undefined} />
                  {member.name}
                </button>
              )
            })}
          </div>
          {selectedMembers.length === 0 ? (
            <p className="mt-2 text-xs text-muted">Sin nadie asignado, cualquiera del equipo podrá tomarla.</p>
          ) : (
            <div className="mt-3">
              <p id={`${formId}-responsible`} className="mb-1.5 text-xs font-medium">
                Responsable <span className="font-normal text-muted">Responde por la entrega; los demás colaboran.</span>
              </p>
              <div role="radiogroup" aria-labelledby={`${formId}-responsible`} className="flex flex-wrap gap-1.5">
                {selectedMembers.map((member) => {
                  const chosen = formData.responsible === member.id
                  return (
                    <button
                      key={member.id}
                      type="button"
                      role="radio"
                      aria-checked={chosen}
                      aria-label={`${member.name} responde por la tarea`}
                      onClick={() => set("responsible", member.id)}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors",
                        chosen ? "border-brand bg-brand-soft font-medium text-brand-ink" : "border-line-strong bg-surface text-muted hover:border-brand/50",
                      )}
                    >
                      <Star className={cn("size-3.5", chosen && "fill-current")} />
                      {member.name.split(" ")[0]}
                    </button>
                  )
                })}
              </div>
              {load && (
                <ul className="mt-2 flex flex-col gap-0.5 text-2xs text-muted">
                  {selectedMembers.map((member) => (
                    <li key={member.id} className={cn(Boolean(load[member.id]?.overdue) && "text-danger")}>
                      {member.name}: {loadLabel(load[member.id]).toLowerCase()} en este tablero
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </fieldset>
      )}

      <Field label="Evidencia que se espera" hint="Opcional. Dile a quien la hace qué debe subir antes de entregar.">
        {(props) => (
          <Input {...props} value={formData.evidenceHint || ""} onChange={(e) => set("evidenceHint", e.target.value)} placeholder="Ej.: foto del resultado y acta firmada" maxLength={300} />
        )}
      </Field>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <Field label="Etiquetas" hint="Separadas por coma">
          {(props) => <Input {...props} value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="diseño, cliente, urgente" />}
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium">Tiempo estimado</legend>
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              min={0}
              aria-label="Horas"
              className="w-16"
              value={estimateHours || ""}
              placeholder="0"
              onChange={(e) => set("timeEstimate", (Number(e.target.value) || 0) * 60 + estimateMinutes)}
            />
            <span className="text-xs text-muted">h</span>
            <Input
              type="number"
              min={0}
              max={59}
              aria-label="Minutos"
              className="w-16"
              value={estimateMinutes || ""}
              placeholder="0"
              onChange={(e) => set("timeEstimate", estimateHours * 60 + Math.min(59, Number(e.target.value) || 0))}
            />
            <span className="text-xs text-muted">min</span>
          </div>
        </fieldset>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-xs font-medium">
          Checklist
          {(formData.checklist?.length ?? 0) > 0 && (
            <span className="ml-2 font-normal text-muted tabular-nums">
              {formData.checklist?.filter((item) => item.done).length} de {formData.checklist?.length}
            </span>
          )}
        </legend>
        {(formData.checklist?.length ?? 0) > 0 && (
          <ul className="mb-2 flex flex-col divide-y divide-line rounded-md border border-line">
            {formData.checklist?.map((item) => (
              <li key={item._id} className="flex items-center gap-2.5 px-3 py-1.5">
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() =>
                    set(
                      "checklist",
                      (formData.checklist || []).map((entry) => (entry._id === item._id ? { ...entry, done: !entry.done } : entry)),
                    )
                  }
                  className="size-4 accent-[var(--brand)]"
                  aria-label={item.label}
                />
                <span className={cn("flex-1 text-sm", item.done && "text-muted line-through")}>{item.label}</span>
                <IconButton
                  label={`Quitar "${item.label}"`}
                  size="sm"
                  onClick={() => set("checklist", (formData.checklist || []).filter((entry) => entry._id !== item._id))}
                >
                  <X />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Input
            value={newChecklistItem}
            aria-label="Nuevo elemento del checklist"
            onChange={(e) => setNewChecklistItem(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                addChecklistItem()
              }
            }}
            placeholder="Añadir paso y pulsar Enter"
          />
          <IconButton label="Añadir paso" onClick={addChecklistItem} className="border border-line-strong">
            <Plus />
          </IconButton>
        </div>
      </fieldset>
      </fieldset>
    </form>
  )
}
