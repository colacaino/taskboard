import React, { useEffect, useState } from "react"
import { Eye, Lock, Users } from "lucide-react"
import { boardAPI } from "../../services/boardAPI"
import type { Board } from "../../types/Board"
import { getApiErrorMessage } from "../../utils/httpError"
import { useWorkspace } from "../../contexts/WorkspaceContext"
import { Button, Field, FormError, Input, Modal, OptionGroup, Textarea } from "../ui"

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
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setFormData(emptyForm)
      setError(null)
    }
  }, [open])

  const update = <K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) => {
    setFormData((prev) => ({ ...prev, [key]: value, ...(key === "boardType" && value === "personal" ? { password: "" } : {}) }))
    setError(null)
  }

  const shared = formData.boardType !== "personal"

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.name.trim()) return setError("Ponle un nombre al tablero")
    if (shared && formData.password.trim().length < 6) {
      return setError("La clave para unirse debe tener al menos 6 caracteres")
    }

    setLoading(true)
    try {
      const newBoard = await boardAPI.create({
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        isPersonal: !shared,
        password: shared ? formData.password.trim() : undefined,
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
            { value: "team", title: "Mi equipo", description: "Otros se unen con un código y una clave.", icon: <Users /> },
            { value: "supervised", title: "Con supervisión", description: "Un supervisor revisa y aprueba las tareas.", icon: <Eye /> },
          ]}
        />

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

        {shared && (
          <Field label="Clave para unirse" hint="Quien tenga el código del tablero y esta clave podrá entrar. Mínimo 6 caracteres.">
            {(props) => (
              <Input {...props} value={formData.password} onChange={(e) => update("password", e.target.value)} autoComplete="off" />
            )}
          </Field>
        )}
      </form>
    </Modal>
  )
}
