import React, { useCallback, useEffect, useState } from "react"
import { Trash2, Zap } from "lucide-react"
import toast from "react-hot-toast"
import api from "../../services/authAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, EmptyState, Field, IconButton, Input, Select, Spinner, cn } from "../ui"

type AutomationTrigger = "task.moved" | "task.approved" | "task.assigned"
type AutomationAction = "request_review" | "move_task" | "notify_assignees" | "record_activity"

interface Automation {
  _id: string
  trigger: AutomationTrigger
  triggerValue?: string
  action: AutomationAction
  actionValue?: string
  label?: string
  isActive: boolean
}

const TRIGGER_LABELS: Record<AutomationTrigger, string> = {
  "task.moved": "Una tarea cambia de columna",
  "task.approved": "Una tarea es aprobada",
  "task.assigned": "Se asigna a alguien",
}

const ACTION_LABELS: Record<AutomationAction, string> = {
  request_review: "Pedir revisión",
  move_task: "Mover la tarea a otra columna",
  notify_assignees: "Avisar a los responsables",
  record_activity: "Dejarlo en el historial",
}

interface BoardAutomationsPanelProps {
  boardId: string
  isOwner: boolean
  columns: { key: string; name: string }[]
}

const emptyForm = { trigger: "task.moved" as AutomationTrigger, triggerValue: "", action: "request_review" as AutomationAction, actionValue: "", label: "" }

export const BoardAutomationsPanel: React.FC<BoardAutomationsPanelProps> = ({ boardId, isOwner, columns }) => {
  const [automations, setAutomations] = useState<Automation[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(emptyForm)

  const columnName = (key?: string) => columns.find((column) => column.key === key)?.name ?? key

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/boards/${boardId}/automations`)
      setAutomations(res.data)
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudieron cargar las automatizaciones"))
    } finally {
      setLoading(false)
    }
  }, [boardId])

  useEffect(() => {
    void load()
  }, [load])

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    if (form.action === "move_task" && !form.actionValue) return toast.error("Elige la columna de destino")
    setCreating(true)
    try {
      const res = await api.post(`/boards/${boardId}/automations`, form)
      setAutomations((prev) => [...prev, res.data])
      setForm(emptyForm)
      toast.success("Automatización creada")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo crear la automatización"))
    } finally {
      setCreating(false)
    }
  }

  const toggle = async (automation: Automation) => {
    try {
      const res = await api.put(`/boards/${boardId}/automations/${automation._id}`, { isActive: !automation.isActive })
      setAutomations((prev) => prev.map((a) => (a._id === automation._id ? { ...a, isActive: res.data.isActive } : a)))
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo actualizar"))
    }
  }

  const remove = async (id: string) => {
    try {
      await api.delete(`/boards/${boardId}/automations/${id}`)
      setAutomations((prev) => prev.filter((a) => a._id !== id))
      toast.success("Automatización eliminada")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo eliminar"))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {loading ? (
        <div className="flex justify-center py-6 text-muted">
          <Spinner label="Cargando automatizaciones" />
        </div>
      ) : automations.length === 0 ? (
        <EmptyState icon={<Zap />} title="Sin automatizaciones">
          Por ejemplo: cuando una tarea llegue a Revisión, pedir revisión al supervisor automáticamente.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
          {automations.map((automation) => (
            <li key={automation._id} className={cn("flex items-center gap-3 px-3 py-2.5", !automation.isActive && "opacity-55")}>
              <div className="min-w-0 flex-1 text-sm">
                {automation.label && <p className="font-medium">{automation.label}</p>}
                <p className={automation.label ? "text-xs text-muted" : undefined}>
                  <span className="text-muted">Cuando</span> {TRIGGER_LABELS[automation.trigger].toLowerCase()}
                  {automation.triggerValue && ` desde ${columnName(automation.triggerValue)}`}
                  <span className="text-muted">, entonces</span> {ACTION_LABELS[automation.action].toLowerCase()}
                  {automation.actionValue && `: ${columnName(automation.actionValue)}`}
                </p>
              </div>
              {isOwner && (
                <>
                  <label className="inline-flex items-center gap-2 text-xs text-muted">
                    <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={automation.isActive} onChange={() => toggle(automation)} />
                    Activa
                  </label>
                  <IconButton label="Eliminar automatización" size="sm" onClick={() => remove(automation._id)}>
                    <Trash2 />
                  </IconButton>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {isOwner && (
        <form onSubmit={create} className="flex flex-col gap-4 border-t border-line pt-5">
          <h3 className="text-sm font-semibold">Nueva regla</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Cuando">
              {(props) => (
                <Select {...props} value={form.trigger} onChange={(e) => setForm((f) => ({ ...f, trigger: e.target.value as AutomationTrigger }))}>
                  {Object.entries(TRIGGER_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {form.trigger === "task.moved" ? (
              <Field label="Desde la columna">
                {(props) => (
                  <Select {...props} value={form.triggerValue} onChange={(e) => setForm((f) => ({ ...f, triggerValue: e.target.value }))}>
                    <option value="">Cualquiera</option>
                    {columns.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : (
              <div className="hidden sm:block" />
            )}
            <Field label="Entonces">
              {(props) => (
                <Select {...props} value={form.action} onChange={(e) => setForm((f) => ({ ...f, action: e.target.value as AutomationAction }))}>
                  {Object.entries(ACTION_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {form.action === "move_task" && (
              <Field label="Columna de destino">
                {(props) => (
                  <Select {...props} value={form.actionValue} onChange={(e) => setForm((f) => ({ ...f, actionValue: e.target.value }))}>
                    <option value="">Elige una columna</option>
                    {columns.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>
          <Field label="Nombre" hint="Opcional. Te ayuda a reconocer la regla en la lista.">
            {(props) => <Input {...props} value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} maxLength={80} />}
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={creating}>
              Crear automatización
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
