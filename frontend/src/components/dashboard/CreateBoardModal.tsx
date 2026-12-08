import React, { useEffect, useState } from "react"
import { Eye, Lock, Users } from "lucide-react"
import { boardAPI } from "../../services/boardAPI"
import type { Board } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { useWorkspace } from "../../contexts/WorkspaceContext"
import { useAuth } from "../../contexts/AuthContext"
import { workspaceAPI, type WorkspaceMember } from "../../services/workspaceAPI"
import { Avatar, Button, Field, FormError, Input, Modal, OptionGroup, Textarea, cn } from "../ui"

interface CreateBoardModalProps {
  open: boolean
  onClose: () => void
  onBoardCreated: (board: Board) => void
}

type BoardType = "personal" | "team" | "supervised"
type Template = "kanban" | "scrum" | "sales"

const emptyForm = { name: "", description: "", boardType: "team" as BoardType, password: "", template: "kanban" as Template }

export const CreateBoardModal: React.FC<CreateBoardModalProps> = ({ open, onClose, onBoardCreated }) => {
  const { activeWorkspace, refresh: refreshWorkspaces } = useWorkspace()
  const [formData, setFormData] = useState(emptyForm)
  const { state: auth } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [people, setPeople] = useState<WorkspaceMember[]>([])
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [showAdvanced, setShowAdvanced] = useState(false)
  const workspaceId = activeWorkspace?._id

  useEffect(() => {
    if (open) {
      setFormData(emptyForm)
      setMemberIds([])
      setShowAdvanced(false)
      setError(null)
    }
  }, [open])

  useEffect(() => {
    if (!open || !workspaceId) return
    workspaceAPI
      .getMembers(workspaceId)
      .then((members) => setPeople(members.filter((member) => member.user && member.user._id !== auth.user?.id)))
      .catch(() => setPeople([]))
  }, [open, workspaceId, auth.user?.id])

  const togglePerson = (id: string) => setMemberIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))

  const update = <K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) => {
    setFormData((prev) => ({ ...prev, [key]: value, ...(key === "boardType" && value === "personal" ? { password: "" } : {}) }))
    setError(null)
  }

  const shared = formData.boardType !== "personal"

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.name.trim()) return setError("Ponle un nombre al tablero")
    const password = formData.password.trim()
    if (shared && (password || !workspaceId) && password.length < 6) {
      return setError("La clave para unirse debe tener al menos 6 caracteres")
    }

    setLoading(true)
    try {
      const newBoard = await boardAPI.create({
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        isPersonal: !shared,
        password: shared && password ? password : undefined,
        memberIds: shared ? memberIds : undefined,
        boardType: formData.boardType,
        template: formData.template,
        workspaceId: shared ? activeWorkspace?._id : undefined,
      })
      if (shared) void refreshWorkspaces()
      onBoardCreated(newBoard)
    } catch (error: unknown) {
      setError(getApiErrorMessage(error, "No se pudo crear el tablero"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuevo tablero"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button type="submit" form="create-board-form" loading={loading}>
            Crear tablero
          </Button>
        </>
      }
    >
      <form id="create-board-form" onSubmit={handleSubmit} className="flex flex-col gap-5">
        <FormError>{error}</FormError>

        <Field label="Nombre">
          {(props) => (
            <Input
              {...props}
              autoFocus
              value={formData.name}
              onChange={(e) => update("name", e.target.value)}
              placeholder="Ej.: Lanzamiento de producto Q2"
              maxLength={80}
            />
          )}
        </Field>

        <Field label="Descripción" hint="Opcional. Ayuda a otros a entender para qué es el tablero.">
          {(props) => (
            <Textarea {...props} rows={2} value={formData.description} onChange={(e) => update("description", e.target.value)} />
          )}
        </Field>

        <OptionGroup
          name="boardType"
          legend="Quién trabaja en él"
          value={formData.boardType}
          onChange={(value) => update("boardType", value)}
          options={[
            { value: "personal", title: "Solo yo", description: "Privado. Nadie más puede verlo.", icon: <Lock /> },
            { value: "team", title: "Mi equipo", description: "Varias personas se reparten las tareas.", icon: <Users /> },
            { value: "supervised", title: "Con supervisión", description: "Un supervisor revisa y aprueba las tareas.", icon: <Eye /> },
          ]}
        />

        {shared && workspaceId && (
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium">
              Quién participa <span className="font-normal text-muted">Entran de inmediato, sin código ni clave. Puedes sumar más personas después.</span>
            </legend>
            {people.length === 0 ? (
              <p className="rounded-md bg-sunken px-3 py-2 text-xs text-muted">
                Aún no hay más personas en {activeWorkspace?.name}. Crea el tablero y luego invítalas desde Workspace; después las sumas al tablero.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {people.map((person) => {
                  const selected = memberIds.includes(person.user._id)
                  return (
                    <button
                      key={person.user._id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => togglePerson(person.user._id)}
                      className={cn(
                        "inline-flex h-8 items-center gap-2 rounded-full border py-0 pr-3 pl-1 text-xs transition-colors",
                        selected ? "border-brand bg-brand text-white dark:text-[#120c2e]" : "border-line-strong bg-surface text-ink hover:border-brand/50",
                      )}
                    >
                      <Avatar name={person.user.name} size="sm" className={selected ? "border-canvas/30 bg-canvas/15 text-canvas" : undefined} />
                      {person.user.name}
                    </button>
                  )
                })}
              </div>
            )}
            {formData.boardType === "supervised" && (
              <p className="mt-2 text-xs text-muted">Tú quedas como supervisor: revisas y apruebas. Puedes nombrar más supervisores desde Equipo, dentro del tablero.</p>
            )}
          </fieldset>
        )}

        <OptionGroup
          name="template"
          legend="Columnas iniciales"
          value={formData.template}
          onChange={(value) => update("template", value)}
          options={[
            { value: "kanban", title: "Kanban", description: "Por hacer, en progreso y listo." },
            { value: "scrum", title: "Scrum", description: "Backlog hasta Done, con revisión que pide evidencia." },
            { value: "sales", title: "Ventas", description: "Leads, contacto, propuesta y cierre." },
          ]}
        />

        {shared && !workspaceId && (
          <Field label="Clave para unirse" hint="Quien tenga el código del tablero y esta clave podrá entrar. Mínimo 6 caracteres.">
            {(props) => (
              <Input {...props} value={formData.password} onChange={(e) => update("password", e.target.value)} autoComplete="off" />
            )}
          </Field>
        )}
        {shared && workspaceId && (
          <div>
            <button type="button" aria-expanded={showAdvanced} onClick={() => setShowAdvanced((value) => !value)} className="text-xs font-medium text-brand-ink hover:underline">
              {showAdvanced ? "Ocultar opciones avanzadas" : "Opciones avanzadas"}
            </button>
            {showAdvanced && (
              <div className="mt-3">
                <Field label="Clave para unirse" hint="Opcional. Solo hace falta si alguien de fuera de tu empresa entrará con el código del tablero. Mínimo 6 caracteres.">
                  {(props) => (
                    <Input {...props} value={formData.password} onChange={(e) => update("password", e.target.value)} autoComplete="off" />
                  )}
                </Field>
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  )
}
